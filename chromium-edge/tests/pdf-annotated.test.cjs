"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=30)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const HASH="a".repeat(64);
const BOOK_KEY="pdf-page:"+HASH;

async function openAnnotated(t,{storage={},shelf=new Map(),toBlobNull=false}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const state={...storage};
  const store=new Map(shelf);
  const calls={getPage:[],rendered:[],cleaned:[],bitmaps:0,closed:0,clicks:[],revoked:[],saves:0};
  const created=[];
  let failShelf=false,blobNull=toBlobNull,canvasCount=0;
  Object.defineProperty(w,"Blob",{value:Blob,configurable:true});
  w.pdfShelf={
    read:async key=>{if(failShelf)throw Error("IndexedDB indisponível");return store.get(key);},
    put:async(key,value)=>store.set(key,value),
    remove:async key=>store.delete(key),
    keys:async()=>[...store.keys()]
  };
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...state};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in state)result[key]=state[key];
      return result;
    },
    set:async patch=>Object.assign(state,patch)
  }}};
  w.createImageBitmap=async blob=>{
    calls.bitmaps++;
    return calls.bitmaps%2===1
      ?{blob,width:blob?.width,height:blob?.height,close(){calls.closed++;}}
      :{blob,width:blob?.width,height:blob?.height};
  };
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
        ops,fillStyle:"",strokeStyle:"",lineWidth:1,globalAlpha:1,font:"",
        lineCap:"",lineJoin:"",
        clearRect(...args){ops.push(["clearRect",...args]);},
        fillRect(...args){ops.push(["fillRect",ctx.fillStyle,...args]);},
        drawImage(...args){ops.push(["drawImage",...args]);},
        fillText(...args){ops.push(["fillText",ctx.fillStyle,ctx.font,...args,ctx.textAlign]);},
        save(){ops.push(["save"]);},
        restore(){ops.push(["restore"]);},
        translate(...args){ops.push(["translate",...args]);},
        rotate(...args){ops.push(["rotate",...args]);},
        beginPath(){ops.push(["beginPath"]);},
        moveTo(...args){ops.push(["moveTo",...args]);},
        lineTo(...args){ops.push(["lineTo",...args]);},
        stroke(){ops.push(["stroke",ctx.strokeStyle,ctx.lineWidth]);}
      };
      this.__ctx=ctx;
      this.__ops=ops;
    }
    return this.__ctx;
  };
  w.HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){
    if(blobNull)return callback(null);
    canvasCount++;
    callback(new Blob([new Uint8Array([0xFF,0xD8,canvasCount,0xFF,0xD9])],{type:"image/jpeg"}));
  };
  w.HTMLAnchorElement.prototype.click=function(){
    calls.clicks.push({download:this.download,href:this.href});
  };
  w.URL.createObjectURL=()=>"blob:pdf-anotado";
  w.URL.revokeObjectURL=url=>calls.revoked.push(url);
  w.setTimeout=fn=>{fn();return 1;};
  for(const file of ["pdf-pages.js","pdf-ink.js","pdf-text.js","pdf-excerpt.js","pdf-annotated.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  const docFor=(sizes={1:[500,700],2:[400,600]})=>({
    numPages:Object.keys(sizes).length,
    async getPage(number){
      calls.getPage.push(number);
      const [width,height]=sizes[number];
      return {
        getViewport:({scale})=>({width:width*scale,height:height*scale}),
        render:({canvas,canvasContext,viewport})=>{
          calls.rendered.push({number,width:canvas.width,height:canvas.height,viewport,ctx:canvasContext});
          return {promise:Promise.resolve()};
        },
        cleanup:()=>calls.cleaned.push(number)
      };
    }
  });
  return {
    w,el,state,store,calls,created,settle,docFor,
    setFailShelf:value=>{failShelf=value;},
    setBlobNull:value=>{blobNull=value;}
  };
}

