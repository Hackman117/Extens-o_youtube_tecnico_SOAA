const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");

const sourcePath=path.join(__dirname,"..","pdf-pages.js");
require(sourcePath);
const pages=globalThis.SoaaPdfPages;

test("insere folhas de resposta na posição entre páginas físicas",()=>{
  const sequence=pages.buildPdfPageSequence(3,[
    {id:"answer-a",afterPage:1,title:"Questão 1"},
    {id:"answer-b",afterPage:1,title:"Rascunho"},
    {id:"answer-c",afterPage:0,title:"Antes do livro"}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(sequence)),[
    {kind:"answer",id:"answer-c",afterPage:0,title:"Antes do livro",text:"",strokes:[]},
    {kind:"pdf",page:1},
    {kind:"answer",id:"answer-a",afterPage:1,title:"Questão 1",text:"",strokes:[]},
    {kind:"answer",id:"answer-b",afterPage:1,title:"Rascunho",text:"",strokes:[]},
    {kind:"pdf",page:2},{kind:"pdf",page:3}
  ]);
});

test("valida, deduplica e limita folhas salvas e usa um item válido ao recuperar página",()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(pages.normalizePdfInsertions(null,3))),[]);
  const normalized=pages.normalizePdfInsertions([
    null,{id:"",afterPage:1},{id:"bad-anchor",afterPage:4},{id:"float",afterPage:1.5},
    {id:"ok",afterPage:2,title:"  Resposta  ",text:" resposta ",strokes:[{points:[[1,2]]}]},
    {id:"ok",afterPage:0,title:"Duplicata"},{id:"empty",afterPage:0}
  ],3);
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)),[
    {id:"ok",afterPage:2,title:"Resposta",text:"resposta",strokes:[{points:[[1,2]]}]},
    {id:"empty",afterPage:0,title:"Folha de resposta",text:"",strokes:[]}
  ]);
  assert.equal(pages.normalizePdfInsertions([{id:"x",afterPage:0}],0).length,0);
  assert.equal(pages.normalizePdfInsertions(Array.from({length:120},(_,index)=>({id:`p-${index}`,afterPage:1})),3).length,100);
  const sequence=pages.buildPdfPageSequence(3,normalized);
  assert.equal(pages.sequenceIndexForPdfPage(sequence,1),2);
  assert.equal(pages.sequenceIndexForPdfPage(sequence,2),3);
  assert.equal(pages.sequenceIndexForPdfPage(sequence,99),0);
  assert.equal(pages.sequenceIndexForPdfPage([],2),0);
});

test("cria chave estável de folhas por hash do arquivo",()=>{
  assert.equal(pages.insertionStorageKey("sha256:abc"),"pdf-pages:sha256:abc");
  assert.equal(pages.insertionStorageKey("  "),"");
  assert.equal(pages.insertionStorageKey(null),"");
});

test("recusa sequência sem páginas e identificadores não textuais",()=>{
  assert.deepEqual(pages.buildPdfPageSequence(0,[]),[]);
  assert.deepEqual(pages.normalizePdfInsertions([{id:42,afterPage:0}],1),[]);
});

test("move folhas extras entre páginas, preserva conteúdo e recusa limites",()=>{
  const items=[
    {id:"a",afterPage:1,title:"A"},
    {id:"b",afterPage:1,title:"B",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"c",afterPage:2,title:"C"}
  ];
  const plain=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(pages.movePdfInsertion(items,3,"a",1)),[
    {id:"b",afterPage:1,title:"B",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"a",afterPage:1,title:"A",text:"",strokes:[]},
    {id:"c",afterPage:2,title:"C",text:"",strokes:[]}
  ]);
  assert.deepEqual(plain(pages.movePdfInsertion(items,3,"a",-1)),[
    {id:"a",afterPage:0,title:"A",text:"",strokes:[]},
    {id:"b",afterPage:1,title:"B",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"c",afterPage:2,title:"C",text:"",strokes:[]}
  ]);
  const beforePage=plain(pages.movePdfInsertion(items,3,"a",-1));
  assert.deepEqual(plain(pages.movePdfInsertion(beforePage,3,"a",1)),[
    {id:"a",afterPage:1,title:"A",text:"",strokes:[]},
    {id:"b",afterPage:1,title:"B",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"c",afterPage:2,title:"C",text:"",strokes:[]}
  ]);
  const crossedPage=plain(pages.movePdfInsertion(items,3,"a",1));
  assert.deepEqual(plain(pages.movePdfInsertion(crossedPage,3,"a",1)).map(item=>[item.id,item.afterPage]),[
    ["b",1],["a",2],["c",2]
  ]);
  assert.equal(pages.movePdfInsertion([{id:"x",afterPage:0}],2,"x",-1),null);
  assert.equal(pages.movePdfInsertion([{id:"x",afterPage:2}],2,"x",1),null);
  assert.equal(pages.movePdfInsertion(items,3,"ausente",1),null);
  assert.equal(pages.movePdfInsertion(items,3,"a",0),null);
  assert.equal(pages.movePdfInsertion(items,3,null,1),null);
  assert.equal(pages.movePdfInsertion(null,3,"a",1),null);
});

