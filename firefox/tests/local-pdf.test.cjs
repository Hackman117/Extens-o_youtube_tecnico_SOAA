const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

for (const file of ["content-docs.js","content-pdf.js"]) {
  test(file+" não trata o leitor nativo de PDF local como site ou página 1",()=>{
    const filename=path.join(__dirname,"..",file);
    const code = fs.readFileSync(filename,"utf8");
    const context = { URL,location:new URL("file:///C:/docs/ARQUIT~2.PDF"),document:{querySelectorAll:()=>[]} };
    vm.runInNewContext(code,context,{filename});
    assert.ok(!context.__soaaDocsToolsLoaded && !context.__soaaPdfTrackerLoaded);
  });
}

test("arquivo local que não é PDF não ativa o rastreador de PDF",()=>{
  const filename=path.join(__dirname,"..","content-pdf.js");
  const code=fs.readFileSync(filename,"utf8");
  const context={URL,location:new URL("file:///C:/docs/notas.html"),document:{querySelectorAll:()=>[]}};
  vm.runInNewContext(code,context,{filename});
  assert.ok(!context.__soaaPdfTrackerLoaded);
});

test("o leitor só grava páginas exibidas, retoma pelo conteúdo e respeita o modo demo", async t => {
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window, el=id=>w.document.getElementById(id);
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}});
  const storage={},sent=[];
  w.browser={storage:{local:{get:async()=>({...storage}),set:async patch=>Object.assign(storage,patch)}},
    runtime:{getURL:x=>x,sendMessage:async msg=>{sent.push(msg);return {queued:true};}}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:413,destroy(){},getPage:async n=>{
    if(n===35)throw Error("página danificada");
    return {getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}};
  }})});
  vm.runInContext(read("pdf-ink.js"),dom.getInternalVMContext());
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,""),dom.getInternalVMContext());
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

test("o leitor SOAA captura rabiscos por página e salva a anotação sem enviar o PDF", async t => {
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window, el=id=>w.document.getElementById(id), storage={}, sent=[], drawn=[];
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},beginPath(){},moveTo(...point){drawn.push(["move",...point]);},lineTo(...point){drawn.push(["line",...point]);},stroke(){drawn.push(["stroke",this.globalAlpha,this.strokeStyle,this.lineWidth]);}});
  w.browser={storage:{local:{get:async key=>key?({[key]:storage[key]}):({...storage}),set:async patch=>Object.assign(storage,patch)}},
    runtime:{getURL:x=>x,sendMessage:async message=>{sent.push(message);return {queued:true};}}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:3,destroy(){},getPage:async()=>({getViewport:()=>({width:500,height:700}),render:()=>({promise:Promise.resolve()}),cleanup(){}})})});
  vm.runInContext(read("pdf-ink.js"),dom.getInternalVMContext());
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,""),dom.getInternalVMContext());
  const open=()=>el("file").onchange({target:{files:[{name:"Livro de teste.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await open();
  assert.equal(w.getComputedStyle(el("ink-overlay")).backgroundColor,"rgba(0, 0, 0, 0)","a camada de escrita deve ser transparente para não encobrir a página do PDF");
  assert.equal(w.getComputedStyle(w.document.querySelector("header")).zIndex,"10","o cabeçalho deve permanecer acima da página durante a rolagem");
  assert.ok(el("ink-toggle"),"o leitor deve oferecer ferramenta de caneta");
  assert.ok(el("ink-mode"),"o leitor deve permitir escolher caneta ou marca-texto");
  assert.ok(el("ink-mode").querySelector('option[value="eraser"]'),"o leitor deve oferecer borracha para apagar traços individualmente");
  assert.ok(el("ink-color"),"o leitor deve permitir escolher a cor da tinta");
  assert.ok(el("ink-save"),"o leitor deve oferecer salvamento explícito dos rabiscos");
  assert.equal(el("ink-toggle").disabled,false);
  el("ink-toggle").click();
  assert.equal(w.getComputedStyle(el("ink-overlay")).pointerEvents,"auto","ativar a caneta deve habilitar a captura de ponteiro no canvas");
  el("ink-mode").value="highlighter";
  el("ink-color").value="#00aaee";
  el("ink-width").value="12";
  const captured=[];
  el("ink-overlay").setPointerCapture=id=>captured.push(id);
  const point=(type,x,y)=>{
    const event=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y});
    Object.defineProperty(event,"pointerId",{value:7});
    el("ink-overlay").dispatchEvent(event);
  };
  point("pointerdown",20,30);
  point("pointermove",80,90);
  point("pointerup",80,90);
  assert.equal(el("ink-undo").disabled,false,"um traço novo deve habilitar desfazer");
  el("ink-undo").click();
  assert.equal(el("ink-redo").disabled,false,"desfazer deve habilitar refazer");
  el("ink-redo").click();
  el("ink-save").click();
  await new Promise(resolve=>setImmediate(resolve));
  const note=sent.find(message=>message.type==="soaa:study:pdf-note");
  assert.deepEqual(captured,[7],"o leitor deve manter a caneta digitalizadora capturada enquanto o traço é desenhado");
  assert.ok(note,"o desenho deve seguir pela ponte existente de anotações PDF");
  assert.equal(note.payload.pageNumber,1);
  assert.equal(note.payload.sourceUrl.startsWith("file:///SOAA/"),true);
  assert.deepEqual(JSON.parse(note.payload.content).strokes[0],{mode:"highlighter",color:"#00aaee",width:0.08,points:[[40,43],[160,129]]});
  assert.ok(Object.keys(storage).some(key=>key.startsWith("pdf-ink:")&&key.endsWith(":1")),"o rabisco deve ficar disponível ao reabrir esta página no mesmo navegador");
  assert.ok(drawn.some(call=>call[0]==="line"),"a tinta deve aparecer sobre a página renderizada");
  assert.ok(drawn.some(call=>call[0]==="stroke"&&call[1]===0.28&&call[2]==="#00aaee"),"o marca-texto deve ser translúcido e usar a cor escolhida");
  const strokesBeforeReload=drawn.filter(call=>call[0]==="stroke").length;
  await open();
  assert.ok(drawn.filter(call=>call[0]==="stroke").length>strokesBeforeReload,"o rabisco salvo deve voltar a aparecer ao reabrir o documento");
  el("ink-mode").value="eraser";
  point("pointerdown",20,30);
  point("pointerup",20,30);
  el("ink-save").click();
  await new Promise(resolve=>setImmediate(resolve));
  const cleared=sent.filter(message=>message.type==="soaa:study:pdf-note").at(-1);
  assert.deepEqual(JSON.parse(cleared.payload.content).strokes,[],"a borracha deve apagar o traço que toca e salvar o resultado");
  assert.equal(sent.some(message=>message.type==="soaa:study:pdf-register"&&message.payload.fileBytes),false,"o conteúdo do PDF não deve ser enviado ao SOAA");
});