test("constrói PDF multipágina com JPEGs, tamanhos e limites",async t=>{
  const {w}=await openAnnotated(t);
  const api=w.SoaaPdfAnnotated;
  assert.ok(api,"o módulo deve expor os helpers de exportação");
  const bytes=api.buildPdf([
    {jpeg:new Uint8Array([1,2,3]),width:10,height:20,pageWidth:500,pageHeight:700},
    {jpeg:new Uint8Array([4,5]),width:30,height:40,pageWidth:400,pageHeight:600}
  ]);
  const text=Buffer.from(bytes).toString("latin1");
  assert.match(text,/^%PDF-1\.4/);
  assert.match(text,/\/Type \/Pages \/Kids \[3 0 R 6 0 R\] \/Count 2/);
  assert.match(text,/\/MediaBox \[0 0 500 700\]/);
  assert.match(text,/\/MediaBox \[0 0 400 600\]/);
  assert.match(text,/\/Width 10 \/Height 20/);
  assert.match(text,/\/Filter \/DCTDecode/);
  const start=Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(start,start+4),"xref");
  assert.match(text,/%%EOF\n$/);
  assert.equal(api.exportFilename("Livro.pdf"),"Livro-anotado.pdf");
  assert.equal(api.exportFilename("  A/B: C.pdf "),"A-B- C-anotado.pdf");
  assert.equal(api.exportFilename(""),"caderno-anotado.pdf");
  assert.throws(()=>api.buildPdf([]),/Nenhuma página/);
  const page={jpeg:new Uint8Array([1]),width:1,height:1,pageWidth:10,pageHeight:10};
  assert.throws(()=>api.buildPdf(Array.from({length:api.MAX_PAGES+1},()=>page)),/limite/);
  assert.throws(()=>api.buildPdf([page],0),/limite/);
});

