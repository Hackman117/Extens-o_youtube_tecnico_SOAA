"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

const settle=async(count=12)=>{for(let i=0;i<count;i++)await new Promise(resolve=>setImmediate(resolve));};

function pageContent(texts){
  return {items:texts.map((str,i)=>({
    str,
    transform:[1,0,0,1,10+i*30,50],
    width:Math.max(10,str.length*6),
    height:10
  }))};
}

async function openSearch(t){
  const {JSDOM}=require("jsdom");
  const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  const dom=new JSDOM(read("pdf-reader.html"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const w=dom.window,el=id=>w.document.getElementById(id);
  const calls=[];
  const ctx={
    fillStyle:"",
    clearRect(...args){calls.push(["clear",...args]);},
    fillRect(...args){calls.push(["fill",...args]);}
  };
  w.HTMLCanvasElement.prototype.getContext=()=>ctx;
  const navigated=[];
  vm.runInContext(read("pdf-search.js"),dom.getInternalVMContext(),{filename:path.join(__dirname,"..","pdf-search.js")});
  w.pdfSearch.connect(async page=>{navigated.push(page);});
  return {w,el,calls,navigated,dom};
}

test("normaliza busca, encontra ocorrências, calcula retângulos e itens de texto",()=>{
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM(fs.readFileSync(path.join(__dirname,"..","pdf-reader.html"),"utf8"),{url:"https://example.invalid/pdf-reader.html",runScripts:"outside-only"});
  dom.window.HTMLCanvasElement.prototype.getContext=()=>({clearRect(){},fillRect(){}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"..","pdf-search.js"),"utf8"),dom.getInternalVMContext(),{filename:path.join(__dirname,"..","pdf-search.js")});
  const search=dom.window.SoaaPdfSearch;
  assert.equal(search.normalizeQuery("  AÇÃO  "),"acao");
  assert.equal(search.normalizeQuery(null),"");
  assert.equal(search.normalizeQuery("  "),"");

  const hits=search.findTextHits("A ação é boa.\nAÇÃO!","acao");
  assert.equal(hits.length,2);
  assert.equal(hits[0].snippet,"A ação é boa. AÇÃO!");
  assert.match(hits[1].snippet,/AÇÃO/);
  assert.equal(hits[0].index,2);
  assert.equal(search.findTextHits("abc abc","abc").length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(search.findTextHits("texto",""))),[]);
  assert.deepEqual(JSON.parse(JSON.stringify(search.findTextHits(null,"x"))),[]);
  assert.deepEqual(JSON.parse(JSON.stringify(search.findTextHits("texto",null))),[]);

  const long="início ".repeat(20)+"palavra-chave"+" final ".repeat(20);
  const longHits=search.findTextHits(long,"palavra-chave");
  assert.equal(longHits.length,1);
  assert.match(longHits[0].snippet,/^… .*palavra-chave.* …$/);
  const atStart=search.findTextHits("palavra-chave"+" final ".repeat(30),"palavra-chave");
  assert.match(atStart[0].snippet,/^palavra-chave/);
  assert.doesNotMatch(atStart[0].snippet,/^…/);
  assert.match(atStart[0].snippet,/…$/);
  const atEnd=search.findTextHits("início ".repeat(30)+"palavra-chave","palavra-chave");
  assert.match(atEnd[0].snippet,/^… /);
  assert.doesNotMatch(atEnd[0].snippet,/…$/);

  const items=[
    null,
    {str:"",x:0,y:0,w:1,h:1},
    {str:"Ação",x:10,y:20,w:40,h:12},
    {str:"boa",x:60,y:20,w:30,h:12}
  ];
  const rects=search.matchRects(items,"acao boa");
  assert.deepEqual(JSON.parse(JSON.stringify(rects.map(r=>[r.x,r.y,r.w,r.h]))),[[10,20,40,12],[60,20,30,12]]);
  assert.deepEqual(JSON.parse(JSON.stringify(search.matchRects([{str:"ação ação",x:1,y:2,w:3,h:4}],"acao"))),[{x:1,y:2,w:3,h:4}]);
  assert.deepEqual(Array.from(search.matchRects(items,"inexistente")),[]);
  assert.deepEqual(Array.from(search.matchRects(items,"zzz")),[]);
  assert.deepEqual(JSON.parse(JSON.stringify(search.matchRects(null,"x"))),[]);
  assert.deepEqual(JSON.parse(JSON.stringify(search.matchRects(items,""))),[]);

  const screen=search.screenItems({
    items:[
      {str:"",transform:[1,0,0,1,0,0],width:10,height:10},
      {str:null,transform:[1,0,0,1,0,0],width:10,height:10},
      null,
      {str:"Sem transform"},
      {str:"Transform curto",transform:[1,0,0],width:10,height:10},
      {str:"Sem tamanho",transform:[1,0,0,1,10,20]},
      {str:"Origem",transform:[1,0,0,1,0,0],width:10,height:10},
      {str:"Oi",transform:[1,0,0,1,10,50],width:80,height:10}
    ]
  },{scale:2,convertToViewportPoint:(x,y)=>x===0?[0,0]:[x*2,700-y*2]});
  assert.deepEqual(JSON.parse(JSON.stringify(screen)),[
    {str:"Origem",x:0,y:0,w:20,h:20},
    {str:"Oi",x:20,y:580,w:160,h:20}
  ]);
  const scaled=search.screenItems({items:[{str:"Oi",transform:[1,0,0,1,10,20],width:10,height:10}]},{convertToViewportPoint:()=>[1,2]});
  assert.deepEqual(JSON.parse(JSON.stringify(scaled)),[{str:"Oi",x:1,y:2,w:10,h:10}]);
  assert.deepEqual(Array.from(search.screenItems(null,{scale:1})),[]);
  assert.deepEqual(Array.from(search.screenItems({items:null},{scale:1})),[]);
  assert.deepEqual(Array.from(search.screenItems({items:[{str:"X",transform:[1,0,0,1,0,0]}]},null)),[]);
  assert.deepEqual(Array.from(search.screenItems({items:[{str:"Oi",transform:[1,0,0,1,10,20],width:5,height:5}]},{scale:1,convertToViewportPoint:()=>null})),[]);
  dom.window.close();
});

