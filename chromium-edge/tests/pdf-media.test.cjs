"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=30)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const plain=value=>JSON.parse(JSON.stringify(value));

async function openMedia(t,{preload={},demo=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const shelf=new Map(Object.entries(preload));
  const storage={extensionDemoEnabled:demo};
  let failPut=false,hold=null,blobId=0;
  w.pdfShelf={
    read:async key=>shelf.get(key),
    put:async(key,value)=>{
      if(failPut)throw Error("gravação");
      if(hold)await hold;
      shelf.set(key,value);
    },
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
  const contexts=new Map(),draw=[],strokes=[];
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!contexts.has(this))contexts.set(this,{
      fillStyle:"",strokeStyle:"",lineWidth:1,
      clearRect(){},fillRect(){},drawImage(...args){draw.push(args);},strokeRect(...args){strokes.push(args);},
      save(){},restore(){},translate(){},rotate(){}
    });
    return contexts.get(this);
  };
  w.HTMLCanvasElement.prototype.toBlob=function(callback){
    callback({id:++blobId,width:this.width,height:this.height});
  };
  w.createImageBitmap=async source=>({
    width:source.width||200,height:source.height||100,close(){}
  });
  const layer=el("media-layer");
  layer.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
  layer.setPointerCapture=()=>{};
  el("sheet").width=500;
  el("sheet").height=700;
  const ctx=dom.getInternalVMContext();
  vm.runInContext(read("pdf-media.js"),ctx,{filename:path.join(__dirname,"..","pdf-media.js")});
  const book=(sequence=[{page:1}],extra={})=>({key:"pdf-page:hash",pagesReady:true,demo:false,sequence,...extra});
  const insertImage=async(width=200,height=100)=>{
    el("image-file").onchange({target:{files:[{type:"image/png",size:100,width,height}],value:""}});
    await settle();
  };
  return {
    w,el,shelf,storage,book,insertImage,settle,draw,strokes,
    setFailPut:value=>{failPut=value;},
    holdNext(value){hold=value;}
  };
}

test("insere imagens e refaz redimensionamento, arraste e remoção sem alterar a outra figura",async t=>{
  const {w,el,shelf,book,insertImage,settle}=await openMedia(t);
  assert.equal(el("media-redo").textContent,"Refazer imagem");
  assert.equal(el("media-redo").disabled,true);
  el("media-redo").onclick();
  el("media-undo").onclick();
  const doc=book();
  await w.pdfMedia.open(doc,1);
  const key="media:pdf-page:hash:1";
  assert.equal(el("add-image").disabled,false);
  assert.equal(el("edit-image").disabled,true);
  assert.equal(el("media-undo").disabled,true);
  assert.equal(el("media-redo").disabled,true);

  await insertImage(200,100);
  assert.equal(shelf.get(key).items.length,1);
  assert.equal(shelf.get(key).items[0].blob.id,1);
  assert.equal(el("media-undo").disabled,false);
  assert.equal(el("media-redo").disabled,true);
  await insertImage(160,80);
  assert.equal(shelf.get(key).items.length,2);
  assert.equal(shelf.get(key).items[1].blob.id,2);

  el("image-size").onchange({target:{value:"30"}});
  await settle();
  let items=shelf.get(key).items;
  assert.ok(Math.abs(items[1].w-0.3)<1e-9);
  assert.equal(items[0].blob.id,1);
  const firstBefore=JSON.stringify({x:items[0].x,y:items[0].y,w:items[0].w,h:items[0].h,blob:items[0].blob.id});
  el("media-undo").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items.length,2);
  assert.ok(items[1].w>0.5);
  assert.equal(JSON.stringify({x:items[0].x,y:items[0].y,w:items[0].w,h:items[0].h,blob:items[0].blob.id}),firstBefore);
  assert.equal(el("media-redo").disabled,false);
  el("media-redo").click();
  await settle();
  items=shelf.get(key).items;
  assert.ok(Math.abs(items[1].w-0.3)<1e-9);
  assert.equal(JSON.stringify({x:items[0].x,y:items[0].y,w:items[0].w,h:items[0].h,blob:items[0].blob.id}),firstBefore);
  assert.equal(el("media-redo").disabled,true);

  el("edit-image").click();
  assert.equal(el("edit-image").getAttribute("aria-pressed"),"true");
  assert.equal(el("media-edit").hidden,false);
  const layer=el("media-layer");
  const current=shelf.get(key).items[1];
  const startX=(current.x+current.w/2)*500;
  const startY=(current.y+current.h/2)*700;
  layer.onpointerdown({button:0,pointerId:5,clientX:startX,clientY:startY});
  layer.onpointermove({pointerId:5,clientX:startX+60,clientY:startY+40});
  layer.onpointerup({pointerId:5,type:"pointerup"});
  await settle();
  const moved=shelf.get(key).items[1];
  assert.ok(moved.x>current.x+0.05);
  assert.ok(moved.y>current.y+0.03);
  const movedX=(moved.x+moved.w/2)*500, movedY=(moved.y+moved.h/2)*700;
  layer.onpointerdown({button:0,pointerId:6,clientX:movedX,clientY:movedY});
  layer.onpointermove({pointerId:6,clientX:movedX+30,clientY:movedY+20});
  layer.onpointercancel({pointerId:6,type:"pointercancel"});
  await settle();
  const canceled=shelf.get(key).items[1];
  assert.ok(Math.abs(canceled.x-moved.x)<1e-9);
  assert.ok(Math.abs(canceled.y-moved.y)<1e-9);
  el("media-undo").click();
  await settle();
  items=shelf.get(key).items;
  assert.ok(Math.abs(items[1].x-current.x)<1e-9);
  assert.ok(Math.abs(items[1].y-current.y)<1e-9);
  assert.equal(el("media-redo").disabled,false);
  el("media-redo").click();
  await settle();
  items=shelf.get(key).items;
  assert.ok(Math.abs(items[1].x-moved.x)<1e-9);
  assert.ok(Math.abs(items[1].y-moved.y)<1e-9);
  assert.equal(el("media-redo").disabled,true);

  el("delete-image").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items.length,1);
  assert.equal(items[0].blob.id,1);
  assert.equal(el("media-redo").disabled,true);
  assert.equal(el("image-index").options.length,1);
  el("media-undo").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items.length,2);
  assert.equal(items[1].blob.id,2);
  assert.equal(el("image-index").options.length,2);
  assert.equal(el("media-redo").disabled,false);
  el("media-redo").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items.length,1);
  assert.equal(items[0].blob.id,1);
  assert.equal(el("image-index").options.length,1);
  assert.equal(el("media-redo").disabled,true);
  el("media-undo").click();
  await settle();
  assert.equal(shelf.get(key).items.length,2);
  assert.equal(w.pdfMedia.canLeave(),true);
  for(let i=0;i<10;i++){
    el("image-size").onchange({target:{value:String(20+i)}});
    await settle();
  }
  assert.ok(shelf.get(key).items[1].w>0.2);
});

