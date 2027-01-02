"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=16)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};
const HASH="a".repeat(64);
const OTHER_HASH="b".repeat(64);
const FILE_HASH="sha256:"+HASH;
const plain=value=>JSON.parse(JSON.stringify(value));

function makeBook({hash=HASH,pages=3,name="Livro.pdf",demo=false,pagesReady=true}={}){
  const counters={getData:0,getPage:0};
  return {
    key:"pdf-page:"+hash,pagesReady,demo,
    meta:{fileHash:"sha256:"+hash,title:name,totalPages:pages},
    doc:{numPages:pages,
      getData(){counters.getData++;throw Error("PDF não deve ser lido");},
      getPage(){counters.getPage++;throw Error("páginas não devem ser lidas");}},
    counters
  };
}

function makeBackup(overrides={}){
  const hash=overrides.hash||HASH;
  return {
    type:"soaa-pdf-notebook",version:1,
    exportedAt:"2026-12-27T12:00:00.000Z",
    fileHash:"sha256:"+hash,title:"Livro.pdf",totalPages:3,
    local:{
      ["pdf-page:"+hash]:2,
      ["pdf-pages:"+hash]:[{id:"resumo",afterPage:1,title:"Resumo",text:"",strokes:[]}],
      ["pdf-notebook:"+hash]:{1:{note:"Olá",star:true},resumo:{note:"Na folha"}},
      ["pdf-tool-preferences:"+hash]:{mode:"highlighter",color:"#00aaee"},
      ["pdf-ink:"+hash+":1"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[10,20]]}],
      ["pdf-answer-ink:pdf-page:"+hash+":resumo"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[30,40]]}],
      ["pdf-excerpts:"+hash]:{1:[{id:"e1",text:"Ação boa",rects:[{x:0.1,y:0.2,w:0.3,h:0.1}]}]}
    },
    shelf:{
      ["media:pdf-page:"+hash+":1"]:{
        paper:"grid",
        items:[{x:0.1,y:0.2,w:0.3,h:0.4,locked:true,rotation:270,image:"data:image/png;base64,iVBORw0KGgo="}]
      },
      ["text:pdf-page:"+hash+":1"]:{
        items:[{id:"t1",text:"Olá",x:0.1,y:0.2,w:0.4,size:0.03,color:"#302742",font:"mono",align:"center",locked:true}]
      }
    },
    ...overrides
  };
}

function fakeFile(text,{size=Buffer.byteLength(text||""),name="backup.json",read}={}){
  return {
    name,size,
    async text(){if(read)return read();return text;}
  };
}

async function openBackup(t,{storage={},shelf={},estimate="default",book=null,connect=true}={}){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const local=new Map(Object.entries(storage));
  const store=new Map(Object.entries(shelf));
  const downloads=[],clicks=[];let revoked=0,confirmResult=true,reloadCalls=0,failReload=false;
  const failures={get:false,set:false,remove:false,shelfRead:false,shelfPut:false,shelfRemove:false,shelfKeys:false};
  const failed=name=>typeof failures[name]==="function"?failures[name]():failures[name];
  w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addEventListener(){},onchange:null});
  w.confirm=()=>confirmResult;
  w.setTimeout=run=>{run();return 0;};
  w.URL.createObjectURL=blob=>{downloads.push(blob);return "blob:backup";};
  w.URL.revokeObjectURL=()=>{revoked++;};
  w.HTMLAnchorElement.prototype.click=function(){clicks.push({download:this.download,href:this.href});};
  w.browser={storage:{local:{
    get:async keys=>{
      if(failed("get"))throw Error("leitura");
      if(keys==null)return Object.fromEntries(local);
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(local.has(key))result[key]=local.get(key);
      return result;
    },
    set:async patch=>{
      if(failed("set"))throw Error("gravação");
      for(const [key,value] of Object.entries(patch))local.set(key,value);
    },
    remove:async keys=>{
      if(failed("remove"))throw Error("remoção");
      for(const key of keys)local.delete(key);
    }
  }}};
  w.pdfShelf={
    keys:async()=>{if(failed("shelfKeys"))throw Error("chaves");return [...store.keys()];},
    read:async key=>{if(failed("shelfRead"))throw Error("leitura");return store.get(key);},
    put:async(key,value)=>{if(failed("shelfPut"))throw Error("gravação");store.set(key,value);},
    remove:async key=>{if(failed("shelfRemove"))throw Error("remoção");store.delete(key);}
  };
  const setEstimate=value=>{
    if(value==="default")value=async()=>({quota:10*1024*1024,usage:1024*1024});
    Object.defineProperty(w.navigator,"storage",{configurable:true,value:value===undefined?undefined:{estimate:value}});
  };
  setEstimate(estimate);
  const ctx=dom.getInternalVMContext();
  vm.runInContext(read("pdf-backup.js"),ctx,{filename:path.join(__dirname,"..","pdf-backup.js")});
  await settle();
  let currentBook=book;
  if(connect)w.pdfBackup.connect({
    getBook:()=>currentBook,
    reload:async()=>{reloadCalls++;if(failReload)throw Error("recarga");}
  });
  w.pdfBackup.refresh();
  const restore=async content=>{
    const file=typeof content==="string"?fakeFile(content):content;
    el("backup-file").onchange({target:{files:[file],value:""}});
    await settle();
  };
  return {
    w,el,local,store,downloads,clicks,restore,setEstimate,
    get revoked(){return revoked;},get reloadCalls(){return reloadCalls;},
    setBook:value=>{currentBook=value;w.pdfBackup.refresh();},
    setConfirm:value=>{confirmResult=value;},
    setFailReload:value=>{failReload=value;},
    setFailures:patch=>Object.assign(failures,patch),
    async exportCurrent(){
      const before=downloads.length;
      el("export-backup").click();
      await settle();
      return downloads.length>before?JSON.parse(await downloads.at(-1).text()):null;
    }
  };
}

