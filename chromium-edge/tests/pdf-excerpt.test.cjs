"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=10)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const HASH="a".repeat(64);
const STORAGE_KEY="pdf-excerpts:"+HASH;

async function openExcerpt(t,{demo=false,preload={},readError=false,writeError=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const storage={extensionDemoEnabled:demo,...preload};
  let failRead=readError,failWrite=writeError,hold=null;
  const fills=[],clears=[];
  w.browser={storage:{local:{
    get:async keys=>{
      if(failRead)throw Error("leitura bloqueada");
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>{
      if(failWrite)throw Error("gravação bloqueada");
      if(hold)await hold;
      Object.assign(storage,patch);
    }
  }}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx){
      const canvas=this;
      this.__ctx={fillStyle:"",
        clearRect(...args){clears.push({canvas,args});},
        fillRect(...args){fills.push({canvas,args});}};
    }
    return this.__ctx;
  };
  const layer=el("pdf-text-layer");
  if(layer)layer.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
  const highlights=el("excerpt-layer");
  if(highlights){
    highlights.width=500;
    highlights.height=700;
    highlights.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
  }
  for(const file of ["pdf-pages.js","pdf-search.js","pdf-excerpt.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  const makeBook=(overrides={})=>{
    const sequence=overrides.sequence || w.SoaaPdfPages.buildPdfPageSequence(2,[]);
    return {key:"pdf-page:"+HASH,pagesReady:true,demo:!!demo,sequence,...overrides};
  };
  const page=(items=[{str:"Ação",transform:[1,0,0,1,10,100],width:50,height:20}],extra={})=>({
    getTextContent:async()=>{
      if(extra.fail)throw Error("texto indisponível");
      return {items};
    },
    ...extra
  });
  const viewport={width:500,height:700,scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  const select=mock=>Object.defineProperty(w,"getSelection",{configurable:true,value:()=>mock});
  const selection=(text="Ação boa",rects=[{left:50,top:70,width:100,height:14},{left:160,top:70,width:40,height:14}],node=layer?.querySelector("span")?.firstChild)=>{
    const range={commonAncestorContainer:node,getClientRects:()=>rects};
    return {isCollapsed:!text,rangeCount:1,getRangeAt:()=>range,toString:()=>text};
  };
  return {
    w,el,storage,fills,clears,layer,highlights,makeBook,page,viewport,select,selection,settle,
    setFailRead:value=>{failRead=value;},
    setFailWrite:value=>{failWrite=value;},
    holdNext(value){hold=value;}
  };
}

test("normaliza destaques e dados por página ignorando entradas inválidas",async t=>{
  const {w}=await openExcerpt(t);
  const api=w.SoaaPdfExcerpts;
  assert.ok(api,"o módulo deve expor os helpers de destaque");
  assert.deepEqual(Array.from(api.normalizeExcerpts(null)),[]);
  assert.deepEqual(Array.from(api.normalizeExcerpts("x")),[]);
  const rects=Array.from({length:105},()=>({x:0.1,y:0.1,w:0.2,h:0.2}));
  const many=api.normalizeExcerpts([
    null,"x",
    {text:"sem id"},
    {id:"",text:"sem id"},
    {id:"texto-nulo",text:null},
    {id:"vazio",text:"   "},
    {id:"a",text:"  Olá  "},
    {id:"a",text:"duplicado"},
    {id:"b",text:"x".repeat(2001),rects:[
      {x:-1,y:0.5,w:2,h:0.5},
      {x:"x",y:0,w:1,h:1},
      {x:0,y:0,w:0,h:1},
      null
    ]},
    {id:"c",text:"muitos retângulos",rects}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(many)),[
    {id:"a",text:"Olá",rects:[]},
    {id:"b",text:"x".repeat(2000),rects:[{x:0,y:0.5,w:1,h:0.5}]},
    {id:"c",text:"muitos retângulos",rects:rects.slice(0,100)}
  ]);
  const capped=api.normalizeExcerpts(Array.from({length:55},(_,i)=>({id:"e"+i,text:"t"+i})));
  assert.equal(capped.length,50);
  assert.equal(capped[49].id,"e49");

  assert.deepEqual(Array.from(Object.keys(api.normalizeExcerptsData(null))),[]);
  assert.deepEqual(Array.from(Object.keys(api.normalizeExcerptsData([]))),[]);
  const data=api.normalizeExcerptsData({
    0:[{id:"zero",text:"ignorado"}],
    "-1":[{id:"neg",text:"ignorado"}],
    "x":[],
    1:[{id:"ok",text:"Ação"}],
    2:"inválido",
    3:[{id:"",text:""}]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(data)),{1:[{id:"ok",text:"Ação",rects:[]}]});
});

test("camada de texto selecionável salva, restaura e remove trecho destacado",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,storage,settle,layer,makeBook,page,viewport,select,selection}=ctx;
  const save=el("save-excerpt");
  assert.ok(el("excerpt-panel"),"o painel de destaques deve existir");
  assert.equal(save.disabled,true);
  assert.equal(el("excerpt-state").textContent,"Selecione um texto no PDF para destacar.");

  save.onclick();
  await settle();
  assert.equal(save.disabled,true);

  const book=makeBook();
  await w.pdfExcerpt.open(book,1,page(),viewport);
  assert.equal(save.disabled,false);
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);
  const spans=layer.querySelectorAll("span");
  assert.equal(spans.length,1);
  assert.equal(spans[0].textContent,"Ação");
  assert.equal(spans[0].style.left,"2%");
  assert.ok(Math.abs(parseFloat(spans[0].style.top)-120/700*100)<0.01);
  assert.ok(Math.abs(parseFloat(spans[0].style.fontSize)-4)<0.01);
  assert.match(spans[0].style.fontSize,/cqw$/);

  select({isCollapsed:true,rangeCount:0,getRangeAt:()=>null,toString:()=>""});
  save.click();
  await settle();
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);

  select(selection("  Ação   boa "));
  save.click();
  await settle();
  const saved=storage[STORAGE_KEY][1];
  assert.equal(saved.length,1);
  assert.equal(saved[0].text,"Ação boa");
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0].rects)),[
    {x:0.1,y:0.1,w:0.2,h:0.02},
    {x:0.32,y:0.1,w:0.08,h:0.02}
  ]);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);
  assert.match(el("excerpt-list").textContent,/Ação boa/);
  assert.match(el("excerpt-state").textContent,/salvo neste navegador/);
  assert.ok(ctx.fills.some(call=>call.canvas===ctx.highlights &&
    Math.abs(call.args[0]-50)<0.01 && Math.abs(call.args[1]-70)<0.01 &&
    Math.abs(call.args[2]-100)<0.01 && Math.abs(call.args[3]-14)<0.01),
    "o trecho deve ser pintado sobre a página");

  await w.pdfExcerpt.open(book,1,page(),viewport);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);
  assert.match(el("excerpt-state").textContent,/1 trecho destacado/);
  const remove=el("excerpt-list").querySelector("button[data-excerpt-id]");
  el("excerpt-list").onclick({target:{closest:()=>null}});
  el("excerpt-list").onclick({target:{closest:()=>({dataset:{excerptId:"inexistente"}})}});
  await settle();
  assert.equal(storage[STORAGE_KEY][1].length,1);
  remove.click();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[STORAGE_KEY][1])),[]);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  assert.match(el("excerpt-state").textContent,/removido/i);
});

