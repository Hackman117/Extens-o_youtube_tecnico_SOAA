"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=30)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const BOOK_KEY="pdf-page:hash";

async function openThumbnails(t,{intersectionObserver=undefined}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const calls={shelf:[],bitmaps:[],closed:[],text:[],ink:[],drawImage:[],io:[],observed:[],unobserved:[],disconnected:0,rendered:[],cleaned:[]};
  const shelf=new Map();
  const storage={};
  let failShelf=false,failStorage=false,bitmapFailure=false;
  const created=[];
  const originalCreate=w.document.createElement.bind(w.document);
  w.document.createElement=function(tag,...args){
    const node=originalCreate(tag,...args);
    if(String(tag).toLowerCase()==="canvas")created.push(node);
    return node;
  };
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx){
      const canvas=this,ops=[];
      const ctx={
        ops,fillStyle:"",strokeStyle:"",lineWidth:1,globalAlpha:1,font:"",lineCap:"",lineJoin:"",
        clearRect(...args){ops.push(["clearRect",...args]);},
        fillRect(...args){ops.push(["fillRect",ctx.fillStyle,...args]);},
        drawImage(...args){calls.drawImage.push({canvas,args});ops.push(["drawImage",...args]);},
        fillText(...args){ops.push(["fillText",ctx.fillStyle,ctx.font,...args]);},
        save(){ops.push(["save"]);},restore(){ops.push(["restore"]);},
        translate(...args){ops.push(["translate",...args]);},rotate(...args){ops.push(["rotate",...args]);},
        beginPath(){},moveTo(){},lineTo(){},stroke(){}
      };
      this.__ctx=ctx;
      this.__ops=ops;
    }
    return this.__ctx;
  };
  w.pdfShelf={read:async key=>{
    calls.shelf.push(key);
    if(failShelf)throw Error("IndexedDB indisponível");
    return shelf.get(key);
  }};
  w.browser={storage:{local:{get:async key=>{
    if(failStorage)throw Error("armazenamento indisponível");
    return key in storage?{[key]:storage[key]}:{};
  }}}};
  w.createImageBitmap=async blob=>{
    calls.bitmaps.push(blob);
    if(bitmapFailure||blob?.bad)throw Error("imagem inválida");
    return {blob,width:blob?.width,height:blob?.height,close(){calls.closed.push(blob);}};
  };
  w.pdfText={paintItems:(ctx,width,height,items)=>calls.text.push({ctx,width,height,items})};
  w.SoaaPdfInk={drawPdfInk:(canvas,strokes)=>{
    calls.ink.push({canvas,strokes});
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#d23b52";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    return true;
  }};
  if(intersectionObserver)w.IntersectionObserver=intersectionObserver;
  else w.IntersectionObserver=undefined;
  for(const file of ["pdf-thumbnails.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  const makeList=pages=>{
    const list=el("page-list");
    list.replaceChildren();
    for(const n of pages){
      const button=w.document.createElement("button");
      button.dataset.page=String(n);
      const number=w.document.createElement("b");
      number.textContent=String(n);
      button.append(number);
      list.append(button);
    }
    return list;
  };
  const docFor=sizes=>({
    async getPage(number){
      const size=sizes[number];
      if(!size)throw Error("página ausente");
      return size;
    }
  });
  return {
    w,el,calls,shelf,storage,created,makeList,docFor,settle,
    setFailShelf:value=>{failShelf=value;},
    setFailStorage:value=>{failStorage=value;},
    setBitmapFailure:value=>{bitmapFailure=value;}
  };
}

