"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const nodeCrypto=require("node:crypto");

const settle=async(count=30)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const waitFor=async(predicate,label="condição")=>{
  for(let i=0;i<800;i++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  throw Error("Tempo esgotado aguardando "+label);
};
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
const HASH=nodeCrypto.createHash("sha256").update(Buffer.from([5,6])).digest("hex");
const BOOK_KEY="pdf-page:"+HASH;
const ROTATION_KEY="pdf-rotations:"+HASH;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`esperado ${expected}, recebido ${actual}`);

function clientForCanonical(x,y,rotation,box){
  const w=rotation%180?box.height:box.width;
  const h=rotation%180?box.width:box.height;
  const cx=box.left+box.width/2,cy=box.top+box.height/2;
  const lx=(x-.5)*w,ly=(y-.5)*h;
  let dx=lx,dy=ly;
  if(rotation===90){dx=-ly;dy=lx;}
  else if(rotation===180){dx=-lx;dy=-ly;}
  else if(rotation===270){dx=ly;dy=-lx;}
  return {x:cx+dx,y:cy+dy};
}

function visualRectForCanonical(rect,rotation,box){
  const points=[[rect.x,rect.y],[rect.x+rect.w,rect.y],[rect.x,rect.y+rect.h],[rect.x+rect.w,rect.y+rect.h]]
    .map(([x,y])=>clientForCanonical(x,y,rotation,box));
  const left=Math.min(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y));
  const right=Math.max(...points.map(p=>p.x)),bottom=Math.max(...points.map(p=>p.y));
  return {left,top,width:right-left,height:bottom-top};
}

function installCanvasMock(w){
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx){
      const ops=[];
      this.__ops=ops;
      this.__ctx={
        ops,fillStyle:"",strokeStyle:"",lineWidth:1,globalAlpha:1,font:"",lineCap:"",lineJoin:"",
        clearRect(...args){ops.push(["clearRect",...args]);},
        fillRect(...args){ops.push(["fillRect",...args]);},
        strokeRect(...args){ops.push(["strokeRect",...args]);},
        beginPath(){ops.push(["beginPath"]);},
        moveTo(...args){ops.push(["moveTo",...args]);},
        lineTo(...args){ops.push(["lineTo",...args]);},
        stroke(){ops.push(["stroke"]);},
        fillText(...args){ops.push(["fillText",...args]);},
        save(){ops.push(["save"]);},
        restore(){ops.push(["restore"]);},
        translate(...args){ops.push(["translate",...args]);},
        rotate(...args){ops.push(["rotate",...args]);},
        drawImage(...args){ops.push(["drawImage",...args]);}
      };
    }
    return this.__ctx;
  };
}