test("página digitalizada, folha extra, erro de leitura e falha ao salvar",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,storage,settle,layer,makeBook,page,viewport,select,selection}=ctx;
  const book=makeBook();

  await w.pdfExcerpt.open(book,1,page([]),viewport);
  assert.equal(el("save-excerpt").disabled,true);
  assert.equal(layer.querySelectorAll("span").length,0);
  assert.match(el("excerpt-state").textContent,/não tem texto selecionável.*OCR/i);
  el("save-excerpt").disabled=false;
  el("save-excerpt").click();
  await settle();
  assert.match(el("excerpt-state").textContent,/não tem texto selecionável.*OCR/i);

  const extra={...book,sequence:w.SoaaPdfPages.buildPdfPageSequence(2,[{id:"extra",afterPage:1,title:"Resolução"}])};
  await w.pdfExcerpt.open(extra,2,page(),viewport);
  assert.equal(el("save-excerpt").disabled,true);
  assert.match(el("excerpt-state").textContent,/folha extra.*Texto livre/i);

  await w.pdfExcerpt.open(book,1,page([],{fail:true}),viewport);
  assert.match(el("excerpt-state").textContent,/Não foi possível ler o texto/);
  assert.equal(el("save-excerpt").disabled,true);

  await w.pdfExcerpt.open(book,1,page(),{...viewport,width:0});
  assert.match(el("excerpt-state").textContent,/não tem texto selecionável/);
  assert.equal(el("save-excerpt").disabled,true);

  ctx.setFailRead(true);
  await w.pdfExcerpt.open(book,1,page(),viewport);
  assert.match(el("excerpt-state").textContent,/Não foi possível abrir os destaques/);
  assert.equal(el("save-excerpt").disabled,false);
  ctx.setFailRead(false);
  w.pdfExcerpt.connect?.(()=>{});

  select(selection("Trecho"));
  ctx.setFailWrite(true);
  el("save-excerpt").click();
  await settle();
  assert.match(el("excerpt-state").textContent,/Não foi possível salvar o destaque.*continua selecionado/i);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  assert.equal(storage[STORAGE_KEY],undefined);
  ctx.setFailWrite(false);
  el("save-excerpt").click();
  await settle();
  assert.equal(storage[STORAGE_KEY][1].length,1);
  assert.match(el("excerpt-state").textContent,/salvo neste navegador/);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);

  for(const [value,message] of [
    [{isCollapsed:false,rangeCount:1,getRangeAt:()=>({commonAncestorContainer:w.document.body}),toString:()=>"fora"},/Selecione um texto/],
    [{isCollapsed:false,rangeCount:0,getRangeAt:()=>null,toString:()=>"x"},/Selecione um texto/],
    [null,/Selecione um texto/],
    [{isCollapsed:false,rangeCount:1,getRangeAt:()=>({commonAncestorContainer:layer.querySelector("span").firstChild}),toString:()=>"   "},/Selecione um texto/]
  ]){
    select(value);
    el("save-excerpt").click();
    await settle();
    assert.match(el("excerpt-state").textContent,message);
  }

  select(selection("Mais um",[]));
  const before=storage[STORAGE_KEY][1].length;
  el("save-excerpt").click();
  await settle();
  assert.equal(storage[STORAGE_KEY][1].length,before+1);
  assert.deepEqual(JSON.parse(JSON.stringify(storage[STORAGE_KEY][1].at(-1).rects)),[]);
});