test("busca no documento, navega pelos resultados, destaca a página e trata estados vazios",async t=>{
  const {w,el,calls,navigated,dom}=await openSearch(t);
  const input=el("pdf-search-input"),status=el("search-status");
  el("search-layer").width=500;
  el("search-layer").height=700;
  assert.equal(input.disabled,true);
  assert.equal(el("search-go").disabled,true);
  assert.equal(status.textContent,"Abra um PDF para buscar.");

  const book={
    key:"pdf-page:hash",
    pagesReady:true,
    sequence:[
      {kind:"pdf",page:1},
      {kind:"answer",id:"extra",afterPage:1,title:"Resolução"},
      {kind:"pdf",page:2}
    ],
    doc:{
      numPages:2,
      getPage:async page=>({getTextContent:async()=>pageContent(page===1?["Ação","boa"]:["Outra","ação"]),cleanup(){}})
    }
  };
  const viewport={scale:1,convertToViewportPoint:(x,y)=>[x,100-y]};
  const page1=await book.doc.getPage(1);
  const page2=await book.doc.getPage(2);

  el("search-go").onclick();
  await settle();
  assert.match(status.textContent,/Abra um PDF/);

  await w.pdfSearch.sync(book,1,page1,viewport);
  assert.equal(input.disabled,false);
  assert.equal(el("search-go").disabled,false);
  assert.equal(el("search-prev").disabled,true);
  assert.equal(el("search-next").disabled,true);
  assert.match(status.textContent,/Digite/);
  assert.equal(calls.at(-1)[0],"clear");

  input.value="   ";
  el("search-go").onclick();
  await settle();
  assert.match(status.textContent,/Digite/);

  input.value="acao";
  el("search-go").onclick();
  await settle(30);
  assert.deepEqual(navigated,[1]);
  assert.match(status.textContent,/2 ocorrências/);
  const results=()=>[...el("search-results").querySelectorAll("[data-result]")];
  assert.equal(results().length,2);
  assert.match(results()[0].textContent,/Página 1/);
  assert.match(results()[1].textContent,/Página 2/);
  assert.equal(results()[0].getAttribute("aria-current"),"true");
  assert.equal(el("search-prev").disabled,false);
  assert.equal(el("search-next").disabled,false);

  el("search-next").click();
  await settle();
  assert.deepEqual(navigated,[1,3]);
  assert.equal(results()[1].getAttribute("aria-current"),"true");
  el("search-prev").click();
  await settle();
  assert.deepEqual(navigated,[1,3,1]);
  el("search-prev").click();
  await settle();
  assert.deepEqual(navigated,[1,3,1,3]);
  el("search-results").onclick({target:results()[0]});
  await settle();
  assert.deepEqual(navigated,[1,3,1,3,1]);
  el("search-results").onclick({target:el("search-results")});
  await settle();
  assert.deepEqual(navigated,[1,3,1,3,1]);

  const beforeFills=calls.filter(call=>call[0]==="fill").length;
  await w.pdfSearch.sync(book,3,page2,viewport);
  const fills=calls.filter(call=>call[0]==="fill");
  assert.ok(fills.length>beforeFills,"a página com ocorrência deve destacar o texto");
  assert.equal(calls.at(-1)[0],"fill");
  await w.pdfSearch.sync(book,1,{getTextContent:async()=>{throw Error("texto indisponível");}},viewport);
  assert.equal(calls.at(-1)[0],"clear");

  input.value="inexistente";
  el("search-go").onclick();
  await settle(30);
  assert.match(status.textContent,/Nenhuma ocorrência/);
  assert.equal(results().length,0);
  assert.equal(el("search-prev").disabled,true);
  assert.equal(el("search-next").disabled,true);
  const beforeIgnore=navigated.length;
  el("search-prev").onclick({target:{}});
  el("search-next").onclick({target:{}});
  el("search-results").onclick({target:el("search-results")});
  el("search-results").onclick({target:{closest:()=>({dataset:{result:"99"}})}});
  const inputKey=new w.KeyboardEvent("keydown",{key:"a",cancelable:true});
  input.dispatchEvent(inputKey);
  assert.equal(inputKey.defaultPrevented,false);
  await settle();
  assert.equal(navigated.length,beforeIgnore);

  const scannedBook={...book,doc:{numPages:2,getPage:async()=>({getTextContent:async()=>({items:[]})})}};
  await w.pdfSearch.sync(scannedBook,1,{getTextContent:async()=>({items:[]})},viewport);
  input.value="x";
  el("search-go").onclick();
  await settle(30);
  assert.match(status.textContent,/OCR|Nenhum texto/);

  const errorBook={...book,key:"pdf-page:error",doc:{numPages:1,getPage:async()=>{throw Error("falha");}}};
  await w.pdfSearch.sync(errorBook,1,page1,viewport);
  input.value="falha";
  el("search-go").onclick();
  await settle(30);
  assert.match(status.textContent,/Não foi possível pesquisar/);
  assert.equal(el("search-go").disabled,false);

  const key=new w.KeyboardEvent("keydown",{key:"f",ctrlKey:true,cancelable:true});
  w.dispatchEvent(key);
  assert.equal(key.defaultPrevented,true);
  assert.equal(w.document.activeElement,input);
  input.value="acao";
  const metaKey=new w.KeyboardEvent("keydown",{key:"F",metaKey:true,cancelable:true});
  w.dispatchEvent(metaKey);
  assert.equal(metaKey.defaultPrevented,true);
  const otherKey=new w.KeyboardEvent("keydown",{key:"g",ctrlKey:true,cancelable:true});
  w.dispatchEvent(otherKey);
  assert.equal(otherKey.defaultPrevented,false);
  const enter=new w.KeyboardEvent("keydown",{key:"Enter",cancelable:true});
  input.dispatchEvent(enter);
  await settle(30);
  assert.equal(enter.defaultPrevented,true);
  assert.match(status.textContent,/ocorrência|Nenhuma|Não foi possível/);

  const nextBook={...book,key:"pdf-page:other"};
  await w.pdfSearch.sync(nextBook,1,page1,viewport);
  assert.equal(input.value,"");
  assert.equal(results().length,0);
  assert.match(status.textContent,/Digite/);

  await w.pdfSearch.sync(null,0,null,null);
  assert.equal(input.disabled,true);
  assert.equal(el("search-go").disabled,true);
  assert.equal(status.textContent,"Abra um PDF para buscar.");

  const noPdf=new w.KeyboardEvent("keydown",{key:"f",ctrlKey:true,cancelable:true});
  w.dispatchEvent(noPdf);
  assert.equal(noPdf.defaultPrevented,false);
  assert.equal(w.SoaaPdfSearch.normalizeQuery("AÇÃO"),"acao");
  assert.equal(typeof w.pdfSearch.sync,"function");
  dom.window.close();
});