test("preserva refazer imagem em falha e ocupado, limpa em nova edição ou reabertura e no modo demo",async t=>{
  const {w,el,shelf,storage,book,insertImage,settle,setFailPut,holdNext}=await openMedia(t);
  const doc=book([{page:1}],{key:"pdf-page:guards"});
  await w.pdfMedia.open(doc,1);
  const key="media:pdf-page:guards:1";
  await insertImage();
  el("image-size").onchange({target:{value:"30"}});
  await settle();
  el("media-undo").click();
  await settle();
  assert.ok(shelf.get(key).items[0].w>0.5);
  assert.equal(el("media-redo").disabled,false);

  setFailPut(true);
  el("media-redo").click();
  await settle();
  assert.match(el("media-state").textContent,/Falha ao salvar/);
  assert.ok(shelf.get(key).items[0].w>0.5);
  assert.equal(el("media-redo").disabled,false);
  setFailPut(false);

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  el("image-size").onchange({target:{value:"20"}});
  assert.equal(el("media-redo").disabled,true);
  el("media-redo").onclick();
  el("media-undo").onclick();
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.ok(Math.abs(shelf.get(key).items[0].w-0.2)<1e-9);
  assert.equal(el("media-redo").disabled,true);

  el("media-undo").click();
  await settle();
  assert.ok(shelf.get(key).items[0].w>0.5);
  assert.equal(el("media-redo").disabled,false);
  await w.pdfMedia.open(doc,1);
  assert.equal(el("media-redo").disabled,true);
  assert.equal(el("media-undo").disabled,true);
  assert.ok(shelf.get(key).items[0].w>0.5);

  storage.extensionDemoEnabled=true;
  const demo=book([{page:1}],{key:"pdf-page:demo",demo:true});
  await w.pdfMedia.open(demo,1);
  await insertImage();
  assert.equal(shelf.has("media:pdf-page:demo:1"),false);
  el("image-size").onchange({target:{value:"30"}});
  await settle();
  el("media-undo").click();
  await settle();
  assert.equal(el("media-redo").disabled,false);
  el("media-redo").click();
  await settle();
  assert.equal(el("media-redo").disabled,true);
  assert.match(el("media-state").textContent,/sessão/i);
  assert.equal(shelf.has("media:pdf-page:demo:1"),false);
});