test("modo demo, limite, troca de modo, falha ao remover e concorrência preservam o estado",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,storage,settle,layer,makeBook,page,viewport,select,selection}=ctx;
  const book=makeBook();

  await w.pdfExcerpt.open(book,1,page(),viewport);
  select(selection("Um"));
  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  ctx.holdNext(pending);
  el("save-excerpt").click();
  assert.equal(el("save-excerpt").disabled,true);
  el("save-excerpt").click();
  await settle(2);
  deferred.resolve();
  await settle();
  ctx.holdNext(null);
  assert.equal(storage[STORAGE_KEY][1].length,1);

  const remove=el("excerpt-list").querySelector("button[data-excerpt-id]");
  el("excerpt-list").click({target:{closest:()=>({dataset:{excerptId:"inexistente"}})}});
  await settle();
  assert.equal(storage[STORAGE_KEY][1].length,1);
  ctx.setFailWrite(true);
  remove.click();
  await settle();
  assert.match(el("excerpt-state").textContent,/Não foi possível remover o destaque/);
  assert.equal(storage[STORAGE_KEY][1].length,1);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);
  ctx.setFailWrite(false);

  storage.extensionDemoEnabled=true;
  select(selection("Modo trocado"));
  el("save-excerpt").click();
  await settle();
  assert.match(el("excerpt-state").textContent,/Não foi possível salvar o destaque/);
  assert.equal(storage[STORAGE_KEY][1].length,1);
  storage.extensionDemoEnabled=false;

  select(selection("Removido"));
  el("save-excerpt").click();
  await settle();
  const afterAdd=storage[STORAGE_KEY][1].length;
  storage.extensionDemoEnabled=true;
  el("excerpt-list").querySelector("button[data-excerpt-id]").click();
  await settle();
  assert.match(el("excerpt-state").textContent,/Não foi possível remover o destaque/);
  storage.extensionDemoEnabled=false;
  assert.equal(storage[STORAGE_KEY][1].length,afterAdd);

  const demos=await openExcerpt(t,{demo:true});
  await demos.w.pdfExcerpt.open(demos.makeBook(),1,demos.page(),demos.viewport);
  demos.select(demos.selection("Trecho demo"));
  demos.el("save-excerpt").click();
  await demos.settle();
  assert.equal(demos.storage[STORAGE_KEY],undefined);
  assert.equal(demos.el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);
  assert.match(demos.el("excerpt-state").textContent,/só nesta sessão/);
  await demos.w.pdfExcerpt.open(demos.makeBook(),1,demos.page(),demos.viewport);
  assert.equal(demos.el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);
  assert.match(demos.el("excerpt-state").textContent,/1 trecho destacado/);
  demos.storage.extensionDemoEnabled=false;
  demos.el("excerpt-list").querySelector("button[data-excerpt-id]").click();
  await demos.settle();
  assert.match(demos.el("excerpt-state").textContent,/Não foi possível remover o destaque/);
  demos.storage.extensionDemoEnabled=true;

  const full=Array.from({length:50},(_,i)=>({id:"e"+i,text:"trecho "+i,rects:[]}));
  const limited=await openExcerpt(t,{preload:{[STORAGE_KEY]:{1:full}}});
  await limited.w.pdfExcerpt.open(limited.makeBook(),1,limited.page(),limited.viewport);
  limited.select(limited.selection("Excedente"));
  limited.el("save-excerpt").click();
  await limited.settle();
  assert.match(limited.el("excerpt-state").textContent,/Limite de 50 trechos/);
  assert.equal(limited.storage[STORAGE_KEY][1].length,50);

  const ctxBook=ctx.makeBook();
  ctx.setFailWrite(false);
  storage.extensionDemoEnabled=false;
  const stale=await (async()=>{
    const deferredText={};
    const textPromise=new Promise(resolve=>{deferredText.resolve=resolve;});
    const slowPage={getTextContent:()=>textPromise};
    const first=w.pdfExcerpt.open(ctxBook,1,slowPage,viewport);
    const second=w.pdfExcerpt.open(ctxBook,2,page(),viewport);
    deferredText.resolve({items:[{str:"Antigo",transform:[1,0,0,1,10,100],width:50,height:20}]});
    await Promise.all([first,second]);
    await settle();
    return layer.querySelectorAll("span");
  })();
  assert.equal(stale.length,1);
  assert.equal(stale[0].textContent,"Ação");

  const staleSave=await (async()=>{
    select(selection("Antes de navegar"));
    const deferredSave={};
    ctx.holdNext(new Promise(resolve=>{deferredSave.resolve=resolve;}));
    el("save-excerpt").click();
    const nextOpen=w.pdfExcerpt.open(ctxBook,2,page(),viewport);
    await settle(2);
    deferredSave.resolve();
    await Promise.all([nextOpen,settle()]);
    ctx.holdNext(null);
    return el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length;
  })();
  assert.equal(staleSave,0);
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);
});

