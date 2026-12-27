import { getDocument, GlobalWorkerOptions } from "./vendor/pdfjs/pdf.min.mjs";

GlobalWorkerOptions.workerSrc = browser.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");
const ink = globalThis.SoaaPdfInk;
const el = id => document.getElementById(id);
const status = text => { el("status").textContent = text; };
let book, current = 0, pending = false;
let queue = Promise.resolve();
let inkStrokes = [];
let activeStroke = null;
let inkEnabled = false;
let inkDirty = false;
const undo = [], redo = [];
function inkControls() {
  const locked = pending || !book || !!activeStroke;
  el("ink-width").disabled = locked;
  el("ink-undo").disabled = locked || !undo.length;
  el("ink-redo").disabled = locked || !redo.length;
}
function changeInk(next) {
  if (next !== inkStrokes) {
    undo.push(inkStrokes);
    if (undo.length > 30) undo.shift();
    redo.length = 0;
    inkStrokes = next;
    inkDirty = true;
  }
  paintInk();
}
function restoreInk(from, to) {
  if (!from.length || activeStroke || pending) return;
  to.push(inkStrokes);
  inkStrokes = from.pop();
  inkDirty = true;
  paintInk();
}
function leaveInk() {
  return !activeStroke && (!inkDirty || confirm("Descartar alterações não salvas desta página?"));
}
window.addEventListener("beforeunload", event => {
  if (inkDirty || activeStroke) { event.preventDefault(); event.returnValue = true; }
});

function controls(locked) {
  pending = locked;
  inkControls();
  el("choose").disabled = locked;
  el("prev").disabled = locked || current <= 1;
  el("next").disabled = locked || !book || current >= book.doc.numPages;
  el("page").disabled = el("mark").disabled = locked || !book;
  el("ink-toggle").disabled = locked || !book;
  el("ink-mode").disabled = el("ink-color").disabled = locked || !book;
  el("ink-clear").disabled = locked || !book || inkStrokes.length === 0;
  el("ink-save").disabled = locked || !book || !inkDirty;
}

function currentInkKey(page = current) {
  return book ? ink.pdfInkStorageKey(book.key.replace(/^pdf-page:/, ""), page) : "";
}

async function loadInk(page) {
  const key = currentInkKey(page);
  if (!key) return [];
  if (book.demoInk?.[page]) return ink.normalizePdfInkStrokes(book.demoInk[page]);
  const stored = await browser.storage.local.get(key);
  return ink.normalizePdfInkStrokes(stored[key]);
}

function paintInk() {
  inkControls();
  ink.drawPdfInk(el("ink-overlay"), inkStrokes);
  el("ink-clear").disabled = pending || !book || inkStrokes.length === 0;
  el("ink-save").disabled = pending || !book || !inkDirty;
}

function inkPoint(event) {
  const canvas = el("ink-overlay");
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || canvas.width || 1;
  const height = rect.height || canvas.height || 1;
  return [
    Math.max(0, Math.min(1000, Math.round((event.clientX - (rect.left || 0)) / width * 1000))),
    Math.max(0, Math.min(1000, Math.round((event.clientY - (rect.top || 0)) / height * 1000)))
  ];
}

function sample(event) {
  const point = inkPoint(event);
  const a = activeStroke;
  const canvas = el("ink-overlay");
  if (a.mode === "eraser") {
    a.preview = ink.eraseAt(a.preview, point, canvas.height / canvas.width, a.size * 2);
  } else {
    if (a.mode === "pen" && event.pointerType === "pen") {
      point.push(event.pressure > 0 ? event.pressure : 0.5);
    }
    if (a.points.length >= 500) a.points = a.points.filter((_, i) => i % 2 === 0);
    a.points.push(point);
  }
}
function previewInk() {
  const a = activeStroke;
  ink.drawPdfInk(el("ink-overlay"), a.mode === "eraser" ? a.preview : [...inkStrokes, a]);
}
function startInk(event) {
  if (!book || !inkEnabled || pending || activeStroke || event.isPrimary === false) return;
  const rubber = event.pointerType === "pen" && (event.button === 5 || !!(event.buttons & 32));
  if (!rubber && event.button !== undefined && event.button !== 0) return;
  const mode = rubber ? "eraser" : el("ink-mode").value;
  if (mode !== "eraser" && inkStrokes.length >= 100) return status("Limite de 100 traços. Apague um traço para continuar.");
  const size = Number(el("ink-width").value);
  activeStroke = { id: event.pointerId, mode, size, preview: inkStrokes, color: el("ink-color").value,
    width: size / (mode === "highlighter" ? 150 : 1000), points: [] };
  try { el("ink-overlay").setPointerCapture?.(event.pointerId); } catch { /* Evento sintético. */ }
  event.preventDefault();
  sample(event);
  previewInk();
  inkControls();
}
function moveInk(event) {
  if (!activeStroke || event.pointerId !== activeStroke.id) return;
  const events = event.getCoalescedEvents?.();
  for (const e of events?.length ? events : [event]) sample(e);
  previewInk();
}
function endInk(event) {
  const a = activeStroke;
  if (!a || event.pointerId !== a.id) return;
  activeStroke = null;
  if (event.type === "pointercancel") return paintInk();
  changeInk(a.mode === "eraser" ? a.preview : [...inkStrokes, ...ink.normalizePdfInkStrokes([a])]);
}

