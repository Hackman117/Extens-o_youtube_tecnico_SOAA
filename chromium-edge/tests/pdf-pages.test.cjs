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
