"use strict";

(() => {
  const el = id => document.getElementById(id);
  const rotationApi = globalThis.SoaaPdfRotation;
  const currentRotation = () => rotationApi ? rotationApi.currentRotation() : 0;
  const layer = el("media-layer");
  const ctx = layer.getContext("2d");
  const message = text => { el("media-state").textContent = text; };
  const demoPages = new Map();
  const history = [];
  const redo = [];
  let key, demo, page, selected, drag, editing, busy = false, ready = false;
  let cropping = false, cropDrag = null;
  let items = [], paper = "plain";
  const selectedItem = () => items[selected];
  const clamp = (n,max) => Math.max(0,Math.min(n,max));
  const ROTATIONS = [0,90,180,270];
  const normalizeRotation = value => ROTATIONS.includes(value) ? value : 0;
  const validCrop = value => {
    const x=value?.x, y=value?.y, w=value?.w, h=value?.h;
    return [x,y,w,h].every(Number.isFinite) &&
      [x>=0,y>=0,w>0,h>0,x+w<=1+1e-9,y+h<=1+1e-9].every(Boolean);
  };
  const normalizeCrop = value => validCrop(value)
    ? {x:value.x,y:value.y,w:value.w,h:value.h}
    : {x:0,y:0,w:1,h:1};
  const hasCrop = value => {
    const c=normalizeCrop(value);
    return c.x+c.y+(1-c.w)+(1-c.h)>1e-9;
  };
  const INVERSE_CROP = [
    (x,y)=>[x,y],
    (x,y)=>[y,1-x],
    (x,y)=>[1-x,1-y],
    (x,y)=>[1-y,x]
  ];
  const FORWARD_CROP = [
    (u,v)=>[u,v],
    (u,v)=>[1-v,u],
    (u,v)=>[1-u,1-v],
    (u,v)=>[v,1-u]
  ];
  function cropBounds(map,x,y,w,h) {
    const xs=[map(x,y)[0],map(x+w,y)[0],map(x,y+h)[0],map(x+w,y+h)[0]];
    const ys=[map(x,y)[1],map(x+w,y)[1],map(x,y+h)[1],map(x+w,y+h)[1]];
    const minX=Math.min(...xs), minY=Math.min(...ys);
    return [minX,minY,Math.max(...xs)-minX,Math.max(...ys)-minY];
  }
  const snapshot = () => ({paper,items:items.map(item=>({...item}))});
  function drawItem(out,item,width,height) {
    const x=item.x*width, y=item.y*height, w=item.w*width, h=item.h*height;
    const rotation=normalizeRotation(item.rotation);
    const hasSource=hasCrop(item.crop);
    const crop=normalizeCrop(item.crop);
    const source=hasSource?[crop.x*item.bitmap.width,crop.y*item.bitmap.height,crop.w*item.bitmap.width,crop.h*item.bitmap.height]:null;
    if (!rotation) {
      if (hasSource) out.drawImage(item.bitmap,...source,x,y,w,h);
      else out.drawImage(item.bitmap,x,y,w,h);
      return;
    }
    out.save();
    out.translate(x+w/2,y+h/2);
    out.rotate(rotation*Math.PI/180);
    const swapped=rotation%180!==0;
    const dw=swapped?h:w, dh=swapped?w:h;
    if (hasSource) out.drawImage(item.bitmap,...source,-dw/2,-dh/2,dw,dh);
    else out.drawImage(item.bitmap,-dw/2,-dh/2,dw,dh);
    out.restore();
  }
  function paint(out = ctx) {
    const {width:w,height:h} = layer;
    if (out === ctx) ctx.clearRect(0,0,w,h);
    if (paper !== "plain") {
      out.fillStyle = "#cad8eb";
      const step = Math.max(16,Math.round(w / 28));
      for (let y=step;y<h;y+=step) out.fillRect(0,y,w,1);
      if (paper==="grid") for (let x=step;x<w;x+=step) out.fillRect(x,0,1,h);
    }
    for (const item of items) drawItem(out,item,w,h);
    if (out === ctx && editing && selectedItem()) {
      const item = selectedItem();
      ctx.strokeStyle = "#794bc3";
      ctx.lineWidth = Math.max(2,w/350);
      ctx.strokeRect(item.x*w,item.y*h,item.w*w,item.h*h);
      if (cropping && cropDrag) {
        const x=item.x*w+Math.min(cropDrag.sx,cropDrag.x)*item.w*w;
        const y=item.y*h+Math.min(cropDrag.sy,cropDrag.y)*item.h*h;
        const rw=Math.abs(cropDrag.x-cropDrag.sx)*item.w*w;
        const rh=Math.abs(cropDrag.y-cropDrag.sy)*item.h*h;
        ctx.strokeStyle="#d23b52";
        ctx.strokeRect(x,y,rw,rh);
      }
    }
  }
  function controls() {
    const disabled = !ready || busy;
    const item = selectedItem();
    const locked = !!item?.locked;
    for (const id of ["add-image","export-sheet","print-sheet","paper","image-index"]) el(id).disabled = disabled;
    el("image-size").disabled = disabled || !item || locked;
    el("image-rotate").disabled = disabled || !item || locked;
    el("image-crop").disabled = disabled || !item || locked;
    el("image-crop").textContent = cropping ? "Cancelar recorte" : "Recortar figura";
    el("image-crop").setAttribute("aria-pressed",String(cropping));
    el("image-crop-reset").disabled = disabled || !item || locked || !hasCrop(item.crop);
    el("delete-image").disabled = disabled || !item || locked;
    const index = selected;
    el("image-front").disabled = disabled || !item || locked || index === items.length - 1;
    el("image-back").disabled = disabled || !item || locked || index === 0;
    el("image-lock").disabled = disabled || !item;
    el("image-lock").textContent = locked ? "Desafixar figura" : "Fixar figura";
    el("image-lock").setAttribute("aria-pressed", String(locked));
    el("media-undo").disabled = disabled || !history.length;
    el("media-redo").disabled = disabled || !redo.length;
    el("edit-image").disabled = disabled || !items.length;
    el("edit-image").setAttribute("aria-pressed",String(editing));
    el("media-edit").hidden = !editing;
    el("paper").value = paper;
    layer.classList.toggle("moving",editing);
    el("image-index").replaceChildren(...items.map((item,i)=>new Option("Imagem "+(i+1),String(i))));
    el("image-index").value = String(selected);
    if (selectedItem()) el("image-size").value = Math.round(selectedItem().w*100);
  }
  function restore(data) {
    cropping=false;
    cropDrag=null;
    items = data.items.map(item => ({...item, locked: item.locked === true, rotation: normalizeRotation(item.rotation), crop: normalizeCrop(item.crop)}));
    paper = data.paper;
    selected = items.length-1;
    if (!items.length) editing=false;
    controls();
    paint();
  }
  async function persist(before,action) {
    busy=true;
    controls();
    message("Salvando…");
    try {
      const data = {paper,items:items.map(({x,y,w,h,blob,locked,rotation,crop})=>({x,y,w,h,blob,locked:locked===true,rotation:normalizeRotation(rotation),crop:normalizeCrop(crop)}))};
      if (demo) demoPages.set(key,data);
      else {
        const state = await browser.storage.local.get("extensionDemoEnabled");
        if (state.extensionDemoEnabled) throw Error();
        await pdfShelf.put(key,data);
      }
      if (action==="undo") {
        history.pop();
        redo.push(before);
      } else {
        if (action==="redo") redo.pop();
        else redo.length=0;
        history.push(before);
        if (history.length>8) history.shift();
      }
      message(demo ? "Salvo nesta sessão." : "Salvo neste navegador.");
    } catch {
      restore(before);
      message("Falha ao salvar. Alteração revertida.");
    } finally { busy=false; controls(); }
  }
  function resize(item, fraction) {
    const swapped=normalizeRotation(item.rotation)%180!==0;
    const crop=normalizeCrop(item.crop);
    const cw=crop.w*item.bitmap.width, ch=crop.h*item.bitmap.height;
    const ratio = (swapped ? cw / ch : ch / cw) * layer.width / layer.height;
    item.w = Math.min(fraction,1/ratio);
    item.h = item.w*ratio;
    item.x = clamp(item.x,1-item.w);
    item.y = clamp(item.y,1-item.h);
  }
  function rotateItem(item) {
    const centerX=item.x+item.w/2, centerY=item.y+item.h/2;
    const w=item.h*layer.height/layer.width, h=item.w*layer.width/layer.height;
    const fit=Math.min(1,1/w,1/h);
    item.rotation=(normalizeRotation(item.rotation)+90)%360;
    item.w=w*fit;
    item.h=h*fit;
    item.x=clamp(centerX-item.w/2,1-item.w);
    item.y=clamp(centerY-item.h/2,1-item.h);
  }
  function applyCrop(item,su,sv,sw,sh) {
    const crop=normalizeCrop(item.crop);
    const [u,v,uw,vh]=cropBounds(INVERSE_CROP[normalizeRotation(item.rotation)/90],su,sv,sw,sh);
    const x=clamp(crop.x+u*crop.w,1);
    const y=clamp(crop.y+v*crop.h,1);
    item.crop={x,y,w:Math.min(1-x,uw*crop.w),h:Math.min(1-y,vh*crop.h)};
    item.x+=su*item.w;
    item.y+=sv*item.h;
    item.w*=sw;
    item.h*=sh;
  }
  function restoreCrop(item) {
    const crop=normalizeCrop(item.crop);
    const idx=normalizeRotation(item.rotation)/90;
    const [sx,sy]=cropBounds(FORWARD_CROP[idx],crop.x,crop.y,crop.w,crop.h);
    const swapped=idx%2===1;
    const fw=item.w/(swapped?crop.h:crop.w);
    const fh=item.h/(swapped?crop.w:crop.h);
    const fit=Math.min(1,1/fw,1/fh);
    const w=fw*fit, h=fh*fit;
    item.crop={x:0,y:0,w:1,h:1};
    item.w=w;
    item.h=h;
    item.x=clamp(item.x-sx*fw,1-w);
    item.y=clamp(item.y-sy*fh,1-h);
  }
  function setCropping(value) {
    cropping=value;
    cropDrag=null;
    controls();
    paint();
    if (value) message("Arraste sobre a figura para definir o recorte.");
  }
  async function insert(file) {
    if (!ready || busy || !file) return;
    if (items.length>=10) return message("Limite de 10 imagens por página.");
    if (!["image/jpeg","image/webp","image/png"].includes(file.type) || file.size>10485760)
      return message("Escolha PNG, JPEG ou WebP de até 10 MB.");
    busy=true;
    controls();
    const before=snapshot();
    try {
      const original = await createImageBitmap(file);
      const scale = Math.min(1,1800/Math.max(original.width,original.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1,Math.round(original.width*scale));
      canvas.height = Math.max(1,Math.round(original.height*scale));
      canvas.getContext("2d").drawImage(original,0,0,canvas.width,canvas.height);
      original.close();
      const blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      const item={x:0,y:0,blob,bitmap:await createImageBitmap(blob),locked:false,rotation:0,crop:{x:0,y:0,w:1,h:1}};
      resize(item,0.62);
      item.x=(1-item.w)/2;
      item.y=(1-item.h)/2;
      selected=items.push(item)-1;
      paint();
      await persist(before);
    } catch {
      busy=false;
      restore(before);
      message("Imagem inválida ou ilegível.");
    }
  }
  el("add-image").onclick=()=>el("image-file").click();
  el("image-file").onchange=event=>{
    const file=event.target.files[0];
    event.target.value="";
    void insert(file);
  };
  document.addEventListener("paste",event=>{
    if (!ready || event.target.closest?.("textarea,input,[contenteditable]")) return;
    const file=Array.from(event.clipboardData.files).find(file=>file.type.startsWith("image/"));
    if (file) {event.preventDefault();void insert(file);}
  });
  function setEditing(value) {
    editing=value;
    cropping=false;
    cropDrag=null;
    controls();
    paint();
  }
  el("edit-image").onclick=()=>{
    if (!editing && el("ink-toggle").getAttribute("aria-pressed")==="true") el("ink-toggle").click();
    setEditing(!editing);
  };
  el("ink-toggle").addEventListener("click",()=>{if(editing)setEditing(false);});
  el("image-index").onchange=e=>{selected=Number(e.target.value);cropping=false;cropDrag=null;controls();paint();};
  el("image-size").onchange=e=>{
    const item=selectedItem();
    if (!item || item.locked || busy) return;
    const before=snapshot();
    resize(item,Number(e.target.value)/100);
    paint();
    void persist(before);
  };
  el("paper").onchange=e=>{
    const before=snapshot();
    paper=e.target.value;
    paint();
    void persist(before);
  };
  el("image-rotate").onclick=()=>{
    if (!ready || busy) return;
    const item=selectedItem();
    if (!item || item.locked) return;
    const before=snapshot();
    rotateItem(item);
    controls();
    paint();
    void persist(before);
  };
  el("image-crop").onclick=()=>{
    if (!ready || busy) return;
    const item=selectedItem();
    if (!item || item.locked) return;
    setCropping(!cropping);
  };
  el("image-crop-reset").onclick=()=>{
    if (!ready || busy) return;
    const item=selectedItem();
    if (!item || item.locked || !hasCrop(item.crop)) return;
    const before=snapshot();
    restoreCrop(item);
    controls();
    paint();
    void persist(before);
  };
  el("delete-image").onclick=()=>{
    const item=selectedItem();
    if (!item || item.locked || busy) return;
    cropping=false;
    cropDrag=null;
    const before=snapshot();
    items.splice(selected,1);
    restore({items,paper});
    void persist(before);
  };
  function moveImage(direction) {
    if (!ready || busy) return;
    const item = selectedItem();
    if (!item || item.locked) return;
    cropping=false;
    cropDrag=null;
    const from = selected;
    const to = direction === "front" ? items.length - 1 : 0;
    if (from === to) return;
    const before = snapshot();
    items.splice(from, 1);
    items.splice(to, 0, item);
    selected = to;
    controls();
    paint();
    void persist(before);
  }
  el("image-front").onclick=()=>moveImage("front");
  el("image-back").onclick=()=>moveImage("back");
  el("image-lock").onclick=()=>{
    if (!ready || busy) return;
    const item=selectedItem();
    if (!item) return;
    cropping=false;
    cropDrag=null;
    const before=snapshot();
    item.locked=!item.locked;
    controls();
    paint();
    void persist(before);
  };
  el("media-undo").onclick=()=>{
    if (!history.length || busy) return;
    const before=snapshot();
    restore(history.at(-1));
    void persist(before,"undo");
  };
  el("media-redo").onclick=()=>{
    if (!redo.length || busy) return;
    const before=snapshot();
    restore(redo.at(-1));
    void persist(before,"redo");
  };
  function coordinates(e) {
    const r=layer.getBoundingClientRect();
    const rotation=currentRotation();
    if(rotation){
      const point=rotationApi.clientToLocal(r,rotation,e.clientX,e.clientY);
      return [point.x,point.y];
    }
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  }
  layer.onpointerdown=e=>{
    if (!editing || drag || busy || e.button!==0) return;
    const [x,y]=coordinates(e);
    if (cropping) {
      const item=selectedItem();
      const u=(x-item.x)/item.w, v=(y-item.y)/item.h;
      if (u<0||u>1||v<0||v>1) return;
      layer.setPointerCapture(e.pointerId);
      cropDrag={id:e.pointerId,sx:u,sy:v,x:u,y:v};
      paint();
      return;
    }
    const index=items.findLastIndex(i=>x>=i.x && x<=i.x+i.w && y>=i.y && y<=i.y+i.h);
    if (index<0) return;
    selected=index;
    if (items[index].locked) { controls(); paint(); return; }
    layer.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:x-items[index].x,y:y-items[index].y,before:snapshot()};
    controls();
    paint();
  };
  layer.onpointermove=e=>{
    if (cropDrag && e.pointerId===cropDrag.id) {
      const item=selectedItem();
      const [x,y]=coordinates(e);
      cropDrag.x=clamp((x-item.x)/item.w,1);
      cropDrag.y=clamp((y-item.y)/item.h,1);
      paint();
      return;
    }
    if (!drag || e.pointerId!==drag.id) return;
    const [x,y]=coordinates(e);
    const item=selectedItem();
    item.x=clamp(x-drag.x,1-item.w);
    item.y=clamp(y-drag.y,1-item.h);
    paint();
  };
  layer.onpointerup=layer.onpointercancel=layer.onlostpointercapture=e=>{
    if (cropDrag && cropDrag.id===e.pointerId) {
      const state=cropDrag;
      cropDrag=null;
      if (e.type!=="pointerup") {paint();return;}
      const su=Math.min(state.sx,state.x), sv=Math.min(state.sy,state.y);
      const sw=Math.abs(state.x-state.sx), sh=Math.abs(state.y-state.sy);
      if (sw<0.02 || sh<0.02) {paint();return;}
      const item=selectedItem();
      const before=snapshot();
      applyCrop(item,su,sv,sw,sh);
      cropping=false;
      controls();
      paint();
      void persist(before);
      return;
    }
    if (!drag || drag.id!==e.pointerId) return;
    const before=drag.before;
    drag=null;
    if (e.type==="pointerup") void persist(before);
    else restore(before);
  };
  el("export-sheet").onclick=()=>{
    let canvas=document.createElement("canvas");
    canvas.width=layer.width;
    canvas.height=layer.height;
    const out=canvas.getContext("2d");
    out.drawImage(el("sheet"),0,0);
    paint(out);
    globalThis.pdfText?.paint?.(out,canvas.width,canvas.height);
    out.drawImage(el("ink-overlay"),0,0);
    const rotation=currentRotation();
    if(rotation) canvas=rotationApi.rotateCanvas(canvas,rotation);
    const name="pagina-"+page+".png";
    canvas.toBlob(blob=>{
      if (!blob) return message("Não foi possível gerar a imagem.");
      const download=()=>{
        const a=document.createElement("a");
        a.href=URL.createObjectURL(blob);
        a.download=name;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      };
      const saving=globalThis.pdfExport?.save?.(blob,name) ?? Promise.resolve("download");
      void saving.then(result=>{
        if (result==="folder") return message(name+" salvo em "+globalThis.pdfExport.folderName()+".");
        download();
        message(result==="fallback"
          ? "Não foi possível salvar na pasta escolhida. Baixado para Downloads."
          : "Página PNG enviada para o download do navegador.");
      });
    });
  };
  window.addEventListener("beforeprint",()=>{if(editing)setEditing(false);});
  el("print-sheet").onclick=()=>{setEditing(false);window.print();};
  window.addEventListener("beforeunload",e=>{
    if (busy || drag) {e.preventDefault();e.returnValue=true;}
  });
  globalThis.pdfMedia={
    canLeave() {
      if (busy || drag) message("Aguarde o fim da edição.");
      return !busy && !drag;
    },
    async open(book,n) {
      ready=false;
      page=n;
      demo=book.demo;
      const row=book.sequence[n-1];
      key="media:"+book.key+":"+(row.id||row.page);
      layer.width=el("sheet").width;
      layer.height=el("sheet").height;
      el("paper-choice").hidden=!row.id;
      history.length=0;
      redo.length=0;
      editing=false;
      restore({items:[],paper:"plain"});
      message("");
      try {
        if (!book.pagesReady) throw Error();
        const saved=demo ? demoPages.get(key) : await pdfShelf.read(key);
        if (saved) {
          const decoded=await Promise.all(saved.items.map(async item=>({...item,bitmap:await createImageBitmap(item.blob)})));
          restore({items:decoded,paper:row.id?saved.paper:"plain"});
        }
        ready=true;
        controls();
      } catch {message("Não foi possível abrir as imagens desta página.");}
    }
  };
})();