test("ordena e fixa figuras, protege contra edição e preserva no histórico",async t=>{
  const {w,el,shelf,book,insertImage,settle,setFailPut,holdNext}=await openMedia(t);
  assert.equal(el("image-front").textContent,"Trazer figura para frente");
  assert.equal(el("image-back").textContent,"Enviar figura para trás");
  assert.equal(el("image-lock").textContent,"Fixar figura");
  assert.equal(el("image-lock").getAttribute("aria-pressed"),"false");
  el("image-front").onclick();
  el("image-back").onclick();
  el("image-lock").onclick();

  const doc=book([{page:1}],{key:"pdf-page:media-order"});
  await w.pdfMedia.open(doc,1);
  const key="media:pdf-page:media-order:1";
  assert.equal(el("image-lock").disabled,true);
  el("image-front").onclick();
  el("image-back").onclick();
  el("image-lock").onclick();
  el("image-size").onchange({target:{value:"30"}});
  el("delete-image").onclick();
  await insertImage(); await insertImage(); await insertImage();
  el("edit-image").click();
  assert.equal(el("media-edit").hidden,false);
  const ids=()=>Array.from(shelf.get(key).items,item=>item.blob.id);
  const state=()=>JSON.stringify(shelf.get(key).items.map(item=>({id:item.blob.id,x:item.x,y:item.y,w:item.w,h:item.h,locked:item.locked})));
  assert.deepEqual(ids(),[1,2,3]);
  assert.equal(shelf.get(key).items.every(item=>item.locked===false),true);
  assert.equal(el("image-lock").disabled,false);
  assert.equal(el("image-front").disabled,true);
  assert.equal(el("image-back").disabled,false);

  el("image-index").onchange({target:{value:"0"}});
  assert.equal(el("image-front").disabled,false);
  assert.equal(el("image-back").disabled,true);
  el("image-back").onclick();
  await settle();
  assert.deepEqual(ids(),[1,2,3]);
  el("image-front").click();
  await settle();
  assert.deepEqual(ids(),[2,3,1]);
  assert.equal(el("image-index").value,"2");
  assert.equal(el("image-front").disabled,true);
  assert.equal(el("image-back").disabled,false);

  el("image-index").onchange({target:{value:"1"}});
  assert.equal(el("image-front").disabled,false);
  assert.equal(el("image-back").disabled,false);
  el("image-back").click();
  await settle();
  assert.deepEqual(ids(),[3,2,1]);
  assert.equal(el("image-index").value,"0");
  assert.equal(el("image-back").disabled,true);

  el("image-index").onchange({target:{value:"2"}});
  el("image-lock").click();
  await settle();
  let items=shelf.get(key).items;
  assert.equal(items[2].locked,true);
  assert.equal(items[0].locked,false);
  assert.equal(el("image-lock").textContent,"Desafixar figura");
  assert.equal(el("image-lock").getAttribute("aria-pressed"),"true");
  for(const id of ["image-size","delete-image","image-front","image-back"]) {
    assert.equal(el(id).disabled,true,id);
  }
  assert.equal(el("image-lock").disabled,false);

  const lockedBefore=state();
  el("image-size").onchange({target:{value:"30"}});
  el("delete-image").onclick();
  el("image-front").onclick();
  el("image-back").onclick();
  await settle();
  const layer=el("media-layer");
  const lockedItem=shelf.get(key).items[2];
  const cx=(lockedItem.x+lockedItem.w/2)*500;
  const cy=(lockedItem.y+lockedItem.h/2)*700;
  layer.onpointerdown({button:0,pointerId:7,clientX:cx,clientY:cy});
  layer.onpointermove({pointerId:7,clientX:cx+80,clientY:cy+60});
  layer.onpointerup({pointerId:7,type:"pointerup"});
  await settle();
  assert.equal(state(),lockedBefore);
  assert.equal(w.pdfMedia.canLeave(),true);

  setFailPut(true);
  el("image-lock").click();
  await settle();
  assert.match(el("media-state").textContent,/Falha ao salvar/);
  assert.equal(shelf.get(key).items[2].locked,true);
  assert.equal(el("image-lock").textContent,"Desafixar figura");
  setFailPut(false);
  el("image-lock").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items[2].locked,false);
  assert.equal(el("image-lock").textContent,"Fixar figura");
  assert.equal(el("image-size").disabled,false);

  el("image-index").onchange({target:{value:"1"}});
  assert.equal(el("image-front").disabled,false);
  assert.equal(el("image-back").disabled,false);
  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  el("image-size").onchange({target:{value:"40"}});
  el("image-lock").onclick();
  el("image-front").onclick();
  el("image-back").onclick();
  assert.equal(w.pdfMedia.canLeave(),false);
  deferred.resolve();
  await settle();
  holdNext(null);
  items=shelf.get(key).items;
  assert.deepEqual(ids(),[3,2,1]);
  assert.equal(items.every(item=>item.locked===false),true);
  assert.ok(Math.abs(items[1].w-0.4)<1e-9);

  el("image-index").onchange({target:{value:"2"}});
  el("image-lock").click();
  await settle();
  assert.equal(shelf.get(key).items[2].locked,true);
  el("media-undo").click();
  await settle();
  assert.equal(shelf.get(key).items[2].locked,false);
  assert.equal(el("image-lock").textContent,"Fixar figura");
  el("media-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[2].locked,true);
  assert.equal(el("image-lock").textContent,"Desafixar figura");

  await w.pdfMedia.open(doc,1);
  assert.equal(shelf.get(key).items[2].locked,true);
  assert.equal(el("image-lock").textContent,"Desafixar figura");
  assert.equal(el("image-size").disabled,true);

  shelf.set("media:pdf-page:locked-defaults:1",{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.3,h:0.2,blob:{id:10,width:200,height:100},locked:"sim"},
    {x:0.2,y:0.2,w:0.3,h:0.2,blob:{id:11,width:200,height:100}}
  ]});
  await w.pdfMedia.open(book([{page:1}],{key:"pdf-page:locked-defaults"}),1);
  el("image-size").onchange({target:{value:"25"}});
  await settle();
  assert.equal(shelf.get("media:pdf-page:locked-defaults:1").items[0].locked,false);
  assert.equal(shelf.get("media:pdf-page:locked-defaults:1").items[1].locked,false);
});