test("exporta backup com folhas, imagens, notas, tinta e texto sem ler nem incluir o PDF",async t=>{
  const png=new Uint8Array([137,80,78,71,13,10,26,10]);
  const ctx=await openBackup(t,{
    storage:{
      ["pdf-page:"+HASH]:2,
      ["pdf-pages:"+HASH]:[{id:"resumo",afterPage:1,title:"Resumo",text:"",strokes:[]}],
      ["pdf-notebook:"+HASH]:{1:{note:"Olá",star:true},resumo:{note:"Na folha"}},
      ["pdf-tool-preferences:"+HASH]:{mode:"highlighter",color:"#00aaee"},
      ["pdf-ink:"+HASH+":1"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[10,20]]}],
      ["pdf-answer-ink:pdf-page:"+HASH+":resumo"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[30,40]]}],
      ["pdf-excerpts:"+HASH]:{1:[{id:"e1",text:"Ação boa",style:"underline",color:"green",rects:[{x:0.1,y:0.2,w:0.3,h:0.1}]}]},
      ["pdf-excerpts:"+OTHER_HASH]:{1:[{id:"outro",text:"Outro PDF",rects:[]}]},
      settings:{soaaToken:"segredo"},
      ["pdf-page:"+OTHER_HASH]:1,
      ["pdf-ink:"+OTHER_HASH+":1"]:[]
    },
    shelf:{
      ["media:pdf-page:"+HASH+":1"]:{paper:"lines",items:[{x:0.1,y:0.2,w:0.3,h:0.4}]},
      ["text:pdf-page:"+HASH+":1"]:{items:[{id:"t1",text:"Olá",x:0.1,y:0.2,w:0.4,size:0.03,color:"#302742",font:"serif",align:"right"}]},
      ["book:"+HASH]:{kind:"pdf-copy"},
      ["media:pdf-page:"+OTHER_HASH+":1"]:{paper:"plain",items:[]},
      "export-folder":{kind:"directory"}
    }
  });
  ctx.store.set("media:pdf-page:"+HASH+":1",{paper:"lines",items:[{x:0.1,y:0.2,w:0.3,h:0.4,locked:true,rotation:270,blob:new ctx.w.Blob([png],{type:"image/png"})}]});
  const book=makeBook();
  ctx.setBook(book);
  assert.equal(ctx.el("export-backup").disabled,false);
  assert.equal(ctx.el("backup-space").textContent,"Espaço disponível: 9,0 MB.");
  const exported=await ctx.exportCurrent();
  assert.equal(book.counters.getData,0);
  assert.equal(book.counters.getPage,0);
  assert.equal(ctx.clicks.length,1);
  assert.match(ctx.clicks[0].download,/^backup-soaa-[0-9a-f]{12}\.json$/);
  assert.equal(ctx.clicks[0].href,"blob:backup");
  assert.equal(ctx.revoked,1);
  assert.equal(exported.type,"soaa-pdf-notebook");
  assert.equal(exported.version,1);
  assert.equal(exported.fileHash,FILE_HASH);
  assert.equal(exported.title,"Livro.pdf");
  assert.equal(exported.totalPages,3);
  assert.ok(!Number.isNaN(Date.parse(exported.exportedAt)));
  assert.deepEqual(Object.keys(exported.local).sort(),[
    "pdf-answer-ink:pdf-page:"+HASH+":resumo",
    "pdf-excerpts:"+HASH,
    "pdf-ink:"+HASH+":1",
    "pdf-notebook:"+HASH,
    "pdf-page:"+HASH,
    "pdf-pages:"+HASH,
    "pdf-tool-preferences:"+HASH
  ].sort());
  assert.equal(exported.local["pdf-notebook:"+HASH].resumo.note,"Na folha");
  assert.equal(exported.local["pdf-excerpts:"+HASH][1][0].text,"Ação boa");
  assert.equal(exported.local["pdf-excerpts:"+HASH][1][0].style,"underline");
  assert.equal(exported.local["pdf-excerpts:"+HASH][1][0].color,"green");
  assert.deepEqual(Object.keys(exported.shelf).sort(),[
    "media:pdf-page:"+HASH+":1",
    "text:pdf-page:"+HASH+":1"
  ].sort());
  assert.equal(exported.shelf["media:pdf-page:"+HASH+":1"].paper,"lines");
  assert.equal(exported.shelf["media:pdf-page:"+HASH+":1"].items[0].image,"data:image/png;base64,iVBORw0KGgo=");
  assert.equal(exported.shelf["media:pdf-page:"+HASH+":1"].items[0].locked,true);
  assert.equal(exported.shelf["media:pdf-page:"+HASH+":1"].items[0].rotation,270);
  assert.equal(exported.shelf["text:pdf-page:"+HASH+":1"].items[0].font,"serif");
  assert.equal(exported.shelf["text:pdf-page:"+HASH+":1"].items[0].align,"right");
  assert.match(ctx.el("backup-state").textContent,/^Backup pronto: /);
  assert.ok(ctx.el("backup-state").textContent.includes(ctx.w.pdfBackup.formatBytes(Buffer.byteLength(JSON.stringify(exported)))));
  assert.match(ctx.el("backup-space").textContent,/Espaço disponível: 9,0 MB/);
});