test("trata itens sem texto, páginas sem conteúdo e navegação ausente",async t=>{
  const {w,el,navigated}=await openSearch(t);
  const viewport={scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  const book={
    key:"pdf-page:items",
    pagesReady:true,
    sequence:[{kind:"pdf",page:1},{kind:"pdf",page:2}],
    doc:{
      numPages:2,
      getPage:async page=>({getTextContent:async()=>page===1
        ? {items:[null,{str:null},{str:"Sem destaque"}]}
        : {items:[]}})
    }
  };
  await w.pdfSearch.sync(book,1,{getTextContent:async()=>({items:[]})},viewport);
  w.pdfSearch.connect(null);
  el("pdf-search-input").value="sem";
  el("search-go").onclick();
  await settle(30);
  assert.match(el("search-status").textContent,/1 ocorrência/);
  assert.match(el("search-results").textContent,/Página 1/);

  const noItems={
    ...book,
    key:"pdf-page:no-items",
    doc:{numPages:1,getPage:async()=>({getTextContent:async()=>({})})}
  };
  await w.pdfSearch.sync(noItems,1,{getTextContent:async()=>({items:[]})},viewport);
  el("pdf-search-input").value="x";
  el("search-go").onclick();
  await settle(30);
  assert.match(el("search-status").textContent,/Nenhum texto/);
  assert.deepEqual(navigated,[]);
});

test("cancela busca anterior e ignora resposta atrasada",async t=>{
  const {w,el,navigated}=await openSearch(t);
  let release;
  const slow=new Promise(resolve=>{release=resolve;});
  const book={
    key:"pdf-page:slow",
    pagesReady:true,
    sequence:[{kind:"pdf",page:1},{kind:"pdf",page:2}],
    doc:{
      numPages:2,
      getPage:async page=>({getTextContent:async()=>{
        if(page===1){await slow;return pageContent(["lenta"]);}
        return pageContent(["rápida"]);
      }})
    }
  };
  const viewport={scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  await w.pdfSearch.sync(book,1,{getTextContent:async()=>pageContent(["lenta"])},viewport);
  el("pdf-search-input").value="lenta";
  el("search-go").onclick();
  await settle(2);
  assert.equal(el("search-go").disabled,true);
  el("pdf-search-input").value="rápida";
  el("search-go").onclick();
  await settle(30);
  release();
  await settle(30);
  assert.equal(el("search-results").querySelectorAll("[data-result]").length,1);
  assert.match(el("search-results").textContent,/Página 2/);
  assert.match(el("search-status").textContent,/1 ocorrência/);
  assert.deepEqual(navigated,[2]);
});

test("ignora erro de busca substituída",async t=>{
  const {w,el,navigated}=await openSearch(t);
  let rejectFirst;
  const slowFailure=new Promise((_,reject)=>{rejectFirst=reject;});
  let call=0;
  const book={
    key:"pdf-page:stale-error",
    pagesReady:true,
    sequence:[{kind:"pdf",page:1}],
    doc:{
      numPages:1,
      getPage:async()=>{
        call++;
        if(call===1)return {getTextContent:async()=>{await slowFailure;}};
        return {getTextContent:async()=>pageContent(["ok"])};
      }
    }
  };
  const viewport={scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  await w.pdfSearch.sync(book,1,{getTextContent:async()=>pageContent(["ok"])},viewport);
  el("pdf-search-input").value="falha";
  el("search-go").onclick();
  await settle(2);
  el("pdf-search-input").value="ok";
  el("search-go").onclick();
  await settle(30);
  assert.match(el("search-status").textContent,/1 ocorrência/);
  rejectFirst(Error("falha atrasada"));
  await settle(30);
  assert.match(el("search-status").textContent,/1 ocorrência/);
  assert.equal(el("search-results").querySelectorAll("[data-result]").length,1);
  assert.deepEqual(navigated,[1]);
});

test("busca pelo texto selecionado reaproveita o campo e limita o termo",async t=>{
  const {w,el,navigated}=await openSearch(t);
  const input=el("pdf-search-input");
  assert.equal(await w.pdfSearch.searchText("Ação"),false);
  assert.equal(input.value,"");

  const book={
    key:"pdf-page:selection",
    pagesReady:true,
    sequence:[{kind:"pdf",page:1},{kind:"pdf",page:2}],
    doc:{
      numPages:2,
      getPage:async page=>({getTextContent:async()=>pageContent(page===1?["Ação","boa"]:["Outra"])})
    }
  };
  const viewport={scale:1,convertToViewportPoint:(x,y)=>[x,y]};
  const page1=await book.doc.getPage(1);
  await w.pdfSearch.sync(book,1,page1,viewport);
  for(const invalid of [null,undefined,42,"   "]){
    assert.equal(await w.pdfSearch.searchText(invalid),false);
    assert.equal(input.value,"");
  }
  assert.equal(await w.pdfSearch.searchText("  Ação  "),true);
  assert.equal(input.value,"Ação");
  assert.match(el("search-status").textContent,/1 ocorrência/);
  assert.deepEqual(navigated,[1]);

  assert.equal(await w.pdfSearch.searchText("x".repeat(2001)),true);
  assert.equal(input.value.length,2000);
  assert.match(el("search-status").textContent,/Nenhuma ocorrência/);
});

test("camada de destaques da busca é transparente e não cobre o PDF", () => {
  const { JSDOM } = require("jsdom");
  const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const html = read("pdf-reader.html").replace(
    /<link rel="stylesheet" href="pdf-reader\.css">/,
    () => "<style>" + read("pdf-reader.css") + "</style>"
  );
  const dom = new JSDOM(html, { url: "https://example.invalid/pdf-reader.html" });
  try {
    const { document } = dom.window;
    const styleOf = id => dom.window.getComputedStyle(document.getElementById(id));
    assert.notEqual(
      styleOf("sheet").backgroundColor,
      "rgba(0, 0, 0, 0)",
      "a página renderizada deve manter fundo visível"
    );
    for (const id of ["search-layer", "excerpt-layer", "media-layer", "ink-overlay"]) {
      const style = styleOf(id);
      assert.equal(style.position, "absolute", `#${id} deve ficar sobre a página`);
      assert.equal(
        style.backgroundColor,
        "rgba(0, 0, 0, 0)",
        `#${id} não deve cobrir o PDF com fundo opaco`
      );
    }
    const textLayer = styleOf("pdf-text-layer");
    assert.equal(textLayer.position, "absolute", "#pdf-text-layer deve ficar sobre a página");
    assert.equal(
      textLayer.backgroundColor,
      "rgba(0, 0, 0, 0)",
      "#pdf-text-layer não deve cobrir o PDF com fundo opaco"
    );
    assert.equal(textLayer.userSelect || textLayer.getPropertyValue("user-select"), "text");
  } finally {
    dom.window.close();
  }
});