test("gira figuras em 90°, normaliza rotação, protege edição e preserva histórico e demais figuras",async t=>{
  const {w,el,shelf,book,insertImage,settle,setFailPut,holdNext}=await openMedia(t);
  assert.equal(el("image-rotate").textContent,"Girar figura 90°");
  assert.equal(el("image-rotate").disabled,true);
  el("image-rotate").onclick();
  el("image-rotate").onclick();

  const doc=book([{page:1}],{key:"pdf-page:media-rotate"});
  await w.pdfMedia.open(doc,1);
  const key="media:pdf-page:media-rotate:1";
  assert.equal(el("image-rotate").disabled,true);
  el("image-rotate").onclick();
  await insertImage(200,100); await insertImage(200,100);
  el("edit-image").click();
  el("image-index").onchange({target:{value:"0"}});
  const snapshot=item=>({x:item.x,y:item.y,w:item.w,h:item.h,rotation:item.rotation,blob:item.blob.id});
  const initial=shelf.get(key).items.map(snapshot);
  assert.equal(initial[0].rotation,0);
  assert.deepEqual(initial[1],{...snapshot(shelf.get(key).items[1]),rotation:0});

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  el("image-rotate").click();
  el("image-rotate").onclick();
  deferred.resolve();
  await settle();
  holdNext(null);
  let items=shelf.get(key).items;
  assert.equal(items[0].rotation,90);
  assert.ok(Math.abs(items[0].w-initial[0].h*700/500)<1e-9);
  assert.ok(Math.abs(items[0].h-initial[0].w*500/700)<1e-9);
  assert.ok(Math.abs(items[0].x+items[0].w/2-(initial[0].x+initial[0].w/2))<0.11);
  assert.ok(Math.abs(items[0].y+items[0].h/2-(initial[0].y+initial[0].h/2))<0.11);
  assert.deepEqual(snapshot(items[1]),initial[1]);

  const afterFirst=snapshot(items[0]);
  const rotations=[90];
  for(let i=0;i<3;i++){
    el("image-rotate").click();
    await settle();
    items=shelf.get(key).items;
    rotations.push(items[0].rotation);
    assert.deepEqual(snapshot(items[1]),initial[1]);
  }
  assert.deepEqual(rotations,[90,180,270,0]);
  assert.ok(Math.abs(items[0].w-initial[0].w)<1e-9);
  assert.ok(Math.abs(items[0].h-initial[0].h)<1e-9);
  assert.ok(Math.abs(items[0].x-initial[0].x)<1e-9);
  assert.ok(Math.abs(items[0].y-initial[0].y)<1e-9);

  el("media-undo").click();
  await settle();
  items=shelf.get(key).items;
  assert.equal(items[0].rotation,270);
  assert.ok(Math.abs(items[0].w-afterFirst.w)<1e-9);
  assert.ok(Math.abs(items[0].h-afterFirst.h)<1e-9);
  el("media-redo").click();
  await settle();
  assert.equal(shelf.get(key).items[0].rotation,0);

  el("image-lock").click();
  await settle();
  assert.equal(el("image-rotate").disabled,true);
  el("image-rotate").onclick();
  await settle();
  assert.equal(shelf.get(key).items[0].rotation,0);
  el("image-lock").click();
  await settle();
  assert.equal(el("image-rotate").disabled,false);

  const beforeFailure=shelf.get(key).items.map(snapshot);
  setFailPut(true);
  el("image-rotate").click();
  await settle();
  assert.match(el("media-state").textContent,/Falha ao salvar/);
  assert.deepEqual(shelf.get(key).items.map(snapshot),beforeFailure);
  assert.equal(el("image-rotate").disabled,false);
  setFailPut(false);
  el("image-index").onchange({target:{value:"0"}});

  el("image-rotate").click();
  await settle();
  el("image-size").onchange({target:{value:"30"}});
  await settle();
  const resizedRotated=shelf.get(key).items[0];
  assert.equal(resizedRotated.rotation,90);
  assert.ok(Math.abs(resizedRotated.w-0.3)<1e-9);
  assert.ok(Math.abs(resizedRotated.h-0.3*2*500/700)<1e-9);

  shelf.set("media:pdf-page:rotate-normalize:1",{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.3,h:0.2,blob:{id:20,width:200,height:100}},
    {x:0.1,y:0.2,w:0.3,h:0.2,blob:{id:21,width:200,height:100},rotation:45,locked:true},
    {x:0.2,y:0.3,w:0.3,h:0.2,blob:{id:22,width:200,height:100},rotation:180,locked:false}
  ]});
  await w.pdfMedia.open(book([{page:1}],{key:"pdf-page:rotate-normalize"}),1);
  el("image-rotate").click();
  await settle();
  const normalized=shelf.get("media:pdf-page:rotate-normalize:1").items;
  assert.deepEqual(Array.from(normalized,item=>item.rotation),[0,0,270]);
});