test("restaura backup em outro perfil, substitui anotações, recarrega e trata cancelamento e falhas",async t=>{
  const backup=makeBackup();
  backup.shelf["media:pdf-page:"+HASH+":1"].items[0].image="data:image/png;base64,iVBORw0KGgo=";
  const content=JSON.stringify(backup);
  const ctx=await openBackup(t,{
    storage:{
      ["pdf-page:"+HASH]:1,
      ["pdf-excerpts:"+HASH]:{1:[{id:"antigo",text:"Antigo",rects:[]}]},
      ["pdf-ink:"+HASH+":9"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[1,2]]}],
      ["pdf-excerpts:"+OTHER_HASH]:{1:[{id:"manter",text:"Manter",rects:[]}]},
      ["pdf-ink:"+OTHER_HASH+":1"]:[],
      settings:{soaaToken:"manter"}
    },
    shelf:{
      ["text:pdf-page:"+HASH+":9"]:{items:[{id:"stale",text:"Antigo",x:0.1,y:0.2,w:0.4,size:0.03,color:"#302742"}]},
      ["text:pdf-page:"+OTHER_HASH+":1"]:{items:[]}
    },
    book:makeBook()
  });
  ctx.setConfirm(false);
  await ctx.restore(content);
  assert.equal(ctx.el("backup-state").textContent,"Restauração cancelada.");
  assert.equal(ctx.local.get("pdf-page:"+HASH),1);
  assert.equal(ctx.reloadCalls,0);

  ctx.setConfirm(true);
  await ctx.restore(content);
  assert.equal(ctx.local.get("pdf-ink:"+HASH+":9"),undefined);
  assert.equal(ctx.store.has("text:pdf-page:"+HASH+":9"),false);
  assert.equal(ctx.local.get("pdf-ink:"+OTHER_HASH+":1")!==undefined,true);
  assert.deepEqual(ctx.local.get("settings"),{soaaToken:"manter"});
  assert.equal(ctx.local.get("pdf-page:"+HASH),2);
  assert.deepEqual(plain(ctx.local.get("pdf-pages:"+HASH)),backup.local["pdf-pages:"+HASH]);
  assert.equal(ctx.local.get("pdf-notebook:"+HASH)[1].note,"Olá");
  assert.deepEqual(plain(ctx.local.get("pdf-excerpts:"+HASH)),backup.local["pdf-excerpts:"+HASH]);
  assert.ok(ctx.local.has("pdf-excerpts:"+OTHER_HASH));
  const restoredText=ctx.store.get("text:pdf-page:"+HASH+":1");
  assert.equal(restoredText.items[0].font,"mono");
  assert.equal(restoredText.items[0].align,"center");
  assert.equal(restoredText.items[0].text,"Olá");
  assert.equal(restoredText.items[0].locked,true);
  const restoredMedia=ctx.store.get("media:pdf-page:"+HASH+":1");
  assert.equal(restoredMedia.paper,"grid");
  assert.equal(restoredMedia.items[0].blob.type,"image/png");
  assert.equal(restoredMedia.items[0].locked,true);
  assert.equal(restoredMedia.items[0].rotation,270);
  const restoredBytes=new Uint8Array(await restoredMedia.items[0].blob.arrayBuffer());
  assert.deepEqual([...restoredBytes], [137,80,78,71,13,10,26,10]);
  assert.equal(ctx.reloadCalls,1);
  assert.match(ctx.el("backup-state").textContent,/^Backup restaurado: /);
  assert.match(ctx.el("backup-space").textContent,/Espaço disponível:/);

  ctx.setBook(null);
  await ctx.restore(content);
  assert.equal(ctx.reloadCalls,1);
  assert.match(ctx.el("backup-state").textContent,/Abra o mesmo PDF para ver o caderno/);

  ctx.setBook(makeBook());
  ctx.setFailReload(true);
  await ctx.restore(content);
  assert.equal(ctx.reloadCalls,2);
  assert.match(ctx.el("backup-state").textContent,/^Backup restaurado: /);
});

