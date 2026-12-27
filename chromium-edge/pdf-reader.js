import { getDocument, GlobalWorkerOptions } from "./vendor/pdfjs/pdf.min.mjs";

GlobalWorkerOptions.workerSrc = browser.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");
const el = id => document.getElementById(id);
const status = text => { el("status").textContent = text; };
let book, current = 0, pending = false;
let queue = Promise.resolve();

function controls(locked) {
  pending = locked;
  el("choose").disabled = locked;
  el("prev").disabled = locked || current <= 1;
  el("next").disabled = locked || !book || current >= book.doc.numPages;
  el("page").disabled = el("mark").disabled = locked || !book;
}

function save() {
  const item = book;
  const page = current;
  const payload = {...item.meta, pageNumber:page, currentPage:page, scrollPosition:0};
  const report = message => { if (book === item && current === page) status(message); };
  report("Salvando página " + page + "…");
  queue = queue.then(async () => {
    const {extensionDemoEnabled} = await browser.storage.local.get("extensionDemoEnabled");
    if (extensionDemoEnabled) return report("Modo demo ativo. A leitura não foi gravada.");
    await browser.storage.local.set({[item.key]:page});
    const reply = await browser.runtime.sendMessage({type:"soaa:study:pdf-register",payload});
    const prefix = "Página " + page + " de " + payload.totalPages;
    report(prefix + (reply?.queued ? " · salva neste navegador, aguardando o SOAA."
      : reply?.ok && !reply.demo ? " · sincronizada com o SOAA." : " · salva apenas neste navegador."));
  }).catch(() => report("Não foi possível confirmar o envio. Tente marcar a leitura novamente."));
}

async function show(page, record=true) {
  if (!book || pending) return;
  if (!Number.isInteger(page) || page < 1 || page > book.doc.numPages) {
    el("page").value = current;
    return status("Informe uma página entre 1 e " + book.doc.numPages + ".");
  }
  controls(true);
  try {
    const pdfPage = await book.doc.getPage(page);
    const base = pdfPage.getViewport({scale:1});
    const scale = Math.min(2.5, 1800/base.width, 3000/base.height);
    const viewport = pdfPage.getViewport({scale});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = Math.min(1050,base.width*1.6)+"px";
    canvas.id = "sheet";
    canvas.setAttribute("aria-label","Página "+page);
    await pdfPage.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
    pdfPage.cleanup();
    el("sheet").replaceWith(canvas);
    current = page;
    el("page").value = page;
    el("progress").value = page;
    window.scrollTo(0,0);
    if (record) save();
    else status(book.saved ? "Retomada na página " + page + "." :
      "Informe a página em que parou e pressione Enter. Para salvar a primeira, clique em Marcar leitura.");
  } catch {
    el("page").value = current || "";
    status("Não foi possível exibir a página. A posição anterior foi preservada.");
  } finally { controls(false); }
}

async function openPdf(buffer, name, url, initial) {
  controls(true);
  status("Abrindo PDF local…");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buffer)),
    byte => byte.toString(16).padStart(2,"0")).join("");
  const key = "pdf-page:"+hash;
  const stored = await browser.storage.local.get(key);
  const task = getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useWasm:false,
    useSystemFonts:true,enableXfa:false});
  task.onPassword = submit => submit(prompt("Senha do PDF") || new Error("Senha necessária"));
  const doc = await task.promise;
  const saved = stored[key];
  const previous = book;
  const sourceUrl = url || "file:///SOAA/"+hash+"/"+encodeURIComponent(name);
  book = {key,doc,saved,meta:{sourceUrl,url:sourceUrl,fileHash:"sha256:"+hash,title:name,fileName:name,totalPages:doc.numPages}};
  current = 0;
  if (previous) void previous.doc.destroy();
  el("sheet").hidden = true;
  el("intro").hidden = true;
  el("name").textContent = name;
  el("page").max = el("progress").max = el("total").textContent = doc.numPages;
  controls(false);
  await show(Math.min(doc.numPages,Math.max(1,initial || saved || 1)),false);
}

function failed() {
  controls(false);
  status("Escolha o PDF no computador. Verifique se o arquivo está disponível localmente e se a senha está correta.");
}
el("choose").onclick = () => el("file").click();
el("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try { await openPdf(await file.arrayBuffer(),file.name); } catch { failed(); }
};
el("page").onkeydown = event => {
  if (event.key === "Enter") { event.preventDefault(); void show(el("page").valueAsNumber); }
};
el("prev").onclick = () => show(current-1);
el("next").onclick = () => show(current+1);
el("mark").onclick = () => show(el("page").valueAsNumber);
window.addEventListener("keydown",event=>{
  if (pending || !book || event.target.tagName === "INPUT" || event.altKey || event.ctrlKey) return;
  if (event.key === "ArrowRight") el("next").click();
  if (event.key === "ArrowLeft") el("prev").click();
});

async function openSource() {
  const tabId = Number(new URLSearchParams(location.hash.slice(1)).get("tab"));
  if (!tabId) return;
  const tab = await browser.tabs.get(tabId);
  const url = new URL(tab.url);
  if (url.protocol !== "file:" || url.host || !/\.pdf$/i.test(url.pathname)) return;
  const initial = Number(new URLSearchParams(url.hash.slice(1)).get("page"));
  url.hash = url.search = "";
  const response = await fetch(url.href);
  if (!response.ok) return failed();
  await openPdf(await response.arrayBuffer(),decodeURIComponent(url.pathname.split("/").pop()),url.href,initial);
}
openSource().catch(failed);

// Uma sequência de eventos do touchpad deve virar no máximo uma página.
let lastWheel = 0;
window.addEventListener("wheel", event => {
  const now = performance.now();
  const fresh = !lastWheel || now - lastWheel > 180;
  lastWheel = now;
  if (!fresh || !book || pending || event.ctrlKey || event.target.closest("header")) return;
  if (event.deltaY > 0 && Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight) {
    el("next").click();
  } else if (event.deltaY < 0 && window.scrollY <= 0 && current > 1) {
    void show(current-1).then(() => window.scrollTo(0,document.documentElement.scrollHeight));
  }
}, {passive:true});
