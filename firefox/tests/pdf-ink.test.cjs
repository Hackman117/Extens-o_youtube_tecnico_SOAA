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

test("pressão variável, ponto isolado e borracha parcial em folha vertical",()=>{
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
  const cut=ink.eraseAt(strokes,[35,10],2,5);
  assert.equal(cut.length,2);
  assert.deepEqual(cut[0].points.map(point=>point.slice(0,2)),[[10,10],[27,10]]);
  assert.ok(Math.abs(cut[0].points[1][2]-0.1425)<1e-9);
  assert.deepEqual(cut[1].points.map(point=>point.slice(0,2)),[[43,10],[50,10],[90,10],[100,10]]);
  assert.ok(Math.abs(cut[1].points[0][2]-0.1825)<1e-9);
  const remaining=ink.eraseAt(cut,[70,10],2,5);
  assert.equal(remaining.length,3);
  assert.deepEqual(remaining[2].points.map(point=>point.slice(0,2)),[[78,10],[90,10],[100,10]]);
  assert.deepEqual(JSON.parse(ink.serializePdfInk(strokes)).strokes,strokes);
});

test("borracha parcial recorta apenas o trecho tocado e preserva camadas não atingidas",()=>{
  const ink=api();
  const strokes=ink.normalizePdfInkStrokes([
    {mode:"pen",color:"#123456",width:0.006,points:[[200,100],[400,100],[600,100]]},
    {mode:"highlighter",color:"#44aaff",width:0.05,points:[[100,100],[300,100],[500,100]]},
    {mode:"pen",points:[[10,10]]},
    {mode:"pen",points:[[100,500],[200,500]]}
  ]);
  const before=JSON.parse(JSON.stringify(strokes));
  const result=ink.eraseAt(strokes,[400,100],2,20);
  assert.notEqual(result,strokes);
  assert.equal(result.length,6);
  assert.deepEqual(result[0].points,[[200,100],[377,100]]);
  assert.equal(result[0].mode,"pen");
  assert.equal(result[0].color,"#123456");
  assert.equal(result[0].width,0.006);
  assert.deepEqual(result[1].points,[[423,100],[600,100]]);
  assert.deepEqual(result[2].points,[[100,100],[300,100],[355,100]]);
  assert.equal(result[2].mode,"highlighter");
  assert.equal(result[2].color,"#44aaff");
  assert.equal(result[2].width,0.05);
  assert.deepEqual(result[3].points,[[445,100],[500,100]]);
  assert.equal(result[4],strokes[2]);
  assert.equal(result[5],strokes[3]);
  assert.deepEqual(JSON.parse(JSON.stringify(strokes)),before,"a borracha não deve alterar o histórico original");
});

test("borracha parcial respeita proporção vertical, pontos únicos e limites do traço",()=>{
  const ink=api();
  const vertical=ink.normalizePdfInkStrokes([{mode:"pen",points:[[100,100,0.2],[100,500,0.6],[100,900]]}]);
  const cut=ink.eraseAt(vertical,[100,500],2,20);
  assert.equal(cut.length,2);
  assert.deepEqual(cut[0].points.map(point=>point.slice(0,2)),[[100,100],[100,488.5]]);
  assert.ok(Math.abs(cut[0].points[1][2]-0.5885)<1e-9);
  assert.deepEqual(cut[1].points,[[100,511.5],[100,900]]);
  assert.equal(ink.eraseAt(vertical,[124,500],2,20),vertical,"fora do raio não deve alterar o traço");
  const far=ink.normalizePdfInkStrokes([{points:[[0,0],[10,0]]}]);
  assert.equal(ink.eraseAt(far,[100,0],1,10),far,"o segmento fora da área apagada permanece intacto");
  const duplicate=ink.normalizePdfInkStrokes([{points:[[10,10],[10,10]]}]);
  assert.equal(ink.eraseAt(duplicate,[500,500],1,1),duplicate);
  assert.deepEqual(ink.eraseAt(duplicate,[10,10],1,1),[]);
  const isolated=ink.normalizePdfInkStrokes([{points:[[50,50]]},{points:[[500,500]]}]);
  const removed=ink.eraseAt(isolated,[50,50],1,0);
  assert.equal(removed.length,1);
  assert.equal(removed[0],isolated[1]);
  const short=ink.normalizePdfInkStrokes([{points:[[100,100],[110,100]]}]);
  assert.deepEqual(ink.eraseAt(short,[105,100],1,20),[]);
});