test("recorta e restaura figura por arraste sem alterar as demais, com bloqueio, falha e histórico",async t=>{
  const {w,el,shelf,book,insertImage,settle,draw,strokes,setFailPut,holdNext}=await openMedia(t);
  assert.equal(el("image-crop").textContent,"Recortar figura");
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"false");
  assert.equal(el("image-crop").disabled,true);
  assert.equal(el("image-crop-reset").textContent,"Restaurar recorte");
  assert.equal(el("image-crop-reset").disabled,true);
  el("image-crop").onclick();
  el("image-crop-reset").onclick();

  const doc=book([{page:1}],{key:"pdf-page:media-crop"});
  await w.pdfMedia.open(doc,1);
  const key="media:pdf-page:media-crop:1";
  el("image-crop").onclick();
  el("image-crop-reset").onclick();
  await insertImage(200,100); await insertImage(200,100);
  el("edit-image").click();
  el("image-index").onchange({target:{value:"0"}});
  const snapshot=item=>({x:item.x,y:item.y,w:item.w,h:item.h,rotation:item.rotation,locked:item.locked,crop:plain(item.crop)});
  const initial=shelf.get(key).items.map(snapshot);
  assert.deepEqual(initial[0].crop,{x:0,y:0,w:1,h:1});
  assert.equal(el("image-crop").disabled,false);
  assert.equal(el("image-crop-reset").disabled,true);
  const layer=el("media-layer");
  layer.onpointerdown({button:0,pointerId:1,clientX:1,clientY:1});
  assert.equal(el("image-index").value,"0");

  el("image-crop").click();
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  assert.equal(el("image-crop").textContent,"Cancelar recorte");
  assert.match(el("media-state").textContent,/Arraste sobre a figura/);
  el("image-crop").click();
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"false");
  assert.equal(el("image-crop").textContent,"Recortar figura");

  el("image-crop").click();
  const base=shelf.get(key).items[0];
  const point=(u,v)=>({clientX:(base.x+u*base.w)*500,clientY:(base.y+v*base.h)*700});
  const p0=point(0.25,0.25), p1=point(0.75,0.75);
  layer.onpointerdown({button:0,pointerId:9,...p0});
  layer.onpointermove({pointerId:9,...p1});
  assert.ok(strokes.some(rect=>Math.abs(rect[0]-p0.clientX)<1e-6&&Math.abs(rect[1]-p0.clientY)<1e-6&&
    Math.abs(rect[2]-(p1.clientX-p0.clientX))<1e-6&&Math.abs(rect[3]-(p1.clientY-p0.clientY))<1e-6),
  "arraste deve mostrar o retângulo de recorte");
  layer.onpointermove({pointerId:10,...point(0.9,0.9)});
  layer.onpointerup({pointerId:10,type:"pointerup"});
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  layer.onpointerdown({button:0,pointerId:9,...p0});
  layer.onpointermove({pointerId:9,...p1});
  layer.onpointerup({pointerId:9,type:"pointerup"});
  await settle();
  let items=shelf.get(key).items;
  const crop=items[0].crop;
  assert.ok(Math.abs(crop.x-0.25)<1e-9&&Math.abs(crop.y-0.25)<1e-9);
  assert.ok(Math.abs(crop.w-0.5)<1e-9&&Math.abs(crop.h-0.5)<1e-9);
  assert.ok(Math.abs(items[0].x-(initial[0].x+0.25*initial[0].w))<1e-9);
  assert.ok(Math.abs(items[0].y-(initial[0].y+0.25*initial[0].h))<1e-9);
  assert.ok(Math.abs(items[0].w-initial[0].w*0.5)<1e-9);
  assert.ok(Math.abs(items[0].h-initial[0].h*0.5)<1e-9);
  assert.deepEqual(snapshot(items[1]),initial[1]);
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"false");
  assert.equal(el("image-crop").textContent,"Recortar figura");
  assert.equal(el("image-crop-reset").disabled,false);
  const croppedDraw=draw.filter(args=>args.length===9).at(-1);
  assert.ok(croppedDraw,"figura recortada deve usar a origem recortada no drawImage");
  assert.ok(Math.abs(croppedDraw[1]-0.25*200)<1e-9&&Math.abs(croppedDraw[2]-0.25*100)<1e-9);
  assert.ok(Math.abs(croppedDraw[3]-0.5*200)<1e-9&&Math.abs(croppedDraw[4]-0.5*100)<1e-9);

  el("media-undo").click();
  await settle();
  items=shelf.get(key).items;
  assert.deepEqual(snapshot(items[0]),initial[0]);
  assert.deepEqual(snapshot(items[1]),initial[1]);
  assert.equal(el("image-crop-reset").disabled,true);
  el("media-redo").click();
  await settle();
  el("image-index").onchange({target:{value:"0"}});
  assert.equal(el("image-crop-reset").disabled,false);
  const cropped=shelf.get(key).items.map(snapshot);
  const current=shelf.get(key).items[0];
  const pointCurrent=(u,v)=>({clientX:(current.x+u*current.w)*500,clientY:(current.y+v*current.h)*700});

  el("image-crop").click();
  layer.onpointerdown({button:0,pointerId:11,...pointCurrent(0.2,0.2)});
  layer.onpointermove({pointerId:11,...pointCurrent(0.21,0.21)});
  layer.onpointerup({pointerId:11,type:"pointerup"});
  await settle();
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  layer.onpointerdown({button:0,pointerId:12,...pointCurrent(0.2,0.2)});
  layer.onpointermove({pointerId:12,...pointCurrent(0.8,0.21)});
  layer.onpointerup({pointerId:12,type:"pointerup"});
  await settle();
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  layer.onpointerdown({button:0,pointerId:13,...pointCurrent(0.2,0.2)});
  layer.onpointermove({pointerId:13,...pointCurrent(0.8,0.8)});
  layer.onpointerup({pointerId:13,type:"pointercancel"});
  await settle();
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  layer.onpointerdown({button:0,pointerId:14,clientX:1,clientY:1});
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"true");
  assert.deepEqual(shelf.get(key).items.map(snapshot),cropped);
  el("image-index").onchange({target:{value:"1"}});
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"false");
  el("image-index").onchange({target:{value:"0"}});

  el("image-crop-reset").click();
  await settle();
  items=shelf.get(key).items;
  assert.deepEqual(plain(items[0].crop),{x:0,y:0,w:1,h:1});
  for(const name of ["x","y","w","h"]) assert.ok(Math.abs(items[0][name]-initial[0][name])<1e-9,name);
  assert.deepEqual(snapshot(items[1]),initial[1]);
  el("media-undo").click();
  await settle();
  el("image-index").onchange({target:{value:"0"}});
  assert.deepEqual(shelf.get(key).items.map(snapshot),cropped);

  el("image-crop").click();
  el("image-lock").click();
  await settle();
  assert.equal(el("image-lock").getAttribute("aria-pressed"),"true");
  assert.equal(el("image-crop").disabled,true);
  assert.equal(el("image-crop").getAttribute("aria-pressed"),"false");
  assert.equal(el("image-crop-reset").disabled,true);
  const lockedState=shelf.get(key).items.map(snapshot);
  el("image-crop").onclick();
  el("image-crop-reset").onclick();
  await settle();
  assert.deepEqual(shelf.get(key).items.map(snapshot),lockedState);
  el("image-lock").click();
  await settle();
  assert.deepEqual(shelf.get(key).items.map(snapshot),cropped);
  assert.equal(el("image-crop").disabled,false);
  assert.equal(el("image-crop-reset").disabled,false);

  setFailPut(true);
  el("image-crop-reset").click();
  await settle();
  assert.match(el("media-state").textContent,/Falha ao salvar/);
  assert.deepEqual(shelf.get(key).items.map(snapshot),cropped);
  el("image-index").onchange({target:{value:"0"}});
  assert.equal(el("image-crop-reset").disabled,false);
  setFailPut(false);

  const deferred={};
  const pending=new Promise(resolve=>{deferred.resolve=resolve;});
  holdNext(pending);
  el("image-size").onchange({target:{value:"30"}});
  el("image-crop").onclick();
  el("image-crop-reset").onclick();
  assert.equal(w.pdfMedia.canLeave(),false);
  deferred.resolve();
  await settle();
  holdNext(null);
  assert.deepEqual(plain(shelf.get(key).items[0].crop),cropped[0].crop);
  assert.ok(Math.abs(shelf.get(key).items[0].w-0.3)<1e-9);
});