test("rejeita backups inválidos, arquivos grandes, modo demo e espaço insuficiente",async t=>{
  const valid=JSON.stringify(makeBackup());
  const ctx=await openBackup(t,{book:makeBook()});
  const state=()=>ctx.el("backup-state").textContent;
  const demoStorage=await openBackup(t,{book:makeBook(),storage:{extensionDemoEnabled:true}});
  assert.equal(demoStorage.el("backup-space").textContent,"Espaço disponível: 9,0 MB.");
  demoStorage.el("export-backup").click();
  await settle();
  assert.equal(demoStorage.el("backup-state").textContent,"Modo demo: backup indisponível.");
  assert.equal(demoStorage.clicks.length,0);
  await demoStorage.restore(valid);
  assert.equal(demoStorage.el("backup-state").textContent,"Modo demo: backup indisponível.");

  const tooBig=fakeFile("",{size:ctx.w.pdfBackup.MAX_BACKUP_BYTES+1,read:()=>{throw Error("não ler");}});
  ctx.el("backup-file").onchange({target:{files:[tooBig],value:""}});
  await settle();
  assert.match(state(),/^Backup muito grande/);
  assert.ok(state().includes(ctx.w.pdfBackup.formatBytes(ctx.w.pdfBackup.MAX_BACKUP_BYTES)));

  await ctx.restore(fakeFile("",{read:()=>{throw Error("falha");}}));
  assert.equal(state(),"Não foi possível ler o arquivo de backup.");

  await ctx.restore("{nao json");
  assert.equal(state(),"Arquivo de backup inválido: não é um JSON válido.");

  const cases=[
    [null,"Arquivo de backup inválido."],
    [[],"Arquivo de backup inválido."],
    [{...makeBackup(),type:"outro"},"Arquivo não é um backup de caderno do SOAA."],
    [{...makeBackup(),version:2},"Versão de backup não suportada."],
    [{...makeBackup(),fileHash:"md5:abc"},"Identificador do PDF inválido no backup."],
    [{...makeBackup(),local:null},"Dados locais inválidos no backup."],
    [{...makeBackup(),local:[]},"Dados locais inválidos no backup."],
    [{...makeBackup(),shelf:null},"Imagens ou textos inválidos no backup."],
    [{...makeBackup(),shelf:[]},"Imagens ou textos inválidos no backup."],
    [{...makeBackup(),local:{settings:{}}},"O backup contém uma chave não permitida."],
    [{...makeBackup(),local:{["pdf-ink:"+HASH+":0"]:[]}},"O backup contém uma chave não permitida."],
    [{...makeBackup(),local:{["pdf-answer-ink:pdf-page:"+HASH+":"]:[]}},"O backup contém uma chave não permitida."],
    [{...makeBackup(),shelf:{["book:"+HASH]:{}}},"O backup contém uma imagem ou texto não permitido."],
    [{...makeBackup(),shelf:{["text:pdf-page:"+HASH+":"]:{items:[]}}},"O backup contém uma imagem ou texto não permitido."],
    [{...makeBackup(),local:{["pdf-page:"+HASH]:0}},"Página inválida no backup."],
    [{...makeBackup(),local:{["pdf-page:"+HASH]:"2"}},"Página inválida no backup."],
    [{...makeBackup(),local:{["pdf-pages:"+HASH]:{}}},"Folhas extras inválidas no backup."],
    [{...makeBackup(),local:{["pdf-notebook:"+HASH]:[]}},"Notas inválidas no backup."],
    [{...makeBackup(),local:{["pdf-notebook:"+HASH]:null}},"Notas inválidas no backup."],
    [{...makeBackup(),local:{["pdf-tool-preferences:"+HASH]:[]}},"Preferências de ferramenta inválidas no backup."],
    [{...makeBackup(),local:{["pdf-tool-preferences:"+HASH]:null}},"Preferências de ferramenta inválidas no backup."],
    [{...makeBackup(),local:{["pdf-ink:"+HASH+":1"]:{}}},"Tinta inválida no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:null}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:"x"}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:[]}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{"0":[]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:"x"}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[null]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:["x"]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[[]]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:1,text:"x",rects:[]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:1,rects:[]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",rects:null}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",rects:[null]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",rects:["x"]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",rects:[[]]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",rects:[{x:"x",y:0,w:1,h:1}]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",style:"marker",rects:[]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",color:"purple",rects:[]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),local:{["pdf-excerpts:"+HASH]:{1:[{id:"e",text:"x",style:null,color:null,rects:[]}]}}},"Trechos destacados inválidos no backup."],
    [{...makeBackup(),shelf:{["text:pdf-page:"+HASH+":1"]:null}},"Caixa de texto inválida no backup."],
    [{...makeBackup(),shelf:{["text:pdf-page:"+HASH+":1"]:"x"}},"Caixa de texto inválida no backup."],
    [{...makeBackup(),shelf:{["text:pdf-page:"+HASH+":1"]:{}}},"Caixa de texto inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:null}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:"x"}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:Array.from({length:11},()=>({}))}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[null]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[[]]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1}]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:"x",y:0,w:1,h:1,image:"data:image/png;base64,AAAA"}]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1,locked:"yes",image:"data:image/png;base64,AAAA"}]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1,rotation:45,image:"data:image/png;base64,AAAA"}]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1,rotation:"90",image:"data:image/png;base64,AAAA"}]}}},"Imagem inválida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1,image:"data:text/html;base64,AAAA"}]}}},"Imagem corrompida no backup."],
    [{...makeBackup(),shelf:{["media:pdf-page:"+HASH+":1"]:{items:[{x:0,y:0,w:1,h:1,image:"data:image/png;base64,@@@"}]}}},"Imagem corrompida no backup."],
    [makeBackup({hash:OTHER_HASH}),"Este backup pertence a outro PDF. Abra o mesmo arquivo antes de restaurar."]
  ];
  for(const [raw,message] of cases){
    await ctx.restore(typeof raw==="string"?raw:JSON.stringify(raw));
    assert.equal(state(),message,JSON.stringify(raw)?.slice(0,140));
  }

  const shortage=await openBackup(t,{book:makeBook(),estimate:async()=>({quota:100,usage:99})});
  await shortage.restore(valid);
  assert.match(shortage.el("backup-state").textContent,/^Espaço insuficiente: o backup precisa de /);
  assert.ok(shortage.el("backup-state").textContent.includes("1 B"));
  assert.equal(shortage.reloadCalls,0);

  const noStorage=await openBackup(t,{estimate:null});
  assert.equal(noStorage.el("backup-space").textContent,"Espaço disponível: não informado pelo navegador.");
  const throwing=await openBackup(t,{estimate:async()=>{throw Error("sem api");}});
  assert.equal(throwing.el("backup-space").textContent,"Espaço disponível: não informado pelo navegador.");
  const invalid=await openBackup(t,{estimate:async()=>({quota:"x",usage:1})});
  assert.equal(invalid.el("backup-space").textContent,"Espaço disponível: não informado pelo navegador.");
});