test("helpers de rotação normalizam, convertem coordenadas e giram canvas",()=>{
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM("<!doctype html><div id=\"page-stage\" data-rotation=\"90\"></div>",{
    url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"
  });
  try{
    const w=dom.window;
    installCanvasMock(w);
    vm.runInContext(read("pdf-rotation.js"),dom.getInternalVMContext(),{filename:path.join(__dirname,"..","pdf-rotation.js")});
    const api=w.SoaaPdfRotation;
    assert.ok(api,"o módulo de rotação deve expor seus helpers");
    assert.equal(api.normalize(0),0);
    assert.equal(api.normalize(90),90);
    assert.equal(api.normalize("180"),180);
    assert.equal(api.normalize(-90),270);
    assert.equal(api.normalize(450),90);
    assert.equal(api.normalize(360),0);
    assert.equal(api.normalize(45),0);
    assert.equal(api.normalize(null),0);
    assert.equal(api.normalize("x"),0);
    assert.equal(api.next(0),90);
    assert.equal(api.next(270),0);
    assert.equal(api.next("x"),90);

    assert.equal(api.storageKey("abc"),"pdf-rotations:abc");
    assert.equal(api.storageKey("  "),"");
    assert.equal(api.storageKey(null),"");

    assert.deepEqual(JSON.parse(JSON.stringify(api.normalizeRotations(null))),{});
    assert.deepEqual(JSON.parse(JSON.stringify(api.normalizeRotations([]))),{});
    assert.deepEqual(JSON.parse(JSON.stringify(api.normalizeRotations({
      "0":90,"x":90,"2":45,"3":0,"1":90,"4":270
    }))),{1:90,4:270});
    assert.equal(api.pageRotation({1:90},1),90);
    assert.equal(api.pageRotation({1:90},2),0);
    assert.equal(api.pageRotation(null,1),0);
    assert.equal(api.pageRotation([],1),0);
    assert.equal(api.pageRotation({1:90},0),0);
    assert.equal(api.pageRotation({1:90},1.5),0);

    assert.equal(api.currentRotation(),90);
    w.document.getElementById("page-stage").dataset.rotation="0";
    assert.equal(api.currentRotation(),0);
    delete w.document.getElementById("page-stage").dataset.rotation;
    assert.equal(api.currentRotation(),0);
    w.document.getElementById("page-stage").remove();
    assert.equal(api.currentRotation(),0);

    const box90={left:100,top:50,width:700,height:500};
    const topLeft=clientForCanonical(0,0,90,box90);
    const localTopLeft=api.clientToLocal(box90,90,topLeft.x,topLeft.y);
    close(localTopLeft.x,0);close(localTopLeft.y,0);
    const bottomLeft=clientForCanonical(0,1,90,box90);
    const localBottomLeft=api.clientToLocal(box90,90,bottomLeft.x,bottomLeft.y);
    close(localBottomLeft.x,0);close(localBottomLeft.y,1);
    const box180={left:100,top:50,width:500,height:700};
    const bottomRight=clientForCanonical(0,0,180,box180);
    const local180=api.clientToLocal(box180,180,bottomRight.x,bottomRight.y);
    close(local180.x,0);close(local180.y,0);
    const box270={left:100,top:50,width:700,height:500};
    const topLeft270=clientForCanonical(0,0,270,box270);
    const local270=api.clientToLocal(box270,270,topLeft270.x,topLeft270.y);
    close(local270.x,0);close(local270.y,0);
    const local0=api.clientToLocal({left:10,top:20,width:100,height:200},0,35,70);
    close(local0.x,.25);close(local0.y,.25);
    assert.deepEqual(JSON.parse(JSON.stringify(api.clientToLocal({left:0,top:0,width:0,height:100},90,0,0))),{x:0,y:0});
    assert.deepEqual(JSON.parse(JSON.stringify(api.clientToLocal(null,90,0,0))),{x:0,y:0});

    const rect0=api.clientRectToLocal({left:0,top:0,width:500,height:700},0,
      {left:50,top:70,width:100,height:14});
    close(rect0.x,.1);close(rect0.y,.1);close(rect0.w,.2);close(rect0.h,.02);
    const rect90=api.clientRectToLocal(box90,90,{left:716,top:100,width:14,height:100});
    close(rect90.x,.1);close(rect90.y,.1);close(rect90.w,.2);close(rect90.h,.02);
    const rect270=api.clientRectToLocal(box270,270,visualRectForCanonical({x:.1,y:.2,w:.2,h:.05},270,box270));
    close(rect270.x,.1);close(rect270.y,.2);close(rect270.w,.2);close(rect270.h,.05);
    assert.deepEqual(JSON.parse(JSON.stringify(api.clientRectToLocal(null,90,{left:0,top:0,width:1,height:1}))),{x:0,y:0,w:0,h:0});
    assert.deepEqual(JSON.parse(JSON.stringify(api.clientRectToLocal(box90,90,null))),{x:0,y:0,w:0,h:0});

    const source=w.document.createElement("canvas");
    source.width=500;source.height=700;
    assert.equal(api.rotateCanvas(source,0),source);
    const rotated90=api.rotateCanvas(source,90);
    assert.equal(rotated90.width,700);
    assert.equal(rotated90.height,500);
    const opsOf=(canvas,source)=>JSON.parse(JSON.stringify(canvas.__ops.map(op=>
      op[0]==="drawImage"?["drawImage",op[1]===source,op[2],op[3]]:op)));
    assert.deepEqual(opsOf(rotated90,source),[
      ["save"],["translate",350,250],["rotate",Math.PI/2],["drawImage",true,-250,-350],["restore"]
    ]);
    const rotated180=api.rotateCanvas(source,180);
    assert.equal(rotated180.width,500);
    assert.equal(rotated180.height,700);
    assert.deepEqual(opsOf(rotated180,source),[
      ["save"],["translate",250,350],["rotate",Math.PI],["drawImage",true,-250,-350],["restore"]
    ]);
    const rotated270=api.rotateCanvas(source,270);
    assert.equal(rotated270.width,700);
    assert.equal(rotated270.height,500);
    assert.ok(rotated270.__ops.some(op=>op[0]==="rotate"&&Math.abs(op[1]-Math.PI*1.5)<1e-9));
  }finally{
    dom.window.close();
  }
});

