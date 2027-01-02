import { getDocument, GlobalWorkerOptions } from "./vendor/pdfjs/pdf.min.mjs";
import "./pdf-tool-settings.js";

GlobalWorkerOptions.workerSrc = browser.runtime.getURL("pdf-worker.js");
const ink = globalThis.SoaaPdfInk;
const toolSettings = globalThis.SoaaPdfToolSettings;
const rotationApi = globalThis.SoaaPdfRotation;
const demoRotations = new Map();
const el = id => document.getElementById(id);
const status = text => { el("status").textContent = text; };
let book, current = 0, pending = false;
let queue = Promise.resolve();
let inkStrokes = [];
let lassoSelection = [];
let activeStroke = null;
let inkEnabled = false;
let inkDirty = false;
const undo = [], redo = [];
const demoToolPreferences = new Map();
const removedSheets = new Map();
function inkControls() {
  const locked = pending || !book || !!activeStroke;
  el("ink-width").disabled = locked;
  el("ink-undo").disabled = locked || !undo.length;
  el("ink-redo").disabled = locked || !redo.length;
}
function changeInk(next, keepSelection = false) {
  if (!keepSelection) lassoSelection = [];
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
  lassoSelection = [];
  to.push(inkStrokes);
  inkStrokes = from.pop();
  inkDirty = true;
  paintInk();
}
function leaveInk() {
  if (globalThis.pdfNotebook?.leave() === false) return false;
  return !activeStroke && (!inkDirty || confirm("Descartar alterações não salvas desta página?"));
}
window.addEventListener("beforeunload", event => {
  if (inkDirty || activeStroke) { event.preventDefault(); event.returnValue = true; }
});

function controls(locked) {
  pending = locked;
  inkControls();
  el("choose").disabled = locked;
  el("add-page").disabled = el("add-page-start").disabled = locked || !book || !current || !book.pagesReady;
  el("prev").disabled = locked || current <= 1;
  el("next").disabled = locked || !book || current >= book.sequence.length;
  el("page").disabled = el("mark").disabled = locked || !book;
  el("ink-toggle").disabled = locked || !book;
  el("ink-mode").disabled = el("ink-color").disabled = locked || !book;
  el("ink-clear").disabled = locked || !book || inkStrokes.length === 0;
  el("ink-save").disabled = locked || !book || !inkDirty;
  const canSheets = !locked && !!book?.pagesReady && !!book.sequence?.[current-1];
  const extra = canSheets && !!book.sequence[current-1].id;
  const answer = !!book?.pagesReady && !!book.sequence?.[current-1]?.id;
  el("move-page-up").disabled = !extra || current <= 1;
  el("move-page-down").disabled = !extra || current >= book.sequence.length;
  el("delete-page").disabled = !extra;
  el("sheet-title-box").hidden = !answer;
  el("sheet-title").disabled = locked || !answer;
  el("restore-page").disabled = !canSheets || !removedSheets.has(book.key);
  refreshRotationControls();
  globalThis.pdfBackup?.refresh?.();
  globalThis.pdfAnnotated?.refresh?.(locked);
}

function refreshRotationControls() {
  const row = book?.sequence?.[current - 1];
  const extra = !!row?.id;
  const physical = !!row && !extra && !!row.page;
  const locked = pending || !physical || !book?.pagesReady || !rotationApi;
  const rotation = physical && rotationApi ? rotationApi.pageRotation(book.rotations, row.page) : 0;
  el("rotate-page").disabled = locked;
  el("reset-rotation").disabled = locked || rotation === 0;
  el("rotation-state").textContent = extra ? "Folhas extras não têm rotação."
    : physical ? "Rotação: " + rotation + "°/360°"
    : "Abra um PDF para girar páginas.";
}

function applyRotation(row, rotation, canvas) {
  const value = row.id ? 0 : rotation;
  const swapped = value % 180 !== 0;
  const displayWidth = parseFloat(canvas.style.width);
  const stage = el("page-stage");
  stage.dataset.rotation = String(value);
  stage.style.width = (swapped ? displayWidth * canvas.height / canvas.width : displayWidth) + "px";
  stage.style.setProperty("--ratio", swapped ? canvas.height / canvas.width : canvas.width / canvas.height);
}