test("trata falhas de exportação, mídia inválida, leitura de imagem e chamadas concorrentes",async t=>{
  const ctx=await openBackup(t,{book:makeBook()});
  const state=()=>ctx.el("backup-state").textContent;
  assert.equal(ctx.w.pdfBackup.formatBytes(0),"0 B");
  assert.equal(ctx.w.pdfBackup.formatBytes(512),"512 B");
  assert.equal(ctx.w.pdfBackup.formatBytes(1536),"1,5 KB");
  assert.equal(ctx.w.pdfBackup.formatBytes(1048576),"1,0 MB");
  assert.equal(ctx.w.pdfBackup.formatBytes(1073741824),"1,0 GB");
  assert.equal(ctx.w.pdfBackup.formatBytes(5*1073741824),"5,0 GB");
  assert.equal(ctx.w.pdfBackup.formatBytes(-1),"—");
  assert.equal(ctx.w.pdfBackup.formatBytes("x"),"—");
  assert.equal(await ctx.w.pdfBackup.availableBytes(),9*1024*1024);
  ctx.setEstimate(async()=>({quota:100,usage:200}));
  assert.equal(await ctx.w.pdfBackup.availableBytes(),0);
  ctx.setEstimate(async()=>null);
  assert.equal(await ctx.w.pdfBackup.availableBytes(),null);

  ctx.setBook(null);
  assert.equal(ctx.el("export-backup").disabled,true);
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Abra um PDF para exportar o backup.");
  ctx.setBook(makeBook());

  ctx.setFailures({get:true});
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Não foi possível exportar o backup. Verifique o armazenamento local.");
  ctx.setFailures({get:false});

  ctx.setEstimate(async()=>({quota:10*1024*1024,usage:1024*1024}));
  ctx.store.set("text:pdf-page:"+HASH+":1",{items:null});
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Caixa de texto inválida no caderno local.");
  ctx.store.delete("text:pdf-page:"+HASH+":1");

  ctx.store.set("media:pdf-page:"+HASH+":1",{items:null});
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Não foi possível ler as imagens do caderno.");

  ctx.store.set("media:pdf-page:"+HASH+":1",{paper:"other",items:[{x:0,y:0,w:1,h:1}]});
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Imagem inválida no caderno local.");

  ctx.store.set("media:pdf-page:"+HASH+":1",{paper:"plain",items:[{x:0,y:0,w:1,h:1,blob:new ctx.w.Blob(["x"],{type:"image/png"})}]});
  const OriginalReader=ctx.w.FileReader;
  ctx.w.FileReader=class{readAsDataURL(){this.onerror();}};
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Não foi possível ler uma imagem do caderno.");
  ctx.w.FileReader=OriginalReader;
  const plainExport=await ctx.exportCurrent();
  assert.equal(plainExport.shelf["media:pdf-page:"+HASH+":1"].paper,"plain");
  assert.equal(plainExport.shelf["media:pdf-page:"+HASH+":1"].items[0].rotation,0);
  assert.equal(plainExport.shelf["media:pdf-page:"+HASH+":1"].items[0].image,"data:image/png;base64,eA==");

  let fileClicks=0;
  ctx.el("backup-file").click=()=>{fileClicks++;};
  ctx.el("import-backup").click();
  assert.equal(fileClicks,1);

  let release;
  const held=new Promise(resolve=>{release=resolve;});
  const originalRead=ctx.w.pdfShelf.read;
  ctx.w.pdfShelf.read=async key=>{await held;return originalRead(key);};
  ctx.store.set("media:pdf-page:"+HASH+":1",{paper:"plain",items:[]});
  const first=ctx.w.pdfBackup.exportBackup();
  await ctx.w.pdfBackup.exportBackup();
  ctx.el("import-backup").onclick();
  await ctx.w.pdfBackup.restoreBackup(fakeFile("{}"));
  await ctx.w.pdfBackup.restoreBackup(null);
  release();
  await first;
  ctx.w.pdfShelf.read=originalRead;
  assert.equal(fileClicks,1);
});

