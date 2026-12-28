"use strict";

(() => {
  const el = id => document.getElementById(id);
  const layer = el("pdf-text-layer");
  const highlights = el("excerpt-layer");
  const ctx = highlights.getContext("2d");
  const save = el("save-excerpt");
  const state = el("excerpt-state");
  const list = el("excerpt-list");
  const MAX_EXCERPTS = 50;
  const MAX_TEXT = 2000;
  const MAX_RECTS = 100;
  const PROMPT = "Selecione um texto no PDF para destacar.";
  const SCANNED = "Esta página não tem texto selecionável. PDFs digitalizados podem exigir OCR.";
  const demoPages = new Map();
  let ready = false, busy = false, demo = false, hasText = false, revision = 0;
  let excerpts = [], entries = {}, storageKey = "", pageNumber = 0;

  const clamp01 = value => Math.max(0, Math.min(1, value));
  const message = text => { state.textContent = text; };

  function normalizeRect(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const values = [value.x, value.y, value.w, value.h];
    if (!values.every(Number.isFinite)) return null;
    const x = clamp01(values[0]);
    const y = clamp01(values[1]);
    const width = Math.min(clamp01(values[2]), 1 - x);
    const height = Math.min(clamp01(values[3]), 1 - y);
    if (width <= 0 || height <= 0) return null;
    return {x, y, w: width, h: height};
  }

  function normalizeExcerpts(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const result = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue;
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      if (!id || seen.has(id)) continue;
      const text = typeof entry.text === "string" ? entry.text.trim().slice(0, MAX_TEXT) : "";
      if (!text) continue;
      const rects = Array.isArray(entry.rects)
        ? entry.rects.map(normalizeRect).filter(Boolean).slice(0, MAX_RECTS)
        : [];
      seen.add(id);
      result.push({id, text, rects});
      if (result.length === MAX_EXCERPTS) break;
    }
    return result;
  }

  function normalizeExcerptsData(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const result = {};
    for (const [page, value] of Object.entries(raw)) {
      if (!/^[1-9]\d*$/.test(page) || !Array.isArray(value)) continue;
      const items = normalizeExcerpts(value);
      if (items.length) result[page] = items;
    }
    return result;
  }

  function controls() {
    save.disabled = !ready || busy || !hasText;
  }

  function paintHighlights() {
    ctx.clearRect(0, 0, highlights.width, highlights.height);
    ctx.fillStyle = "rgba(255, 208, 64, 0.42)";
    for (const entry of excerpts) {
      for (const rect of entry.rects) {
        ctx.fillRect(rect.x * highlights.width, rect.y * highlights.height,
          rect.w * highlights.width, rect.h * highlights.height);
      }
    }
  }

  function renderList() {
    list.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (const entry of excerpts) {
      const row = document.createElement("article");
      row.className = "excerpt-item";
      const text = document.createElement("p");
      text.textContent = entry.text;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.dataset.excerptId = entry.id;
      remove.textContent = "Remover destaque";
      remove.setAttribute("aria-label", "Remover destaque: " + entry.text.slice(0, 40));
      row.append(text, remove);
      fragment.append(row);
    }
    list.append(fragment);
  }

  function renderTextLayer(content, viewport) {
    layer.replaceChildren();
    const width = Number(viewport.width);
    const height = Number(viewport.height);
    if (!(width > 0) || !(height > 0)) return false;
    const items = globalThis.SoaaPdfSearch.screenItems(content, viewport);
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const span = document.createElement("span");
      span.textContent = item.str;
      span.style.left = (item.x / width * 100) + "%";
      span.style.top = (item.y / height * 100) + "%";
      span.style.fontSize = (item.h / width * 100) + "cqw";
      fragment.append(span);
    }
    layer.append(fragment);
    return layer.childElementCount > 0;
  }

  function collectRects(range) {
    const box = layer.getBoundingClientRect();
    return Array.from(range.getClientRects()).map(rect => normalizeRect({
      x: (rect.left - box.left) / box.width,
      y: (rect.top - box.top) / box.height,
      w: rect.width / box.width,
      h: rect.height / box.height
    })).filter(Boolean).slice(0, MAX_RECTS);
  }

  function selectedSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!layer.contains(range.commonAncestorContainer)) return null;
    const text = selection.toString().replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    return text ? {text, range} : null;
  }

  async function commit(next, successMessage, failureMessage) {
    const token = revision;
    const targetKey = storageKey;
    const targetDemo = demo;
    const targetPage = pageNumber;
    const nextData = {...entries, [targetPage]: next};
    busy = true;
    controls();
    message("Salvando destaque…");
    try {
      const mode = await browser.storage.local.get("extensionDemoEnabled");
      if (!!mode.extensionDemoEnabled !== targetDemo) throw Error("modo");
      if (targetDemo) demoPages.set(targetKey, nextData);
      else await browser.storage.local.set({[targetKey]: nextData});
      if (token !== revision) return;
      entries = nextData;
      excerpts = next;
      renderList();
      paintHighlights();
      message(successMessage);
    } catch {
      if (token !== revision) return;
      message(failureMessage);
    } finally {
      if (token === revision) {
        busy = false;
        controls();
      }
    }
  }

  async function capture() {
    if (!ready || busy) return;
    if (!hasText) return message(SCANNED);
    const selected = selectedSelection();
    if (!selected) return message(PROMPT);
    if (excerpts.length >= MAX_EXCERPTS) return message("Limite de " + MAX_EXCERPTS + " trechos por página.");
    const excerpt = {id: crypto.randomUUID(), text: selected.text, rects: collectRects(selected.range)};
    const success = demo ? "Trecho destacado só nesta sessão." : "Trecho destacado e salvo neste navegador.";
    await commit([...excerpts, excerpt], success,
      "Não foi possível salvar o destaque. O trecho continua selecionado; tente novamente.");
  }

  async function remove(id) {
    if (!ready || busy) return;
    const next = excerpts.filter(entry => entry.id !== id);
    if (next.length === excerpts.length) return;
    await commit(next, "Destaque removido.", "Não foi possível remover o destaque. Tente novamente.");
  }

  async function open(book, number, pdfPage, viewport) {
    const token = ++revision;
    ready = false;
    busy = false;
    hasText = false;
    excerpts = [];
    entries = {};
    pageNumber = number;
    storageKey = typeof book?.key === "string" && book.key.startsWith("pdf-page:") ? "pdf-excerpts:" + book.key.slice(9) : "";
    layer.replaceChildren();
    renderList();
    paintHighlights();
    controls();
    const mode = await browser.storage.local.get("extensionDemoEnabled").catch(() => ({}));
    if (token !== revision) return;
    demo = !!mode.extensionDemoEnabled;
    const row = book?.sequence?.[number - 1];
    if (!book?.pagesReady || !row || row.id || !row.page || !storageKey) {
      message(row?.id ? "Esta folha extra não tem texto do PDF para destacar. Use Texto livre ou a nota da página."
        : "Abra um PDF para destacar texto.");
      controls();
      return;
    }
    let loadFailed = false;
    try {
      const stored = demo ? demoPages.get(storageKey) : (await browser.storage.local.get(storageKey))[storageKey];
      if (token !== revision) return;
      entries = normalizeExcerptsData(stored);
    } catch {
      if (token !== revision) return;
      loadFailed = true;
    }
    excerpts = entries[row.page] || [];
    try {
      const content = await pdfPage.getTextContent();
      if (token !== revision) return;
      hasText = renderTextLayer(content, viewport);
    } catch {
      if (token !== revision) return;
      layer.replaceChildren();
      hasText = false;
      ready = false;
      controls();
      renderList();
      paintHighlights();
      message("Não foi possível ler o texto desta página.");
      return;
    }
    ready = true;
    controls();
    renderList();
    paintHighlights();
    if (!hasText) message(SCANNED);
    else if (loadFailed) message("Não foi possível abrir os destaques desta página.");
    else if (excerpts.length) message(excerpts.length + (excerpts.length === 1 ? " trecho destacado" : " trechos destacados") +
      " nesta página. Selecione outro texto para destacar.");
    else message(PROMPT);
  }

  function close() {
    revision++;
    ready = false;
    busy = false;
    hasText = false;
    excerpts = [];
    entries = {};
    layer.replaceChildren();
    renderList();
    paintHighlights();
    controls();
    message(PROMPT);
  }

  save.onclick = () => { void capture(); };
  list.onclick = event => {
    const button = event.target.closest("[data-excerpt-id]");
    if (!button) return;
    void remove(button.dataset.excerptId);
  };

  controls();
  globalThis.SoaaPdfExcerpts = Object.freeze({normalizeExcerpts, normalizeExcerptsData});
  globalThis.pdfExcerpt = {open, close};
})();
