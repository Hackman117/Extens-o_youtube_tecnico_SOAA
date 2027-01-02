"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};

async function openText(t,{preload={},demo=false,readError=false,writeError=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const shelf=new Map(Object.entries(preload));
  const storage={extensionDemoEnabled:demo};
  let failRead=readError,failWrite=writeError,hold=null;
  w.pdfShelf={
    read:async key=>{if(failRead)throw Error("leitura");return shelf.get(key);},
    put:async(key,value)=>{if(failWrite)throw Error("gravação");if(hold)await hold; shelf.set(key,value);},
    remove:async key=>shelf.delete(key),
    keys:async()=>[...shelf.keys()]
  };
  w.browser={storage:{local:{
    get:async keys=>{
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>Object.assign(storage,patch)
  }}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  const layer=el("text-layer");
  if(layer){
    layer.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
    layer.setPointerCapture=()=>{};
  }
  el("sheet").width=500;
  el("sheet").height=700;
  for(const file of ["pdf-pages.js","pdf-text.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  const book=(sequence=[],extra={})=>({key:"pdf-page:hash",pagesReady:true,demo:false,sequence,...extra});
  return {
    w,el,shelf,storage,book,
    settle,
    setFailRead:value=>{failRead=value;},
    setFailWrite:value=>{failWrite=value;},
    holdNext(value){hold=value;}
  };
}

test("adiciona, edita, move, redimensiona, remove e desfaz caixa de texto livre",async t=>{
  const {w,el,shelf,book,settle,holdNext}=await openText(t);
  const pages=w.SoaaPdfPages;
  const doc=book(pages.buildPdfPageSequence(2,[]));
  await w.pdfText.open(doc,1);
  assert.equal(el("add-text").disabled,false);
  assert.equal(el("edit-text").disabled,true);
  assert.equal(el("text-edit").hidden,true);
  assert.equal(el("text-layer").querySelectorAll(".text-box").length,0);

  el("add-text").click();
  await settle();
  const key="text:pdf-page:hash:1";
  assert.equal(shelf.get(key).items.length,1);
  assert.equal(shelf.get(key).items[0].text,"");
  assert.equal(el("edit-text").getAttribute("aria-pressed"),"true");
  assert.equal(el("text-edit").hidden,false);
  const area=el("text-layer").querySelector("textarea");
  assert.match(area.getAttribute("aria-label"),/Texto livre/i);

  area.value="Minha anotação\nSegunda linha";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(shelf.get(key).items[0].text,"Minha anotação\nSegunda linha");

  el("text-size").value="4.5";
  el("text-size").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(shelf.get(key).items[0].size,0.045);
  el("text-color").value="#aa2255";
  el("text-color").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(shelf.get(key).items[0].color,"#aa2255");
  el("text-width").value="65";
  el("text-width").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(shelf.get(key).items[0].w,0.65);

  const layer=el("text-layer");
  const beforeX=shelf.get(key).items[0].x;
  const handle=layer.querySelector(".text-move");
  assert.ok(handle,"deve haver alça para mover o texto");
  layer.onpointerdown({target:handle,button:0,pointerId:7,clientX:beforeX*500+10,clientY:0.3*700+10});
  layer.onpointermove({pointerId:7,clientX:400,clientY:600});
  layer.onpointerup({pointerId:7,type:"pointerup"});
  await settle();
  const moved=shelf.get(key).items[0];
  assert.ok(moved.x>beforeX);
  assert.ok(moved.x<=1-moved.w+1e-9);
  assert.ok(moved.y<=1+1e-9);

  const snapX=moved.x;
  layer.onpointerdown({target:layer.querySelector(".text-move"),button:0,pointerId:8,clientX:moved.x*500+10,clientY:moved.y*700+10});
  layer.onpointermove({pointerId:8,clientX:20,clientY:20});
  layer.onpointercancel({pointerId:8,type:"pointercancel"});
  await settle();
  assert.equal(shelf.get(key).items[0].x,snapX);

  const drawn=[];
  w.pdfText.paint({save(){},restore(){},fillText(...args){drawn.push(args);},set fillStyle(value){this._fill=value;},get fillStyle(){return this._fill;},font:""},500,700);
  assert.equal(drawn.length,2);
  assert.equal(drawn[0][0],"Minha anotação");

  el("delete-text").click();
  await settle();
  assert.equal(shelf.get(key).items.length,0);
  assert.equal(el("edit-text").getAttribute("aria-pressed"),"false");
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,1);
  assert.equal(shelf.get(key).items[0].text,"Minha anotação\nSegunda linha");

  layer.querySelector(".text-box").dispatchEvent(new w.Event("focusin",{bubbles:true}));
  assert.equal(el("edit-text").disabled,false,"a caixa restaurada pode voltar ao modo de edição");
  el("edit-text").click();
  assert.equal(el("edit-text").getAttribute("aria-pressed"),"true");

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  el("add-text").click();
  assert.equal(w.pdfText.canLeave(),false);
  assert.match(el("text-state").textContent,/Aguarde/);
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.equal(w.pdfText.canLeave(),true);
  assert.equal(shelf.get(key).items.length,2);
  el("delete-text").click();
  await settle();
  assert.equal(shelf.get(key).items.length,1);
});

test("normaliza textos salvos, isola modo demo, reverte falhas e respeita limites",async t=>{
  const initial={items:[
    null,
    {id:"a",text:"  Olá  ",x:-1,y:2,w:0.7,size:0.03,color:"#123456"},
    {id:"a",text:"Duplicado"},
    {id:42,text:"Sem id"},
    {id:"b",text:"x".repeat(2500),x:0.5,y:0.5,w:5,size:9,color:"inválida"}
  ]};
  const {w,el,shelf,storage,book,settle,setFailRead,setFailWrite}=await openText(t,{
    preload:{"text:pdf-page:hash:1":initial}
  });
  const pages=w.SoaaPdfPages;
  const doc=book(pages.buildPdfPageSequence(2,[]));
  await w.pdfText.open(doc,1);
  const layer=el("text-layer");
  assert.equal(layer.querySelectorAll(".text-box").length,2);
  assert.equal(layer.querySelector("textarea").value.trim(),"Olá");
  assert.equal(w.pdfText.canLeave(),true);
  const area=layer.querySelector("textarea");
  area.value="y".repeat(2500);
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  const saved=shelf.get("text:pdf-page:hash:1").items;
  assert.equal(saved[0].text.length,2000);
  assert.equal(saved[1].w,0.9);
  assert.equal(saved[1].size,0.12);
  assert.match(saved[1].color,/^#[0-9a-f]{6}$/i);

  el("text-size").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();

  setFailWrite(true);
  const failArea=layer.querySelector("textarea");
  failArea.value="Falha";
  failArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(shelf.get("text:pdf-page:hash:1").items[0].text.length,2000);
  setFailWrite(false);

  storage.extensionDemoEnabled=true;
  const modeArea=layer.querySelector("textarea");
  modeArea.value="Modo mudou";
  modeArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.notEqual(shelf.get("text:pdf-page:hash:1").items[0].text,"Modo mudou");
  storage.extensionDemoEnabled=false;

  storage.extensionDemoEnabled=true;
  const demo=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:demo",demo:true});
  await w.pdfText.open(demo,1);
  el("add-text").click();
  await settle();
  assert.equal(shelf.has("text:pdf-page:demo:1"),false);
  await w.pdfText.open(demo,1);
  assert.equal(layer.querySelectorAll(".text-box").length,1,"texto demo deve permanecer na sessão");
  assert.match(el("text-state").textContent,/sessão/i);

  storage.extensionDemoEnabled=false;
  shelf.set("text:pdf-page:defaults:1",{items:[{id:"defaults"}]});
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:defaults"}),1);
  assert.equal(layer.querySelector("textarea").value,"");
  const fullItems=Array.from({length:20},(_,i)=>({id:"t"+i,text:"Texto "+i,x:0.1,y:0.1,w:0.4,size:0.03,color:"#222222"}));
  const fullBook=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:full"});
  shelf.set("text:pdf-page:full:1",{items:fullItems});
  await w.pdfText.open(fullBook,1);
  el("add-text").click();
  await settle();
  assert.match(el("text-state").textContent,/Limite de 20/);
  assert.equal(layer.querySelectorAll(".text-box").length,20);

  setFailRead(true);
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:readfail"}),1);
  assert.match(el("text-state").textContent,/Não foi possível abrir/);
  assert.equal(el("add-text").disabled,true);
  setFailRead(false);

  await w.pdfText.open(book([],{pagesReady:false,key:"pdf-page:notready"}),1);
  assert.match(el("text-state").textContent,/Não foi possível abrir/);

  const unload=new w.Event("beforeunload",{cancelable:true});
  w.dispatchEvent(unload);
  assert.equal(unload.defaultPrevented,false);
});

test("cobre guardas de edição, foco, arraste, desfazer vazio e pintura",async t=>{
  const {w,el,shelf,storage,book,settle,holdNext,setFailWrite}=await openText(t);
  const layer=el("text-layer");
  const pages=w.SoaaPdfPages;

  layer.dispatchEvent(new w.Event("focusin",{bubbles:true}));
  const fakeBox=w.document.createElement("div");
  fakeBox.className="text-box";
  const fakeArea=w.document.createElement("textarea");
  fakeBox.append(fakeArea);
  layer.append(fakeBox);
  fakeArea.dispatchEvent(new w.Event("focusin",{bubbles:true}));
  fakeArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  layer.dispatchEvent(new w.Event("change",{bubbles:true}));
  layer.onpointerdown({target:layer,button:0});
  layer.onpointermove({pointerId:1});
  layer.onpointerup({pointerId:1});

  el("edit-text").onclick();
  el("text-size").onchange({target:{value:"4"}});
  el("text-undo").onclick();
  el("delete-text").onclick();
  el("add-text").onclick();

  const doc=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:guards"});
  await w.pdfText.open(doc,1);
  el("sheet").height=0;
  el("add-text").click();
  await settle();
  el("sheet").height=700;
  const key="text:pdf-page:guards:1";
  const itemId=shelf.get(key).items[0].id;
  const area=layer.querySelector("textarea");
  assert.ok(area);

  el("text-size").onchange({target:{value:"abc"}});
  await settle();
  el("text-width").onchange({target:{value:"abc"}});
  await settle();

  const fakeMissing=w.document.createElement("div");
  fakeMissing.className="text-box";
  fakeMissing.dataset.textId="missing";
  const missingArea=w.document.createElement("textarea");
  fakeMissing.append(missingArea);
  layer.append(fakeMissing);
  missingArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  layer.onpointerdown({
    target:{closest:()=>({closest:()=>fakeMissing})},
    button:0,pointerId:1,clientX:0,clientY:0
  });
  fakeMissing.remove();

  el("edit-text").click();
  const handle=layer.querySelector(".text-move");
  layer.onpointerdown({target:handle,button:0,pointerId:2,clientX:50,clientY:50});
  el("edit-text").click();
  assert.equal(el("edit-text").getAttribute("aria-pressed"),"true");

  layer.onpointerdown({target:handle,button:1,pointerId:2,clientX:50,clientY:50});
  layer.onpointerdown({target:handle,button:0,pointerId:2,clientX:50,clientY:50});
  const unloadDrag=new w.Event("beforeunload",{cancelable:true});
  w.dispatchEvent(unloadDrag);
  assert.equal(unloadDrag.defaultPrevented,true);
  assert.equal(w.pdfText.canLeave(),false);
  layer.onpointerdown({target:handle,button:0,pointerId:3,clientX:50,clientY:50});
  layer.onpointermove({pointerId:99,clientX:100,clientY:100});
  layer.onpointerup({pointerId:99,type:"pointerup"});
  layer.onpointermove({pointerId:2,clientX:120,clientY:140});
  layer.onpointerup({pointerId:2,type:"pointerup"});
  await settle();

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  const currentArea=layer.querySelector("textarea");
  currentArea.value="Salvando";
  currentArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  el("edit-text").onclick();
  el("text-size").onchange({target:{value:"4"}});
  el("delete-text").onclick();
  el("text-undo").onclick();
  const unloadBusy=new w.Event("beforeunload",{cancelable:true});
  w.dispatchEvent(unloadBusy);
  assert.equal(unloadBusy.defaultPrevented,true);
  currentArea.dispatchEvent(new w.Event("change",{bubbles:true}));
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.equal(shelf.get(key).items[0].text,"Salvando");
  assert.equal(shelf.get(key).items[0].id,itemId);

  for(let i=0;i<10;i++){
    el("text-width").value=String(20+i*5);
    el("text-width").dispatchEvent(new w.Event("change",{bubbles:true}));
    await settle();
  }
  assert.ok(shelf.get(key).items[0].w>=0.2);

  const second=w.document.createElement("div");
  second.className="text-box";
  const secondArea=w.document.createElement("textarea");
  second.append(secondArea);
  layer.append(second);
  secondArea.dispatchEvent(new w.Event("focusin",{bubbles:true}));
  layer.querySelector("textarea").dispatchEvent(new w.Event("focusin",{bubbles:true}));
  layer.querySelector("textarea").dispatchEvent(new w.Event("focusin",{bubbles:true}));
  second.remove();

  el("delete-text").click();
  await settle();
  assert.equal(shelf.get(key).items.length,0);
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,1);

  const undoBook=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:undo-empty"});
  await w.pdfText.open(undoBook,1);
  el("add-text").click();
  await settle();
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get("text:pdf-page:undo-empty:1").items.length,0);
  assert.equal(el("edit-text").getAttribute("aria-pressed"),"false");

  setFailWrite(true);
  const failBook=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:fail-empty"});
  await w.pdfText.open(failBook,1);
  el("add-text").click();
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(layer.querySelectorAll(".text-box").length,0);
  shelf.set("text:pdf-page:fail-delete:1",{items:[
    {id:"keep",text:"Manter",x:0.1,y:0.1,w:0.4,size:0.03,color:"#222222"}
  ]});
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:fail-delete"}),1);
  el("delete-text").click();
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(layer.querySelectorAll(".text-box").length,1);
  assert.equal(shelf.get("text:pdf-page:fail-delete:1").items[0].id,"keep");
  setFailWrite(false);

  const ctx={save(){},restore(){},fillText(){},fillStyle:"",font:""};
  w.pdfText.paint(ctx,500,700);
  storage.extensionDemoEnabled=false;
});

test("refaz alterações de texto, preserva refazer em falha e limpa em nova edição",async t=>{
  const {w,el,shelf,book,settle,holdNext,setFailWrite}=await openText(t);
  const pages=w.SoaaPdfPages;
  const doc=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:redo"});
  await w.pdfText.open(doc,1);
  const key="text:pdf-page:redo:1";
  const layer=el("text-layer");
  assert.equal(el("text-redo").textContent,"Refazer texto");
  assert.equal(el("text-redo").disabled,true);
  el("text-redo").onclick();

  el("add-text").click();
  await settle();
  const id=shelf.get(key).items[0].id;
  let area=layer.querySelector("textarea");
  area.value="Primeiro";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  area=layer.querySelector("textarea");
  area.value="Segundo";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(el("text-redo").disabled,true);

  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].text,"Primeiro");
  assert.equal(el("text-redo").disabled,false);
  setFailWrite(true);
  el("text-redo").click();
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(shelf.get(key).items[0].text,"Primeiro");
  assert.equal(el("text-redo").disabled,false);
  setFailWrite(false);
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].text,"Segundo");
  assert.equal(shelf.get(key).items[0].id,id);
  assert.equal(el("text-redo").disabled,true);

  el("text-undo").click();
  await settle();
  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  area=layer.querySelector("textarea");
  area.value="Terceiro";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  assert.equal(el("text-redo").disabled,true);
  el("text-redo").onclick();
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.equal(shelf.get(key).items[0].text,"Terceiro");
  assert.equal(el("text-redo").disabled,true);

  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].text,"Primeiro");
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].text,"Terceiro");
  el("delete-text").click();
  await settle();
  assert.equal(shelf.get(key).items.length,0);
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,1);
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,0);
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,1);
  assert.equal(el("text-redo").disabled,false);

  await w.pdfText.open(doc,1);
  assert.equal(el("text-redo").disabled,true);
  assert.equal(el("text-undo").disabled,true);
  assert.equal(shelf.get(key).items[0].text,"Terceiro");
});

