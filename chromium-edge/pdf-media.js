"use strict";

(() => {
  const el = id => document.getElementById(id);
  const layer = el("media-layer");
  const ctx = layer.getContext("2d");
  const message = text => { el("media-state").textContent = text; };
  const demoPages = new Map();
  const history = [];
  let key, demo, page, selected, drag, editing, busy = false, ready = false;
  let items = [], paper = "plain";
  const selectedItem = () => items[selected];
  const clamp = (n,max) => Math.max(0,Math.min(n,max));
  const snapshot = () => ({paper,items:items.map(item=>({...item}))});
  function paint(out = ctx) {
    const {width:w,height:h} = layer;
    if (out === ctx) ctx.clearRect(0,0,w,h);
    if (paper !== "plain") {
      out.fillStyle = "#cad8eb";
      const step = Math.max(16,Math.round(w / 28));
      for (let y=step;y<h;y+=step) out.fillRect(0,y,w,1);
      if (paper==="grid") for (let x=step;x<w;x+=step) out.fillRect(x,0,1,h);
    }
    for (const item of items) {
      out.drawImage(item.bitmap,item.x*w,item.y*h,item.w*w,item.h*h);
    }
    if (out === ctx && editing && selectedItem()) {
      const item = selectedItem();
      ctx.strokeStyle = "#794bc3";
      ctx.lineWidth = Math.max(2,w/350);
      ctx.strokeRect(item.x*w,item.y*h,item.w*w,item.h*h);
    }
  }
  function controls() {
    const disabled = !ready || busy;
    for (const id of ["add-image","export-sheet","print-sheet","paper","image-size","delete-image","image-index"]) el(id).disabled = disabled;
    el("media-undo").disabled = disabled || !history.length;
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
    items = data.items;
    paper = data.paper;
    selected = items.length-1;
    if (!items.length) editing=false;
    controls();
    paint();
  }
  async function persist(before,undo=false) {
    busy=true;
    controls();
    message("Salvando…");
    try {
      const data = {paper,items:items.map(({x,y,w,h,blob})=>({x,y,w,h,blob}))};
      if (demo) demoPages.set(key,data);
      else {
        const state = await browser.storage.local.get("extensionDemoEnabled");
        if (state.extensionDemoEnabled) throw Error();
        await pdfShelf.put(key,data);
      }
      if (undo) history.pop();
      else {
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
    const ratio = item.bitmap.height / item.bitmap.width * layer.width / layer.height;
    item.w = Math.min(fraction,1/ratio);
    item.h = item.w*ratio;
    item.x = clamp(item.x,1-item.w);
    item.y = clamp(item.y,1-item.h);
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
      const item={x:0,y:0,blob,bitmap:await createImageBitmap(blob)};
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
    controls();
    paint();
  }
  el("edit-image").onclick=()=>{
    if (!editing && el("ink-toggle").getAttribute("aria-pressed")==="true") el("ink-toggle").click();
    setEditing(!editing);
  };
  el("ink-toggle").addEventListener("click",()=>{if(editing)setEditing(false);});
  el("image-index").onchange=e=>{selected=Number(e.target.value);controls();paint();};
  el("image-size").onchange=e=>{
    const before=snapshot();
    resize(selectedItem(),Number(e.target.value)/100);
    paint();
    void persist(before);
  };
  el("paper").onchange=e=>{
    const before=snapshot();
    paper=e.target.value;
    paint();
    void persist(before);
  };
  el("delete-image").onclick=()=>{
    const before=snapshot();
    items.splice(selected,1);
    restore({items,paper});
    void persist(before);
  };
  el("media-undo").onclick=()=>{
    const before=snapshot();
    restore(history.at(-1));
    void persist(before,true);
  };
  function coordinates(e) {
    const r=layer.getBoundingClientRect();
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  }
  layer.onpointerdown=e=>{
    if (!editing || drag || busy || e.button!==0) return;
    const [x,y]=coordinates(e);
    const index=items.findLastIndex(i=>x>=i.x && x<=i.x+i.w && y>=i.y && y<=i.y+i.h);
    if (index<0) return;
    selected=index;
    layer.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:x-items[index].x,y:y-items[index].y,before:snapshot()};
    controls();
    paint();
  };
  layer.onpointermove=e=>{
    if (!drag || e.pointerId!==drag.id) return;
    const [x,y]=coordinates(e);
    const item=selectedItem();
    item.x=clamp(x-drag.x,1-item.w);
    item.y=clamp(y-drag.y,1-item.h);
    paint();
  };
  layer.onpointerup=layer.onpointercancel=layer.onlostpointercapture=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const before=drag.before;
    drag=null;
    if (e.type==="pointerup") void persist(before);
    else restore(before);
  };
  el("export-sheet").onclick=()=>{
    const canvas=document.createElement("canvas");
    canvas.width=layer.width;
    canvas.height=layer.height;
    const out=canvas.getContext("2d");
    out.drawImage(el("sheet"),0,0);
    paint(out);
    globalThis.pdfText?.paint?.(out,canvas.width,canvas.height);
    out.drawImage(el("ink-overlay"),0,0);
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