async function openReader(t,{preload={},demo=false}={}){
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const storage={...preload};
  if(demo)storage.extensionDemoEnabled=true;
  const shelf=new Map();
  let failWrite=false,failRotationRead=false;
  w.scrollTo=()=>{};
  w.confirm=()=>true;
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},onchange:null});
  installCanvasMock(w);
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==="pdf-rotations:"+HASH&&failRotationRead)throw Error("leitura de rotação");
      if(keys==null)return {...storage};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>{
      if(failWrite)throw Error("armazenamento indisponível");
      Object.assign(storage,patch);
    },
    remove:async keys=>{for(const key of (Array.isArray(keys)?keys:[keys]))delete storage[key];}
  }},runtime:{getURL:value=>value,sendMessage:async()=>({queued:true})}};
  Object.defineProperty(w,"crypto",{value:nodeCrypto.webcrypto});
  w.GlobalWorkerOptions={};
  w.pdfShelf={
    keys:async()=>[...shelf.keys()],
    read:async key=>shelf.get(key),
    put:async(key,value)=>{shelf.set(key,value);},
    remove:async key=>{shelf.delete(key);}
  };
  w.getDocument=()=>({promise:Promise.resolve({
    numPages:2,destroy(){},
    getPage:async()=>({
      getViewport:({scale=1}={})=>({scale,width:500*scale,height:700*scale,convertToViewportPoint:(x,y)=>[x,y]}),
      getTextContent:async()=>({items:[]}),
      render:()=>({promise:Promise.resolve()}),cleanup(){}
    })
  })});
  const ctx=dom.getInternalVMContext();
  for(const file of ["pdf-rotation.js","pdf-pages.js","pdf-tool-settings.js","pdf-ink.js","pdf-backup.js"])
    vm.runInContext(read(file),ctx,{filename:path.join(__dirname,"..",file)});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,line=>" ".repeat(line.length)),ctx,{
    filename:path.join(__dirname,"..","pdf-reader.js")
  });
  const open=async bytes=>{
    await el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}]}});
    await settle();
  };
  return {
    w,el,storage,shelf,open,settle,
    setFailWrite:value=>{failWrite=value;},
    setFailRotationRead:value=>{failRotationRead=value;}
  };
}

