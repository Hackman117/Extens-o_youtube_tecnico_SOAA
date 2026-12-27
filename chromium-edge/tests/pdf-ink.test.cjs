const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const sourcePath=path.join(__dirname,"..","pdf-ink.js");
require(sourcePath);
function api(){return globalThis.SoaaPdfInk;}

test("normaliza somente traços válidos, limita coordenadas, pontos e espessura",()=>{
  const ink=api();
  assert.deepEqual(JSON.parse(JSON.stringify(ink.normalizePdfInkStrokes(null))),[]);
  const result=ink.normalizePdfInkStrokes([
    null,"texto",{points:"não é lista"},{points:[["inválido",2],"ponto",[1]]},
    {color:"red",width:"inválida",points:[["-8","1200"],["não-numérico",5],[5,"não-numérico"],[8],"ponto inválido",[4,5,9]]},
    {color:42,width:0.006,points:[[7,8]]},
    {color:"#00aaff",width:0.5,points:[[10,20],[30,40]]},
    {color:"#123456",width:0.003,points:[[3,4]]}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),[
    {mode:"pen",color:"#d23b52",width:0.006,points:[[0,1000],[4,5]]},
    {mode:"pen",color:"#d23b52",width:0.006,points:[[7,8]]},
    {mode:"pen",color:"#00aaff",width:0.02,points:[[10,20],[30,40]]},
    {mode:"pen",color:"#123456",width:0.003,points:[[3,4]]}
  ]);
  assert.equal(ink.normalizePdfInkStrokes([{color:"#123456",width:0.001,points:[[1,1]]}])[0].width,0.002);
  assert.equal(ink.normalizePdfInkStrokes([{mode:"highlighter",color:"#44aaff",width:0.05,points:[[1,1]]}])[0].mode,"highlighter");
  assert.equal(ink.normalizePdfInkStrokes([{mode:"spray",points:[[1,1]]}])[0].mode,"pen");
  assert.equal(ink.normalizePdfInkStrokes([{mode:"highlighter",width:0.5,points:[[1,1]]}])[0].width,0.1);
  assert.equal(ink.normalizePdfInkStrokes(Array.from({length:101},()=>({points:Array.from({length:501},()=>[1,1])}))).length,100);
  assert.equal(ink.normalizePdfInkStrokes([{points:Array.from({length:501},()=>[1,1])}])[0].points.length,500);
});

test("cria chaves por arquivo e página e recusa referências inválidas",()=>{
  const ink=api();
  assert.equal(ink.pdfInkStorageKey("sha256:abc",12),"pdf-ink:sha256:abc:12");
  for(const [hash,page] of [["",1],[null,1],["hash",0],["hash",1.5],["hash","2"]]) assert.equal(ink.pdfInkStorageKey(hash,page),"");
});

test("serializa formato versionado dentro do limite ou sinaliza anotações grandes",()=>{
  const ink=api();
  const serialized=ink.serializePdfInk([{points:[[20,30],[40,50]]}]);
  assert.deepEqual(JSON.parse(serialized),{type:"soaa-pdf-ink",version:1,strokes:[{mode:"pen",color:"#d23b52",width:0.006,points:[[20,30],[40,50]]}]});
  assert.equal(ink.serializePdfInk([]),'{"type":"soaa-pdf-ink","version":1,"strokes":[]}');
  assert.equal(ink.serializePdfInk(Array.from({length:100},()=>({points:Array.from({length:500},(_,i)=>[i,i])}))),null);
});

test("desenha e limpa a camada, preservando compatibilidade com canvas indisponível",()=>{
  const ink=api(), calls=[];
  assert.equal(ink.drawPdfInk(null,[]),false);
  assert.equal(ink.drawPdfInk({},[]),false);
  assert.equal(ink.drawPdfInk({getContext:()=>null},[]),false);
  const context={clearRect:(...args)=>calls.push(["clear",...args]),beginPath:()=>calls.push(["begin"]),moveTo:(...args)=>calls.push(["move",...args]),lineTo:(...args)=>calls.push(["line",...args]),stroke:()=>calls.push(["stroke",context.globalAlpha,context.strokeStyle,context.lineWidth])};
  const canvas={width:500,height:700,getContext:()=>context};
  assert.equal(ink.drawPdfInk(canvas,[]),true);
  assert.equal(ink.drawPdfInk(canvas,[{points:[[50,60]]}]),true);
  assert.equal(ink.drawPdfInk(canvas,[{points:[[0,0],[1000,1000]]}]),true);
  assert.deepEqual(calls.slice(-5).map(call=>call[0]),["clear","begin","move","line","stroke"]);
  assert.deepEqual(calls.at(-3),["move",0,0]);
  assert.deepEqual(calls.at(-2),["line",500,700]);
  ink.drawPdfInk(canvas,[{mode:"highlighter",color:"#44aaff",width:0.05,points:[[0,0],[1000,1000]]}]);
  assert.deepEqual(calls.at(-1),["stroke",0.28,"#44aaff",25]);
  assert.equal(context.globalAlpha,1,"a transparência do marca-texto não pode vazar para outros traços");
});

test("pressão variável, ponto isolado e borracha por segmento em folha vertical",()=>{
  const ink=api(), widths=[];
  const context={clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){widths.push(this.lineWidth);}};
  const canvas={width:1000,height:2000,getContext:()=>context};
  const strokes=ink.normalizePdfInkStrokes([
    {mode:"pen",points:[[10,10,0.1],[50,10,0.2],[90,10,0.95],[100,10]]},
    {mode:"pen",points:[[35,10,0.2]]}
  ]);
  ink.drawPdfInk(canvas,strokes);
  assert.ok(widths[0]<widths[1]);
  assert.equal(widths.length,4);
  assert.equal(ink.eraseAt(strokes,[35,15],2,5),strokes);
  const remaining=ink.eraseAt(strokes,[35,10],2,5);
  assert.deepEqual(remaining,[strokes[0]]);
  assert.deepEqual(ink.eraseAt(remaining,[70,10],2,5),[]);
  assert.deepEqual(JSON.parse(ink.serializePdfInk(strokes)).strokes,strokes);
});