async function saveInk() {
  if (activeStroke || pending) return;
  if (!book || !inkDirty) return status("Faça ou limpe um rabisco antes de salvar.");
  const content = ink.serializePdfInk(inkStrokes);
  const snapshot = inkStrokes;
  const item = book;
  const page = current;
  const key = currentInkKey(page);
  try {
    const { extensionDemoEnabled } = await browser.storage.local.get("extensionDemoEnabled");
    if (extensionDemoEnabled) {
      item.demoInk ||= {};
      item.demoInk[page] = snapshot;
      if (inkStrokes !== snapshot) return;
      inkDirty = false;
      paintInk();
      return status("Modo demo: rabisco mantido só nesta sessão.");
    }
    await browser.storage.local.set({ [key]: snapshot });
    if (!content) {
      if (inkStrokes !== snapshot) return;
      inkDirty = false;
      paintInk();
      return status("Anotação salva só neste navegador. Tamanho acima do limite de sincronização.");
    }
    const reply = await browser.runtime.sendMessage({ type: "soaa:study:pdf-note", payload: {
      sourceUrl: item.meta.sourceUrl, pdfId: item.meta.pdfId ?? null, pageNumber: page, content
    } });
    if (book !== item || current !== page || snapshot !== inkStrokes) return;
    inkDirty = false;
    paintInk();
    status(reply?.queued ? `Rabisco da página ${page} salvo neste navegador; aguardando o SOAA.`
      : reply?.ok ? `Rabisco da página ${page} salvo no SOAA.`
        : "Rabisco guardado neste navegador; não foi possível confirmar a sincronização com o SOAA.");
  } catch {
    status("Não foi possível salvar o rabisco. A anotação ainda está nesta página; tente novamente.");
  }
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
  if (!leaveInk()) { el('page').value = current; return; }
  const item = book;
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
    el("page-stage").hidden = false;
    el("page-stage").style.width = canvas.style.width;
    el("ink-overlay").width = canvas.width;
    el("ink-overlay").height = canvas.height;
    el("ink-overlay").classList.toggle("active", inkEnabled);
    current = page;
    el("page").value = page;
    el("progress").value = page;
    window.scrollTo(0,0);
    undo.length = redo.length = 0;
    try { inkStrokes = item === book ? await loadInk(page) : []; } catch { inkStrokes = []; }
    inkDirty = false;
    paintInk();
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
  book.demoInk = {};
  current = 0;
  if (previous) void previous.doc.destroy();
  el("page-stage").hidden = true;
  inkStrokes = [];
  inkDirty = false;
  activeStroke = null;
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
  if (!file || !leaveInk()) return;
  event.target.value = "";
  try { await openPdf(await file.arrayBuffer(),file.name); } catch { failed(); }
};
el("page").onkeydown = event => {
  if (event.key === "Enter") { event.preventDefault(); void show(el("page").valueAsNumber); }
};
el("prev").onclick = () => show(current-1);
el("next").onclick = () => show(current+1);
el("mark").onclick = () => show(el("page").valueAsNumber);
el("ink-toggle").onclick = () => {
  inkEnabled = !inkEnabled;
  el("ink-toggle").setAttribute("aria-pressed", String(inkEnabled));
  el("ink-overlay").classList.toggle("active", inkEnabled);
  status(inkEnabled ? "Caneta ativada. Escreva sobre a página e depois salve a anotação." : "Caneta desativada.");
};
el("ink-undo").onclick = () => restoreInk(undo, redo);
el("ink-redo").onclick = () => restoreInk(redo, undo);
el("ink-clear").onclick = () => {
  if (!book || activeStroke) return;
  changeInk([]);
  status("Rabiscos removidos desta página. Salve para registrar a alteração.");
};
el("ink-save").onclick = () => { void saveInk(); };
el("ink-overlay").addEventListener("pointerdown", startInk);
el("ink-overlay").addEventListener("pointermove", moveInk);
el("ink-overlay").addEventListener("pointerup", endInk);
el("ink-overlay").addEventListener("pointercancel", endInk);
el("ink-overlay").addEventListener("lostpointercapture", endInk);
window.addEventListener("keydown",event=>{
  if (event.target.matches?.("input,select,textarea")) return;
  if ((event.ctrlKey || event.metaKey) && ["z","y"].includes(event.key.toLowerCase())) {
    event.preventDefault();
    el(event.shiftKey || event.key.toLowerCase() === "y" ? "ink-redo" : "ink-undo").click();
    return;
  }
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