test("leitor gira página física, persiste por página, protege tinta e isola demo",async t=>{
  const {w,el,storage,open,settle,setFailWrite,setFailRotationRead}=await openReader(t);
  assert.equal(el("rotate-page").textContent,"Girar página 90°");
  assert.equal(el("rotate-page").disabled,true);
  assert.equal(el("reset-rotation").disabled,true);
  el("rotate-page").onclick();
  el("reset-rotation").onclick();
  await settle();
  assert.equal(el("page-stage").dataset.rotation,"0");
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page").value==="1","leitor abrir");
  assert.ok(el("rotate-page"),"o leitor deve oferecer girar página");
  assert.ok(el("reset-rotation"),"o leitor deve oferecer restaurar rotação");
  assert.ok(el("rotation-state"),"o leitor deve indicar a rotação atual");
  assert.equal(el("reset-rotation").disabled,true);
  assert.match(el("rotation-state").textContent,/Rotação: 0°/);
  assert.equal(el("page-stage").dataset.rotation,"0");
  assert.equal(el("page-stage").style.width,"800px");
  close(parseFloat(el("page-stage").style.getPropertyValue("--ratio")),1250/1750);

  const dispatch=(target,type,x,y,id=7)=>{
    const event=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y});
    Object.defineProperty(event,"pointerId",{value:id});
    target.dispatchEvent(event);
  };
  const overlay=el("ink-overlay");
  el("ink-toggle").click();
  overlay.getBoundingClientRect=()=>({left:0,top:0,width:500,height:700});
  dispatch(overlay,"pointerdown",100,200,4);
  dispatch(overlay,"pointercancel",100,200,4);
  el("ink-toggle").click();
  await settle();
  assert.equal(el("ink-save").disabled,true);

  const notebookRefreshes=[];
  w.pdfNotebook={
    open:async()=>{},
    leave:()=>true,
    refresh:item=>notebookRefreshes.push(JSON.parse(JSON.stringify(item.rotations||{})))
  };
  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="90"&&!el("rotate-page").disabled,"girar 90");
  assert.deepEqual(notebookRefreshes.at(-1),{"1":90},"girar a página deve atualizar a lista de miniaturas");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{"1":90});
  assert.equal(el("page").value,"1");
  assert.equal(el("status").textContent,"Página girada para 90°.");
  assert.equal(el("reset-rotation").disabled,false);
  assert.match(el("rotation-state").textContent,/Rotação: 90°/);
  assert.equal(el("page-stage").style.width,"1120px");
  close(parseFloat(el("page-stage").style.getPropertyValue("--ratio")),1.4);

  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="180"&&!el("rotate-page").disabled,"girar 180");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{"1":180});
  assert.equal(el("page-stage").style.width,"800px");
  close(parseFloat(el("page-stage").style.getPropertyValue("--ratio")),1250/1750);
  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="270"&&!el("rotate-page").disabled,"girar 270");
  await settle();
  assert.equal(el("page-stage").style.width,"1120px");
  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="0"&&!el("rotate-page").disabled,"voltar a 0");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{});
  assert.equal(el("reset-rotation").disabled,true);
  assert.equal(el("status").textContent,"Rotação da página removida.");

  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="90"&&!el("rotate-page").disabled,"girar página 1 novamente");
  await settle();
  el("next").click();
  await waitFor(()=>el("page").value==="2"&&el("rotate-page").disabled===false,"ir para página 2");
  assert.equal(el("page-stage").dataset.rotation,"0");
  assert.equal(el("reset-rotation").disabled,true);
  assert.match(el("rotation-state").textContent,/Rotação: 0°/);
  el("prev").click();
  await waitFor(()=>el("page").value==="1"&&el("page-stage").dataset.rotation==="90","voltar à página 1 girada");
  el("reset-rotation").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="0"&&!el("rotate-page").disabled,"restaurar rotação");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{});

  el("add-page").click();
  await waitFor(()=>el("page").value==="2"&&el("rotate-page").disabled===true,"abrir folha extra");
  assert.equal(el("reset-rotation").disabled,true);
  assert.equal(el("rotation-state").textContent,"Folhas extras não têm rotação.");
  el("rotate-page").onclick();
  el("reset-rotation").onclick();
  await settle();
  assert.equal(el("page-stage").dataset.rotation,"0");
  el("prev").click();
  await waitFor(()=>el("page").value==="1"&&el("rotate-page").disabled===false,"voltar à página física");
  assert.equal(el("reset-rotation").disabled,true);

  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="90"&&!el("rotate-page").disabled,"girar para anotar");
  await settle();
  el("ink-toggle").click();
  const box90={left:100,top:50,width:700,height:500};
  overlay.getBoundingClientRect=()=>box90;
  const p1=clientForCanonical(.2,.2,90,box90);
  const p2=clientForCanonical(.4,.4,90,box90);
  dispatch(overlay,"pointerdown",p1.x,p1.y);
  dispatch(overlay,"pointermove",p2.x,p2.y);
  dispatch(overlay,"pointerup",p2.x,p2.y);
  el("rotate-page").click();
  await settle();
  assert.match(el("status").textContent,/Salve a anotação antes de girar/);
  assert.equal(el("page-stage").dataset.rotation,"90");
  el("ink-save").click();
  await settle();
  assert.equal(JSON.parse(JSON.stringify(storage["pdf-ink:"+HASH+":1"])).length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(storage["pdf-ink:"+HASH+":1"][0].points)),[[200,200],[400,400]]);

  dispatch(overlay,"pointerdown",p1.x,p1.y,9);
  el("rotate-page").click();
  await settle();
  assert.match(el("status").textContent,/Salve a anotação antes de girar/);
  assert.equal(el("page-stage").dataset.rotation,"90");
  dispatch(overlay,"pointercancel",p2.x,p2.y,9);

  storage.extensionDemoEnabled=true;
  el("rotate-page").click();
  await settle();
  assert.match(el("status").textContent,/modo de estudo mudou/);
  assert.equal(el("page-stage").dataset.rotation,"90");
  storage.extensionDemoEnabled=false;

  setFailWrite(true);
  el("rotate-page").click();
  await settle();
  assert.match(el("status").textContent,/Não foi possível salvar a rotação/);
  assert.equal(el("page-stage").dataset.rotation,"90");
  setFailWrite(false);

  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="180"&&!el("rotate-page").disabled,"salvar rotação persistente");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{"1":180});

  storage[ROTATION_KEY]={"1":180};
  storage.extensionDemoEnabled=true;
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page-stage").dataset.rotation==="0","reabrir em modo demo");
  el("rotate-page").click();
  await waitFor(()=>el("page-stage").dataset.rotation==="90"&&!el("rotate-page").disabled,"girar em modo demo");
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{"1":180});
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page-stage").dataset.rotation==="90","manter rotação demo na sessão");

  storage.extensionDemoEnabled=false;
  setFailRotationRead(true);
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page-stage").dataset.rotation==="0","tolerar falha ao ler rotação");
  setFailRotationRead(false);
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page-stage").dataset.rotation==="180","reabrir rotação persistente");
  assert.match(el("rotation-state").textContent,/Rotação: 180°/);

  const backup={
    type:"soaa-pdf-notebook",version:1,exportedAt:new Date().toISOString(),
    fileHash:"sha256:"+HASH,title:"Livro.pdf",totalPages:2,
    local:{[ROTATION_KEY]:{"1":90},[BOOK_KEY]:1},
    shelf:{}
  };
  const file={size:JSON.stringify(backup).length,text:async()=>JSON.stringify(backup)};
  el("backup-file").onchange({target:{files:[file],value:""}});
  await waitFor(()=>el("page-stage").dataset.rotation==="90"&&/Backup restaurado/.test(el("backup-state").textContent),"restaurar rotação pelo backup");
  assert.deepEqual(JSON.parse(JSON.stringify(storage[ROTATION_KEY])),{"1":90});
  assert.equal(el("status").textContent,"Caderno restaurado a partir do backup.");

  assert.equal(w.pdfBackup.validateBackup({...backup,local:{["pdf-ink:"+HASH+":1"]:[]}}).ok,true);
  const invalidInk=w.pdfBackup.validateBackup({...backup,local:{["pdf-ink:"+HASH+":1"]:"x"}});
  assert.equal(invalidInk.ok,false);
  assert.match(invalidInk.error,/Tinta inválida/);
  const invalid=w.pdfBackup.validateBackup({...backup,local:{[ROTATION_KEY]:{"1":45}}});
  assert.equal(invalid.ok,false);
  assert.match(invalid.error,/Rotação inválida/);
  for(const value of [null,[],{"0":90},{"1":0},{"1":"90"}]){
    const checked=w.pdfBackup.validateBackup({...backup,local:{[ROTATION_KEY]:value}});
    assert.equal(checked.ok,false);
    assert.match(checked.error,/Rotação inválida/);
  }
  assert.equal(w.pdfBackup.validateBackup({...backup,local:{[ROTATION_KEY]:{}}}).ok,true);

  const originalSet=w.browser.storage.local.set;
  let releaseWrite;
  const heldWrite=new Promise(resolve=>{releaseWrite=resolve;});
  w.browser.storage.local.set=async patch=>{
    if(ROTATION_KEY in patch) await heldWrite;
    return originalSet(patch);
  };
  el("rotate-page").click();
  await waitFor(()=>el("rotate-page").disabled===true,"pausar gravação da rotação");
  await open(Buffer.from([5,6]));
  await waitFor(()=>el("rotate-page").disabled===false&&el("page-stage").dataset.rotation==="90","reabrir durante gravação");
  releaseWrite();
  await settle(60);
  assert.equal(el("page-stage").dataset.rotation,"90");
  assert.equal(el("status").textContent,"Retomada na página 1.");
  w.browser.storage.local.set=originalSet;
});