test("recupera dados anteriores quando a restauração falha e trata falha da reversão",async t=>{
  const backup=makeBackup();
  delete backup.shelf["text:pdf-page:"+HASH+":1"];
  const content=JSON.stringify(backup);
  const baseStorage={
    ["pdf-page:"+HASH]:1,
    ["pdf-ink:"+HASH+":9"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[1,2]]}]
  };
  const baseShelf={
    ["text:pdf-page:"+HASH+":9"]:{items:[{id:"velho",text:"Antigo",x:0.1,y:0.2,w:0.4,size:0.03,color:"#302742"}]}
  };
  const ctx=await openBackup(t,{book:makeBook(),storage:baseStorage,shelf:baseShelf});
  const state=()=>ctx.el("backup-state").textContent;

  let setCalls=0;
  ctx.setFailures({set:()=>++setCalls===1});
  await ctx.restore(content);
  assert.equal(state(),"Não foi possível restaurar o backup. As anotações anteriores foram mantidas.");
  assert.equal(ctx.local.get("pdf-page:"+HASH),1);
  assert.ok(ctx.local.has("pdf-ink:"+HASH+":9"));
  assert.equal(ctx.local.has("pdf-ink:"+HASH+":1"),false);
  assert.equal(ctx.store.has("text:pdf-page:"+HASH+":9"),true);
  ctx.setFailures({set:false});

  let putCalls=0;
  ctx.setFailures({shelfPut:()=>++putCalls===1});
  await ctx.restore(content);
  assert.equal(state(),"Não foi possível restaurar o backup. As anotações anteriores foram mantidas.");
  assert.equal(ctx.local.get("pdf-page:"+HASH),1);
  assert.equal(ctx.store.has("media:pdf-page:"+HASH+":1"),false);
  assert.equal(ctx.store.has("text:pdf-page:"+HASH+":9"),true);

  ctx.setBook(makeBook());
  ctx.setFailures({shelfPut:true});
  await ctx.restore(content);
  assert.equal(state(),"Não foi possível restaurar o backup nem reverter todas as alterações. Verifique o armazenamento.");
  assert.equal(ctx.local.get("pdf-page:"+HASH),1);
  ctx.setFailures({shelfPut:false});

  ctx.setFailures({shelfKeys:true});
  await ctx.restore(content);
  assert.equal(state(),"Não foi possível restaurar o backup. Verifique o armazenamento local.");
  ctx.setFailures({shelfKeys:false});

  const validation=ctx.w.pdfBackup.validateBackup;
  assert.equal(validation({})?.ok,false);
  const valid=makeBackup();
  valid.shelf["media:pdf-page:"+HASH+":1"].paper="other";
  const checked=validation(valid);
  assert.equal(checked.ok,true);
  assert.equal(checked.shelf["media:pdf-page:"+HASH+":1"].paper,"plain");
  assert.equal(checked.shelf["media:pdf-page:"+HASH+":1"].items[0].locked,true);
  assert.equal(checked.shelf["media:pdf-page:"+HASH+":1"].items[0].rotation,270);
  const legacyMedia=makeBackup();
  delete legacyMedia.shelf["media:pdf-page:"+HASH+":1"].items[0].locked;
  delete legacyMedia.shelf["media:pdf-page:"+HASH+":1"].items[0].rotation;
  const legacyChecked=validation(legacyMedia);
  assert.equal(legacyChecked.ok,true);
  assert.equal(legacyChecked.shelf["media:pdf-page:"+HASH+":1"].items[0].locked,false);
  assert.equal(legacyChecked.shelf["media:pdf-page:"+HASH+":1"].items[0].rotation,0);
  const marked=makeBackup();
  marked.local["pdf-excerpts:"+HASH][1][0].style="strike";
  marked.local["pdf-excerpts:"+HASH][1][0].color="blue";
  const markedChecked=validation(marked);
  assert.equal(markedChecked.ok,true);
  assert.equal(markedChecked.backup.local["pdf-excerpts:"+HASH][1][0].style,"strike");
  assert.equal(markedChecked.backup.local["pdf-excerpts:"+HASH][1][0].color,"blue");
  assert.equal(legacyChecked.ok,true);
  const noNotebook=makeBackup();
  delete noNotebook.local["pdf-notebook:"+HASH];
  assert.equal(validation(noNotebook).ok,true);
});

test("PDF grande ou protegido não é lido para exportar nem restaurar, e restaura sem PDF aberto",async t=>{
  const bigBook=makeBook({pages:50000,name:"Protegido.pdf"});
  const backup=makeBackup();
  backup.local["pdf-ink:"+HASH+":49999"]=backup.local["pdf-ink:"+HASH+":1"];
  const ctx=await openBackup(t,{book:bigBook,storage:backup.local});
  const exported=await ctx.exportCurrent();
  assert.equal(exported.totalPages,50000);
  assert.equal(exported.title,"Protegido.pdf");
  assert.ok(exported.local["pdf-ink:"+HASH+":49999"]);
  assert.equal(bigBook.counters.getData,0);
  assert.equal(bigBook.counters.getPage,0);

  const content=JSON.stringify(backup);
  ctx.setBook(null);
  await ctx.restore(content);
  assert.equal(ctx.local.get("pdf-page:"+HASH),2);
  assert.equal(ctx.store.has("media:pdf-page:"+HASH+":1"),true);
  assert.match(ctx.el("backup-state").textContent,/Abra o mesmo PDF/);
  assert.equal(bigBook.counters.getData,0);
  assert.equal(bigBook.counters.getPage,0);
});

