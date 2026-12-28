"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=12)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const plain=value=>JSON.parse(JSON.stringify(value));

async function openReader(t,{tabUrl=""}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html#tab=25",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id),storage={},documents=[],destroyed=[],pendingDocs=[];
  w.scrollTo=()=>{};
  w.confirm=()=>true;
  w.matchMedia=()=>({matches:false,addEventListener(){},onchange:null});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.HTMLCanvasElement.prototype.getContext=()=>({
    clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},drawImage(){},strokeRect(){}
  });
  w.document.createElement("canvas").toBlob=()=>{};
  w.HTMLCanvasElement.prototype.toBlob=()=>{};
  w.browser={
    tabs:{get:async()=>{if(!tabUrl)throw Error("aba indisponível");return {url:tabUrl};}},
    storage:{local:{
      get:async keys=>{
        if(keys==null)return {...storage};
        const list=Array.isArray(keys)?keys:[keys],result={};
        for(const key of list)if(key in storage)result[key]=storage[key];
        return result;
      },
      set:async patch=>Object.assign(storage,patch)
    }},
    runtime:{getURL:value=>value,sendMessage:async()=>({queued:true})}
  };
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.pdfShelf={keys:async()=>[],read:async()=>undefined,put:async()=>{},remove:async()=>{}};
  w.getDocument=()=>{
    const spec=pendingDocs.shift();
    const make=spec.destroy==="direct"
      ? doc=>{doc.destroy=async()=>{destroyed.push(spec.name);};}
      : spec.destroy==="reject"
        ? doc=>{doc.destroy=async()=>{destroyed.push(spec.name);throw Error("já encerrado");};}
        : spec.destroy==="loadingTask"
          ? doc=>{doc.loadingTask={destroy:async()=>{destroyed.push(spec.name);}};}
          : spec.destroy==="loadingTaskReject"
            ? doc=>{doc.loadingTask={destroy:async()=>{destroyed.push(spec.name);throw Error("já encerrado");}};}
            : ()=>{};
    const doc={
      numPages:spec.pages,
      getPage:async()=>({
        getViewport:({scale=1}={})=>({scale,width:500*scale,height:700*scale}),
        render:()=>({promise:Promise.resolve()}),
        cleanup(){},
        getTextContent:async()=>({items:[]})
      }),
      getData:async()=>new Uint8Array([1,2,3])
    };
    make(doc);
    documents.push({name:spec.name,doc});
    return {promise:Promise.resolve(doc),onPassword:null};
  };
  for(const file of ["pdf-pages.js","pdf-tool-settings.js","pdf-ink.js","pdf-recent.js","pdf-media.js","pdf-text.js","pdf-notebook.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,line=>" ".repeat(line.length)),dom.getInternalVMContext(),{
    filename:path.join(__dirname,"..","pdf-reader.js")
  });
  await settle();
  const open=async(name,{pages=3,destroy="loadingTask"}={})=>{
    pendingDocs.push({name,pages,destroy});
    const bytes=new TextEncoder().encode("conteúdo de "+name);
    await el("file").onchange({target:{files:[{name,arrayBuffer:async()=>bytes.buffer.slice(0)}]}});
    await settle();
  };
  return {w,el,storage,destroyed,documents,open};
}

test("trocar de PDF sem recarregar encerra o anterior e atualiza os recentes",async t=>{
  const {el,storage,destroyed,documents,open}=await openReader(t,{tabUrl:"file:///C:/Cursos/A.pdf#page=1"});
  await open("A.pdf",{pages:3,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"A.pdf");
  assert.equal(el("page").value,"1");
  assert.equal(storage.pdfRecentV1.length,1);
  assert.equal(storage.pdfRecentV1[0].title,"A.pdf");

  await el("next").onclick();
  await settle();
  assert.equal(el("page").value,"2");
  assert.equal(storage.pdfRecentV1[0].currentPage,2);

  await open("B.pdf",{pages:2,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"B.pdf");
  assert.equal(el("page").value,"1");
  assert.equal(el("status").textContent,"Informe a página em que parou e pressione Enter. Para salvar a primeira, clique em Marcar leitura.");
  assert.deepEqual(destroyed,["A.pdf"]);
  assert.deepEqual(plain(storage.pdfRecentV1.map(row=>[row.title,row.currentPage,row.totalPages])),[
    ["B.pdf",1,2],["A.pdf",2,3]
  ]);

  await el("recent-pdfs").onclick();
  await settle();
  assert.match(el("recent-list").textContent,/B\.pdf/);
  assert.match(el("recent-list").textContent,/Página 1 de 2/);
  assert.match(el("recent-list").textContent,/A\.pdf/);
  assert.match(el("recent-list").textContent,/Página 2 de 3/);
  el("recent-close").onclick();

  await open("A.pdf",{pages:3,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"A.pdf");
  assert.equal(el("page").value,"2");
  assert.deepEqual(destroyed,["A.pdf","B.pdf"]);
  assert.deepEqual(plain(storage.pdfRecentV1.map(row=>[row.title,row.currentPage])),[["A.pdf",2],["B.pdf",1]]);
  assert.equal(documents.length,3);
  assert.ok(documents.every(entry=>entry.doc.numPages>=2));
});

test("PDF aberto em página física explícita entra nos recentes nessa página",async t=>{
  const {el,storage,open}=await openReader(t,{tabUrl:"file:///C:/Cursos/B.pdf#page=5"});
  await open("B.pdf",{pages:10,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"B.pdf");
  assert.equal(el("page").value,"5");
  assert.match(el("status").textContent,/Informe a página/);
  assert.deepEqual(plain(storage.pdfRecentV1.map(row=>[row.title,row.currentPage,row.totalPages])),[["B.pdf",5,10]]);

  await open("C.pdf",{pages:3,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"C.pdf");
  assert.deepEqual(plain(storage.pdfRecentV1.map(row=>[row.title,row.currentPage])),[["C.pdf",1],["B.pdf",5]]);
});

test("troca de PDF aceita destroy direto, ausente e rejeitado sem perder o novo documento",async t=>{
  const {el,storage,destroyed,open}=await openReader(t);
  await open("P1.pdf",{pages:2,destroy:"direct"});
  await open("P2.pdf",{pages:2,destroy:"none"});
  await open("P3.pdf",{pages:2,destroy:"reject"});
  await open("P4.pdf",{pages:2,destroy:"loadingTaskReject"});
  await open("P5.pdf",{pages:2,destroy:"loadingTask"});
  assert.equal(el("name").textContent,"P5.pdf");
  assert.equal(el("page").value,"1");
  assert.deepEqual(destroyed,["P1.pdf","P3.pdf","P4.pdf"]);
  assert.deepEqual(plain(storage.pdfRecentV1.map(row=>row.title)),["P5.pdf","P4.pdf","P3.pdf","P2.pdf","P1.pdf"]);
});