test("renderiza miniaturas das páginas físicas e folhas extras na ordem do caderno",async t=>{
  const {w,calls,shelf,storage,created,makeList,docFor,settle}=await openThumbnails(t);
  const sequence=[
    {kind:"answer",id:"inicio",afterPage:0,title:"Abertura"},
    {kind:"pdf",page:1},
    {kind:"answer",id:"linhas",afterPage:1,title:"Resolução"},
    {kind:"pdf",page:2}
  ];
  shelf.set("media:"+BOOK_KEY+":inicio",{paper:"grid",items:[
    {x:0.1,y:0.2,w:0.3,h:0.4,blob:{name:"ok"}},
    {x:0.4,y:0.1,w:0.2,h:0.3,rotation:90,blob:{name:"girada"}},
    {x:0.7,y:0.1,w:0.2,h:0.2,rotation:180,blob:{name:"invertida"}},
    {x:0.5,y:0.1,w:0.2,h:0.2,blob:{name:"ruim",bad:true}}
  ]});
  shelf.set("text:"+BOOK_KEY+":inicio",{items:[{id:"t1",text:"Título",x:0.1,y:0.1,w:0.5,size:0.04,color:"#112233"}]});
  shelf.set("media:"+BOOK_KEY+":linhas",{paper:"lines",items:[]});
  storage["pdf-answer-ink:"+BOOK_KEY+":inicio"]=[{mode:"pen",color:"#d23b52",width:0.006,points:[[10,10],[200,200]]}];
  storage["pdf-answer-ink:"+BOOK_KEY+":linhas"]=[];
  const book={key:BOOK_KEY,sequence,doc:docFor({
    1:{getViewport:({scale})=>({width:500*scale,height:700*scale}),
      render:({viewport,canvasContext})=>{calls.rendered.push({page:1,viewport,canvasContext});return {promise:Promise.resolve()};},
      cleanup:()=>calls.cleaned.push(1)},
    2:{getViewport:({scale})=>({width:1200*scale,height:300*scale}),
      render:({viewport})=>{calls.rendered.push({page:2,viewport});return {promise:Promise.resolve()};},
      cleanup:()=>calls.cleaned.push(2)}
  })};
  const list=makeList([1,2,3,4]);
  w.pdfThumbnails.sync(book,list);
  const buttons=[...list.querySelectorAll("[data-page]")];
  const thumbs=buttons.map(button=>button.querySelector(".page-thumb"));
  assert.ok(thumbs.every(Boolean),"cada linha deve receber uma miniatura");
  assert.ok(thumbs.every(canvas=>canvas.getAttribute("aria-hidden")==="true"));
  assert.ok(thumbs.every(canvas=>canvas.dataset.thumbState==="pending"));
  assert.equal(buttons[0].firstElementChild,thumbs[0],"miniatura deve ficar antes do número");
  assert.equal(thumbs[0].width,51);
  assert.equal(thumbs[0].height,72);
  await settle();
  assert.ok(thumbs.every(canvas=>canvas.dataset.thumbState==="ready"));

  const [start,physical1,lines,physical2]=thumbs;
  const fills=(canvas,style)=>canvas.__ops.filter(op=>op[0]==="fillRect"&&op[1]===style);
  assert.ok(fills(start,"#fff").some(op=>op[2]===0&&op[3]===0&&op[4]===51&&op[5]===72));
  const grid=fills(start,"#cad8eb");
  assert.ok(grid.some(op=>op[4]===1),"quadriculado deve desenhar linhas verticais");
  assert.equal(calls.text.length,1);
  assert.deepEqual(calls.text[0].items,shelf.get("text:"+BOOK_KEY+":inicio").items);
  assert.equal(calls.text[0].width,51);
  assert.equal(calls.text[0].ctx,start.__ctx);
  assert.equal(calls.ink.length,1);
  assert.deepEqual(calls.ink[0].strokes,storage["pdf-answer-ink:"+BOOK_KEY+":inicio"]);
  assert.ok(calls.drawImage.some(entry=>entry.canvas===start&&entry.args[0]?.blob?.name==="ok"));
  assert.ok(calls.drawImage.some(entry=>entry.canvas===start&&entry.args[0]?.blob?.name==="girada"&&entry.args.length===5&&entry.args[1]<0));
  const rotationStart=start.__ops.findIndex(op=>op[0]==="rotate");
  assert.ok(rotationStart>0&&start.__ops[rotationStart][1]===Math.PI/2);
  assert.ok(start.__ops.some(op=>op[0]==="rotate"&&op[1]===Math.PI));
  assert.ok(start.__ops.slice(0,rotationStart).some(op=>op[0]==="save"));
  assert.ok(!calls.drawImage.some(entry=>entry.args[0]?.blob?.name==="ruim"),"imagem inválida deve ser ignorada");
  assert.equal(calls.bitmaps.length,4,"deve tentar as quatro imagens");
  assert.ok(start.__ops.some(op=>op[0]==="drawImage"&&op[1]===calls.ink[0].canvas),
    "tinta da folha extra deve ser composta na miniatura");
  assert.deepEqual(calls.closed.map(blob=>blob.name),["ok","girada","invertida"]);
  assert.ok(calls.bitmaps.some(blob=>blob?.name==="ruim"));
  assert.ok(calls.shelf.includes("media:"+BOOK_KEY+":inicio"));
  assert.ok(calls.shelf.includes("text:"+BOOK_KEY+":linhas"),"folha sem mídia ainda consulta texto");
  assert.equal(fills(lines,"#cad8eb").every(op=>op[4]===51&&op[5]===1),true,"pautado não deve ter linhas verticais");
  assert.equal(calls.text.length,1,"sem texto salvo não pinta texto");
  assert.equal(calls.ink.length,1,"tinta vazia não compõe camada");

  assert.equal(calls.rendered.length,2);
  assert.equal(calls.rendered[0].page,1);
  assert.equal(calls.rendered[0].viewport.width,500*(72/700));
  assert.equal(calls.rendered[0].viewport.height,72);
  assert.equal(calls.rendered[1].page,2);
  assert.equal(calls.rendered[1].viewport.width,120,"página larga deve limitar à largura máxima");
  assert.equal(calls.rendered[1].viewport.height,30);
  assert.equal(physical1.width,51);
  assert.equal(physical1.height,72);
  assert.equal(physical2.width,120);
  assert.equal(physical2.height,30);
  assert.deepEqual(calls.cleaned,[1,2]);
  assert.equal(w.pdfThumbnails.sync(book,list),undefined);
  assert.equal(buttons[0].querySelectorAll(".page-thumb").length,1,"sincronizar de novo não deve duplicar miniaturas");
});