async function openModules(t){
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const storage={};
  const shelf=new Map();
  const blobs=[],clicks=[];
  w.scrollTo=()=>{};
  w.URL.createObjectURL=()=>"blob:pagina";
  w.URL.revokeObjectURL=()=>{};
  w.setTimeout=run=>{run();return 0;};
  w.HTMLAnchorElement.prototype.click=function(){clicks.push({download:this.download,href:this.href});};
  installCanvasMock(w);
  w.HTMLCanvasElement.prototype.toBlob=function(callback,type){
    const blob=new w.Blob(["png"],{type:"image/png"});
    blobs.push({blob,type,canvas:this});
    callback(blob);
  };
  w.createImageBitmap=async blob=>({blob,width:100,height:100,close(){}});
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...storage};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>Object.assign(storage,patch)
  }}};
  w.pdfShelf={
    keys:async()=>[...shelf.keys()],
    read:async key=>shelf.get(key),
    put:async(key,value)=>{shelf.set(key,value);},
    remove:async key=>{shelf.delete(key);}
  };
  const ctx=dom.getInternalVMContext();
  for(const file of ["pdf-rotation.js","pdf-search.js","pdf-excerpt.js","pdf-media.js","pdf-text.js"])
    vm.runInContext(read(file),ctx,{filename:path.join(__dirname,"..",file)});
  const sheet=el("sheet");
  sheet.width=500;sheet.height=700;
  el("page-stage").dataset.rotation="90";
  const box90={left:100,top:50,width:700,height:500};
  const dispatch=(target,type,x,y,id=7)=>{
    const event=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y});
    Object.defineProperty(event,"pointerId",{value:id});
    target.dispatchEvent(event);
  };
  const book={key:BOOK_KEY,pagesReady:true,demo:false,sequence:[{kind:"pdf",page:1}]};
  return {w,el,storage,shelf,blobs,clicks,sheet,box90,dispatch,book,settle};
}

