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
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.scrollTo=()=>{};
  w.browser={storage:{local:{
    get:async keys=>{
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>Object.assign(storage,patch)
  }}};
  w.pdfMedia={canLeave:()=>true,open:async()=>{}};
  w.pdfRecent={track:async()=>{}};
  for(const file of ["pdf-pages.js","pdf-notebook.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  return {w,el};
}

test("caderno mostra título personalizado, mantém rótulo padrão e atualiza sem reabrir",async t=>{
  const {w,el}=await openNotebook(t);
  const pages=w.SoaaPdfPages;
  const book={
    key:"pdf-page:hash",
    sequence:pages.buildPdfPageSequence(3,[
      {id:"a",afterPage:1,title:"Conta 1"},
      {id:"b",afterPage:1,title:"Resolução"},
      {id:"c",afterPage:1,title:"Folha de resposta"}
    ])
  };
  w.pdfNotebook.refresh(book);
  assert.match(el("page-list").textContent,/Abra um PDF para navegar/);

  await w.pdfNotebook.open(book,2,()=>{});
  const labels=()=>[...el("page-list").querySelectorAll("[data-page] span")].map(span=>span.textContent);
  assert.deepEqual(labels(),[
    "Página 1","1 · Conta 1","1 · Extra 2","1 · Extra 3","Página 2","Página 3"
  ]);
  assert.equal(el("origin-page").textContent,"1 · Conta 1 · adicionada");

  const renamed={...book,sequence:pages.buildPdfPageSequence(3,[
    {id:"a",afterPage:1,title:"Conta revisada"},
    {id:"b",afterPage:1,title:"Resolução"},
    {id:"c",afterPage:1,title:"Folha de resposta"}
  ])};
  w.pdfNotebook.refresh(renamed);
  assert.deepEqual(labels(),[
    "Página 1","1 · Conta revisada","1 · Extra 2","1 · Extra 3","Página 2","Página 3"
  ]);
  assert.equal(el("origin-page").textContent,"1 · Conta revisada · adicionada");
  w.pdfNotebook.refresh(null);
  assert.equal(el("origin-page").textContent,"1 · Conta revisada · adicionada");
});