test("desenha o recorte persistido das figuras, inclusive giradas, e ignora recortes inválidos",async t=>{
  const {w,calls,shelf,makeList,docFor,settle}=await openThumbnails(t);
  shelf.set("media:"+BOOK_KEY+":corte",{paper:"plain",items:[
    {x:0,y:0,w:0.5,h:0.5,crop:{x:0.25,y:0.5,w:0.5,h:0.25},blob:{name:"recortada",width:200,height:100}},
    {x:0.5,y:0.1,w:0.2,h:0.3,rotation:90,crop:{x:0.1,y:0.2,w:0.4,h:0.5},blob:{name:"girada",width:100,height:200}},
    {x:0.2,y:0.4,w:0.2,h:0.2,crop:{x:0.8,y:0,w:0.5,h:1},blob:{name:"invalida"}},
    {x:0.3,y:0.4,w:0.2,h:0.2,blob:{name:"antiga"}}
  ]});
  const book={key:BOOK_KEY,sequence:[{kind:"answer",id:"corte",afterPage:0}],doc:docFor({})};
  const list=makeList([1]);
  w.pdfThumbnails.sync(book,list);
  await settle();
  const thumb=list.querySelector(".page-thumb");
  const entries=calls.drawImage.filter(entry=>entry.canvas===thumb);
  const byName=name=>entries.find(entry=>entry.args[0]?.blob?.name===name);

  const cropped=byName("recortada");
  assert.equal(cropped.args.length,9);
  assert.ok(Math.abs(cropped.args[1]-50)<1e-9&&Math.abs(cropped.args[2]-50)<1e-9);
  assert.ok(Math.abs(cropped.args[3]-100)<1e-9&&Math.abs(cropped.args[4]-25)<1e-9);
  assert.ok(Math.abs(cropped.args[5]-0)<1e-9&&Math.abs(cropped.args[6]-0)<1e-9);
  assert.ok(Math.abs(cropped.args[7]-25.5)<1e-9&&Math.abs(cropped.args[8]-36)<1e-9);

  const rotated=byName("girada");
  assert.equal(rotated.args.length,9);
  assert.ok(Math.abs(rotated.args[1]-10)<1e-9&&Math.abs(rotated.args[2]-40)<1e-9);
  assert.ok(Math.abs(rotated.args[3]-40)<1e-9&&Math.abs(rotated.args[4]-100)<1e-9);
  assert.ok(Math.abs(rotated.args[5]+10.8)<1e-9&&Math.abs(rotated.args[6]+5.1)<1e-9);
  assert.ok(Math.abs(rotated.args[7]-21.6)<1e-9&&Math.abs(rotated.args[8]-10.2)<1e-9);

  assert.equal(byName("invalida").args.length,5);
  assert.equal(byName("antiga").args.length,5);
});

