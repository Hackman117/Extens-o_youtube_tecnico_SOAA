"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

async function openNotebook(t){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id),storage={};
  let failWrite=false;
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.scrollTo=()=>{};
  w.browser={storage:{local:{
    get:async keys=>{
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>{if(failWrite)throw Error("storage bloqueado");Object.assign(storage,patch);}
  }}};
  w.pdfMedia={canLeave:()=>true,open:async()=>{}};
  w.pdfRecent={track:async()=>{}};
  for(const file of ["pdf-pages.js","pdf-notebook.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  return {w,el,setFailWrite:value=>{failWrite=value;}};
}

test("caderno mostra título personalizado, mantém rótulo padrão e atualiza sem reabrir",async t=>{
  const {w,el}=await openNotebook(t);
  const pages=w.SoaaPdfPages;
  const book={
    key:"pdf-page:hash",
    sequence:pages.buildPdfPageSequence(3,[
      {id:"z",afterPage:0,title:"Abertura"},
      {id:"a",afterPage:1,title:"Conta 1"},
      {id:"b",afterPage:1,title:"Resolução"},
      {id:"c",afterPage:1,title:"Folha de resposta"}
    ])
  };
  w.pdfNotebook.refresh(book);
  assert.match(el("page-list").textContent,/Abra um PDF para navegar/);

  await w.pdfNotebook.open(book,3,()=>{});
  const labels=()=>[...el("page-list").querySelectorAll("[data-page] span")].map(span=>span.textContent);
  assert.deepEqual(labels(),[
    "Início · Abertura","Página 1","1 · Conta 1","1 · Extra 2","1 · Extra 3","Página 2","Página 3"
  ]);
  assert.equal(el("origin-page").textContent,"1 · Conta 1 · adicionada");
  assert.equal(el("notebook-position").textContent,"Posição no caderno: 3 de 7");

  const renamed={...book,sequence:pages.buildPdfPageSequence(3,[
    {id:"z",afterPage:0,title:"Abertura"},
    {id:"a",afterPage:1,title:"Conta revisada"},
    {id:"b",afterPage:1,title:"Resolução"},
    {id:"c",afterPage:1,title:"Folha de resposta"}
  ])};
  w.pdfNotebook.refresh(renamed);
  assert.deepEqual(labels(),[
    "Início · Abertura","Página 1","1 · Conta revisada","1 · Extra 2","1 · Extra 3","Página 2","Página 3"
  ]);
  assert.equal(el("origin-page").textContent,"1 · Conta revisada · adicionada");
  assert.equal(el("notebook-position").textContent,"Posição no caderno: 3 de 7");
  w.pdfNotebook.refresh(null);
  assert.equal(el("origin-page").textContent,"1 · Conta revisada · adicionada");
});

test("falha ao abrir o caderno limpa o livro atual e impede nova sincronização",async t=>{
  const {w,el}=await openNotebook(t);
  const calls=[];
  w.pdfThumbnails={sync:book=>calls.push(book)};
  const book={key:"pdf-page:hash",sequence:w.SoaaPdfPages.buildPdfPageSequence(1,[])};
  await w.pdfNotebook.open(book,1,()=>{});
  assert.equal(calls.length,1);
  w.browser.storage.local.get=async()=>{throw Error("armazenamento bloqueado");};
  await w.pdfNotebook.open(book,1,()=>{});
  assert.equal(el("page-list").textContent,"Caderno indisponível.");
  assert.equal(el("note-state").textContent,"Falha de leitura");
  w.pdfNotebook.refresh(book);
  assert.equal(calls.length,1,"refresh sem página não deve reutilizar o livro anterior");
});

test("falha ao salvar nota preserva o texto e permite tentar de novo",async t=>{
  const {w,el,setFailWrite}=await openNotebook(t);
  const book={key:"pdf-page:hash",sequence:w.SoaaPdfPages.buildPdfPageSequence(2,[])};
  await w.pdfNotebook.open(book,1,()=>{});
  setFailWrite(true);
  el("page-note").value="Rascunho importante";
  el("page-note").dispatchEvent(new w.Event("input",{bubbles:true}));
  el("save-note").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(el("note-state").textContent,/Não foi possível salvar a nota.*texto continua/i);
  assert.equal(el("page-note").value,"Rascunho importante");
  assert.equal(el("save-note").disabled,false);
  setFailWrite(false);
  el("save-note").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(el("note-state").textContent,/Nota salva/);
  assert.equal(el("page-note").value,"Rascunho importante");
  assert.equal(el("save-note").disabled,true);
});