test("normaliza recortes antigos ou inválidos e desenha o recorte persistido",async t=>{
  const {w,el,shelf,book,settle,draw}=await openMedia(t);
  shelf.set("media:pdf-page:crop-open:1",{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.4,h:0.4,crop:{x:0.2,y:0.1,w:0.4,h:0.6},rotation:0,blob:{id:31,width:100,height:200}},
    {x:0.2,y:0.2,w:0.3,h:0.2,crop:{x:0.8,y:0,w:0.5,h:1},blob:{id:32,width:200,height:100}},
    {x:0.3,y:0.3,w:0.3,h:0.2,blob:{id:33,width:200,height:100}},
    {x:0.4,y:0.4,w:0.3,h:0.2,crop:"x",blob:{id:34,width:200,height:100}}
  ]});
  await w.pdfMedia.open(book([{page:1}],{key:"pdf-page:crop-open"}),1);
  const croppedDraws=draw.filter(args=>args.length===9);
  assert.equal(croppedDraws.length,1,"somente recorte válido deve usar a origem recortada");
  assert.ok(Math.abs(croppedDraws[0][1]-20)<1e-9&&Math.abs(croppedDraws[0][2]-20)<1e-9);
  assert.ok(Math.abs(croppedDraws[0][3]-40)<1e-9&&Math.abs(croppedDraws[0][4]-120)<1e-9);
  assert.equal(draw.filter(args=>args.length===5).length,3);
  el("image-index").onchange({target:{value:"0"}});
  assert.equal(el("image-crop-reset").disabled,false);
  el("image-index").onchange({target:{value:"3"}});
  el("image-size").onchange({target:{value:"25"}});
  await settle();
  const saved=shelf.get("media:pdf-page:crop-open:1").items;
  assert.deepEqual(plain(saved[0].crop),{x:0.2,y:0.1,w:0.4,h:0.6});
  for(const item of saved.slice(1)) assert.deepEqual(plain(item.crop),{x:0,y:0,w:1,h:1});
});

