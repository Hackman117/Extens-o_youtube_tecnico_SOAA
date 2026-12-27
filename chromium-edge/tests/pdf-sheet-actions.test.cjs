"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const waitFor=async(predicate,label="condição")=>{
  for(let i=0;i<400;i++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  throw Error("Tempo esgotado aguardando "+label);
};

async function openReader(t,{demo=false,manual=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id),storage={},prompts=[];
  if(demo)storage.extensionDemoEnabled=true;
  let failWrite=false,confirmAnswer=true;
  w.confirm=message=>{prompts.push(message);return confirmAnswer;};
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({
    clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){}
  });
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...storage};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>{if(failWrite)throw Error("armazenamento indisponível");Object.assign(storage,patch);}
  }},runtime:{getURL:value=>value,sendMessage:async()=>({queued:true})}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:3,destroy(){},getPage:async()=>({
    getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}
  })})});
  for(const file of ["pdf-pages.js","pdf-tool-settings.js","pdf-ink.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,line=>" ".repeat(line.length)),dom.getInternalVMContext(),{
    filename:path.join(__dirname,"..","pdf-reader.js")
  });
  if(!manual){
    el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
    await waitFor(()=>el("page").value==="1" && !el("add-page").disabled && !el("next").disabled,"abertura do PDF");
    await settle();
  }
  return {w,el,storage,prompts,settle,setFailWrite:value=>{failWrite=value;},setConfirm:value=>{confirmAnswer=value;}};
}

test("operações de folha sem PDF, durante pendência ou com saída bloqueada são ignoradas",async t=>{
  const empty=await openReader(t,{manual:true});
  for(const id of ["move-page-up","move-page-down","delete-page","restore-page"])empty.el(id).onclick();
  empty.el("sheet-title").onchange();
  await empty.settle();
  assert.equal(empty.el("status").textContent,"Escolha um PDF para iniciar.");
  assert.equal(empty.prompts.length,0);

  const {w,el,storage,prompts,settle}=await openReader(t);
  el("add-page").click();
  await settle();
  const key=Object.keys(storage).find(name=>name.startsWith("pdf-pages:"));
  const before=JSON.stringify(storage[key]);
  w.pdfNotebook={leave:()=>false};
  el("move-page-up").click();
  el("delete-page").click();
  el("restore-page").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.equal(JSON.stringify(storage[key]),before);
  assert.equal(prompts.length,0);

  w.pdfNotebook=undefined;
  el("delete-page").click();
  el("delete-page").click();
  el("move-page-up").click();
  el("restore-page").click();
  await settle();
  assert.equal(prompts.length,1);
  assert.equal(storage[key].length,0);
  assert.equal(el("page").value,"2");
  assert.equal(el("restore-page").disabled,false);
});

test("move folha extra, confirma exclusão e restaura na posição original",async t=>{
  const {el,storage,prompts,settle,setConfirm}=await openReader(t);
  for(const id of ["move-page-up","move-page-down","delete-page","restore-page"])assert.ok(el(id),"o leitor deve oferecer "+id);
  assert.match(el("delete-page").textContent,/Excluir folha/);
  assert.match(el("restore-page").textContent,/Desfazer exclusão/);
  assert.equal(el("move-page-up").disabled,true);
  assert.equal(el("move-page-down").disabled,true);
  assert.equal(el("delete-page").disabled,true);
  assert.equal(el("restore-page").disabled,true);

  el("add-page").click();
  await settle();
  const insertKey=Object.keys(storage).find(key=>key.startsWith("pdf-pages:"));
  const id=storage[insertKey][0].id;
  const hash=insertKey.slice("pdf-pages:".length);
  const inkKey="pdf-answer-ink:"+hash+":"+id;
  storage[inkKey]=[{mode:"pen",color:"#d23b52",width:0.006,points:[[10,10]]}];
  assert.equal(el("page").value,"2");
  assert.match(el("origin-page").textContent,/Resolução/);
  assert.equal(el("move-page-up").disabled,false);
  assert.equal(el("move-page-down").disabled,false);
  assert.equal(el("delete-page").disabled,false);
  assert.equal(el("restore-page").disabled,true);

  el("move-page-up").click();
  await settle();
  assert.equal(el("page").value,"1");
  assert.equal(storage[insertKey][0].afterPage,0);
  assert.equal(el("move-page-up").disabled,true);
  assert.match(el("status").textContent,/movida/i);
  el("move-page-down").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.equal(storage[insertKey][0].afterPage,1);
  el("move-page-down").click();
  await settle();
  assert.equal(el("page").value,"3");
  assert.equal(storage[insertKey][0].afterPage,2);

  setConfirm(false);
  el("delete-page").click();
  await settle();
  assert.equal(storage[insertKey].length,1);
  assert.equal(el("page").value,"3");
  assert.match(prompts.at(-1),/Excluir a folha/);
  assert.equal(el("restore-page").disabled,true);

  setConfirm(true);
  el("delete-page").click();
  await settle();
  assert.equal(storage[insertKey].length,0);
  assert.equal(el("page").value,"3");
  assert.match(el("origin-page").textContent,/PDF 3/);
  assert.equal(el("restore-page").disabled,false);
  assert.equal(el("delete-page").disabled,true);
  assert.match(el("status").textContent,/excluída/i);
  assert.equal(storage[inkKey].length,1);

  el("restore-page").click();
  await settle();
  assert.equal(storage[insertKey].length,1);
  assert.equal(storage[insertKey][0].id,id);
  assert.equal(el("page").value,"3");
  assert.match(el("origin-page").textContent,/Resolução/);
  assert.equal(el("restore-page").disabled,true);
  assert.match(el("status").textContent,/restaurada/i);
  assert.equal(storage[inkKey].length,1);
});