test("marca erro em página ausente ou falha de renderização e limpa a página obtida",async t=>{
  const {w,calls,makeList,docFor,settle}=await openThumbnails(t);
  const sequence=[{kind:"pdf",page:1},{kind:"pdf",page:2},{kind:"pdf",page:3}];
  const book={key:BOOK_KEY,sequence,doc:docFor({
    1:null,
    2:{getViewport:({scale})=>({width:500*scale,height:700*scale}),
      render:()=>({promise:Promise.reject(Error("render falhou"))}),
      cleanup:()=>calls.cleaned.push(2)},
    3:{getViewport:({scale})=>({width:500*scale,height:700*scale}),
      render:()=>({promise:Promise.resolve()}),
      cleanup:()=>calls.cleaned.push(3)}
  })};
  const list=makeList([1,2,3]);
  w.pdfThumbnails.sync(book,list);
  await settle();
  const buttons=[...list.querySelectorAll("[data-page]")];
  assert.deepEqual(buttons.map(button=>button.querySelector(".page-thumb").dataset.thumbState),["error","error","ready"]);
  assert.deepEqual(calls.cleaned,[2,3]);
});

test("tolera ausência de mídia, texto, tinta ou armazenamento indisponível",async t=>{
  const {w,calls,shelf,storage,makeList,docFor,settle,setFailShelf,setFailStorage}=await openThumbnails(t);
  const sequence=[{kind:"answer",id:"vazia",afterPage:0}];
  const book={key:BOOK_KEY,sequence,doc:docFor({})};
  const list=makeList([1]);
  const thumb=()=>list.querySelector(".page-thumb");
  w.pdfThumbnails.sync(book,list);
  await settle();
  assert.equal(thumb().dataset.thumbState,"ready");
  assert.ok(calls.shelf.includes("media:"+BOOK_KEY+":vazia"));
  assert.ok(calls.shelf.includes("text:"+BOOK_KEY+":vazia"));
  assert.equal(calls.text.length,0);
  assert.equal(calls.ink.length,0);

  shelf.set("media:"+BOOK_KEY+":vazia",{paper:"plain",items:[]});
  storage["pdf-answer-ink:"+BOOK_KEY+":vazia"]="inválida";
  w.pdfThumbnails.sync(book,list);
  await settle();
  assert.equal(thumb().dataset.thumbState,"ready");
  assert.equal(calls.ink.length,0,"tinta inválida não deve ser desenhada");

  setFailShelf(true);
  setFailStorage(true);
  w.pdfThumbnails.sync(book,list);
  await settle();
  assert.equal(thumb().dataset.thumbState,"ready");
  assert.equal(thumb().__ops.filter(op=>op[0]==="fillRect"&&op[1]==="#cad8eb").length,0);
  assert.equal(calls.ink.length,0);
});