test("varia fonte e alinhamento, normaliza, persiste, pinta e desfaz/refaz",async t=>{
  const {w,el,shelf,book,settle,setFailWrite}=await openText(t);
  const pages=w.SoaaPdfPages;
  const doc=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:fonts"});
  await w.pdfText.open(doc,1);
  const key="text:pdf-page:fonts:1";
  const layer=el("text-layer");
  assert.deepEqual([...el("text-font").options].map(option=>option.value),["sans","serif","mono"]);
  assert.deepEqual([...el("text-align").options].map(option=>option.value),["left","center","right"]);
  assert.match(el("text-font").closest("label").textContent,/Fonte/);
  assert.match(el("text-align").closest("label").textContent,/Alinhamento/);
  assert.equal(el("text-font").disabled,true);
  assert.equal(el("text-align").disabled,true);

  el("add-text").click();
  await settle();
  el("text-font").value="serif";
  el("text-font").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  el("text-align").value="center";
  el("text-align").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  let area=layer.querySelector("textarea");
  area.value="Título\nLinha 2";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  let saved=shelf.get(key).items[0];
  assert.equal(saved.font,"serif");
  assert.equal(saved.align,"center");
  assert.equal(saved.text,"Título\nLinha 2");
  area=layer.querySelector("textarea");
  assert.match(area.style.fontFamily,/Georgia/);
  assert.equal(area.style.textAlign,"center");
  assert.equal(el("text-font").value,"serif");
  assert.equal(el("text-align").value,"center");

  const painted=[];
  const ctx={
    save(){},restore(){},
    fillText(text,x,y,max){painted.push({text,x,y,max,font:this.font,align:this.textAlign,color:this.fillStyle});},
    fillStyle:"",font:"",textAlign:""
  };
  w.pdfText.paint(ctx,500,700);
  assert.equal(painted.length,2);
  assert.match(painted[0].font,/Georgia/);
  assert.equal(painted[0].align,"center");
  assert.equal(painted[0].color,saved.color);
  assert.ok(Math.abs(painted[0].x-(saved.x+saved.w/2)*500)<1e-6);
  assert.equal(painted[0].max,saved.w*500);
  assert.ok(Math.abs(painted[1].y-painted[0].y-21*1.25)<1e-6);

  el("text-font").value="mono";
  el("text-font").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  el("text-align").value="right";
  el("text-align").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  saved=shelf.get(key).items[0];
  assert.equal(saved.font,"mono");
  assert.equal(saved.align,"right");
  area=layer.querySelector("textarea");
  assert.match(area.style.fontFamily,/monospace/);
  assert.equal(area.style.textAlign,"right");
  painted.length=0;
  w.pdfText.paint(ctx,500,700);
  assert.match(painted[0].font,/monospace/);
  assert.equal(painted[0].align,"right");
  assert.ok(Math.abs(painted[0].x-(saved.x+saved.w)*500)<1e-6);

  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].font,"mono");
  assert.equal(shelf.get(key).items[0].align,"center");
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].font,"serif");
  assert.equal(shelf.get(key).items[0].align,"center");
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].font,"mono");
  assert.equal(shelf.get(key).items[0].align,"center");
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].font,"mono");
  assert.equal(shelf.get(key).items[0].align,"right");

  el("text-font").onchange({target:{value:"comic"}});
  await settle();
  el("text-align").onchange({target:{value:"justify"}});
  await settle();
  saved=shelf.get(key).items[0];
  assert.equal(saved.font,"sans");
  assert.equal(saved.align,"left");
  area=layer.querySelector("textarea");
  assert.match(area.style.fontFamily,/sans-serif/);
  assert.equal(area.style.textAlign,"left");

  setFailWrite(true);
  el("text-font").value="serif";
  el("text-font").dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(shelf.get(key).items[0].font,"sans");
  assert.equal(el("text-font").value,"sans");
  setFailWrite(false);

  shelf.set("text:pdf-page:font-defaults:1",{items:[
    {id:"valid",text:"A",x:0.1,y:0.1,w:0.4,size:0.03,color:"#123456",font:"serif",align:"right"},
    {id:"invalid",text:"B",x:0.1,y:0.2,w:0.4,size:0.03,color:"#123456",font:"comic",align:"justify"},
    {id:"legacy",text:"C",x:0.1,y:0.3,w:0.4,size:0.03,color:"#123456"}
  ]});
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:font-defaults"}),1);
  const areas=[...layer.querySelectorAll("textarea")];
  assert.match(areas[0].style.fontFamily,/Georgia/);
  assert.equal(areas[0].style.textAlign,"right");
  assert.match(areas[1].style.fontFamily,/sans-serif/);
  assert.equal(areas[1].style.textAlign,"left");
  assert.match(areas[2].style.fontFamily,/sans-serif/);
  assert.equal(areas[2].style.textAlign,"left");
  areas[1].value="B2";
  areas[1].dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  const normalized=shelf.get("text:pdf-page:font-defaults:1").items;
  assert.equal(normalized[0].font,"serif");
  assert.equal(normalized[0].align,"right");
  assert.equal(normalized[1].font,"sans");
  assert.equal(normalized[1].align,"left");
  assert.equal(normalized[2].font,"sans");
  assert.equal(normalized[2].align,"left");
  painted.length=0;
  w.pdfText.paintItems(ctx,500,700,[
    {id:"raw",text:"Cru",x:0.1,y:0.1,w:0.4,size:0.03,color:"#123456",font:"comic",align:"justify"}
  ]);
  assert.equal(painted.length,1);
  assert.match(painted[0].font,/sans-serif/);
  assert.equal(painted[0].align,"left");
  assert.ok(Math.abs(painted[0].x-0.1*500)<1e-6);
});