function sheetOrigin(row) {
  return row.afterPage === 0 ? "antes da página 1" : "PDF " + row.afterPage;
}

function currentInkKey(page = current) {
  const row = book.sequence[page-1];
  return row.id ? "pdf-answer-ink:" + book.key + ":" + row.id :
    ink.pdfInkStorageKey(book.key.slice(9), row.page);
}

async function loadInk(page) {
  const key = currentInkKey(page);
  if (!key) return [];
  if (book.demoInk?.[key]) return ink.normalizePdfInkStrokes(book.demoInk[key]);
  if (book.demo) return [];
  const stored = await browser.storage.local.get(key);
  return ink.normalizePdfInkStrokes(stored[key]);
}

function paintInk() {
  inkControls();
  ink.drawPdfInk(el("ink-overlay"), inkStrokes);
  if (lassoSelection.length) ink.drawSelection(el("ink-overlay"), inkStrokes, lassoSelection);
  el("ink-clear").disabled = pending || !book || inkStrokes.length === 0;
  el("ink-save").disabled = pending || !book || !inkDirty;
}

function inkPoint(event) {
  const canvas = el("ink-overlay");
  const rect = canvas.getBoundingClientRect();
  if (rotationApi) {
    const rotation = rotationApi.currentRotation();
    if (rotation) {
      const point = rotationApi.clientToLocal(rect, rotation, event.clientX, event.clientY);
      return [
        Math.max(0, Math.min(1000, Math.round(point.x * 1000))),
        Math.max(0, Math.min(1000, Math.round(point.y * 1000)))
      ];
    }
  }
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
  } else if (a.mode === "lasso") {
    if (a.points.length >= 500) a.points = a.points.filter((_, i) => i % 2 === 0);
    a.points.push(point);
  } else if (a.mode === "move") {
    if (!a.origin) a.origin = point;
    a.preview = ink.translateStrokes(a.original, a.indexes, point[0] - a.origin[0], point[1] - a.origin[1]);
  } else if (ink.isShapeMode(a.mode)) {
    if (!a.origin) a.origin = point;
    a.points = ink.shapePoints(a.mode, a.origin, point, canvas.height / canvas.width);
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
  if (a.mode === "lasso") {
    ink.drawPdfInk(el("ink-overlay"), inkStrokes);
    ink.drawSelection(el("ink-overlay"), inkStrokes, [], a.points);
    return;
  }
  if (a.mode === "move") {
    ink.drawPdfInk(el("ink-overlay"), a.preview);
    ink.drawSelection(el("ink-overlay"), a.preview, a.indexes);
    return;
  }
  ink.drawPdfInk(el("ink-overlay"), a.mode === "eraser" ? a.preview : [...inkStrokes, a]);
}
el("pen-only").onclick = () => {
  const value = el("pen-only").getAttribute("aria-pressed") !== "true";
  el("pen-only").setAttribute("aria-pressed", String(value));
  status(value ? "Só caneta ativa. Se a mesa for reconhecida como mouse, desative esta opção." : "Caneta, mouse e toque habilitados.");
};
function startInk(event) {
  if (el("pen-only").getAttribute("aria-pressed") === "true" && event.pointerType !== "pen") return;
  if (!book || !inkEnabled || pending || activeStroke || event.isPrimary === false) return;
  const rubber = event.pointerType === "pen" && (event.button === 5 || !!(event.buttons & 32));
  if (!rubber && event.button !== undefined && event.button !== 0) return;
  const requested = rubber ? "eraser" : el("ink-mode").value;
  let moving = false;
  if (requested === "lasso" && lassoSelection.length) {
    const start = inkPoint(event);
    const bounds = ink.selectionBounds(inkStrokes, lassoSelection);
    if (bounds) {
      const tolerance = 12;
      moving = start[0] >= bounds[0] - tolerance && start[0] <= bounds[2] + tolerance &&
        start[1] >= bounds[1] - tolerance && start[1] <= bounds[3] + tolerance;
    }
  }
  const mode = moving ? "move" : requested;
  if (!["eraser","lasso","move"].includes(mode) && inkStrokes.length >= 100) return status("Limite de 100 traços. Apague um traço para continuar.");
  const size = Number(el("ink-width").value);
  activeStroke = { id: event.pointerId, mode, size, preview: inkStrokes, color: el("ink-color").value,
    width: size / (mode === "highlighter" ? 150 : 1000), points: [],
    original: inkStrokes, indexes: lassoSelection.slice() };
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
  if (a.mode === "lasso") {
    lassoSelection = ink.selectStrokes(inkStrokes, a.points);
    paintInk();
    status(lassoSelection.length ? lassoSelection.length + (lassoSelection.length === 1 ? " traço selecionado. Arraste dentro da seleção para mover." : " traços selecionados. Arraste dentro da seleção para mover.") : "Nenhum traço dentro do laço.");
    return;
  }
  if (a.mode === "move") {
    if (a.preview !== a.original) {
      changeInk(a.preview, true);
      status("Seleção movida. Salve a anotação para manter a alteração.");
    } else paintInk();
    return;
  }
  changeInk(a.mode === "eraser" ? a.preview : [...inkStrokes, ...ink.normalizePdfInkStrokes([a])]);
}