test("módulos convertem ponteiro e seleção em página girada e exportam PNG girado",async t=>{
  const {w,el,storage,shelf,blobs,clicks,box90,dispatch,book,settle}=await openModules(t);
  const mediaKey="media:"+BOOK_KEY+":1";
  shelf.set(mediaKey,{paper:"plain",items:[
    {x:.1,y:.2,w:.2,h:.3,blob:new w.Blob(["img"],{type:"image/png"})}
  ]});
  await w.pdfMedia.open(book,1);
  await settle();
  const mediaLayer=el("media-layer");
  mediaLayer.getBoundingClientRect=()=>box90;
  mediaLayer.setPointerCapture=()=>{};
  el("edit-image").click();
  const startMedia=clientForCanonical(.2,.35,90,box90);
  const endMedia=clientForCanonical(.5,.5,90,box90);
  dispatch(mediaLayer,"pointerdown",startMedia.x,startMedia.y,3);
  dispatch(mediaLayer,"pointermove",endMedia.x,endMedia.y,3);
  dispatch(mediaLayer,"pointerup",endMedia.x,endMedia.y,3);
  await waitFor(()=>shelf.get(mediaKey).items[0].x!==.1,"mover imagem girada");
  close(shelf.get(mediaKey).items[0].x,.4);
  close(shelf.get(mediaKey).items[0].y,.35);

  el("page-stage").dataset.rotation="0";
  const box0={left:100,top:50,width:500,height:700};
  mediaLayer.getBoundingClientRect=()=>box0;
  dispatch(mediaLayer,"pointerdown",box0.left+.5*box0.width,box0.top+.5*box0.height,4);
  dispatch(mediaLayer,"pointermove",box0.left+.7*box0.width,box0.top+.6*box0.height,4);
  dispatch(mediaLayer,"pointerup",box0.left+.7*box0.width,box0.top+.6*box0.height,4);
  await waitFor(()=>Math.abs(shelf.get(mediaKey).items[0].x-.6)<1e-9,"mover imagem sem rotação");
  close(shelf.get(mediaKey).items[0].x,.6);
  close(shelf.get(mediaKey).items[0].y,.45);
  el("page-stage").dataset.rotation="90";
  mediaLayer.getBoundingClientRect=()=>box90;

  el("export-sheet").click();
  await waitFor(()=>blobs.length===1,"exportar PNG girado");
  assert.equal(blobs[0].canvas.width,700);
  assert.equal(blobs[0].canvas.height,500);
  assert.ok(blobs[0].canvas.__ops.some(op=>op[0]==="rotate"&&Math.abs(op[1]-Math.PI/2)<1e-9));
  assert.equal(clicks.at(-1).download,"pagina-1.png");
  assert.match(el("media-state").textContent,/Página PNG enviada/);

  const textKey="text:"+BOOK_KEY+":1";
  shelf.set(textKey,{items:[{id:"t1",text:"Olá",x:.2,y:.2,w:.4,size:.03,color:"#302742"}]});
  await w.pdfText.open(book,1);
  await settle();
  const textLayer=el("text-layer");
  textLayer.getBoundingClientRect=()=>box90;
  el("edit-text").click();
  const handle=textLayer.querySelector(".text-move");
  assert.ok(handle,"a caixa de texto deve oferecer alça de arraste");
  const startText=clientForCanonical(.25,.25,90,box90);
  const endText=clientForCanonical(.55,.45,90,box90);
  dispatch(handle,"pointerdown",startText.x,startText.y,5);
  dispatch(textLayer,"pointermove",endText.x,endText.y,5);
  dispatch(textLayer,"pointerup",endText.x,endText.y,5);
  await waitFor(()=>shelf.get(textKey).items[0].x!==.2,"mover texto girado");
  close(shelf.get(textKey).items[0].x,.5);
  close(shelf.get(textKey).items[0].y,.4);

  const textPdfLayer=el("pdf-text-layer");
  textPdfLayer.getBoundingClientRect=()=>box90;
  const page={
    getTextContent:async()=>({items:[{str:"Ação",transform:[1,0,0,1,10,100],width:50,height:20}]})
  };
  const viewport={width:500,height:700,scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  await w.pdfExcerpt.open(book,1,page,viewport);
  await settle();
  const span=textPdfLayer.querySelector("span");
  assert.ok(span,"o texto do PDF deve ser selecionável");
  const canonicalRect={x:.1,y:.2,w:.2,h:.05};
  const rangeRect=visualRectForCanonical(canonicalRect,90,box90);
  Object.defineProperty(w,"getSelection",{configurable:true,value:()=>({
    isCollapsed:false,rangeCount:1,
    getRangeAt:()=>({commonAncestorContainer:span.firstChild,getClientRects:()=>[rangeRect]}),
    toString:()=>"Ação"
  })});
  el("save-excerpt").click();
  const excerptKey="pdf-excerpts:"+HASH;
  await waitFor(()=>storage[excerptKey]?.[1]?.length===1,"salvar destaque girado");
  const savedRect=storage[excerptKey][1][0].rects[0];
  close(savedRect.x,canonicalRect.x);
  close(savedRect.y,canonicalRect.y);
  close(savedRect.w,canonicalRect.w);
  close(savedRect.h,canonicalRect.h);
});

test("exportação anotada e miniaturas respeitam a rotação salva",async t=>{
  const {JSDOM}=require("jsdom");
  const annotatedDom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>annotatedDom.window.close());
  const aw=annotatedDom.window,ael=id=>aw.document.getElementById(id);
  const state={[ROTATION_KEY]:{"1":90}};
  installCanvasMock(aw);
  const blobs=[];
  aw.pdfShelf={keys:async()=>[],read:async()=>undefined,put:async()=>{},remove:async()=>{}};
  aw.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...state};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in state)result[key]=state[key];
      return result;
    },
    set:async patch=>Object.assign(state,patch)
  }}};
  aw.createImageBitmap=async blob=>({blob,close(){}});
  aw.HTMLCanvasElement.prototype.toBlob=function(callback,type){
    const blob=new aw.Blob([new Uint8Array([0xFF,0xD8,1,0xFF,0xD9])],{type:"image/jpeg"});
    blobs.push({blob,type,canvas:this});
    callback(blob);
  };
  aw.URL.createObjectURL=()=>"blob:test";
  aw.URL.revokeObjectURL=()=>{};
  aw.setTimeout=run=>{run();return 0;};
  aw.HTMLAnchorElement.prototype.click=function(){};
  const actx=annotatedDom.getInternalVMContext();
  for(const file of ["pdf-rotation.js","pdf-pages.js","pdf-ink.js","pdf-text.js","pdf-excerpt.js","pdf-annotated.js"])
    vm.runInContext(read(file),actx,{filename:path.join(__dirname,"..",file)});

  const viewports=[];
  const makePage=(baseWidth,baseHeight)=>({
    rotate:0,
    getViewport:({scale=1}={})=>({scale,width:baseWidth*scale,height:baseHeight*scale}),
    render:({canvas})=>{viewports.push({width:canvas.width,height:canvas.height});return {promise:Promise.resolve()};},
    getTextContent:async()=>({items:[]}),
    cleanup(){}
  });
  const book={key:BOOK_KEY,pagesReady:true,demo:false,rotations:{"1":90},
    meta:{title:"Livro.pdf"},sequence:[{kind:"pdf",page:1}],
    doc:{numPages:1,getPage:async()=>makePage(500,700)}};
  let saved=null;
  aw.pdfAnnotated.connect({getBook:()=>book,hasUnsavedInk:()=>false,save:async blob=>{
    saved=blob;return "folder";
  }});
  await aw.pdfAnnotated.exportNotebook();
  await settle();
  assert.match(ael("export-pdf-state").textContent,/salvo na pasta/);
  assert.ok(saved);
  assert.equal(blobs.length,1);
  assert.equal(blobs[0].canvas.width,1400);
  assert.equal(blobs[0].canvas.height,1000);
  assert.ok(blobs[0].canvas.__ops.some(op=>op[0]==="rotate"&&Math.abs(op[1]-Math.PI/2)<1e-9));
  const pdfText=Buffer.from(await saved.arrayBuffer()).toString("latin1");
  assert.match(pdfText,/\/MediaBox \[0 0 700 500\]/);
  assert.match(pdfText,/\/Width 1400 \/Height 1000/);

  const thumbDom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>thumbDom.window.close());
  const w=thumbDom.window,el=id=>w.document.getElementById(id);
  installCanvasMock(w);
  w.pdfShelf={keys:async()=>[],read:async()=>undefined,put:async()=>{},remove:async()=>{}};
  w.browser={storage:{local:{get:async()=>({})}}};
  w.IntersectionObserver=undefined;
  const ctx=thumbDom.getInternalVMContext();
  for(const file of ["pdf-rotation.js","pdf-thumbnails.js"])
    vm.runInContext(read(file),ctx,{filename:path.join(__dirname,"..",file)});
  const rendered=[];
  const page={
    getViewport:({scale=1}={})=>({scale,width:500*scale,height:700*scale}),
    render:({canvas})=>{rendered.push({width:canvas.width,height:canvas.height});return {promise:Promise.resolve()};},
    cleanup(){}
  };
  const thumbBook={key:BOOK_KEY,pagesReady:true,rotations:{"1":90},
    sequence:[{kind:"pdf",page:1}],doc:{numPages:1,getPage:async()=>page}};
  const list=el("page-list");
  const button=w.document.createElement("button");
  button.dataset.page="1";
  list.append(button);
  w.pdfThumbnails.sync(thumbBook,list);
  await waitFor(()=>button.querySelector(".page-thumb")?.dataset.thumbState==="ready","miniatura girada");
  const thumb=button.querySelector(".page-thumb");
  assert.equal(thumb.width,101);
  assert.equal(thumb.height,72);
  assert.deepEqual(rendered,[{width:72,height:101}]);
  const draw=thumb.__ops.find(op=>op[0]==="drawImage");
  const rotated=draw?.[1];
  assert.ok(rotated?.__ops.some(op=>op[0]==="rotate"&&Math.abs(op[1]-Math.PI/2)<1e-9));
});