test("estados sem PDF válido e corridas de abertura descartam resultados antigos",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,storage,settle,layer,makeBook,page,viewport,select,selection}=ctx;
  for(const [book,message] of [
    [null,/Abra um PDF para destacar/],
    [{key:"outro",pagesReady:true,sequence:[{page:1}]},/Abra um PDF para destacar/],
    [{key:"pdf-page:"+HASH,pagesReady:false,sequence:[{page:1}]},/Abra um PDF para destacar/],
    [{key:"pdf-page:"+HASH,pagesReady:true,sequence:[]},/Abra um PDF para destacar/],
    [{key:"pdf-page:"+HASH,pagesReady:true,sequence:[{}]},/Abra um PDF para destacar/],
    [{key:"pdf-page:"+HASH,pagesReady:true,sequence:[{id:"x",afterPage:1}]},/folha extra/]
  ]){
    await w.pdfExcerpt.open(book,1,page(),viewport);
    assert.match(el("excerpt-state").textContent,message);
    assert.equal(el("save-excerpt").disabled,true);
  }

  const book=makeBook();
  el("excerpt-list").onclick({target:{closest:()=>({dataset:{excerptId:"x"}})}});
  await settle();
  assert.equal(el("save-excerpt").disabled,true);

  const originalGet=w.browser.storage.local.get;
  let call=0,releaseFirst;
  const gate=new Promise(resolve=>{releaseFirst=resolve;});
  w.browser.storage.local.get=async keys=>{
    call++;
    if(call===1)await gate;
    return originalGet(keys);
  };
  const first=w.pdfExcerpt.open(book,1,page(),viewport);
  const second=w.pdfExcerpt.open(book,2,page(),viewport);
  releaseFirst();
  await Promise.all([first,second]);
  await settle();

  call=0;
  let secondOpen=null;
  w.browser.storage.local.get=async keys=>{
    call++;
    if(call===2)secondOpen=w.pdfExcerpt.open(book,2,page(),viewport);
    return originalGet(keys);
  };
  await Promise.all([w.pdfExcerpt.open(book,1,page(),viewport),Promise.resolve(),settle(2)]);
  if(secondOpen)await secondOpen;

  w.browser.storage.local.get=originalGet;

  let releaseText;
  const textGate=new Promise(resolve=>{releaseText=resolve;});
  const slowPage={getTextContent:async()=>{await textGate;return {items:[{str:"Ação",transform:[1,0,0,1,10,100],width:50,height:20}]};}};
  const slowFirst=w.pdfExcerpt.open(book,1,slowPage,viewport);
  await settle(3);
  const fastSecond=w.pdfExcerpt.open(book,2,page(),viewport);
  releaseText();
  await Promise.all([slowFirst,fastSecond]);
  await settle();

  let rejectText;
  const rejectGate=new Promise((_,reject)=>{rejectText=reject;});
  const failingPage={getTextContent:()=>rejectGate};
  const failingFirst=w.pdfExcerpt.open(book,1,failingPage,viewport);
  await settle(3);
  const afterFail=w.pdfExcerpt.open(book,2,page(),viewport);
  rejectText(Error("texto"));
  await Promise.all([failingFirst,afterFail]);
  await settle();
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);
  assert.equal(layer.querySelectorAll("span").length,1);

  await w.pdfExcerpt.open(book,1,page(),viewport);
  select(selection("Antes de navegar"));
  const deferred={};
  ctx.holdNext(new Promise(resolve=>{deferred.resolve=resolve;}));
  el("save-excerpt").onclick();
  await settle(4);
  el("save-excerpt").onclick();
  el("excerpt-list").onclick({target:{closest:()=>({dataset:{excerptId:"inexistente"}})}});
  const nav=w.pdfExcerpt.open(book,2,page(),viewport);
  await nav;
  deferred.resolve();
  await settle(20);
  ctx.holdNext(null);
  assert.equal(storage[STORAGE_KEY][1].length,1);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);
});

