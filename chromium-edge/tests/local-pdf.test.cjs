const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

for (const file of ["content-docs.js","content-pdf.js"]) {
  test(file+" não trata o leitor nativo de PDF local como site ou página 1",()=>{
    const code = fs.readFileSync(path.join(__dirname,"..",file),"utf8");
    const context = { URL,location:new URL("file:///C:/docs/ARQUIT~2.PDF"),document:{querySelectorAll:()=>[]} };
    vm.runInNewContext(code,context);
    assert.ok(!context.__soaaDocsToolsLoaded && !context.__soaaPdfTrackerLoaded);
  });
}

test("o leitor só grava páginas exibidas, retoma pelo conteúdo e respeita o modo demo", async t => {
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window, el=id=>w.document.getElementById(id);
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({});
  const storage={},sent=[];
  w.browser={storage:{local:{get:async()=>({...storage}),set:async patch=>Object.assign(storage,patch)}},
    runtime:{getURL:x=>x,sendMessage:async msg=>{sent.push(msg);return {queued:true};}}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:413,destroy(){},getPage:async n=>{
    if(n===35)throw Error("página danificada");
    return {getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}};
  }})});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/m,""),dom.getInternalVMContext());
  const open=()=>el("file").onchange({target:{files:[{name:"Livro.PDF",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await open();
  assert.equal(sent.length,0);
  el("page").value=33;
  await el("mark").onclick();
  await el("next").onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(sent.map(m=>m.payload.currentPage),[33,34]);
  assert.equal(sent[0].payload.totalPages,413);
  assert.match(el("status").textContent,/aguardando/);
  await el("next").onclick();
  assert.match(el("status").textContent,/preservada/);
  await open();
  assert.equal(el("page").value,"34");
  el("page").value=414;
  await el("mark").onclick();
  assert.equal(el("page").value,"34");
  storage.extensionDemoEnabled=true;
  await el("prev").onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent.length,2);
  assert.match(el("status").textContent,/demo/);
});