test("renomeia folha existente preservando conteúdo e normaliza o título",()=>{
  const items=[
    {id:"a",afterPage:1,title:"A",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"b",afterPage:2,title:"B"}
  ];
  const plain=value=>JSON.parse(JSON.stringify(value));
  const renamed=pages.renamePdfInsertion(items,3," a ","  Conta 1  ");
  assert.deepEqual(plain(renamed),[
    {id:"a",afterPage:1,title:"Conta 1",text:"nota",strokes:[{points:[[1,2]]}]},
    {id:"b",afterPage:2,title:"B",text:"",strokes:[]}
  ]);
  assert.equal(renamed[0].text,"nota");
  assert.deepEqual(plain(pages.renamePdfInsertion(items,3,"a","   "))[0].title,"Folha de resposta");
  assert.equal(pages.renamePdfInsertion(items,3,"a",null)[0].title,"Folha de resposta");
  assert.equal(pages.renamePdfInsertion(items,3,"a",42)[0].title,"42");
  assert.equal(pages.renamePdfInsertion(items,3,"a","x".repeat(200))[0].title.length,150);
  assert.equal(pages.renamePdfInsertion(items,3,42,"Título"),null);
  assert.equal(pages.renamePdfInsertion(items,3,"  ","Título"),null);
  assert.equal(pages.renamePdfInsertion(items,3,"ausente","Título"),null);
  assert.equal(pages.renamePdfInsertion(null,3,"a","Título"),null);
  assert.equal(pages.renamePdfInsertion(items,0,"a","Título"),null);
});

test("remove e restaura folha na mesma posição sem duplicar identificador",()=>{
  const items=[
    {id:"a",afterPage:1,title:"A"},
    {id:"b",afterPage:1,title:"B",text:"conteúdo",strokes:[{points:[[3,4]]}]},
    {id:"c",afterPage:2,title:"C"}
  ];
  const removed=pages.removePdfInsertion(items,3,"b");
  assert.deepEqual(removed.items.map(item=>item.id),["a","c"]);
  assert.equal(removed.removed.index,2);
  assert.deepEqual(JSON.parse(JSON.stringify(removed.removed.row)),{
    id:"b",afterPage:1,title:"B",text:"conteúdo",strokes:[{points:[[3,4]]}]
  });
  const restored=pages.restorePdfInsertion(removed.items,3,removed.removed);
  assert.deepEqual(restored.map(item=>[item.id,item.afterPage]),[
    ["a",1],["b",1],["c",2]
  ]);
  assert.equal(restored[1].text,"conteúdo");
  assert.deepEqual(JSON.parse(JSON.stringify(restored[1].strokes)),[{points:[[3,4]]}]);
  assert.equal(pages.removePdfInsertion(items,3,"ausente"),null);
  assert.equal(pages.removePdfInsertion(items,3,"  "),null);
  assert.equal(pages.removePdfInsertion(items,3,null),null);
  assert.equal(pages.removePdfInsertion(null,3,"a"),null);
  assert.equal(pages.restorePdfInsertion(removed.items,3,{...removed.removed,index:-1}),null);
  assert.equal(pages.restorePdfInsertion(removed.items,3,{...removed.removed,index:99}),null);
  assert.equal(pages.restorePdfInsertion(removed.items,3,{...removed.removed,index:1.5}),null);
  assert.equal(pages.restorePdfInsertion(removed.items,3,null),null);
  assert.equal(pages.restorePdfInsertion(restored,3,removed.removed),null);
  assert.equal(pages.restorePdfInsertion(removed.items,3,{index:0,row:{id:"",afterPage:1}}),null);
  assert.equal(pages.restorePdfInsertion(null,0,removed.removed),null);
});