test("traz para frente, envia para trás e fixa caixas de texto protegendo a edição",async t=>{
  const preload={"text:pdf-page:order:1":{items:[
    {id:"a",text:"A",x:0.1,y:0.1,w:0.3,size:0.03,color:"#111111",font:"sans",align:"left"},
    {id:"b",text:"B",x:0.2,y:0.2,w:0.3,size:0.03,color:"#222222",font:"sans",align:"left"},
    {id:"c",text:"C",x:0.3,y:0.3,w:0.3,size:0.03,color:"#333333",font:"sans",align:"left"}
  ]}};
  const {w,el,shelf,book,settle,holdNext,setFailWrite}=await openText(t,{preload});
  const pages=w.SoaaPdfPages;
  const layer=el("text-layer");
  assert.equal(el("text-front").textContent,"Trazer texto para frente");
  assert.equal(el("text-back").textContent,"Enviar texto para trás");
  assert.equal(el("text-lock").textContent,"Fixar texto");
  assert.equal(el("text-lock").getAttribute("aria-pressed"),"false");
  el("text-front").onclick();
  el("text-back").onclick();
  el("text-lock").onclick();

  const doc=book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:order"});
  await w.pdfText.open(doc,1);
  const key="text:pdf-page:order:1";
  el("edit-text").click();
  assert.equal(el("text-edit").hidden,false);
  const ids=()=>Array.from(shelf.get(key).items,item=>item.id);
  const domIds=()=>[...layer.querySelectorAll(".text-box")].map(box=>box.dataset.textId);
  assert.deepEqual(ids(),["a","b","c"]);
  assert.deepEqual(domIds(),["a","b","c"]);
  assert.equal(el("text-front").disabled,true);
  assert.equal(el("text-back").disabled,false);
  assert.equal(el("text-lock").disabled,false);

  el("text-back").click();
  await settle();
  assert.deepEqual(ids(),["c","a","b"]);
  assert.deepEqual(domIds(),["c","a","b"]);
  assert.equal(el("text-back").disabled,true);
  assert.equal(el("text-front").disabled,false);
  el("text-back").onclick();
  await settle();
  assert.deepEqual(ids(),["c","a","b"]);

  el("text-front").click();
  await settle();
  assert.deepEqual(ids(),["a","b","c"]);
  assert.equal(el("text-front").disabled,true);
  assert.equal(el("text-back").disabled,false);

  layer.querySelector('[data-text-id="a"] textarea').dispatchEvent(new w.Event("focusin",{bubbles:true}));
  assert.equal(el("text-back").disabled,true);
  assert.equal(el("text-front").disabled,false);
  el("text-front").click();
  await settle();
  assert.deepEqual(ids(),["b","c","a"]);
  assert.deepEqual(domIds(),["b","c","a"]);
  assert.equal(el("text-front").disabled,true);
  assert.equal(el("text-back").disabled,false);

  layer.querySelector('[data-text-id="c"] textarea').dispatchEvent(new w.Event("focusin",{bubbles:true}));
  assert.equal(el("text-front").disabled,false);
  assert.equal(el("text-back").disabled,false);
  layer.querySelector('[data-text-id="a"] textarea').dispatchEvent(new w.Event("focusin",{bubbles:true}));

  el("text-lock").click();
  await settle();
  let items=shelf.get(key).items;
  assert.equal(items.find(item=>item.id==="a").locked,true);
  assert.equal(items.find(item=>item.id==="b").locked,false);
  assert.equal(el("text-lock").textContent,"Desafixar texto");
  assert.equal(el("text-lock").getAttribute("aria-pressed"),"true");
  assert.equal(el("text-lock").disabled,false);
  for(const id of ["text-size","text-color","text-width","text-font","text-align","delete-text","text-front","text-back"]) {
    assert.equal(el(id).disabled,true,id);
  }
  let area=layer.querySelector('[data-text-id="a"] textarea');
  assert.equal(area.readOnly,true);
  assert.equal(layer.querySelector('[data-text-id="a"]').classList.contains("locked"),true);
  assert.equal(layer.querySelector('[data-text-id="a"] .text-move').disabled,true);

  const lockedBefore=JSON.stringify(items.map(item=>({id:item.id,text:item.text,x:item.x,y:item.y,w:item.w,size:item.size,color:item.color,font:item.font,align:item.align,locked:item.locked})));
  area.value="Tentativa";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  await settle();
  assert.equal(shelf.get(key).items.find(item=>item.id==="a").text,"A");
  assert.equal(area.value,"A");
  el("text-size").onchange({target:{value:"5"}});
  el("text-width").onchange({target:{value:"60"}});
  el("text-color").onchange({target:{value:"#ff0000"}});
  el("text-font").onchange({target:{value:"serif"}});
  el("text-align").onchange({target:{value:"center"}});
  el("delete-text").onclick();
  el("text-front").onclick();
  el("text-back").onclick();
  await settle();
  const lockedHandle=layer.querySelector('[data-text-id="a"] .text-move');
  layer.onpointerdown({target:lockedHandle,button:0,pointerId:11,clientX:50,clientY:50});
  layer.onpointermove({pointerId:11,clientX:200,clientY:200});
  layer.onpointerup({pointerId:11,type:"pointerup"});
  await settle();
  assert.equal(JSON.stringify(shelf.get(key).items.map(item=>({id:item.id,text:item.text,x:item.x,y:item.y,w:item.w,size:item.size,color:item.color,font:item.font,align:item.align,locked:item.locked}))),lockedBefore);
  assert.equal(w.pdfText.canLeave(),true);

  setFailWrite(true);
  el("text-lock").click();
  await settle();
  assert.match(el("text-state").textContent,/Falha ao salvar/);
  assert.equal(shelf.get(key).items.find(item=>item.id==="a").locked,true);
  assert.equal(el("text-lock").textContent,"Desafixar texto");
  setFailWrite(false);

  el("text-lock").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items.find(item=>item.id==="a").locked,false);
  assert.equal(el("text-lock").textContent,"Fixar texto");
  assert.equal(el("text-lock").getAttribute("aria-pressed"),"false");
  assert.equal(el("text-size").disabled,false);
  area=layer.querySelector('[data-text-id="a"] textarea');
  assert.equal(area.readOnly,false);

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  area.value="A2";
  area.dispatchEvent(new w.Event("change",{bubbles:true}));
  el("text-front").onclick();
  el("text-back").onclick();
  el("text-lock").onclick();
  assert.equal(w.pdfText.canLeave(),false);
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.equal(shelf.get(key).items.find(item=>item.id==="a").text,"A2");
  assert.equal(shelf.get(key).items.find(item=>item.id==="a").locked,false);
  assert.deepEqual(ids(),["b","c","a"]);

  shelf.set("text:pdf-page:lock-undo:1",{items:[
    {id:"only",text:"Um",x:0.1,y:0.1,w:0.4,size:0.03,color:"#111111",locked:"sim"}
  ]});
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:lock-undo"}),1);
  assert.equal(el("text-lock").textContent,"Fixar texto");
  el("text-lock").click();
  await settle();
  assert.equal(shelf.get("text:pdf-page:lock-undo:1").items[0].locked,true);
  el("text-undo").click();
  await settle();
  assert.equal(shelf.get("text:pdf-page:lock-undo:1").items[0].locked,false);
  assert.equal(el("text-lock").textContent,"Fixar texto");
  el("text-redo").click();
  await settle();
  assert.equal(shelf.get("text:pdf-page:lock-undo:1").items[0].locked,true);
  assert.equal(el("text-lock").textContent,"Desafixar texto");
  await w.pdfText.open(book(pages.buildPdfPageSequence(1,[]),{key:"pdf-page:lock-empty"}),1);
  assert.equal(el("text-lock").disabled,true);
  el("text-front").onclick();
  el("text-back").onclick();
  el("text-lock").onclick();
  el("text-size").onchange({target:{value:"5"}});
  el("delete-text").onclick();
  assert.equal(shelf.has("text:pdf-page:lock-empty:1"),false);
});