test("falhas atrasadas de leitura e gravação são ignoradas após navegar",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,storage,settle,makeBook,page,viewport,select,selection}=ctx;
  const book=makeBook();

  await w.pdfExcerpt.open(book,1,page(),viewport);
  const originalSet=w.browser.storage.local.set;
  let rejectSet,startedSet;
  const setStarted=new Promise(resolve=>{startedSet=resolve;});
  const setGate=new Promise((_,reject)=>{rejectSet=reject;});
  w.browser.storage.local.set=async patch=>{
    if(Object.keys(patch).some(key=>key.startsWith("pdf-excerpts:"))){
      startedSet();
      return setGate;
    }
    return originalSet(patch);
  };
  select(selection("Falha atrasada"));
  el("save-excerpt").click();
  await setStarted;
  await w.pdfExcerpt.open(book,2,page(),viewport);
  rejectSet(Error("falha atrasada"));
  await settle(20);
  w.browser.storage.local.set=originalSet;
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  assert.equal(storage[STORAGE_KEY],undefined);
  assert.equal(el("save-excerpt").disabled,false);

  const fresh=await openExcerpt(t);
  const originalGet=fresh.w.browser.storage.local.get;
  let readCalls=0,rejectRead,startedRead;
  const readStarted=new Promise(resolve=>{startedRead=resolve;});
  const readGate=new Promise((_,reject)=>{rejectRead=reject;});
  fresh.w.browser.storage.local.get=async keys=>{
    if(keys===STORAGE_KEY && readCalls++===0){
      startedRead();
      return readGate;
    }
    return originalGet(keys);
  };
  const stale=fresh.w.pdfExcerpt.open(book,1,fresh.page(),fresh.viewport);
  await readStarted;
  await fresh.w.pdfExcerpt.open(book,2,fresh.page(),fresh.viewport);
  rejectRead(Error("leitura atrasada"));
  await stale;
  await fresh.settle();
  fresh.w.browser.storage.local.get=originalGet;
  assert.match(fresh.el("excerpt-state").textContent,/Selecione um texto/);
  assert.equal(fresh.layer.querySelectorAll("span").length,1);
  assert.equal(fresh.el("save-excerpt").disabled,false);
});

