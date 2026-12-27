"use strict";

(() => {
  const el = id=>document.getElementById(id);
  const dialog=el("recent-dialog");
  const state=text=>{el("recent-state").textContent=text;};
  const key="pdfRecentV1";
  const copy=hash=>"book:"+hash;
  let active, open, chosen, restoring, rows=[], stored=new Set(), request=0;
  const valid=hash=>/^sha256:[0-9a-f]{64}$/.test(hash);
  async function track(book,number) {
    active=null;
    if (!book.pagesReady || book.demo) return;
    const source=book.sequence[number-1];
    const row={fileHash:book.meta.fileHash,title:book.meta.title,
      currentPage:source.page || source.afterPage,totalPages:book.doc.numPages,updatedAt:new Date().toISOString()};
    active={book,row};
    try {
      const data=await browser.storage.local.get([key,"extensionDemoEnabled"]);
      if (data.extensionDemoEnabled) return;
      if (source.id) return;
      const previous=(data[key]||[]).find(r=>r.fileHash===row.fileHash);
      if (previous?.currentPage===row.currentPage) row.updatedAt=previous.updatedAt;
      else if (!book.saved && row.currentPage===1 && !previous) row.provisional=true;
      const others=(data[key]||[]).filter(r=>r.fileHash!==row.fileHash);
      const patch = {[key]:[row,...others].slice(0,100)};
      const resumed = restoring === row.fileHash;
      if (resumed) patch[book.key] = source.page;
      await browser.storage.local.set(patch);
      if (resumed) book.saved = source.page;
    } catch { state("Falha ao atualizar o histórico local."); }
  }
  async function resume(row,file) {
    try {
      const bytes=await file.arrayBuffer();
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      const hash="sha256:"+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
      if (valid(row.fileHash) && hash!==row.fileHash) return state("Arquivo diferente. Selecione o mesmo PDF da leitura.");
      if (!valid(row.fileHash) && !confirm("Este registro antigo não possui identificador. Usar a página indicada neste arquivo?")) return;
      dialog.close();
      restoring=hash;
      try { await open(bytes,file.name || row.title,row.currentPage); }
      finally { restoring=undefined; }
    } catch { state("Não foi possível ler a cópia. Selecione o arquivo novamente."); }
  }
  function render() {
    const list=el("recent-list");
    list.replaceChildren();
    const filter=el("recent-search").value.toLocaleLowerCase().trim();
    for (const row of rows) {
      if (!row.title.toLocaleLowerCase().includes(filter)) continue;
      const article=document.createElement("article");
      const title=document.createElement("strong");
      title.textContent=row.title;
      const info=document.createElement("small");
      info.textContent="Página "+row.currentPage+(row.totalPages?" de "+row.totalPages:"")+" · "+
        new Date(row.updatedAt).toLocaleString("pt-BR")+" · "+row.origin;
      const button=document.createElement("button");
      const has=stored.has(row.fileHash);
      button.textContent=has?"Retomar":"Selecionar PDF";
      if (has) button.dataset.stored="true";
      button.onclick=async()=>{
        if (has) {
          try { await resume(row,await pdfShelf.read(copy(row.fileHash))); }
          catch {state("Cópia indisponível. Tente novamente.");}
        } else {
          chosen=row;
          el("recent-file").click();
        }
      };
      article.append(title,info,button);
      if (has) {
        const remove=document.createElement("button");
        remove.textContent="Excluir cópia";
        remove.onclick=async()=>{
          if (!confirm("Excluir somente a cópia deste navegador? O original e as anotações serão mantidos.")) return;
          try {
            await pdfShelf.remove(copy(row.fileHash));
            stored.delete(row.fileHash);
            render();
          } catch {state("Não foi possível excluir a cópia.");}
        };
        article.append(remove);
      }
      list.append(article);
    }
    if (!list.childElementCount) list.textContent="Nenhum PDF encontrado.";
  }
  el("recent-file").onchange=event=>{
    const file=event.target.files[0];
    event.target.value="";
    if (file) void resume(chosen,file);
  };
  el("recent-search").oninput=render;
  el("recent-close").onclick=()=>dialog.close();
  dialog.onclose=()=>{request++;};
  el("keep-pdf").onclick=async()=>{
    if (!active) return;
    const {book,row}=active;
    el("keep-pdf").disabled=true;
    try {
      const data=await browser.storage.local.get("extensionDemoEnabled");
      if (data.extensionDemoEnabled) return state("Modo demo. Nenhum arquivo foi guardado.");
      const bytes=await book.doc.getData();
      await pdfShelf.put(copy(row.fileHash),new Blob([bytes],{type:"application/pdf"}));
      stored.add(row.fileHash);
      render();
      state("Cópia local guardada. Para sincronizar a posição, use Marcar leitura.");
    } catch {state("Falha ao guardar a cópia. Verifique o espaço disponível.");}
    finally {el("keep-pdf").disabled=false;}
  };
  el("recent-pdfs").onclick=async()=>{
    const token=++request;
    el("recent-search").value="";
    el("recent-list").replaceChildren();
    el("keep-pdf").disabled=true;
    rows=[];
    dialog.showModal();
    state("Consultando o histórico…");
    try {
      const data=await browser.storage.local.get([key,"settings","extensionDemoEnabled"]);
      if (token!==request) return;
      if (data.extensionDemoEnabled) return state("Histórico pessoal indisponível no modo demo.");
      stored=new Set((await pdfShelf.keys().catch(()=>[])).filter(k=>k.startsWith("book:")).map(k=>k.slice(5)));
      if (token!==request) return;
      const byId=new Map();
      const add=(row,origin)=>{
        if (typeof row?.title!=="string" || !Number.isSafeInteger(row.currentPage) || row.currentPage<1) return;
        const id=valid(row.fileHash)?row.fileHash:"legacy:"+row.id;
        const previous=byId.get(id);
        if (!previous || previous.provisional || Date.parse(row.updatedAt)>Date.parse(previous.updatedAt)) byId.set(id,{...row,origin});
      };
      for (const row of data[key]||[]) add(row,"Local");
      for (const hash of stored) if (!byId.has(hash)) add({fileHash:hash,title:"Cópia "+hash.slice(7,15)+".pdf",currentPage:1,totalPages:0,updatedAt:0},"Local");
      rows=[...byId.values()];
      render();
      el("keep-pdf").disabled=!active;
      if (!data.settings?.soaaToken) return state("Histórico local. Conecte o SOAA nas opções para consultar o aplicativo.");
      const response=await fetch("http://127.0.0.1:3333/api/extension/pdf/recent",{
        method:"POST",headers:{Authorization:"Bearer "+data.settings.soaaToken},signal:AbortSignal.timeout(4000),redirect:"error",cache:"no-store"
      });
      if (!response.ok) throw Error();
      const remote=await response.json();
      if (request!==token) return;
      for (const row of remote) add(row,"SOAA");
      rows=[...byId.values()].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
      render();
      state("Histórico local e SOAA atualizados.");
    } catch {if(token===request) state("Não foi possível consultar todo o histórico. Verifique o SOAA e a conexão.");}
  };
  globalThis.pdfRecent={track,connect:callback=>{open=callback;}};
})();
