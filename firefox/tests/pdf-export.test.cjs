"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=12)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};

function fakeDirectory(name,{query="granted",request="granted",writeFail=null}={}){
  const files=new Map();
  const dir={
    kind:"directory",
    name,
    files,
    calls:[],
    async queryPermission(){if(query==="throw")throw Error("query");return query;},
    async requestPermission(){return request;},
    async getFileHandle(filename,options){
      if(writeFail==="open")throw Error("open");
      dir.calls.push([filename,options]);
      return {
        async createWritable(){
          if(writeFail==="create")throw Error("create");
          let data;
          return {
            async write(blob){if(writeFail==="write")throw Error("write");data=blob;},
            async close(){if(writeFail==="close")throw Error("close");files.set(filename,data);}
          };
        }
      };
    }
  };
  return dir;
}

async function openExport(t,{preload={},picker=true,readError=false,putError=false,removeError=false,media=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const shelf=new Map(Object.entries(preload));
  let failRead=readError,failPut=putError,failRemove=removeError;
  w.pdfShelf={
    read:async key=>{if(failRead)throw Error("leitura");return shelf.get(key);},
    put:async(key,value)=>{if(failPut)throw Error("gravação");shelf.set(key,value);},
    remove:async key=>{if(failRemove)throw Error("remoção");shelf.delete(key);},
    keys:async()=>[...shelf.keys()]
  };
  if(picker)w.showDirectoryPicker=async()=>fakeDirectory("Provas");
  const contexts=new Map();
  const makeCtx=()=>({fillStyle:"",strokeStyle:"",lineWidth:1,clearRect(){},fillRect(){},drawImage(){},strokeRect(){}});
  const toBlobs=[];
  let blobResult=true;
  const clicks=[];
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!contexts.has(this))contexts.set(this,makeCtx());
    return contexts.get(this);
  };
  w.HTMLCanvasElement.prototype.toBlob=function(callback){
    const blob=new Blob(["png"],{type:"image/png"});
    toBlobs.push(blob);
    callback(blobResult?blob:null);
  };
  w.HTMLAnchorElement.prototype.click=function(){clicks.push({download:this.download,href:this.href});};
  w.URL.createObjectURL=()=>"blob:pagina";
  w.URL.revokeObjectURL=()=>{};
  const ctx=dom.getInternalVMContext();
  const files=media?["pdf-export.js","pdf-media.js"]:["pdf-export.js"];
  for(const file of files)
    vm.runInContext(read(file),ctx,{filename:path.join(__dirname,"..",file)});
  await settle();
  return {
    w,el,shelf,dom,settle,contexts,toBlobs,clicks,
    setBlobResult:value=>{blobResult=value;},
    setFail:name=>{
      if(name==="read")failRead=true;
      if(name==="put")failPut=true;
      if(name==="remove")failRemove=true;
    }
  };
}

test("escolhe, restaura, troca e remove a pasta de destino",async t=>{
  const {w,el,shelf,settle,setFail}=await openExport(t);
  assert.equal(el("pick-folder").textContent,"Escolher pasta de destino");
  assert.equal(el("pick-folder").disabled,false);
  assert.equal(el("reset-folder").disabled,true);
  assert.equal(el("folder-state").textContent,"Downloads do navegador");
  el("reset-folder").onclick();
  await settle();
  assert.equal(el("folder-state").textContent,"Downloads do navegador");

  const first=fakeDirectory("Provas 2026");
  w.showDirectoryPicker=async options=>{
    assert.equal(options.mode,"readwrite");
    return first;
  };
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Pasta de destino: Provas 2026");
  assert.equal(el("reset-folder").disabled,false);
  assert.equal(shelf.get("export-folder"),first);
  assert.equal(w.pdfExport.folderName(),"Provas 2026");

  el("reset-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Downloads do navegador");
  assert.equal(el("reset-folder").disabled,true);
  assert.equal(shelf.has("export-folder"),false);
  assert.equal(w.pdfExport.folderName(),null);

  w.showDirectoryPicker=async()=>{throw {name:"AbortError"};};
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Seleção de pasta cancelada.");

  w.showDirectoryPicker=async()=>{throw null;};
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível selecionar a pasta.");

  w.showDirectoryPicker=async()=>{throw Error("sem permissão");};
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível selecionar a pasta.");

  w.showDirectoryPicker=async()=>({kind:"file",name:"arquivo.pdf"});
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível selecionar a pasta.");

  w.showDirectoryPicker=async()=>null;
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível selecionar a pasta.");

  w.showDirectoryPicker=async()=>({kind:"directory",name:42});
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível selecionar a pasta.");

  w.showDirectoryPicker=async()=>fakeDirectory("Sem Memória");
  setFail("put");
  el("pick-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Pasta selecionada só nesta sessão. Não foi possível memorizá-la.");
  assert.equal(el("reset-folder").disabled,false);
  setFail("remove");
  el("reset-folder").click();
  await settle();
  assert.equal(el("folder-state").textContent,"Não foi possível remover a pasta salva.");
  assert.equal(el("reset-folder").disabled,false);
  assert.equal(w.pdfExport.folderName(),"Sem Memória");
});

