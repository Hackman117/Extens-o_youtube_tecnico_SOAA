"use strict";

(() => {
  const el = id => document.getElementById(id);
  const input = el("pdf-search-input");
  const go = el("search-go");
  const prev = el("search-prev");
  const next = el("search-next");
  const statusEl = el("search-status");
  const list = el("search-results");
  const layer = el("search-layer");
  const ctx = layer.getContext("2d");

  const state = {book:null, position:0, results:[], index:-1, query:"", token:0, busy:false};
  let navigate = null;

  function foldText(text) {
    let folded = "";
    const map = [];
    for (let i = 0; i < text.length; i++) {
      const base = text[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      for (let j = 0; j < base.length; j++) {
        folded += base[j];
        map.push(i);
      }
    }
    map.push(text.length);
    return {folded, map, text};
  }

  function normalizeQuery(value) {
    if (typeof value !== "string") return "";
    return foldText(value).folded.trim();
  }

  function snippetFor(text, start, end) {
    if (text.length <= 160) return text.replace(/\s+/g, " ").trim();
    const from = Math.max(0, start - 40);
    const to = Math.min(text.length, end + 40);
    return (start > 40 ? "… " : "") + text.slice(from, to).replace(/\s+/g, " ").trim() + (end + 40 < text.length ? " …" : "");
  }

  function findTextHits(text, query) {
    const needle = normalizeQuery(query);
    if (!needle || typeof text !== "string") return [];
    const {folded, map, text: source} = foldText(text);
    const hits = [];
    let from = 0;
    while (from <= folded.length - needle.length) {
      const at = folded.indexOf(needle, from);
      if (at < 0) break;
      const start = map[at];
      const end = map[Math.min(at + needle.length, map.length - 1)];
      hits.push({index:start, snippet:snippetFor(source, start, end)});
      from = at + needle.length;
    }
    return hits;
  }

  function matchRects(items, query) {
    const needle = normalizeQuery(query);
    if (!Array.isArray(items) || !needle) return [];
    const valid = [];
    let combined = "";
    const owners = [];
    for (const item of items) {
      if (!item || typeof item.str !== "string" || !item.str) continue;
      const index = valid.length;
      valid.push(item);
      if (combined) {
        combined += " ";
        owners.push(null);
      }
      const folded = foldText(item.str).folded;
      for (let i = 0; i < folded.length; i++) {
        combined += folded[i];
        owners.push(index);
      }
    }
    const rects = [];
    const seen = new Set();
    let from = 0;
    while (from <= combined.length - needle.length) {
      const at = combined.indexOf(needle, from);
      if (at < 0) break;
      for (let i = at; i < at + needle.length; i++) {
        const owner = owners[i];
        if (owner === null || seen.has(owner)) continue;
        seen.add(owner);
        const item = valid[owner];
        rects.push({x:item.x, y:item.y, w:item.w, h:item.h});
      }
      from = at + needle.length;
    }
    return rects;
  }

  function screenItems(textContent, viewport) {
    if (!textContent || !Array.isArray(textContent.items) || !viewport) return [];
    const scale = Number.isFinite(viewport.scale) ? viewport.scale : 1;
    const result = [];
    for (const item of textContent.items) {
      if (!item || typeof item.str !== "string" || !item.str.trim()) continue;
      const transform = item.transform;
      if (!Array.isArray(transform) || transform.length < 6) continue;
      if (!Number.isFinite(item.width) || !Number.isFinite(item.height)) continue;
      const point = viewport.convertToViewportPoint(transform[4], transform[5] + item.height);
      if (!Array.isArray(point)) continue;
      result.push({str:item.str, x:point[0], y:point[1], w:item.width * scale, h:item.height * scale});
    }
    return result;
  }

  function message(text) {
    statusEl.textContent = text;
  }

  function controls() {
    const hasPdf = !!state.book?.pagesReady;
    input.disabled = !hasPdf;
    go.disabled = !hasPdf || state.busy;
    prev.disabled = next.disabled = !hasPdf || state.busy || !state.results.length;
  }

  function clearHighlight() {
    ctx.clearRect(0, 0, layer.width, layer.height);
  }

  function renderResults() {
    list.replaceChildren();
    state.results.forEach((result, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.result = String(index);
      button.textContent = "Página " + result.page + " · " + result.snippet;
      if (index === state.index) button.setAttribute("aria-current", "true");
      list.append(button);
    });
    controls();
  }

  async function highlight(pageObject, viewport) {
    if (!state.query) {
      clearHighlight();
      return;
    }
    try {
      const rects = matchRects(screenItems(await pageObject.getTextContent(), viewport), state.query);
      clearHighlight();
      ctx.fillStyle = "rgba(255, 208, 64, 0.45)";
      for (const rect of rects) ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    } catch {
      clearHighlight();
    }
  }

  async function sync(book, position, pageObject, viewport) {
    if (!book?.pagesReady) {
      state.book = null;
      state.position = 0;
      state.results = [];
      state.index = -1;
      state.query = "";
      state.token++;
      state.busy = false;
      input.value = "";
      renderResults();
      message("Abra um PDF para buscar.");
      clearHighlight();
      return;
    }
    if (state.book !== book) {
      state.book = book;
      state.results = [];
      state.index = -1;
      state.query = "";
      state.token++;
      state.busy = false;
      input.value = "";
      renderResults();
      message("Digite um termo para buscar no PDF.");
    }
    state.position = position;
    await highlight(pageObject, viewport);
  }

  function summary(result) {
    const count = state.results.length;
    return count + (count === 1 ? " ocorrência" : " ocorrências") + " · Página " + result.page;
  }

  async function showResult(index) {
    const result = state.results[index];
    if (!result) return;
    state.index = index;
    state.position = result.position;
    renderResults();
    message(summary(result));
    if (navigate) await navigate(result.position);
  }

  async function runSearch() {
    if (!state.book?.pagesReady) return;
    const query = normalizeQuery(input.value);
    if (!query) {
      state.results = [];
      state.index = -1;
      state.query = "";
      state.token++;
      state.busy = false;
      renderResults();
      clearHighlight();
      message("Digite um termo para buscar no PDF.");
      return;
    }
    const token = ++state.token;
    state.query = query;
    state.results = [];
    state.index = -1;
    state.busy = true;
    renderResults();
    message("Buscando…");
    const positions = new Map();
    for (let i = 0; i < state.book.sequence.length; i++) {
      const row = state.book.sequence[i];
      if (!row.id) positions.set(row.page, i + 1);
    }
    const found = [];
    let hasText = false;
    try {
      for (let page = 1; page <= state.book.doc.numPages; page++) {
        const pageObject = await state.book.doc.getPage(page);
        const content = await pageObject.getTextContent();
        if (token !== state.token) return;
        const items = Array.isArray(content?.items) ? content.items : [];
        const text = items.map(item => typeof item?.str === "string" ? item.str : "").join(" ");
        if (text.trim()) hasText = true;
        for (const hit of findTextHits(text, query)) {
          found.push({page, position:positions.get(page), snippet:hit.snippet});
        }
      }
    } catch {
      if (token !== state.token) return;
      state.busy = false;
      state.results = [];
      state.index = -1;
      renderResults();
      clearHighlight();
      message("Não foi possível pesquisar o PDF.");
      return;
    }
    state.busy = false;
    state.results = found;
    state.index = found.length ? 0 : -1;
    renderResults();
    if (!found.length) {
      clearHighlight();
      message(hasText
        ? "Nenhuma ocorrência para esta busca."
        : "Nenhum texto selecionável neste PDF. PDFs digitalizados podem exigir OCR.");
      return;
    }
    await showResult(0);
  }

  async function searchText(value) {
    if (!state.book?.pagesReady || typeof value !== "string") return false;
    const text = value.trim().slice(0, 2000);
    if (!text) return false;
    input.value = text;
    await runSearch();
    return true;
  }

  go.onclick = () => { void runSearch(); };
  prev.onclick = () => {
    if (!state.results.length) return;
    void showResult((state.index - 1 + state.results.length) % state.results.length);
  };
  next.onclick = () => {
    if (!state.results.length) return;
    void showResult((state.index + 1) % state.results.length);
  };
  list.onclick = event => {
    const button = event.target.closest?.("[data-result]");
    if (!button) return;
    void showResult(Number(button.dataset.result));
  };
  input.onkeydown = event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void runSearch();
  };
  window.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || String(event.key).toLowerCase() !== "f") return;
    if (!state.book?.pagesReady) return;
    event.preventDefault();
    input.focus();
  });

  controls();
  globalThis.pdfSearch = {
    connect(callback) { navigate = callback; },
    sync,
    searchText
  };
  globalThis.SoaaPdfSearch = {normalizeQuery, findTextHits, matchRects, screenItems};
})();