async function saveInk() {
  if (activeStroke || pending) return;
  if (!book || !inkDirty) return status("Faça ou limpe um rabisco antes de salvar.");
  const content = ink.serializePdfInk(inkStrokes);
  const snapshot = inkStrokes;
  const source = book.sequence[current-1];
  const item = book;
  const page = current;
  const key = currentInkKey(page);
  try {
    const { extensionDemoEnabled } = await browser.storage.local.get("extensionDemoEnabled");
    if (item.pagesReady && item.demo !== !!extensionDemoEnabled) return status("Modo de estudo alterado. Volte ao modo anterior para salvar.");
    if (extensionDemoEnabled) {
      item.demoInk ||= {};
      item.demoInk[key] = snapshot;
      if (inkStrokes !== snapshot) return;
      inkDirty = false;
      paintInk();
      return status("Modo demo: rabisco mantido só nesta sessão.");
    }
    await browser.storage.local.set({ [key]: snapshot });
    if (!content || source.id) {
      if (inkStrokes !== snapshot) return;
      inkDirty = false;
      paintInk();
      return status(source.id ? "Resolução salva neste navegador." : "Anotação salva só neste navegador. Tamanho acima do limite de sincronização.");
    }
    const reply = await sendPdfMessage({ type: "soaa:study:pdf-note", payload: {
      sourceUrl: item.meta.sourceUrl, pdfId: item.meta.pdfId ?? null, pageNumber: source.page, content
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

async function saveToolPreferences() {
  if (!book) return;
  const result = await toolSettings.save(browser.storage,book.key.slice(9),{
    mode:el("ink-mode").value,color:el("ink-color").value
  },book.demo,demoToolPreferences);
  if (result === "failed") status("Não foi possível salvar as ferramentas. A escolha atual continua ativa nesta sessão.");
  else if (result === "demo-changed") status("O modo de estudo mudou. Reabra o documento para salvar as ferramentas.");
}

async function sendPdfMessage(message) {
  try {
    return await browser.runtime.sendMessage(message);
  } catch {
    // O armazenamento local já terminou. Sem confirmação não presumir envio ou fila.
    return {ok:false, unavailable:true};
  }
}

function save() {
  const item = book;
  const position = current;
  const page = item.sequence[position-1].page;
  if (!page) return status("Folha de resolução local. Use Salvar anotação para guardar a tinta.");
  const payload = {...item.meta, pageNumber:page, currentPage:page, scrollPosition:0};
  const report = message => { if (book === item && current === position) status(message); };
  report("Salvando página " + page + "…");
  queue = queue.then(async () => {
    const {extensionDemoEnabled} = await browser.storage.local.get("extensionDemoEnabled");
    if (extensionDemoEnabled) return report("Modo demo ativo. A leitura não foi gravada.");
    await browser.storage.local.set({[item.key]:page});
    const reply = await sendPdfMessage({type:"soaa:study:pdf-register",payload});
    const prefix = "Página " + page + " de " + payload.totalPages;
    if (reply?.unavailable) return report(prefix + " · salva neste navegador. Serviço da extensão indisponível. Para reenviar, clique em Marcar leitura.");
    report(prefix + (reply?.queued ? " · salva neste navegador, aguardando o SOAA."
      : reply?.ok && !reply.demo ? " · sincronizada com o SOAA." : " · salva apenas neste navegador."));
  }).catch(() => report("Não foi possível salvar a página neste navegador. Tente marcar a leitura novamente."));
}

async function loadRotations(item) {
  if (!rotationApi) return {};
  if (item.demo) return rotationApi.normalizeRotations(demoRotations.get(item.key));
  try {
    const key = rotationApi.storageKey(item.key.slice(9));
    const stored = await browser.storage.local.get(key);
    return rotationApi.normalizeRotations(stored[key]);
  } catch {
    return {};
  }
}

async function changeRotation(nextRotation) {
  if (!book?.pagesReady || pending) return;
  if (activeStroke || inkDirty) return status("Salve a anotação antes de girar a página.");
  const item = book;
  const row = item.sequence[current - 1];
  if (row.id) return;
  const previous = rotationApi.pageRotation(item.rotations, row.page);
  const next = nextRotation === undefined ? (previous + 90) % 360 : nextRotation;
  const rotations = {...item.rotations};
  if (next) rotations[row.page] = next;
  else delete rotations[row.page];
  const normalized = rotationApi.normalizeRotations(rotations);
  controls(true);
  try {
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== item.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (item.demo) demoRotations.set(item.key, normalized);
    else {
      const key = rotationApi.storageKey(item.key.slice(9));
      await browser.storage.local.set({[key]: normalized});
    }
    if (book !== item) return;
    item.rotations = normalized;
    applyRotation(row, next, el("sheet"));
    globalThis.pdfNotebook?.refresh?.(item);
    status(next ? "Página girada para " + next + "°." : "Rotação da página removida.");
  } catch {
    status("Não foi possível salvar a rotação da página. Verifique o armazenamento local.");
  } finally { controls(false); }
}

async function show(page, record=true, confirmed=false) {
  if (!book || pending) return;
  if (!Number.isInteger(page) || page < 1 || page > book.sequence.length) {
    el("page").value = current;
    return status("Informe uma página entre 1 e " + book.sequence.length + ".");
  }
  if (!confirmed && !leaveInk()) { el('page').value = current; return; }
  const item = book;
  controls(true);
  globalThis.pdfExcerpt?.close?.();
  try {
    const source = item.sequence[page-1];
    const pdfPage = await book.doc.getPage(source.page || source.afterPage || 1);
    const base = pdfPage.getViewport({scale:1});
    const scale = Math.min(2.5, 1800/base.width, 3000/base.height);
    const viewport = pdfPage.getViewport({scale});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = Math.min(1050,base.width*1.6)+"px";
    canvas.id = "sheet";
    canvas.setAttribute("aria-label","Página "+page);
    if (source.id) {
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
    } else await pdfPage.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
    el("search-layer").width = canvas.width;
    el("search-layer").height = canvas.height;
    el("excerpt-layer").width = canvas.width;
    el("excerpt-layer").height = canvas.height;
    await globalThis.pdfSearch?.sync?.(item, page, pdfPage, viewport);
    await globalThis.pdfExcerpt?.open?.(item, page, pdfPage, viewport);
    pdfPage.cleanup();
    el("sheet").replaceWith(canvas);
    const rotation = source.id || !rotationApi ? 0 : rotationApi.pageRotation(item.rotations, source.page);
    el("page-stage").hidden = false;
    applyRotation(source, rotation, canvas);
    el("ink-overlay").width = canvas.width;
    el("ink-overlay").height = canvas.height;
    el("ink-overlay").classList.toggle("active", inkEnabled);
    current = page;
    globalThis.pdfExamUi?.sync(item, page);
    el("sheet-title").value = source.id ? source.title : "";
    el("origin-page").textContent = source.id ? source.title + " · " + sheetOrigin(source) : "PDF " + source.page + " de " + item.doc.numPages;
    el("notebook-position").textContent = "Posição no caderno: " + page + " de " + item.sequence.length;
    el("page").value = page;
    el("progress").value = page;
    window.scrollTo(0,0);
    undo.length = redo.length = 0;
    lassoSelection = [];
    try { inkStrokes = item === book ? await loadInk(page) : []; } catch { inkStrokes = []; }
    inkDirty = false;
    paintInk();
    if (globalThis.pdfNotebook) await globalThis.pdfNotebook.open(item, page, show);
    if (record) save();
    else status(book.saved ? "Retomada na página " + page + "." :
      "Informe a página em que parou e pressione Enter. Para salvar a primeira, clique em Marcar leitura.");
  } catch {
    el("page").value = current || "";
    status("Não foi possível exibir a página. A posição anterior foi preservada.");
  } finally { controls(false); }
}

function destroyDocument(doc) {
  const target = typeof doc?.destroy === "function" ? doc : doc?.loadingTask;
  if (typeof target?.destroy === "function") void Promise.resolve().then(() => target.destroy()).catch(() => {});
}

async function reloadAfterRestore() {
  if (!book?.pagesReady) return;
  const item = book;
  if (globalThis.SoaaPdfPages && item.insertKey) {
    const state = await browser.storage.local.get(item.insertKey);
    item.sequence = SoaaPdfPages.buildPdfPageSequence(item.doc.numPages, state[item.insertKey]);
  }
  el("page").max = el("progress").max = el("total").textContent = item.sequence.length;
  const stored = await browser.storage.local.get(item.key);
  item.rotations = await loadRotations(item);
  const indexed = globalThis.SoaaPdfPages.sequenceIndexForPdfPage(item.sequence, stored[item.key]);
  const target = indexed || Math.min(current, item.sequence.length);
  controls(false);
  await show(target, false, true);
  status("Caderno restaurado a partir do backup.");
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
  book = {key,doc,saved,rotations:{},meta:{sourceUrl,url:sourceUrl,fileHash:"sha256:"+hash,title:name,fileName:name,totalPages:doc.numPages}};
  book.demoInk = {};
  book.sequence = Array.from({length:doc.numPages},(_,i)=>({kind:"pdf",page:i+1}));
  if (globalThis.SoaaPdfPages) {
    book.insertKey = SoaaPdfPages.insertionStorageKey(hash);
    try {
      const state = await browser.storage.local.get([book.insertKey,"extensionDemoEnabled"]);
      book.demo = !!state.extensionDemoEnabled;
      const preferences = await toolSettings.load(browser.storage,book.key.slice(9),book.demo,demoToolPreferences);
      el("ink-mode").value = preferences.mode;
      el("ink-color").value = preferences.color;
      book.sequence = SoaaPdfPages.buildPdfPageSequence(doc.numPages,book.demo ? [] : state[book.insertKey]);
      book.pagesReady = true;
    } catch { book.pagesReady = false; }
  }
  book.rotations = await loadRotations(book);
  current = 0;
  if (previous) destroyDocument(previous.doc);
  el("page-stage").hidden = true;
  inkStrokes = [];
  lassoSelection = [];
  inkDirty = false;
  activeStroke = null;
  el("intro").hidden = true;
  el("name").textContent = name;
  el("page").max = el("progress").max = el("total").textContent = book.sequence.length;
  controls(false);
  const physical = Math.min(doc.numPages,Math.max(1,initial || saved || 1));
  await show(book.sequence.findIndex(row=>row.page === physical)+1,false);
}

async function addSheet(atStart) {
  if (!book?.pagesReady || pending || !leaveInk()) return;
  if (book.sequence.length - book.doc.numPages >= 100) return status("Limite de 100 folhas adicionais por PDF.");
  controls(true);
  try {
    const row = book.sequence[current-1];
    const afterPage = atStart ? 0 : row.page || row.afterPage;
    const answer = {kind:"answer",id:crypto.randomUUID(),afterPage,title:"Resolução"};
    const sequence = book.sequence.slice();
    sequence.splice(atStart ? 0 : current,0,answer);
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== book.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (!book.demo) await browser.storage.local.set({[book.insertKey]:sequence.filter(r=>r.id)});
    book.sequence = sequence;
    el("page").max = el("progress").max = el("total").textContent = sequence.length;
    controls(false);
    await show(atStart ? 1 : current+1,true,true);
  } catch {
    status("Não foi possível inserir a folha. Verifique o armazenamento local.");
  } finally { controls(false); }
}
el("add-page").onclick = () => addSheet(false);
el("add-page-start").onclick = () => addSheet(true);

async function saveSheetTitle() {
  if (!book?.pagesReady || pending) return;
  const item = book;
  const row = item.sequence[current-1];
  const renamed = SoaaPdfPages.renamePdfInsertion(item.sequence.filter(entry => entry.id), item.doc.numPages, row?.id, el("sheet-title").value);
  if (!renamed) return status("Não foi possível salvar o título da folha.");
  const title = renamed.find(entry => entry.id === row.id).title;
  controls(true);
  try {
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== item.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (!item.demo) await browser.storage.local.set({[item.insertKey]: renamed});
    const sequence = SoaaPdfPages.buildPdfPageSequence(item.doc.numPages, renamed);
    item.sequence = sequence;
    el("sheet-title").value = title;
    el("origin-page").textContent = title + " · " + sheetOrigin(row);
    globalThis.pdfNotebook?.refresh?.(item);
    status(item.demo ? "Título da folha atualizado só nesta sessão." : "Título da folha atualizado.");
  } catch {
    status("Não foi possível salvar o título da folha. Verifique o armazenamento local.");
  } finally { controls(false); }
}
el("sheet-title").onchange = () => { void saveSheetTitle(); };
el("sheet-title").onkeydown = event => {
  if (event.key === "Enter") { event.preventDefault(); void saveSheetTitle(); }
};

async function moveSheet(direction) {
  if (!book?.pagesReady || pending || !leaveInk()) return;
  const row = book.sequence[current-1];
  const moved = SoaaPdfPages.movePdfInsertion(book.sequence.filter(entry => entry.id), book.doc.numPages, row.id, direction);
  if (!moved) return status(direction < 0 ? "A folha já está no início do caderno." : "A folha já está no fim do caderno.");
  const item = book;
  controls(true);
  try {
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== item.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (!item.demo) await browser.storage.local.set({[item.insertKey]: moved});
    const sequence = SoaaPdfPages.buildPdfPageSequence(item.doc.numPages, moved);
    const next = sequence.findIndex(entry => entry.id === row.id) + 1;
    item.sequence = sequence;
    el("page").max = el("progress").max = el("total").textContent = sequence.length;
    controls(false);
    await show(next, false, true);
    status("Folha movida para a posição " + next + ".");
  } catch {
    status("Não foi possível mover a folha. Verifique o armazenamento local.");
  } finally { controls(false); }
}
el("move-page-up").onclick = () => moveSheet(-1);
el("move-page-down").onclick = () => moveSheet(1);

el("delete-page").onclick = async () => {
  if (!book?.pagesReady || pending || !leaveInk()) return;
  const row = book.sequence[current-1];
  if (!confirm("Excluir a folha “" + row.title + "”? A tinta, a nota e as imagens continuam guardadas para desfazer.")) return;
  const result = SoaaPdfPages.removePdfInsertion(book.sequence.filter(entry => entry.id), book.doc.numPages, row.id);
  if (!result) return status("Não foi possível excluir a folha.");
  const item = book;
  controls(true);
  try {
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== item.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (!item.demo) await browser.storage.local.set({[item.insertKey]: result.items});
    const sequence = SoaaPdfPages.buildPdfPageSequence(item.doc.numPages, result.items);
    const target = Math.min(current, sequence.length);
    item.sequence = sequence;
    removedSheets.set(item.key, result.removed);
    el("page").max = el("progress").max = el("total").textContent = sequence.length;
    controls(false);
    await show(target, false, true);
    status("Folha excluída. Use Desfazer exclusão para restaurá-la.");
  } catch {
    status("Não foi possível excluir a folha. Verifique o armazenamento local.");
  } finally { controls(false); }
};

el("restore-page").onclick = async () => {
  if (!book?.pagesReady || pending || !leaveInk()) return;
  const item = book;
  const removed = removedSheets.get(item.key);
  const restored = SoaaPdfPages.restorePdfInsertion(item.sequence.filter(entry => entry.id), item.doc.numPages, removed);
  if (!restored) return status("Não foi possível restaurar a folha.");
  controls(true);
  try {
    const data = await browser.storage.local.get("extensionDemoEnabled");
    if (!!data.extensionDemoEnabled !== item.demo) return status("O modo de estudo mudou. Reabra o documento.");
    if (!item.demo) await browser.storage.local.set({[item.insertKey]: restored});
    const sequence = SoaaPdfPages.buildPdfPageSequence(item.doc.numPages, restored);
    const next = removed.index + 1;
    item.sequence = sequence;
    removedSheets.delete(item.key);
    el("page").max = el("progress").max = el("total").textContent = sequence.length;
    controls(false);
    await show(next, false, true);
    status("Folha restaurada na posição " + next + ".");
  } catch {
    status("Não foi possível restaurar a folha. Verifique o armazenamento local.");
  } finally { controls(false); }
};

function failed() {
  controls(false);
  status("Escolha o PDF no computador. Verifique se o arquivo está disponível localmente e se a senha está correta.");
}
globalThis.pdfBackup?.connect?.({ getBook: () => book, reload: reloadAfterRestore });
globalThis.pdfAnnotated?.connect?.({
  getBook: () => book,
  hasUnsavedInk: () => inkDirty || !!activeStroke,
  save: (blob, name) => globalThis.pdfExport?.save?.(blob, name) ?? Promise.resolve("download")
});
globalThis.pdfRecent?.connect(async (buffer,name,page) => {
  if (pending || !leaveInk()) return;
  try {
    await openPdf(buffer,name,undefined,page);
  } catch { failed(); }
});
globalThis.pdfSearch?.connect(page => show(page));
el("choose").onclick = () => el("file").click();
el("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file || !leaveInk()) return;
  const hint = localHint;
  localHint = null;
  event.target.value = "";
  const initial = hint && hint.name.toLowerCase() === file.name.toLowerCase() ? hint.page : undefined;
  try { await openPdf(await file.arrayBuffer(),file.name,undefined,initial); } catch { failed(); }
};
el("page").onkeydown = event => {
  if (event.key === "Enter") { event.preventDefault(); void show(el("page").valueAsNumber); }
};
el("prev").onclick = () => show(current-1);
el("next").onclick = () => show(current+1);
el("rotate-page").onclick = () => { void changeRotation(); };
el("reset-rotation").onclick = () => { void changeRotation(0); };
el("mark").onclick = () => el("page").valueAsNumber === current ? save() : show(el("page").valueAsNumber);
el("ink-toggle").onclick = () => {
  inkEnabled = !inkEnabled;
  el("ink-toggle").setAttribute("aria-pressed", String(inkEnabled));
  el("ink-overlay").classList.toggle("active", inkEnabled);
  status(inkEnabled ? "Caneta ativada. Escreva sobre a página e depois salve a anotação." : "Caneta desativada.");
};
el("ink-mode").onchange = () => { lassoSelection = []; paintInk(); void saveToolPreferences(); };
el("ink-color").onchange = () => { void saveToolPreferences(); };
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

let localHint = null;
async function openSource() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.has("recent")) {
    el("recent-pdfs").click();
    return;
  }
  const tabId = Number(params.get("tab"));
  if (!Number.isSafeInteger(tabId) || tabId < 1) return;
  history.replaceState(null, "", location.pathname);
  // A referência da aba não concede acesso ao arquivo. O seletor entrega os bytes.
  const help = "Clique em Escolher PDF e selecione o arquivo no computador. Se já guardou uma cópia, use PDFs recentes.";
  el("intro").querySelector("p").textContent = help;
  status(help);
  try {
    const tab = await browser.tabs.get(tabId);
    const url = new URL(tab.url);
    if (url.protocol !== "file:" || url.host || !/\.pdf$/i.test(url.pathname) || book || pending) return;
    const name = decodeURIComponent(url.pathname.split("/").pop());
    const page = Number(new URLSearchParams(url.hash.slice(1)).get("page"));
    if (Number.isSafeInteger(page) && page > 0) localHint = {name,page};
    el("name").textContent = name;
  } catch {
    // Uma aba fechada ou protegida não impede a seleção manual.
    status(help);
  }
}
void openSource();

// Uma sequência de eventos do touchpad deve virar no máximo uma página.
let lastWheel = 0;
window.addEventListener("wheel", event => {
  if (event.target.closest("header,aside")) return;
  const now = performance.now();
  const fresh = !lastWheel || now - lastWheel > 180;
  lastWheel = now;
  if (!fresh || !book || pending || event.ctrlKey) return;
  if (event.deltaY > 0 && Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight) {
    el("next").click();
  } else if (event.deltaY < 0 && window.scrollY <= 0 && current > 1) {
    void show(current-1).then(() => window.scrollTo(0,document.documentElement.scrollHeight));
  }
}, {passive:true});
