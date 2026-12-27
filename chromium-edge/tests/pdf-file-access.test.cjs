"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {JSDOM}=require("jsdom");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function reader(t,tabUrl) {
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://test.invalid/pdf-reader.html#tab=25",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id),fetches=[],saved={};
  w.scrollTo=()=>{};
  w.fetch=async url=>{fetches.push(url);throw Error("Not allowed to load local resource");};
  w.browser={tabs:{get:async()=>({url:tabUrl})},storage:{local:{
    get:async()=>({...saved}),set:async values=>Object.assign(saved,values)
  }},runtime:{getURL:x=>x,sendMessage:async()=>{throw Error("No SW");}}};
  w.GlobalWorkerOptions={};
  w.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}});
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.getDocument=()=>({promise:Promise.resolve({numPages:413,getPage:async()=>({
    getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}
  })})});
  for (const f of ["pdf-ink.js","pdf-reader.js"]) vm.runInContext(read(f).replace(/^import .*$/gm,""),dom.getInternalVMContext());
  await tick();
  const select=name=>el("file").onchange({target:{files:[{name,arrayBuffer:async()=>new Uint8Array([1,2]).buffer}]}});
  return {el,w,fetches,saved,select};
}
test("PDF local abre pelo seletor sem fetch de file: e mantém a página explícita",async t=>{
  const {el,fetches,select}=await reader(t,"file:///C:/OneDrive/DOCUME~1/ARQUIT~2.PDF#page=33");
  assert.deepEqual(fetches,[]);
  assert.match(el("status").textContent,/Escolher PDF/);
  assert.doesNotMatch(el("status").textContent,/OneDrive/);
  await select("ARQUIT~2.PDF");
  assert.equal(el("page").value,"33");
});
test("No SW preserva o progresso e a tinta sem anunciar sincronização",async t=>{
  const {el,w,saved,select}=await reader(t,"file:///C:/ARQUIT~2.PDF#page=33");
  await select("Outro.pdf");
  assert.equal(el("page").value,"1");
  await el("next").onclick();
  await tick();
  assert.equal(Object.entries(saved).find(([k])=>k.startsWith("pdf-page:"))[1],2);
  assert.match(el("status").textContent,/salva neste navegador/);
  el("ink-toggle").click();
  for (const type of ["pointerdown","pointerup"]) el("ink-overlay").dispatchEvent(new w.MouseEvent(type,{clientX:30,clientY:40}));
  el("ink-save").click();await tick();
  assert.ok(Object.keys(saved).some(k=>k.startsWith("pdf-ink:")));
  assert.match(el("status").textContent,/guardado neste navegador/);
  assert.equal(el("ink-save").disabled,true);
});