test("leitor integra a camada de texto, salva o trecho e restaura ao voltar de página",async t=>{
  const waitFor=async(predicate,label)=>{
    for(let i=0;i<400;i++){
      if(predicate())return;
      await new Promise(resolve=>setTimeout(resolve,5));
    }
    throw Error("Tempo esgotado aguardando "+label);
  };
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id),storage={};
  w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx)this.__ctx={fillStyle:"",clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
    return this.__ctx;
  };
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...storage};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>Object.assign(storage,patch)
  }},runtime:{getURL:value=>value,sendMessage:async()=>({queued:true})}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.getDocument=()=>({promise:Promise.resolve({numPages:2,destroy(){},getPage:async number=>({
    getViewport:({scale=1}={})=>({scale,width:500*scale,height:700*scale,
      convertToViewportPoint:(x,y)=>[x,y]}),
    getTextContent:async()=>({items:[{str:number===1?"Ação":"Outra",transform:[1,0,0,1,10,100],width:50,height:20}]}),
    render:()=>({promise:Promise.resolve()}),cleanup(){}
  })})});
  const layer=el("pdf-text-layer");
  layer.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
  const ctx=dom.getInternalVMContext();
  for(const file of ["pdf-pages.js","pdf-tool-settings.js","pdf-ink.js","pdf-search.js","pdf-excerpt.js"])
    vm.runInContext(read(file),ctx,{filename:path.join(__dirname,"..",file)});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,line=>" ".repeat(line.length)),ctx,{filename:path.join(__dirname,"..","pdf-reader.js")});
  el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>new Uint8Array([5,6]).buffer}]}});
  await waitFor(()=>el("page").value==="1" && !el("save-excerpt").disabled,"primeira página com texto");
  const firstSpan=layer.querySelector("span");
  assert.equal(firstSpan.textContent,"Ação");
  const range={commonAncestorContainer:firstSpan.firstChild,
    getClientRects:()=>[{left:10,top:100,width:100,height:20}]};
  Object.defineProperty(w,"getSelection",{configurable:true,value:()=>({
    isCollapsed:false,rangeCount:1,getRangeAt:()=>range,toString:()=>"Ação"
  })});
  el("save-excerpt").click();
  await waitFor(()=>storage[Object.keys(storage).find(key=>key.startsWith("pdf-excerpts:"))]?.[1]?.length===1,"salvar trecho");
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,1);

  el("next").click();
  await waitFor(()=>el("page").value==="2" && layer.querySelector("span")?.textContent==="Outra","segunda página");
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  assert.match(el("excerpt-state").textContent,/Selecione um texto/);

  el("prev").click();
  await waitFor(()=>el("page").value==="1" && el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length===1,"retorno à página");
  assert.match(el("excerpt-state").textContent,/1 trecho destacado/);
  assert.equal(layer.querySelector("span").textContent,"Ação");
});

test("fechar a página limpa a camada sem listeners residuais",async t=>{
  const ctx=await openExcerpt(t);
  const {w,el,settle,layer,makeBook,page,viewport}=ctx;
  await w.pdfExcerpt.open(makeBook(),1,page(),viewport);
  assert.equal(layer.querySelectorAll("span").length,1);
  w.pdfExcerpt.close();
  assert.equal(layer.querySelectorAll("span").length,0);
  assert.equal(el("save-excerpt").disabled,true);
  assert.equal(el("excerpt-list").querySelectorAll("button[data-excerpt-id]").length,0);
  el("save-excerpt").click();
  await settle();
  assert.equal(el("excerpt-state").textContent,"Selecione um texto no PDF para destacar.");
});
