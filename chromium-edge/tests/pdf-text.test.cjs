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