test("exporta páginas na ordem do caderno com papel, imagens, texto, destaques e tinta",async t=>{
  const sequence=[
    {kind:"answer",id:"inicio",afterPage:0,title:"Abertura"},
    {kind:"pdf",page:1},
    {kind:"answer",id:"linhas",afterPage:1,title:"Resolução"},
    {kind:"pdf",page:2}
  ];
  const shelf=new Map([
    ["media:"+BOOK_KEY+":inicio",{paper:"grid",items:[
      {x:0.1,y:0.2,w:0.3,h:0.4,rotation:180,blob:{name:"img1"}},
      {x:0.5,y:0.1,w:0.2,h:0.2,rotation:90,blob:{name:"img2"}}
    ]}],
    ["text:"+BOOK_KEY+":inicio",{items:[
      {id:"t1",text:"Título\nLinha 2",x:0.1,y:0.1,w:0.5,size:0.04,color:"#112233",font:"serif",align:"center"}
    ]}],
    ["media:"+BOOK_KEY+":1",{paper:"grid",items:[{x:0,y:0,w:1,h:1,blob:{name:"img3"}}]}],
    ["text:"+BOOK_KEY+":1",{items:[
      {id:"t2",text:"Nota física",x:0.2,y:0.2,w:0.4,size:0.03,color:"#334455"}
    ]}],
    ["media:"+BOOK_KEY+":linhas",{paper:"lines",items:[]}]
  ]);
  const storage={
    ["pdf-excerpts:"+HASH]:{
      1:[],
      2:[
        {id:"e1",text:"trecho",rects:[{x:0.1,y:0.2,w:0.3,h:0.4}]},
        {id:"e2",text:"sublinhado",style:"underline",color:"green",rects:[{x:0.1,y:0.5,w:0.2,h:0.1}]},
        {id:"e3",text:"riscado",style:"strike",color:"blue",rects:[{x:0.4,y:0.5,w:0.2,h:0.1}]},
        {id:"e4",text:"inválido",style:"marker",color:"purple",rects:[{x:0.7,y:0.6,w:0.1,h:0.1}]}
      ]
    },
    ["pdf-ink:"+HASH+":1"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[100,100],[200,200]]}],
    ["pdf-answer-ink:"+BOOK_KEY+":inicio"]:[{mode:"highlighter",color:"#ffcc00",width:0.04,points:[[10,10],[20,20]]}]
  };
  const ctx=await openAnnotated(t,{storage,shelf});
  const {w,el,calls,created,settle,docFor}=ctx;
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Meu Livro.pdf"},sequence,doc:docFor()};
  let saved=null;
  w.pdfAnnotated.connect({
    getBook:()=>book,
    hasUnsavedInk:()=>false,
    save:async(blob,name)=>{saved={blob,name};return "folder";}
  });
  assert.equal(el("export-pdf").disabled,false);
  el("export-pdf").click();
  await settle();
  assert.equal(el("export-pdf-state").textContent,"PDF anotado salvo na pasta de destino: Meu Livro-anotado.pdf.");
  assert.equal(el("export-pdf").disabled,false);
  assert.ok(saved?.blob);
  assert.equal(saved.name,"Meu Livro-anotado.pdf");
  assert.equal(saved.blob.type,"application/pdf");
  const text=Buffer.from(await saved.blob.arrayBuffer()).toString("latin1");
  assert.equal((text.match(/\/Type \/Page\b/g)||[]).length,4);
  assert.equal((text.match(/\/Filter \/DCTDecode/g)||[]).length,4);
  assert.equal((text.match(/\/MediaBox \[0 0 500 700\]/g)||[]).length,3);
  assert.equal((text.match(/\/MediaBox \[0 0 400 600\]/g)||[]).length,1);

  assert.deepEqual(calls.getPage,[1,1,1,2]);
  assert.deepEqual(calls.rendered.map(entry=>entry.number),[1,2]);
  assert.equal(calls.rendered[0].width,1000);
  assert.equal(calls.rendered[0].height,1400);
  assert.equal(calls.rendered[1].width,800);
  assert.equal(calls.rendered[1].height,1200);
  assert.deepEqual(calls.cleaned,[1,1,1,2]);
  assert.equal(calls.bitmaps,3);
  assert.equal(calls.closed,2);
  assert.equal(calls.clicks.length,0);
  assert.equal(created.length,6);

  const [start,startInk,physical,physicalInk,lines,last]=created;
  const fills=(canvas,style)=>canvas.__ops.filter(op=>op[0]==="fillRect"&&op[1]===style);
  assert.ok(fills(start,"#fff").some(op=>op[2]===0&&op[3]===0&&op[4]===1000&&op[5]===1400));
  const grid=fills(start,"#cad8eb");
  assert.ok(grid.some(op=>op[4]===1),"papel quadriculado deve ter linhas verticais");
  assert.ok(start.__ops.some(op=>op[0]==="fillText"&&op[1]==="#112233"&&op[3]==="Título"));
  assert.ok(start.__ops.some(op=>op[0]==="fillText"&&op[3]==="Linha 2"));
  const titleOp=start.__ops.find(op=>op[0]==="fillText"&&op[3]==="Título");
  assert.match(titleOp[2],/Georgia/);
  assert.equal(titleOp[7],"center");
  assert.ok(Math.abs(titleOp[4]-0.35*1000)<1e-6);
  assert.equal(start.__ops.filter(op=>op[0]==="drawImage"&&op[1]!==startInk).length,2);
  assert.ok(start.__ops.some(op=>op[0]==="rotate"&&op[1]===Math.PI/2));
  assert.ok(start.__ops.some(op=>op[0]==="rotate"&&op[1]===Math.PI));
  assert.ok(start.__ops.some(op=>op[0]==="drawImage"&&op[1]?.blob?.name==="img2"&&op.length===6&&op[2]<0));
  assert.ok(startInk.__ops.some(op=>op[0]==="stroke"&&op[1]==="#ffcc00"));
  assert.ok(start.__ops.some(op=>op[0]==="drawImage"&&op[1]===startInk&&op[2]===0&&op[3]===0));

  assert.ok(physical.__ops.some(op=>op[0]==="fillRect"&&
    op[1]==="rgba(255, 208, 64, 0.42)"&&op[2]===100&&op[3]===280&&op[4]===300&&op[5]===560),
  "destaque deve ser pintado na posição proporcional");
  const underline=physical.__ops.find(op=>op[0]==="fillRect"&&op[1]==="rgba(46, 155, 78, 0.9)");
  assert.ok(underline,"sublinhado verde deve ser pintado");
  assert.ok(Math.abs(underline[2]-100)<1e-6&&Math.abs(underline[3]-823.2)<1e-6);
  assert.ok(Math.abs(underline[4]-200)<1e-6&&Math.abs(underline[5]-16.8)<1e-6);
  const strike=physical.__ops.find(op=>op[0]==="fillRect"&&op[1]==="rgba(39, 116, 224, 0.9)");
  assert.ok(strike,"riscado azul deve ser pintado");
  assert.ok(Math.abs(strike[2]-400)<1e-6&&Math.abs(strike[3]-761.6)<1e-6);
  assert.ok(Math.abs(strike[4]-200)<1e-6&&Math.abs(strike[5]-16.8)<1e-6);
  assert.ok(physical.__ops.some(op=>op[0]==="fillRect"&&
    op[1]==="rgba(255, 208, 64, 0.42)"&&op[2]===700&&op[3]===840&&op[4]===100&&op[5]===140),
  "estilo e cor inválidos devem voltar ao destaque amarelo");
  assert.equal(fills(physical,"#cad8eb").length,0,"papel só se aplica a folhas extras");
  const physicalTextOp=physical.__ops.find(op=>op[0]==="fillText"&&op[1]==="#334455"&&op[3]==="Nota física");
  assert.ok(physicalTextOp);
  assert.match(physicalTextOp[2],/sans-serif/);
  assert.equal(physicalTextOp[7],"left");
  assert.ok(Math.abs(physicalTextOp[4]-0.2*calls.rendered[0].width)<1e-6);
  assert.ok(physical.__ops.some(op=>op[0]==="drawImage"&&op[1]===physicalInk));
  assert.ok(physicalInk.__ops.some(op=>op[0]==="stroke"&&op[1]==="#d23b52"));
  assert.ok(physical.__ops.some(op=>op[0]==="drawImage"&&op[1]?.blob?.name==="img3"));

  const lineFills=fills(lines,"#cad8eb");
  assert.ok(lineFills.length>0);
  assert.ok(lineFills.every(op=>op[2]===0&&op[4]===1000&&op[5]===1),"papel pautado deve ter só linhas horizontais");
  assert.ok(last.__ops.every(op=>op[0]==="fillRect"&&op[1]==="#fff"));
});