test("restaura pasta salva e explica quando o navegador não permite escolher",async t=>{
  const saved=fakeDirectory("Caderno");
  const restored=await openExport(t,{preload:{"export-folder":saved}});
  assert.equal(restored.el("folder-state").textContent,"Pasta de destino: Caderno");
  assert.equal(restored.el("reset-folder").disabled,false);
  assert.equal(restored.w.pdfExport.folderName(),"Caderno");

  const invalid=await openExport(t,{preload:{"export-folder":{kind:"file",name:"x"}}});
  assert.equal(invalid.el("folder-state").textContent,"Downloads do navegador");
  assert.equal(invalid.el("reset-folder").disabled,true);

  const readFail=await openExport(t,{readError:true});
  assert.equal(readFail.el("folder-state").textContent,"Não foi possível ler a pasta salva. Usando Downloads.");
  assert.equal(readFail.el("pick-folder").disabled,false);

  const unsupported=await openExport(t,{picker:false});
  assert.equal(unsupported.el("pick-folder").disabled,true);
  assert.equal(unsupported.el("folder-state").textContent,"Downloads do navegador. Este navegador não permite escolher pasta.");
  unsupported.el("pick-folder").onclick();
  await settle();
  assert.equal(unsupported.el("folder-state").textContent,"Downloads do navegador. Este navegador não permite escolher pasta.");

  const unsupportedSaved=await openExport(t,{picker:false,preload:{"export-folder":fakeDirectory("Portátil")}});
  assert.equal(unsupportedSaved.el("pick-folder").disabled,true);
  assert.equal(unsupportedSaved.el("folder-state").textContent,"Pasta de destino: Portátil");
});

test("salva arquivo na pasta com permissão e trata negação e falhas",async t=>{
  const blob={size:3};
  const plain=await openExport(t);
  assert.equal(await plain.w.pdfExport.save(blob,"pagina-1.png"),"download");

  const dir=fakeDirectory("Provas");
  const granted=await openExport(t,{preload:{"export-folder":dir}});
  assert.equal(await granted.w.pdfExport.save(blob,"pagina-1.png"),"folder");
  assert.equal(dir.files.get("pagina-1.png"),blob);
  assert.equal(granted.el("folder-state").textContent,"pagina-1.png salvo em Provas.");
  assert.deepEqual(JSON.parse(JSON.stringify(dir.calls)),[["pagina-1.png",{create:true}]]);

  const promptDir=fakeDirectory("Prompt",{query:"prompt",request:"granted"});
  const prompt=await openExport(t,{preload:{"export-folder":promptDir}});
  assert.equal(await prompt.w.pdfExport.save(blob,"pagina-2.png"),"folder");
  assert.equal(promptDir.files.get("pagina-2.png"),blob);

  const deniedDir=fakeDirectory("Negada",{query:"prompt",request:"denied"});
  const denied=await openExport(t,{preload:{"export-folder":deniedDir}});
  assert.equal(await denied.w.pdfExport.save(blob,"pagina-3.png"),"fallback");
  assert.equal(denied.el("folder-state").textContent,"Permissão negada para a pasta Negada. O arquivo foi baixado para Downloads.");
  assert.equal(deniedDir.files.size,0);

  for(const failure of ["open","create","write","close"]){
    const broken=fakeDirectory("Falha",{writeFail:failure});
    const ctx=await openExport(t,{preload:{"export-folder":broken}});
    assert.equal(await ctx.w.pdfExport.save(blob,"pagina-4.png"),"fallback",failure);
    assert.equal(ctx.el("folder-state").textContent,"Falha ao salvar em Falha. O arquivo foi baixado para Downloads.");
  }

  const queryThrow=fakeDirectory("Consulta",{query:"throw"});
  const queryCtx=await openExport(t,{preload:{"export-folder":queryThrow}});
  assert.equal(await queryCtx.w.pdfExport.save(blob,"pagina-5.png"),"fallback");
});

test("exportação da página usa a pasta escolhida e recorre ao download quando necessário",async t=>{
  const {w,el,shelf,settle,toBlobs,clicks,setBlobResult}=await openExport(t,{media:true});
  w.setTimeout=run=>{run();return 0;};
  const dir=fakeDirectory("Trabalhos");
  w.showDirectoryPicker=async()=>dir;
  el("sheet").width=500;el("sheet").height=700;
  const book={key:"pdf-page:hash",pagesReady:true,demo:false,sequence:[{page:1}],doc:{numPages:1}};
  await w.pdfMedia.open(book,1);
  await settle();
  assert.equal(el("export-sheet").disabled,false);
  assert.equal(typeof w.pdfExport.save,"function");

  el("pick-folder").click();
  await settle();
  el("export-sheet").click();
  await settle();
  assert.equal(clicks.length,0);
  assert.equal(dir.files.get("pagina-1.png"),toBlobs[0]);
  assert.equal(el("media-state").textContent,"pagina-1.png salvo em Trabalhos.");

  el("reset-folder").click();
  await settle();
  el("export-sheet").click();
  await settle();
  assert.equal(clicks.length,1);
  assert.equal(clicks[0].download,"pagina-1.png");
  assert.equal(el("media-state").textContent,"Página PNG enviada para o download do navegador.");

  const broken=fakeDirectory("Quebrada",{writeFail:"write"});
  shelf.set("export-folder",broken);
  w.showDirectoryPicker=async()=>broken;
  el("pick-folder").click();
  await settle();
  assert.equal(shelf.get("export-folder"),broken);
  el("export-sheet").click();
  await settle();
  assert.equal(clicks.length,2);
  assert.equal(clicks[1].download,"pagina-1.png");
  assert.equal(el("media-state").textContent,"Não foi possível salvar na pasta escolhida. Baixado para Downloads.");

  w.pdfExport=undefined;
  el("export-sheet").click();
  await settle();
  assert.equal(clicks.length,3);

  w.pdfExport={save:async()=>"download"};
  setBlobResult(false);
  el("export-sheet").click();
  await settle();
  assert.equal(el("media-state").textContent,"Não foi possível gerar a imagem.");
});
