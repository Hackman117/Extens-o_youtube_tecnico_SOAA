"use strict";

(() => {
  const el = id => document.getElementById(id);
  const rotationApi = globalThis.SoaaPdfRotation;
  const layer = el("text-layer");
  const LIMIT = 20;
  const MAX_LEN = 2000;
  const MIN_SIZE = 0.015;
  const MAX_SIZE = 0.12;
  const DEFAULT_COLOR = "#302742";
  const DEFAULT_FONT = "sans";
  const DEFAULT_ALIGN = "left";
  const FONTS = {
    sans: '"Segoe UI",system-ui,sans-serif',
    serif: 'Georgia,"Times New Roman",serif',
    mono: '"Cascadia Mono",Consolas,"Courier New",monospace'
  };
  const ALIGNMENTS = ["left", "center", "right"];
  const demoPages = new Map();
  const history = [];
  const redo = [];
  let key, demo, ready = false, busy = false, editing = false, selected = null, items = [], drag = null;

  const message = text => { el("text-state").textContent = text; };
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const snapshot = () => ({items: items.map(item => ({...item}))});
  const selectedItem = () => items.find(item => item.id === selected);
  const stageHeight = () => el("page-content").clientHeight || el("sheet").clientHeight || el("sheet").height || 700;

  function pointerPoint(event, rect) {
    const rotation = rotationApi ? rotationApi.currentRotation() : 0;
    if (!rotation) return {x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height};
    return rotationApi.clientToLocal(rect, rotation, event.clientX, event.clientY);
  }

  function validColor(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : DEFAULT_COLOR;
  }

  function validFont(value) {
    return typeof value === "string" && Object.hasOwn(FONTS, value) ? value : DEFAULT_FONT;
  }

  function validAlign(value) {
    return ALIGNMENTS.includes(value) ? value : DEFAULT_ALIGN;
  }

  function normalizeTextItems(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const result = [];
    for (const entry of raw) {
      if (!entry || typeof entry.id !== "string" || !entry.id.trim()) continue;
      const id = entry.id.trim();
      if (seen.has(id)) continue;
      const w = Number.isFinite(entry.w) ? clamp(entry.w, 0.1, 0.9) : 0.4;
      const x = Number.isFinite(entry.x) ? clamp(entry.x, 0, 1 - w) : 0.15;
      const y = Number.isFinite(entry.y) ? clamp(entry.y, 0, 1) : 0.15;
      const size = Number.isFinite(entry.size) ? clamp(entry.size, MIN_SIZE, MAX_SIZE) : 0.03;
      seen.add(id);
      result.push({
        id,
        text: String(entry.text ?? "").slice(0, MAX_LEN),
        x, y, w, size,
        color: validColor(entry.color),
        font: validFont(entry.font),
        align: validAlign(entry.align),
        locked: entry.locked === true
      });
      if (result.length === LIMIT) break;
    }
    return result;
  }

  function render() {
    layer.replaceChildren();
    layer.classList.toggle("editing", editing);
    const height = stageHeight();
    for (const item of items) {
      const box = document.createElement("div");
      box.className = "text-box" + (item.id === selected ? " selected" : "") + (item.locked ? " locked" : "");
      box.dataset.textId = item.id;
      box.style.left = item.x * 100 + "%";
      box.style.top = item.y * 100 + "%";
      box.style.width = item.w * 100 + "%";
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "text-move";
      handle.textContent = "⋮⋮";
      handle.title = "Arraste para mover o texto";
      handle.setAttribute("aria-label", "Mover caixa de texto");
      handle.disabled = item.locked;
      const area = document.createElement("textarea");
      area.maxLength = MAX_LEN;
      area.placeholder = "Digite aqui…";
      area.setAttribute("aria-label", "Texto livre da página");
      area.value = item.text;
      area.readOnly = item.locked;
      area.rows = Math.max(2, item.text.split(/\r?\n/).length);
      area.style.fontSize = Math.max(10, Math.round(item.size * height)) + "px";
      area.style.color = item.color;
      area.style.fontFamily = FONTS[item.font];
      area.style.textAlign = item.align;
      box.append(handle, area);
      layer.append(box);
    }
  }

  function controls() {
    const disabled = !ready || busy;
    el("add-text").disabled = disabled;
    el("edit-text").disabled = disabled || !items.length;
    el("edit-text").setAttribute("aria-pressed", String(editing));
    el("text-edit").hidden = !editing;
    const item = selectedItem();
    const locked = !!item?.locked;
    for (const id of ["text-size", "text-color", "text-width", "text-font", "text-align", "delete-text"]) {
      el(id).disabled = disabled || !item || locked;
    }
    const index = item ? items.indexOf(item) : -1;
    el("text-front").disabled = disabled || !item || locked || index === items.length - 1;
    el("text-back").disabled = disabled || !item || locked || index === 0;
    el("text-lock").disabled = disabled || !item;
    el("text-lock").textContent = locked ? "Desafixar texto" : "Fixar texto";
    el("text-lock").setAttribute("aria-pressed", String(locked));
    el("text-undo").disabled = disabled || !history.length;
    el("text-redo").disabled = disabled || !redo.length;
    if (item) {
      el("text-size").value = String(Number((item.size * 100).toFixed(1)));
      el("text-color").value = item.color;
      el("text-width").value = String(Math.round(item.w * 100));
      el("text-font").value = item.font;
      el("text-align").value = item.align;
    }
  }

  function restore(before) {
    items = normalizeTextItems(before?.items);
    if (!items.some(item => item.id === selected)) selected = items.at(-1)?.id || null;
    if (!items.length) editing = false;
    render();
    controls();
  }

  async function persist(before, action) {
    busy = true;
    controls();
    message("Salvando…");
    try {
      const data = {items: items.map(({id, text, x, y, w, size, color, font, align, locked}) => ({id, text, x, y, w, size, color, font, align, locked}))};
      const state = await browser.storage.local.get("extensionDemoEnabled");
      if (!!state.extensionDemoEnabled !== demo) throw Error("Modo alterado");
      if (demo) demoPages.set(key, data);
      else await pdfShelf.put(key, data);
      if (action === "undo") {
        history.pop();
        redo.push(before);
      } else {
        if (action === "redo") redo.pop();
        else redo.length = 0;
        history.push(before);
        if (history.length > 8) history.shift();
      }
      message(demo ? "Salvo nesta sessão." : "Salvo neste navegador.");
    } catch {
      restore(before);
      message("Falha ao salvar. Alteração revertida.");
    } finally {
      busy = false;
      controls();
    }
  }

  async function open(book, number) {
    ready = false;
    busy = false;
    drag = null;
    editing = false;
    selected = null;
    history.length = 0;
    redo.length = 0;
    items = [];
    layer.replaceChildren();
    controls();
    message("");
    try {
      if (!book?.pagesReady) throw Error();
      demo = book.demo;
      const row = book.sequence[number - 1];
      key = "text:" + book.key + ":" + (row.id || row.page);
      const saved = demo ? demoPages.get(key) : await pdfShelf.read(key);
      items = normalizeTextItems(saved?.items);
      selected = items.at(-1)?.id || null;
      render();
      ready = true;
      message(items.length ? (demo ? "Textos carregados só nesta sessão." : "Textos carregados.") : "");
      controls();
    } catch {
      ready = false;
      editing = false;
      items = [];
      render();
      controls();
      message("Não foi possível abrir os textos desta página.");
    }
  }

  function addText() {
    if (!ready || busy) return;
    if (items.length >= LIMIT) return message("Limite de 20 textos por página.");
    const before = snapshot();
    const index = items.length;
    const id = crypto.randomUUID();
    items.push({
      id,
      text: "",
      x: 0.12 + (index % 5) * 0.04,
      y: Math.min(0.12 + (index % 5) * 0.08, 0.72),
      w: 0.4,
      size: 0.03,
      color: DEFAULT_COLOR,
      font: DEFAULT_FONT,
      align: DEFAULT_ALIGN,
      locked: false
    });
    selected = id;
    editing = true;
    render();
    controls();
    layer.querySelector(".text-box:last-child textarea")?.focus?.();
    void persist(before);
  }

  el("add-text").onclick = addText;

  el("edit-text").onclick = () => {
    if (!items.length || busy) return;
    editing = !editing;
    render();
    controls();
  };

  layer.addEventListener("focusin", event => {
    const box = event.target.closest?.(".text-box");
    if (!box || !ready || busy) return;
    const id = box.dataset.textId;
    if (selected === id) return;
    selected = id;
    for (const other of layer.querySelectorAll(".text-box")) {
      other.classList.toggle("selected", other.dataset.textId === selected);
    }
    controls();
  });

  layer.addEventListener("change", event => {
    const area = event.target.closest?.("textarea");
    if (!area || !ready || busy) return;
    const box = area.closest(".text-box");
    const item = items.find(entry => entry.id === box?.dataset.textId);
    if (!item) return;
    if (item.locked) {
      area.value = item.text;
      return;
    }
    const before = snapshot();
    item.text = area.value.slice(0, MAX_LEN);
    if (area.value.length > MAX_LEN) area.value = item.text;
    void persist(before);
  });

  for (const id of ["text-size", "text-color", "text-width", "text-font", "text-align"]) {
    el(id).onchange = event => {
      const item = selectedItem();
      if (!item || item.locked || busy) return;
      const before = snapshot();
      if (id === "text-size") {
        const value = Number(event.target.value);
        item.size = Number.isFinite(value) ? clamp(value / 100, MIN_SIZE, MAX_SIZE) : item.size;
      } else if (id === "text-color") {
        item.color = validColor(event.target.value);
      } else if (id === "text-width") {
        const value = Number(event.target.value);
        item.w = Number.isFinite(value) ? clamp(value / 100, 0.1, 0.9) : item.w;
        item.x = clamp(item.x, 0, 1 - item.w);
      } else if (id === "text-font") {
        item.font = validFont(event.target.value);
      } else {
        item.align = validAlign(event.target.value);
      }
      render();
      controls();
      void persist(before);
    };
  }

  el("delete-text").onclick = () => {
    const item = selectedItem();
    if (!item || item.locked || busy) return;
    const before = snapshot();
    items = items.filter(entry => entry.id !== item.id);
    selected = items.at(-1)?.id || null;
    if (!items.length) editing = false;
    render();
    controls();
    void persist(before);
  };

  function moveText(direction) {
    if (!ready || busy) return;
    const item = selectedItem();
    if (!item || item.locked) return;
    const from = items.indexOf(item);
    const to = direction === "front" ? items.length - 1 : 0;
    if (from === to) return;
    const before = snapshot();
    items.splice(from, 1);
    items.splice(to, 0, item);
    render();
    controls();
    void persist(before);
  }

  el("text-front").onclick = () => moveText("front");
  el("text-back").onclick = () => moveText("back");
  el("text-lock").onclick = () => {
    if (!ready || busy) return;
    const item = selectedItem();
    if (!item) return;
    const before = snapshot();
    item.locked = !item.locked;
    render();
    controls();
    void persist(before);
  };

  el("text-undo").onclick = () => {
    if (!history.length || busy) return;
    const before = snapshot();
    const previous = history.at(-1);
    items = normalizeTextItems(previous?.items);
    selected = items.at(-1)?.id || null;
    if (!items.length) editing = false;
    render();
    controls();
    void persist(before, "undo");
  };

  el("text-redo").onclick = () => {
    if (!redo.length || busy) return;
    const before = snapshot();
    items = normalizeTextItems(redo.at(-1).items);
    selected = items.at(-1)?.id || null;
    if (!items.length) editing = false;
    render();
    controls();
    void persist(before, "redo");
  };

  layer.onpointerdown = event => {
    const handle = event.target.closest?.(".text-move");
    if (!handle || !editing || busy || drag || event.button !== 0) return;
    const box = handle.closest(".text-box");
    const item = items.find(entry => entry.id === box?.dataset.textId);
    if (!item || item.locked) return;
    selected = item.id;
    const rect = layer.getBoundingClientRect();
    const point = pointerPoint(event, rect);
    drag = {
      id: event.pointerId,
      x: point.x - item.x,
      y: point.y - item.y,
      before: snapshot()
    };
    layer.setPointerCapture?.(event.pointerId);
    render();
    controls();
  };

  layer.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const item = selectedItem();
    const rect = layer.getBoundingClientRect();
    const point = pointerPoint(event, rect);
    item.x = clamp(point.x - drag.x, 0, 1 - item.w);
    item.y = clamp(point.y - drag.y, 0, 1);
    const box = layer.querySelector(`[data-text-id="${item.id}"]`);
    if (box) {
      box.style.left = item.x * 100 + "%";
      box.style.top = item.y * 100 + "%";
    }
  };

  layer.onpointerup = layer.onpointercancel = layer.onlostpointercapture = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const before = drag.before;
    drag = null;
    if (event.type === "pointerup") void persist(before);
    else restore(before);
  };

  window.addEventListener("beforeunload", event => {
    if (busy || drag) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  function paintItems(out, width, height, raw) {
    for (const item of normalizeTextItems(raw)) {
      const font = Math.max(10, Math.round(item.size * height));
      const x = item.align === "center" ? item.x + item.w / 2
        : item.align === "right" ? item.x + item.w : item.x;
      out.save();
      out.font = `${font}px ${FONTS[item.font]}`;
      out.fillStyle = item.color;
      out.textAlign = item.align;
      let y = item.y * height + font;
      for (const line of item.text.split(/\r?\n/)) {
        out.fillText(line, x * width, y, item.w * width);
        y += font * 1.25;
      }
      out.restore();
    }
  }

  function paint(out, width, height) {
    paintItems(out, width, height, items);
  }

  globalThis.pdfText = {
    open,
    paint,
    paintItems,
    canLeave() {
      if (busy || drag) {
        message("Aguarde o fim da edição.");
        return false;
      }
      return true;
    }
  };
})();