test("pinta imagens recortadas e giradas na exportação e ignora recortes inválidos",async t=>{
  const shelf=new Map([["media:"+BOOK_KEY+":corte",{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.4,h:0.5,crop:{x:0.25,y:0.5,w:0.5,h:0.25},blob:{name:"recortada",width:200,height:100}},
    {x:0.5,y:0.1,w:0.2,h:0.3,rotation:90,crop:{x:0.1,y:0.2,w:0.4,h:0.5},blob:{name:"girada",width:100,height:200}},
    {x:0.2,y:0.4,w:0.2,h:0.2,crop:{x:0,y:0,w:2,h:1},blob:{name:"invalida"}},
    {x:0.3,y:0.4,w:0.2,h:0.2,blob:{name:"antiga"}}
  ]}]]);
  const {w,el,calls,created,docFor,settle}=await openAnnotated(t,{shelf});
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Livro.pdf"},
    sequence:[{kind:"answer",id:"corte",afterPage:0,title:"Corte"}],doc:docFor({1:[500,700]})};
  w.pdfAnnotated.connect({getBook:()=>book,hasUnsavedInk:()=>false,save:async()=>"folder"});
  el("export-pdf").click();
  await settle();
  assert.match(el("export-pdf-state").textContent,/pasta de destino/);
  assert.equal(created.length,1);
  const ops=created[0].__ops;
  const images=ops.filter(op=>op[0]==="drawImage");
  const byName=name=>images.find(op=>op[1]?.blob?.name===name);

  const cropped=byName("recortada");
  assert.equal(cropped.length,10);
  assert.ok(Math.abs(cropped[2]-50)<1e-9&&Math.abs(cropped[3]-50)<1e-9);
  assert.ok(Math.abs(cropped[4]-100)<1e-9&&Math.abs(cropped[5]-25)<1e-9);
  assert.ok(Math.abs(cropped[6]-100)<1e-9&&Math.abs(cropped[7]-140)<1e-9);
  assert.ok(Math.abs(cropped[8]-400)<1e-9&&Math.abs(cropped[9]-700)<1e-9);

  const rotated=byName("girada");
  assert.equal(rotated.length,10);
  assert.ok(Math.abs(rotated[2]-10)<1e-9&&Math.abs(rotated[3]-40)<1e-9);
  assert.ok(Math.abs(rotated[4]-40)<1e-9&&Math.abs(rotated[5]-100)<1e-9);
  assert.ok(Math.abs(rotated[6]+210)<1e-9&&Math.abs(rotated[7]+100)<1e-9);
  assert.ok(Math.abs(rotated[8]-420)<1e-9&&Math.abs(rotated[9]-200)<1e-9);

  assert.equal(byName("invalida").length,6);
  assert.equal(byName("antiga").length,6);
  assert.ok(ops.some(op=>op[0]==="rotate"&&op[1]===Math.PI/2));
});

test("trata ausência de PDF, tinta não salva, modo demo e limite de páginas",async t=>{
  const {w,el,state,calls,docFor}=await openAnnotated(t);
  const api=w.pdfAnnotated;
  api.connect();
  assert.equal(el("export-pdf").disabled,true);
  api.connect({getBook:()=>null,save:async()=>{calls.saves++;return "download";}});
  assert.equal(el("export-pdf").disabled,true);
  await api.exportNotebook();
  assert.match(el("export-pdf-state").textContent,/Abra um PDF/);
  let unsaved=false;
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Livro.pdf"},
    sequence:[{kind:"pdf",page:1}],doc:docFor({1:[500,700]})};
  api.connect({getBook:()=>book,hasUnsavedInk:()=>unsaved,save:async()=>{calls.saves++;return "download";}});
  assert.equal(el("export-pdf").disabled,false);
  unsaved=true;
  await api.exportNotebook();
  assert.match(el("export-pdf-state").textContent,/Salve a anotação/);
  unsaved=false;
  state.extensionDemoEnabled=true;
  await api.exportNotebook();
  assert.match(el("export-pdf-state").textContent,/Modo demo/);
  delete state.extensionDemoEnabled;
  book.sequence=Array.from({length:w.SoaaPdfAnnotated.MAX_PAGES+1},()=>({kind:"pdf",page:1}));
  await api.exportNotebook();
  assert.match(el("export-pdf-state").textContent,/limite/);
  assert.equal(calls.saves,0);
  assert.equal(el("export-pdf").disabled,false);
});