test("personaliza o título da folha, normaliza vazio e restaura ao reabrir",async t=>{
  const {w,el,storage,settle}=await openReader(t);
  const setTitle=value=>{
    el("sheet-title").value=value;
    el("sheet-title").dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  assert.equal(el("sheet-title-box").hidden,true);
  assert.equal(el("sheet-title").disabled,true);

  el("add-page").click();
  await settle();
  const insertKey=Object.keys(storage).find(key=>key.startsWith("pdf-pages:"));
  assert.equal(el("sheet-title-box").hidden,false);
  assert.equal(el("sheet-title").disabled,false);
  assert.equal(el("sheet-title").value,"Resolução");
  assert.match(el("origin-page").textContent,/Resolução/);

  let refreshed=null;
  w.pdfNotebook={leave:()=>true,open:async()=>{},refresh:book=>{refreshed=book;}};
  setTitle("  Conta 1  ");
  await settle();
  w.pdfNotebook=undefined;
  assert.ok(refreshed,"salvar o título deve atualizar a lista do caderno");
  assert.equal(storage[insertKey][0].title,"Conta 1");
  assert.equal(el("sheet-title").value,"Conta 1");
  assert.match(el("origin-page").textContent,/Conta 1/);
  assert.match(el("origin-page").textContent,/PDF 1/);
  assert.match(el("status").textContent,/Título da folha atualizado/);

  el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await waitFor(()=>el("page").value==="1" && !el("add-page").disabled && !el("next").disabled,"reabertura do PDF");
  await settle();
  el("next").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.equal(el("sheet-title").value,"Conta 1");
  assert.match(el("origin-page").textContent,/Conta 1/);

  setTitle("");
  await settle();
  assert.equal(storage[insertKey][0].title,"Folha de resposta");
  assert.equal(el("sheet-title").value,"Folha de resposta");
  assert.match(el("status").textContent,/Título da folha atualizado/);

  el("sheet-title").value="  Tecla Enter  ";
  el("sheet-title").dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));
  await settle();
  assert.equal(storage[insertKey][0].title,"Tecla Enter");
  assert.equal(el("sheet-title").value,"Tecla Enter");

  el("next").click();
  await settle();
  assert.equal(el("page").value,"3");
  assert.equal(el("sheet-title-box").hidden,true);
  assert.equal(el("sheet-title").disabled,true);
  el("sheet-title").onchange();
  await settle();
  assert.match(el("status").textContent,/Não foi possível salvar o título da folha/);
});