test("observa apenas linhas visíveis quando há IntersectionObserver",async t=>{
  const instances=[];
  class MockObserver{
    constructor(callback,options){
      this.callback=callback;
      this.options=options;
      this.observed=[];
      this.unobserved=[];
      this.disconnected=0;
      instances.push(this);
    }
    observe(target){this.observed.push(target);}
    unobserve(target){this.unobserved.push(target);}
    disconnect(){this.disconnected++;}
  }
  const {w,calls,makeList,docFor,settle}=await openThumbnails(t,{intersectionObserver:MockObserver});
  const sequence=[{kind:"answer",id:"a",afterPage:0},{kind:"pdf",page:1},{kind:"answer",id:"b",afterPage:1}];
  const book={key:BOOK_KEY,sequence,doc:docFor({
    1:{getViewport:({scale})=>({width:500*scale,height:700*scale}),
      render:()=>({promise:Promise.resolve()}),
      cleanup:()=>calls.cleaned.push(1)}
  })};
  const list=makeList([1,2,3]);
  w.pdfThumbnails.sync(book,list);
  const first=instances[0];
  assert.equal(instances.length,1);
  assert.equal(first.options.root,list);
  assert.equal(first.options.rootMargin,"120px");
  assert.equal(first.observed.length,3);
  const buttons=[...list.querySelectorAll("[data-page]")];
  first.callback([
    {isIntersecting:false,target:buttons[0]},
    {isIntersecting:true,target:buttons[1]},
    {isIntersecting:true,target:w.document.createElement("div")}
  ]);
  await settle();
  assert.deepEqual(buttons.map(button=>button.querySelector(".page-thumb").dataset.thumbState),["pending","ready","pending"]);
  assert.deepEqual(first.unobserved,[buttons[1]]);

  w.pdfThumbnails.sync(book,list);
  assert.equal(first.disconnected,1,"a observação anterior deve ser desligada");
  assert.equal(instances.length,2);
  assert.equal(buttons[0].querySelectorAll(".page-thumb").length,1);
  assert.equal(buttons[0].querySelector(".page-thumb").dataset.thumbState,"pending");
});

test("ignora PDF, lista ou linhas inválidas sem criar observador",async t=>{
  const instances=[];
  class MockObserver{
    constructor(callback){this.callback=callback;instances.push(this);}
    observe(){}unobserve(){}disconnect(){}
  }
  const {w,makeList}=await openThumbnails(t,{intersectionObserver:MockObserver});
  const book={key:BOOK_KEY,sequence:[{kind:"answer",id:"a",afterPage:0}]};
  const list=makeList([1]);
  w.pdfThumbnails.sync(null,list);
  w.pdfThumbnails.sync(book,null);
  w.pdfThumbnails.sync(book,makeList([]));
  w.pdfThumbnails.sync(book,makeList([7]));
  assert.equal(instances.length,0);
  assert.equal(list.querySelectorAll(".page-thumb").length,0);
});

test("caderno conecta as miniaturas do livro atual à lista renderizada",async t=>{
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
  w.pdfShelf={read:async()=>undefined};
  w.pdfText={open:async()=>{},paintItems(){}};
  w.SoaaPdfInk={drawPdfInk:()=>true};
  w.IntersectionObserver=undefined;
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx)this.__ctx={fillRect(){},clearRect(){},drawImage(){},fillText(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
    return this.__ctx;
  };
  w.pdfNotebook=undefined;
  for(const file of ["pdf-pages.js","pdf-thumbnails.js","pdf-notebook.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  const original=w.pdfThumbnails;
  // pdf-notebook usa o objeto global no momento de renderizar.
  const book={key:BOOK_KEY,sequence:[{kind:"answer",id:"a",afterPage:0},{kind:"pdf",page:1}],doc:{
    getPage:async()=>({getViewport:({scale})=>({width:500*scale,height:700*scale}),render:()=>({promise:Promise.resolve()}),cleanup(){}})
  }};
  w.pdfThumbnails={};
  await w.pdfNotebook.open(book,1,()=>{});
  assert.equal(el("page-list").querySelectorAll(".page-thumb").length,0,"sem sync disponível o caderno continua abrindo");
  const calls=[];
  w.pdfThumbnails={sync:(current,list)=>calls.push({current,list})};
  w.pdfNotebook.refresh(book);
  assert.equal(calls.length,1);
  assert.equal(calls[0].current,book);
  assert.equal(calls[0].list,el("page-list"));
  // Com o módulo real, abrir o caderno cria as miniaturas das linhas.
  w.pdfThumbnails=original;
  await w.pdfNotebook.open(book,2,()=>{});
  for(let i=0;i<20;i++)await new Promise(resolve=>setImmediate(resolve));
  const buttons=[...el("page-list").querySelectorAll("[data-page]")];
  assert.equal(buttons.length,2);
  assert.ok(buttons.every(button=>button.querySelector(".page-thumb")?.dataset.thumbState==="ready"));
});