test("identifica ferramentas de régua e formas básicas",()=>{
  const ink=api();
  for(const mode of ["line","arrow","rectangle","ellipse"]) assert.equal(ink.isShapeMode(mode),true);
  for(const mode of ["pen","highlighter","eraser","unknown",null,undefined]) assert.equal(ink.isShapeMode(mode),false);
});

test("gera régua, retângulo, elipse e seta em coordenadas normalizadas",()=>{
  const ink=api();
  assert.deepEqual(ink.shapePoints("pen",[0,0],[1,1]),[]);
  assert.deepEqual(ink.shapePoints("line",[-10,100.4],[1200,900.6]),[[0,100],[1000,901]]);
  assert.deepEqual(ink.shapePoints("rectangle",[100,200],[300,400]),
    [[100,200],[300,200],[300,400],[100,400],[100,200]]);
  const ellipse=ink.shapePoints("ellipse",[100,100],[500,300]);
  assert.equal(ellipse.length,41);
  assert.deepEqual(ellipse[0],[500,200]);
  assert.deepEqual(ellipse[10],[300,300]);
  assert.deepEqual(ellipse[20],[100,200]);
  assert.deepEqual(ellipse[30],[300,100]);
  assert.deepEqual(ellipse[40],[500,200]);
  assert.deepEqual(ink.shapePoints("arrow",[500,500],[900,500],2),
    [[500,500],[900,500],[878,505],[900,500],[878,495]]);
  const shortArrow=ink.shapePoints("arrow",[100,100],[120,100]);
  assert.deepEqual(shortArrow,[[100,100],[120,100],[114,103],[120,100],[114,97]]);
  assert.deepEqual(ink.shapePoints("arrow",[100,100],[120,100],0),shortArrow);
});

test("seleciona traços dentro do laço e calcula os limites",()=>{
  const ink=api();
  const polygon=[[50,50],[250,50],[250,250],[50,250]];
  assert.equal(ink.pointInPolygon([100,100],polygon),true);
  assert.equal(ink.pointInPolygon([300,300],polygon),false);
  assert.equal(ink.pointInPolygon([100,100],null),false);
  assert.equal(ink.pointInPolygon([100,100],[[0,0],[1,1]]),false);
  assert.equal(ink.pointInPolygon(null,polygon),false);
  const strokes=[
    {mode:"pen",color:"#111111",width:0.006,points:[[100,100],[200,100]]},
    {mode:"pen",color:"#222222",width:0.006,points:[[300,300]]},
    null,
    {mode:"highlighter",color:"#44aaff",width:0.05,points:[[10,10],[100,100]]},
    {mode:"pen",points:null}
  ];
  assert.deepEqual(ink.selectStrokes(strokes,polygon),[0,3]);
  assert.deepEqual(ink.selectStrokes(strokes,[[0,0],[1,1]]),[]);
  assert.deepEqual(ink.selectStrokes(strokes,null),[]);
  assert.deepEqual(ink.selectStrokes(null,polygon),[]);
  assert.deepEqual(ink.selectionBounds(strokes,[0,3]),[10,10,200,100]);
  assert.deepEqual(ink.selectionBounds(strokes,[1]),[300,300,300,300]);
  assert.equal(ink.selectionBounds(strokes,[]),null);
  assert.equal(ink.selectionBounds(strokes,[2,4,99]),null);
  assert.equal(ink.selectionBounds(null,[0]),null);
  assert.equal(ink.selectionBounds(strokes,null),null);
});