test("falha de armazenamento e troca de modo preservam o caderno",async t=>{
  const {el,storage,settle,setFailWrite}=await openReader(t);
  el("add-page").click();
  await settle();
  const insertKey=Object.keys(storage).find(key=>key.startsWith("pdf-pages:"));
  const original=JSON.stringify(storage[insertKey]);

  setFailWrite(true);
  el("move-page-up").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.match(el("status").textContent,/Não foi possível mover a folha/);
  el("sheet-title").value="Título não salvo";
  el("sheet-title").onchange();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.match(el("status").textContent,/Não foi possível salvar o título da folha/);
  el("delete-page").click();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.equal(el("restore-page").disabled,true);
  assert.match(el("status").textContent,/Não foi possível excluir a folha/);

  setFailWrite(false);
  storage.extensionDemoEnabled=true;
  el("move-page-down").click();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.match(el("status").textContent,/modo de estudo mudou/i);
  el("delete-page").click();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.match(el("status").textContent,/modo de estudo mudou/i);
  el("sheet-title").value="Outro título";
  el("sheet-title").onchange();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),original);
  assert.match(el("status").textContent,/modo de estudo mudou/i);

  storage.extensionDemoEnabled=false;
  el("delete-page").click();
  await settle();
  assert.equal(storage[insertKey].length,0);
  assert.equal(el("restore-page").disabled,false);
  storage.extensionDemoEnabled=true;
  el("restore-page").click();
  await settle();
  assert.equal(storage[insertKey].length,0);
  assert.equal(el("restore-page").disabled,false);
  assert.match(el("status").textContent,/modo de estudo mudou/i);
  storage.extensionDemoEnabled=false;
  setFailWrite(true);
  el("restore-page").click();
  await settle();
  assert.equal(storage[insertKey].length,0);
  assert.equal(el("restore-page").disabled,false);
  assert.match(el("status").textContent,/Não foi possível restaurar a folha/);
  setFailWrite(false);
  el("restore-page").click();
  await settle();
  assert.equal(storage[insertKey].length,1);
  assert.equal(el("restore-page").disabled,true);
});

test("ações sem folha e limites informam o estado sem alterar o PDF",async t=>{
  const {el,storage,prompts,settle}=await openReader(t);
  el("delete-page").onclick();
  await settle();
  assert.match(el("status").textContent,/Não foi possível excluir a folha/);
  assert.equal(prompts.length,1);
  el("restore-page").onclick();
  await settle();
  assert.match(el("status").textContent,/Não foi possível restaurar a folha/);

  el("add-page").click();
  await settle();
  const insertKey=Object.keys(storage).find(key=>key.startsWith("pdf-pages:"));
  el("move-page-up").click();
  await settle();
  assert.equal(el("page").value,"1");
  assert.equal(el("move-page-up").disabled,true);
  el("move-page-up").onclick();
  await settle();
  assert.match(el("status").textContent,/início do caderno/);
  for(let i=0;i<3;i++){
    el("move-page-down").click();
    await settle();
  }
  assert.equal(el("page").value,"4");
  assert.equal(storage[insertKey][0].afterPage,3);
  assert.equal(el("move-page-down").disabled,true);
  el("move-page-down").onclick();
  await settle();
  assert.match(el("status").textContent,/fim do caderno/);
  const before=JSON.stringify(storage[insertKey]);
  el("move-page-down").onclick();
  await settle();
  assert.equal(JSON.stringify(storage[insertKey]),before);
});

test("modo demo mantém mover, excluir e restaurar apenas na sessão",async t=>{
  const {el,storage,settle}=await openReader(t,{demo:true});
  el("add-page").click();
  await settle();
  assert.equal(Object.keys(storage).some(key=>key.startsWith("pdf-pages:")),false);
  assert.equal(el("page").value,"2");
  el("move-page-down").click();
  await settle();
  assert.equal(el("page").value,"3");
  el("move-page-up").click();
  await settle();
  assert.equal(el("page").value,"2");
  el("delete-page").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.match(el("origin-page").textContent,/PDF 2/);
  assert.equal(el("restore-page").disabled,false);
  el("restore-page").click();
  await settle();
  assert.equal(el("page").value,"2");
  assert.match(el("origin-page").textContent,/Resolução/);
  assert.equal(el("restore-page").disabled,true);
  assert.equal(Object.keys(storage).some(key=>key.startsWith("pdf-pages:")),false);
});

test("título em modo demo fica restrito à sessão e é descartado ao reabrir",async t=>{
  const {w,el,storage,settle}=await openReader(t,{demo:true});
  el("add-page").click();
  await settle();
  el("sheet-title").value="Rascunho demo";
  el("sheet-title").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.match(el("origin-page").textContent,/Rascunho demo/);
  assert.match(el("status").textContent,/Título da folha atualizado só nesta sessão/);
  assert.equal(Object.keys(storage).some(key=>key.startsWith("pdf-pages:")),false);

  el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await waitFor(()=>el("page").value==="1" && !el("add-page").disabled && !el("next").disabled,"reabertura no modo demo");
  await settle();
  assert.equal(el("total").textContent,"3");
  assert.equal(el("sheet-title-box").hidden,true);
  el("add-page").click();
  await settle();
  assert.equal(el("sheet-title").value,"Resolução");
  assert.equal(Object.keys(storage).some(key=>key.startsWith("pdf-pages:")),false);
});