test("leitor com PDF aberto recarrega folhas, página, nota e tinta restauradas do backup",async t=>{
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const storage={},shelf=new Map();
  const bytes=new TextEncoder().encode("conteúdo pdf");
  const hash=require("node:crypto").createHash("sha256").update(Buffer.from(bytes)).digest("hex");
  const drawn=[];
  w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addEventListener(){},onchange:null});
  w.confirm=()=>true;
  w.setTimeout=run=>{run();return 0;};
  w.URL.createObjectURL=()=>"blob:backup";
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.HTMLCanvasElement.prototype.getContext=function(){
    if(!this.__ctx)this.__ctx={fillStyle:"",strokeStyle:"",lineWidth:1,globalAlpha:1,
      clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){drawn.push("stroke");},
      drawImage(){},strokeRect(){}};
    return this.__ctx;
  };
  w.HTMLCanvasElement.prototype.toBlob=()=>{};
  w.browser={storage:{local:{
    get:async keys=>{
      if(keys==null)return {...storage};
      const list=Array.isArray(keys)?keys:[keys],result={};
      for(const key of list)if(key in storage)result[key]=storage[key];
      return result;
    },
    set:async patch=>Object.assign(storage,patch),
    remove:async keys=>{for(const key of keys)delete storage[key];}
  }},runtime:{getURL:value=>value,sendMessage:async()=>({queued:true})}};
  Object.defineProperty(w,"crypto",{value:require("node:crypto").webcrypto});
  w.GlobalWorkerOptions={};
  w.pdfShelf={
    keys:async()=>[...shelf.keys()],
    read:async key=>shelf.get(key),
    put:async(key,value)=>{shelf.set(key,value);},
    remove:async key=>{shelf.delete(key);}
  };
  w.getDocument=()=>({promise:Promise.resolve({
    numPages:2,
    destroy(){},
    getPage:async()=>({
      getViewport:({scale=1}={})=>({scale,width:500*scale,height:700*scale}),
      render:()=>({promise:Promise.resolve()}),cleanup(){}
    })
  }),onPassword:null});
  for(const file of ["pdf-pages.js","pdf-tool-settings.js","pdf-ink.js","pdf-notebook.js","pdf-media.js","pdf-text.js","pdf-backup.js"])
    vm.runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(__dirname,"..",file)});
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm,""),dom.getInternalVMContext(),{filename:path.join(__dirname,"..","pdf-reader.js")});
  await settle();
  w.pdfRecent={track:async()=>{}};
  await el("file").onchange({target:{files:[{name:"Livro.pdf",arrayBuffer:async()=>bytes.buffer.slice(0)}]}});
  await settle();
  assert.equal(el("name").textContent,"Livro.pdf");
  assert.equal(el("export-backup").disabled,false);
  assert.equal(el("page").value,"1");
  assert.equal(el("total").textContent,"2");

  const backup={
    type:"soaa-pdf-notebook",version:1,exportedAt:new Date().toISOString(),
    fileHash:"sha256:"+hash,title:"Livro.pdf",totalPages:2,
    local:{
      ["pdf-page:"+hash]:2,
      ["pdf-pages:"+hash]:[{id:"resumo",afterPage:1,title:"Resumo",text:"",strokes:[]}],
      ["pdf-notebook:"+hash]:{2:{note:"Nota restaurada",star:true}},
      ["pdf-ink:"+hash+":2"]:[{mode:"pen",color:"#d23b52",width:0.006,points:[[100,200],[300,400]]}]
    },
    shelf:{
      ["text:pdf-page:"+hash+":2"]:{items:[{id:"t1",text:"Texto restaurado",x:0.1,y:0.2,w:0.4,size:0.03,color:"#302742"}]}
    }
  };
  const content=JSON.stringify(backup);
  el("backup-file").onchange({target:{files:[fakeFile(content,{name:"backup.json"})],value:""}});
  await settle(24);
  assert.match(el("backup-state").textContent,/^Backup restaurado: /);
  assert.equal(el("status").textContent,"Caderno restaurado a partir do backup.");
  assert.equal(el("total").textContent,"3");
  assert.equal(el("page").value,"3");
  assert.match(el("page-list").textContent,/1 · Resumo/);
  assert.equal(el("origin-page").textContent,"PDF 2 de 2");
  assert.equal(el("page-note").value,"Nota restaurada");
  assert.ok(drawn.includes("stroke"));
  assert.equal(shelf.get("text:pdf-page:"+hash+":2").items[0].text,"Texto restaurado");

  const noSavedPage=JSON.parse(content);
  noSavedPage.local={["pdf-page:"+hash]:999};
  noSavedPage.shelf={};
  el("backup-file").onchange({target:{files:[fakeFile(JSON.stringify(noSavedPage),{name:"sem-pagina.json"})],value:""}});
  await settle(24);
  assert.equal(el("total").textContent,"2");
  assert.equal(el("page").value,"2");
  assert.equal(shelf.has("text:pdf-page:"+hash+":2"),false);
});