test("envia o PDF para pasta, fallback ou download e informa o resultado",async t=>{
  const {w,el,state,calls,docFor,settle}=await openAnnotated(t);
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Livro.pdf"},
    sequence:[{kind:"pdf",page:1}],doc:docFor({1:[500,700]})};
  let result="download";
  w.pdfAnnotated.connect({getBook:()=>book,hasUnsavedInk:()=>false,save:async blob=>{
    calls.saves++;
    assert.equal(blob.type,"application/pdf");
    return result;
  }});
  await w.pdfAnnotated.exportNotebook();
  assert.equal(el("export-pdf-state").textContent,"PDF anotado enviado para o download do navegador.");
  assert.equal(calls.clicks.length,1);
  assert.equal(calls.clicks[0].download,"Livro-anotado.pdf");
  assert.equal(calls.clicks[0].href,"blob:pdf-anotado");
  assert.ok(calls.revoked.includes("blob:pdf-anotado"));

  result="fallback";
  await w.pdfAnnotated.exportNotebook();
  assert.equal(el("export-pdf-state").textContent,"Não foi possível salvar na pasta escolhida. PDF baixado para Downloads.");
  assert.equal(calls.clicks.length,2);

  result="folder";
  await w.pdfAnnotated.exportNotebook();
  assert.equal(el("export-pdf-state").textContent,"PDF anotado salvo na pasta de destino: Livro-anotado.pdf.");
  assert.equal(calls.clicks.length,2);

  w.pdfAnnotated.connect({getBook:()=>book});
  await w.pdfAnnotated.exportNotebook();
  assert.equal(el("export-pdf-state").textContent,"PDF anotado enviado para o download do navegador.");
  assert.equal(calls.clicks.length,3);
  await settle();
});

test("ignora chamada concorrente e exporta folha extra branca sem mídia",async t=>{
  const shelf=new Map([["media:"+BOOK_KEY+":branco",{paper:"plain",items:[]}]]);
  const {w,el,calls,created,docFor,settle}=await openAnnotated(t,{shelf});
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Livro.pdf"},
    sequence:[{kind:"answer",id:"branco",afterPage:0,title:"Abertura"}],doc:docFor({1:[500,700]})};
  let saves=0;
  w.pdfAnnotated.connect({getBook:()=>book,hasUnsavedInk:()=>false,save:async()=>{saves++;return "folder";}});
  const first=w.pdfAnnotated.exportNotebook();
  const second=w.pdfAnnotated.exportNotebook();
  await Promise.all([first,second]);
  await settle();
  assert.equal(saves,1);
  assert.match(el("export-pdf-state").textContent,/pasta de destino/);
  assert.equal(calls.getPage.length,1);
  assert.equal(created.length,1);
  assert.equal(created[0].__ops.filter(op=>op[0]==="fillRect"&&op[1]==="#cad8eb").length,0);
});

test("preserva estado e informa falhas de imagem ou armazenamento",async t=>{
  const {w,el,calls,docFor,settle,setBlobNull,setFailShelf}=await openAnnotated(t);
  const book={key:BOOK_KEY,pagesReady:true,demo:false,meta:{title:"Livro.pdf"},
    sequence:[{kind:"pdf",page:1}],doc:docFor({1:[500,700]})};
  w.pdfAnnotated.connect({getBook:()=>book,hasUnsavedInk:()=>false,save:async()=>{
    calls.saves++;
    return "download";
  }});
  setBlobNull(true);
  await w.pdfAnnotated.exportNotebook();
  assert.match(el("export-pdf-state").textContent,/Não foi possível gerar a imagem desta página/);
  assert.equal(el("export-pdf").disabled,false);

  setBlobNull(false);
  setFailShelf(true);
  await w.pdfAnnotated.exportNotebook();
  assert.equal(el("export-pdf-state").textContent,
    "Não foi possível exportar o PDF anotado. Verifique o armazenamento local.");
  assert.equal(el("export-pdf").disabled,false);
  assert.equal(calls.saves,0);
  await settle();
});