test("move traços selecionados preservando atributos e os demais traços",()=>{
  const ink=api();
  const original=[
    {mode:"pen",color:"#111111",width:0.006,points:[[100,100,0.4],[950,100,0.8]]},
    {mode:"highlighter",color:"#00aa00",width:0.04,points:[[300,300]]},
    {mode:"pen",color:"#222222",width:0.006,points:[[0,100]]}
  ];
  const before=JSON.parse(JSON.stringify(original));
  assert.equal(ink.translateStrokes(null,[0],10,10),null);
  assert.equal(ink.translateStrokes(original,null,10,10),original);
  assert.equal(ink.translateStrokes(original,[0],NaN,10),original);
  assert.equal(ink.translateStrokes(original,[0],10,Infinity),original);
  assert.equal(ink.translateStrokes(original,[0],0.4,0.4),original);
  assert.equal(ink.translateStrokes(original,[],10,10),original);
  const vertical=ink.translateStrokes(original,[1],0,10);
  assert.notEqual(vertical,original);
  assert.deepEqual(vertical[1].points,[[300,310]]);
  const moved=ink.translateStrokes(original,[0,2],60,-150);
  assert.notEqual(moved,original);
  assert.equal(moved[1],original[1]);
  assert.deepEqual(moved[0],{...original[0],points:[[160,0,0.4],[1000,0,0.8]]});
  assert.deepEqual(moved[2],{...original[2],points:[[60,0]]});
  assert.deepEqual(JSON.parse(JSON.stringify(original)),before,"mover não deve alterar o histórico original");
  const edge=[{mode:"pen",color:"#111111",width:0.006,points:[[1000,1000,0.5]]}];
  assert.equal(ink.translateStrokes(edge,[0],10,10),edge);
  const sideEdge=[{mode:"pen",color:"#111111",width:0.006,points:[[1000,100]]}];
  const nudged=ink.translateStrokes(sideEdge,[0],10,10);
  assert.notEqual(nudged,sideEdge);
  assert.deepEqual(nudged[0].points,[[1000,110]]);
});

test("desenha o contorno do laço e a caixa da seleção sem alterar o canvas ausente",()=>{
  const ink=api(), calls=[];
  const strokes=[{mode:"pen",color:"#111111",width:0.006,points:[[10,10],[200,100]]}];
  assert.equal(ink.drawSelection(null,strokes,[0]),false);
  assert.equal(ink.drawSelection({},strokes,[0]),false);
  assert.equal(ink.drawSelection({getContext:()=>null},strokes,[0]),false);
  const context={beginPath:()=>calls.push(["begin"]),moveTo:(...args)=>calls.push(["move",...args]),lineTo:(...args)=>calls.push(["line",...args]),stroke:()=>calls.push(["stroke",context.strokeStyle,context.lineWidth])};
  const canvas={width:500,height:700,getContext:()=>context};
  assert.equal(ink.drawSelection(canvas,strokes,[],[]),true);
  assert.equal(calls.length,0);
  assert.equal(ink.drawSelection(canvas,strokes,[0]),true);
  assert.deepEqual(calls.map(call=>call[0]),["begin","move","line","line","line","line","stroke"]);
  assert.deepEqual(calls[1],["move",1,1.4]);
  assert.deepEqual(calls[2],["line",104,1.4]);
  assert.deepEqual(calls[3],["line",104,75.6]);
  assert.equal(calls.at(-1)[1],"#2563eb");
  calls.length=0;
  assert.equal(ink.drawSelection(canvas,strokes,[],[[100,100],[200,200]]),true);
  assert.deepEqual(calls.map(call=>call[0]),["begin","move","line","stroke"]);
  calls.length=0;
  assert.equal(ink.drawSelection(canvas,strokes,[],[[100,100],[200,100],[200,200]]),true);
  assert.deepEqual(calls.map(call=>call[0]),["begin","move","line","line","line","stroke"]);
});