test("exporta, restaura e valida o recorte de imagens no backup",async t=>{
  const ctx=await openBackup(t,{book:makeBook()});
  const png=new Uint8Array([137,80,78,71,13,10,26,10]);
  ctx.store.set("media:pdf-page:"+HASH+":1",{paper:"plain",items:[
    {x:0.1,y:0.1,w:0.4,h:0.3,locked:false,rotation:90,crop:{x:0.25,y:0.1,w:0.5,h:0.6},blob:new ctx.w.Blob([png],{type:"image/png"})},
    {x:0.2,y:0.2,w:0.2,h:0.2,blob:new ctx.w.Blob([png],{type:"image/png"})}
  ]});
  const exported=await ctx.exportCurrent();
  const exportedItems=exported.shelf["media:pdf-page:"+HASH+":1"].items;
  assert.deepEqual(plain(exportedItems[0].crop),{x:0.25,y:0.1,w:0.5,h:0.6});
  assert.equal(exportedItems[0].rotation,90);
  assert.equal(exportedItems[0].locked,false);
  assert.deepEqual(plain(exportedItems[1].crop),{x:0,y:0,w:1,h:1});

  const valid=makeBackup();
  valid.shelf["media:pdf-page:"+HASH+":1"].items[0].crop={x:0.1,y:0.2,w:0.5,h:0.6};
  const checked=ctx.w.pdfBackup.validateBackup(valid);
  assert.equal(checked.ok,true);
  assert.deepEqual(plain(checked.shelf["media:pdf-page:"+HASH+":1"].items[0].crop),{x:0.1,y:0.2,w:0.5,h:0.6});
  const legacy=makeBackup();
  delete legacy.shelf["media:pdf-page:"+HASH+":1"].items[0].crop;
  const legacyChecked=ctx.w.pdfBackup.validateBackup(legacy);
  assert.equal(legacyChecked.ok,true);
  assert.deepEqual(plain(legacyChecked.shelf["media:pdf-page:"+HASH+":1"].items[0].crop),{x:0,y:0,w:1,h:1});

  const invalidCrops=[
    null,"texto",{x:0,y:0,w:1},{x:-0.1,y:0,w:0.5,h:0.5},
    {x:0,y:0,w:0,h:0.5},{x:0,y:0,w:0.5,h:0},
    {x:0.6,y:0,w:0.5,h:0.5},{x:0,y:0.6,w:0.5,h:0.5},
    {x:"0",y:0,w:0.5,h:0.5}
  ];
  for(const crop of invalidCrops){
    const raw=makeBackup();
    raw.shelf["media:pdf-page:"+HASH+":1"].items[0].crop=crop;
    const result=ctx.w.pdfBackup.validateBackup(raw);
    assert.equal(result.ok,false,JSON.stringify(crop));
    assert.equal(result.error,"Imagem inválida no backup.");
  }

  ctx.setBook(makeBook());
  await ctx.restore(JSON.stringify(valid));
  const restored=ctx.store.get("media:pdf-page:"+HASH+":1");
  assert.deepEqual(plain(restored.items[0].crop),{x:0.1,y:0.2,w:0.5,h:0.6});
  assert.equal(restored.items[0].rotation,270);
  assert.equal(restored.items[0].locked,true);
});

test("tolera armazenamento vazio, metadados incompletos e ausência de callbacks",async t=>{
  const ctx=await openBackup(t,{book:makeBook()});
  const state=()=>ctx.el("backup-state").textContent;
  const originalGet=ctx.w.browser.storage.local.get;
  ctx.w.browser.storage.local.get=async keys=>keys===null?null:originalGet(keys);

  ctx.setBook({key:"pdf-page:"+HASH,pagesReady:true,doc:{numPages:1},
    meta:{fileHash:FILE_HASH,title:null}});
  const exported=await ctx.exportCurrent();
  assert.equal(exported.title,"Documento");
  assert.deepEqual(exported.local,{});
  assert.deepEqual(exported.shelf,{});
  assert.match(state(),/^Backup pronto: /);

  ctx.setBook({key:"pdf-page:"+HASH,pagesReady:true,doc:{numPages:1},meta:{}});
  ctx.el("export-backup").click();
  await settle();
  assert.equal(state(),"Abra um PDF para exportar o backup.");

  ctx.setBook(makeBook());
  const restored=ctx.w.pdfBackup.restoreBackup(fakeFile(JSON.stringify(makeBackup())));
  await restored;
  await settle();
  assert.match(state(),/^Backup restaurado: /);
  assert.equal(ctx.local.get("pdf-page:"+HASH),2);

  ctx.w.pdfBackup.connect();
  assert.equal(ctx.el("export-backup").disabled,true);
  await ctx.w.pdfBackup.exportBackup();
  assert.equal(state(),"Abra um PDF para exportar o backup.");
  ctx.w.browser.storage.local.get=originalGet;
});