test("recorta e restaura figuras giradas em 0, 90, 180 e 270 graus",async t=>{
  const {w,el,shelf,book,settle,draw}=await openMedia(t);
  const cases={0:{x:0.2,y:0.1,w:0.4,h:0.6},90:{x:0.1,y:0.4,w:0.6,h:0.4},180:{x:0.4,y:0.3,w:0.4,h:0.6},270:{x:0.3,y:0.2,w:0.6,h:0.4}};
  for(const rotation of [0,90,180,270]){
    const key="media:pdf-page:crop-rot-"+rotation+":1";
    const original={x:0.1,y:0.1,w:0.5,h:0.3,rotation,blob:{id:50+rotation,width:200,height:100}};
    shelf.set(key,{paper:"plain",items:[original]});
    await w.pdfMedia.open(book([{page:1}],{key:"pdf-page:crop-rot-"+rotation}),1);
    el("edit-image").click();
    const item=shelf.get(key).items[0];
    const point=(u,v)=>({clientX:(item.x+u*item.w)*500,clientY:(item.y+v*item.h)*700});
    el("image-crop").click();
    const layer=el("media-layer");
    layer.onpointerdown({button:0,pointerId:20,...point(0.2,0.1)});
    layer.onpointermove({pointerId:20,...point(0.6,0.7)});
    layer.onpointerup({pointerId:20,type:"pointerup"});
    await settle();
    const cropped=shelf.get(key).items[0];
    for(const name of ["x","y","w","h"]) assert.ok(Math.abs(cropped.crop[name]-cases[rotation][name])<1e-9,rotation+" "+name+" "+JSON.stringify(plain(cropped.crop))+" "+JSON.stringify(plain(item)));
    assert.ok(Math.abs(cropped.x-(original.x+0.2*original.w))<1e-9);
    assert.ok(Math.abs(cropped.y-(original.y+0.1*original.h))<1e-9);
    assert.ok(Math.abs(cropped.w-original.w*0.4)<1e-9);
    assert.ok(Math.abs(cropped.h-original.h*0.6)<1e-9);
    assert.equal(cropped.rotation,rotation);
    const cropDraws=draw.filter(args=>args.length===9);
    const last=cropDraws[cropDraws.length-1];
    assert.ok(Math.abs(last[1]/200-cases[rotation].x)<1e-9,"sx "+rotation);
    assert.ok(Math.abs(last[2]/100-cases[rotation].y)<1e-9,"sy "+rotation);
    assert.ok(Math.abs(last[3]/200-cases[rotation].w)<1e-9,"sw "+rotation);
    assert.ok(Math.abs(last[4]/100-cases[rotation].h)<1e-9,"sh "+rotation);
    el("image-crop-reset").click();
    await settle();
    const restored=shelf.get(key).items[0];
    for(const name of ["x","y","w","h"]) assert.ok(Math.abs(restored[name]-original[name])<1e-9,rotation+" reset "+name);
    assert.deepEqual(plain(restored.crop),{x:0,y:0,w:1,h:1});
    assert.equal(restored.rotation,rotation);
  }
});

