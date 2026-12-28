const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

async function openReader(t) {
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window, el=id=>w.document.getElementById(id), storage={};
  let failWrite=false;
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){}});
  w.browser={storage:{local:{
    get:async key=>typeof key==="string"?{[key]:storage[key],extensionDemoEnabled:storage.extensionDemoEnabled}:{...storage},
    set:async patch=>{if(failWrite)throw Error("storage indisponível");Object.assign(storage,patch);}
  }},runtime:{getURL:x=>x,sendMessage:async()=>({queued:true})}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:2,destroy(){},getPage:async()=>({
    getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}
  })})});
  vm.runInContext(read("pdf-pages.js"),dom.getInternalVMContext());
  vm.runInContext(read("pdf-ink.js"),dom.getInternalVMContext());
  vm.runInContext(read("pdf-tool-settings.js"),dom.getInternalVMContext());
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,""),dom.getInternalVMContext());
  const open=()=>el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await open();
  return {w,el,storage,open,setFailWrite:value=>{failWrite=value;}};
}

test("interface salva ferramenta e cor por PDF e restaura ao reabrir",async t=>{
  const {w,el,storage,open}=await openReader(t);
  el("ink-mode").value="rectangle";
  el("ink-color").value="#00aaee";
  el("ink-mode").dispatchEvent(new w.Event("change"));
  el("ink-color").dispatchEvent(new w.Event("change"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual({...storage[Object.keys(storage).find(key=>key.startsWith("pdf-tool-preferences:"))]},
    {mode:"rectangle",color:"#00aaee"});
  el("ink-mode").value="pen";
  el("ink-color").value="#d23b52";
  await open();
  assert.equal(el("ink-mode").value,"rectangle");
  assert.equal(el("ink-color").value,"#00aaee");
});

test("interface informa falha de armazenamento e mudança para demo",async t=>{
  const {w,el,storage,setFailWrite}=await openReader(t);
  setFailWrite(true);
  el("ink-color").value="#123456";
  el("ink-color").dispatchEvent(new w.Event("change"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(el("status").textContent,/Não foi possível salvar as ferramentas/);
  setFailWrite(false);
  storage.extensionDemoEnabled=true;
  el("ink-mode").value="highlighter";
  el("ink-mode").dispatchEvent(new w.Event("change"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(el("status").textContent,/modo de estudo mudou/i);
});