test("compõe recortes sucessivos, redimensiona pela proporção recortada e restaura dentro da página",async t=>{
  const {w,el,shelf,book,settle}=await openMedia(t);
  const key="media:pdf-page:crop-stack:1";
  shelf.set(key,{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.8,h:0.5,locked:false,rotation:0,blob:{id:71,width:200,height:100}}
  ]});
  await w.pdfMedia.open(book([{page:1}],{key:"pdf-page:crop-stack"}),1);
  el("edit-image").click();
  const layer=el("media-layer");
  const drag=(id,u0,v0,u1,v1)=>{
    const item=shelf.get(key).items[0];
    const coord=(u,v)=>({clientX:(item.x+u*item.w)*500,clientY:(item.y+v*item.h)*700});
    layer.onpointerdown({button:0,pointerId:id,...coord(u0,v0)});
    layer.onpointermove({pointerId:id,...coord(u1,v1)});
    layer.onpointerup({pointerId:id,type:"pointerup"});
  };

  el("image-crop").click();
  drag(31,0.25,0,0.75,1);
  await settle();
  let item=shelf.get(key).items[0];
  for(const [name,value] of Object.entries({x:0.25,y:0,w:0.5,h:1})) assert.ok(Math.abs(item.crop[name]-value)<1e-9,name);
  for(const [name,value] of Object.entries({x:0.3,y:0.1,w:0.4,h:0.5})) assert.ok(Math.abs(item[name]-value)<1e-9,"geom "+name);

  el("image-size").onchange({target:{value:"50"}});
  await settle();
  item=shelf.get(key).items[0];
  assert.ok(Math.abs(item.w-0.5)<1e-9);
  assert.ok(Math.abs(item.h-0.5*(500/700))<1e-9,"proporção deve usar a bitmap recortada");
  el("image-crop-reset").click();
  await settle();
  item=shelf.get(key).items[0];
  assert.deepEqual(plain(item.crop),{x:0,y:0,w:1,h:1});
  assert.ok(Math.abs(item.w-1)<1e-9&&Math.abs(item.h-0.5*(500/700))<1e-9);
  assert.ok(item.x>=-1e-9&&item.x+item.w<=1+1e-9,"recorte restaurado deve caber na página");
  assert.ok(item.y>=-1e-9&&item.y+item.h<=1+1e-9);

  el("image-crop").click();
  drag(32,0.2,0.2,0.8,0.8);
  await settle();
  el("image-crop").click();
  drag(33,0.25,0.25,0.75,0.75);
  await settle();
  item=shelf.get(key).items[0];
  for(const [name,value] of Object.entries({x:0.35,y:0.35,w:0.3,h:0.3})) assert.ok(Math.abs(item.crop[name]-value)<1e-9,"aninhado "+name);
  el("image-crop-reset").click();
  await settle();
  item=shelf.get(key).items[0];
  assert.deepEqual(plain(item.crop),{x:0,y:0,w:1,h:1});
  assert.ok(item.x>=-1e-9&&item.x+item.w<=1+1e-9&&item.y>=-1e-9&&item.y+item.h<=1+1e-9);
});
