"use strict";

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto").webcrypto;
const fs = require("node:fs");
const path = require("node:path");
const { TextEncoder } = require("node:util");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content-pdf.js");
let harness;

function makeElement({ id = "", page = null, top = 0, bottom = 700, type = "", data = "", src = "" } = {}) {
  const listeners = new Map();
  const attributes = { "data-page-number": page == null ? null : String(page) };
  const element = {
    id, type, data, src, value: "", textContent: "", style: {}, removed: false, children: [],
    getAttribute(name) { return attributes[name] ?? null; },
    getBoundingClientRect() { return { top, bottom }; },
    addEventListener(name, callback) { listeners.set(name, callback); },
    click() { return listeners.get("click")?.(); },
    scrollIntoView(options) { this.scrolledIntoView = options; },
    append(child) { this.children.push(child); },
    remove() { this.removed = true; },
    attachShadow(options = {}) {
      const shadow = {
        elements: new Map(),
        set innerHTML(html) {
          for (const [, key] of html.matchAll(/id="([^"]+)"/g)) {
            this.elements.set(key, makeElement({ id: key }));
          }
        },
        getElementById(key) { return this.elements.get(key); }
      };
      this._shadow = shadow;
      // Comportamento real do DOM: mode "closed" mantém shadowRoot === null.
      this.shadowRoot = options.mode === "closed" ? null : shadow;
      return shadow;
    }
  };
  return element;
}

function loadScript({
  href = "https://books.example/Calculus%20I.pdf?token=private#page=2",
  title = "Calculus I - PDF.js",
  pages = [makeElement({ page: 2, top: 600 }), makeElement({ page: 8, top: 15 }), makeElement({ page: 9, top: 900 })],
  embedded = [],
  readyState = "complete",
  visibilityState = "visible",
  bodyPresent = true,
  presetLoaded = false,
  registerResult = { ok: true, material: { id: 41 } },
  noteResult = { ok: true },
  digestError = false,
  deferRegister = false,
  noteError = false,
  drawerAlreadyExists = false
} = {}) {
  let currentLocation = new URL(href);
  let visible = visibilityState;
  let listener;
  let observerCallback;
  let registerResolve;
  const messages = [];
  const sentIntervals = [];
  const clearedIntervals = [];
  const windowListeners = new Map();
  const documentListeners = new Map();
  const added = [];
  const historyCalls = [];
  const scrollCalls = [];
  const byId = new Map();
  if (drawerAlreadyExists) byId.set("soaa-pdf-note-drawer", makeElement({ id: "soaa-pdf-note-drawer" }));
  const body = bodyPresent ? { append(element) { added.push(element); if (element.id) byId.set(element.id, element); } } : null;
  const documentElement = { append(element) { added.push(element); if (element.id) byId.set(element.id, element); } };
  const document = {
    title, readyState,
    get visibilityState() { return visible; },
    body, documentElement,
    querySelectorAll(selector) { return selector.includes("embed") ? embedded : pages; },
    querySelector(selector) {
      const match = selector.match(/\[data-page-number="(\d+)"\]/);
      return match ? pages.find((page) => page.getAttribute("data-page-number") === match[1]) ?? null : null;
    },
    getElementById(id) { return byId.get(id) ?? null; },
    createElement: (tagName) => makeElement({ id: tagName === "aside" ? "" : tagName }),
    addEventListener(type, callback, options) { documentListeners.set(type, { callback, options }); }
  };
  const window = {
    scrollTo(options) { scrollCalls.push(options); },
    addEventListener(type, callback) { windowListeners.set(type, callback); },
    removeEventListener(type, callback) { if (windowListeners.get(type) === callback) windowListeners.delete(type); },
    clearInterval(id) { clearedIntervals.push(id); }
  };
  const browser = {
    runtime: {
      onMessage: { addListener(callback) { listener = callback; } },
      sendMessage(message) {
        messages.push(message);
        if (message.type === "soaa:study:pdf-register" && deferRegister) {
          return new Promise((resolve) => { registerResolve = resolve; });
        }
        if (message.type === "soaa:study:pdf-register") return Promise.resolve(registerResult);
        if (message.type === "soaa:study:pdf-note") return noteError ? Promise.reject(new Error("SOAA offline")) : Promise.resolve(noteResult);
        return Promise.resolve({ ok: true });
      }
    }
  };
  const location = {
    get href() { return currentLocation.href; },
    get pathname() { return currentLocation.pathname; },
    get search() { return currentLocation.search; },
    get hash() { return currentLocation.hash; },
    set href(value) { currentLocation = new URL(value); }
  };
  class FakeMutationObserver {
    constructor(callback) { observerCallback = callback; }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.disconnected = true; }
  }
  const sandbox = {
    browser, document, window, location, URL, crypto: digestError ? { subtle: { digest: () => Promise.reject(new Error("crypto unavailable")) } } : crypto,
    TextEncoder, MutationObserver: FakeMutationObserver,
    innerHeight: 800, scrollY: 321,
    history: { replaceState(...args) { historyCalls.push(args); currentLocation = new URL(args[2]); } },
    addEventListener(type, callback) { windowListeners.set(type, callback); },
    setInterval(callback, delay) { sentIntervals.push({ callback, delay }); return sentIntervals.length; },
    Math, Number, String, Promise, Uint8Array, decodeURIComponent
  };
  if (presetLoaded) sandbox.globalThis = { __soaaPdfTrackerLoaded: true };
  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });
  harness = {
    added, byId, document, documentListeners, getPageElements: () => pages, historyCalls, listener,
    messages, observerCallback: () => observerCallback?.(), registerResolve: (value) => registerResolve?.(value),
    clearedIntervals,
    scrollCalls, sentIntervals, setVisibility: (value) => { visible = value; }, setHref: (value) => { currentLocation = new URL(value); },
    setNoteResult: (value) => { noteResult = value; }, windowListeners
  };
  return harness;
}

const flush = async () => {
  for (let index = 0; index < 4; index += 1) {
    await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const flushUntil = async (predicate) => {
  const deadline = Date.now() + 3000;
  while (!predicate() && Date.now() < deadline) {
    await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(predicate(), true, "o evento assíncrono esperado não foi observado");
};
const ask = (listener, message) => {
  let response;
  const returned = listener(message, {}, (value) => { response = value; });
  assert.notEqual(typeof returned?.then, "function", "ouvinte MV3 não deve depender de Promise retornada");
  return response;
};
beforeEach(() => { harness = undefined; });
afterEach(() => { harness = undefined; });

describe("content script PDF da extensão Firefox", () => {
  it("detecta PDF por caminho, limpa credenciais e lê página visível, total e hash", async () => {
    const runtime = loadScript();
    await flush();
    assert.equal(runtime.messages.length, 1);
    assert.equal(runtime.messages[0].type, "soaa:study:pdf-register");
    assert.equal(runtime.messages[0].payload.sourceUrl, "https://books.example/Calculus%20I.pdf");
    assert.match(runtime.messages[0].payload.fileHash, /^sha256:[a-f0-9]{64}$/);
    assert.equal(runtime.messages[0].payload.pageNumber, 8);
    assert.equal(runtime.messages[0].payload.totalPages, 9);
    const metadata = ask(runtime.listener, { type: "soaa:pdf:metadata" });
    assert.equal(metadata.title, "Calculus I");
    assert.equal(metadata.fileName, "Calculus I.pdf");
    assert.equal(metadata.pdfId, 41);
    assert.equal(metadata.scrollPosition, 321);
  });

  it("detecta PDF por parâmetro file ou embed e ignora páginas que não são PDFs", async () => {
    const parameter = loadScript({ href: "https://viewer.example/open?file=%2Fdocs%2Fbook.pdf&page=4", pages: [] });
    await flushUntil(() => parameter.messages.length > 0);
    assert.equal(parameter.messages[0].payload.pageNumber, 4);
    assert.equal(parameter.messages[0].payload.totalPages, 0);

    const embedded = loadScript({ href: "https://viewer.example/book", pages: [], embedded: [makeElement({ type: "application/pdf" })] });
    await flushUntil(() => embedded.messages.length > 0);
    assert.equal(embedded.messages[0].type, "soaa:study:pdf-register");

    const dataEmbed = loadScript({ href: "https://viewer.example/book", pages: [], embedded: [makeElement({ data: "/files/book.pdf#page=2" })] });
    await flushUntil(() => dataEmbed.messages.length > 0);
    assert.equal(dataEmbed.messages[0].type, "soaa:study:pdf-register");

    const sourceEmbed = loadScript({ href: "https://viewer.example/book", pages: [], embedded: [makeElement({ src: "/files/book.pdf" })] });
    await flushUntil(() => sourceEmbed.messages.length > 0);
    assert.equal(sourceEmbed.messages[0].type, "soaa:study:pdf-register");

    const other = loadScript({ href: "https://books.example/article", pages: [], embedded: [] });
    assert.equal(other.messages.length, 0);
    assert.equal(other.listener, undefined);
  });

  it("usa fragmento pageNumber e nome do arquivo quando o título do viewer está vazio", async () => {
    const runtime = loadScript({
      href: "https://books.example/book.pdf?page=3#pageNumber=6",
      title: " - PDF Viewer",
      pages: []
    });
    await flush();
    const metadata = ask(runtime.listener, { type: "soaa:pdf:metadata" });
    assert.equal(metadata.pageNumber, 6);
    assert.equal(metadata.title, "book.pdf");
    assert.equal(metadata.totalPages, 0);

    const unnamed = loadScript({ href: "https://books.example/PDF.pdf", title: " - PDF Viewer", pages: [] });
    await flush();
    assert.equal(ask(unnamed.listener, { type: "soaa:pdf:metadata" }).title, "PDF.pdf");
  });

  it("retoma página no viewer ou no fragmento e informa estado do painel de notas", async () => {
    const page = makeElement({ page: 12, top: 30 });
    const runtime = loadScript({ pages: [page] });
    await flush();
    assert.deepEqual({ ...ask(runtime.listener, { type: "soaa:pdf:seek", pageNumber: 12 }) }, { ok: true });
    assert.deepEqual({ ...page.scrolledIntoView }, { behavior: "smooth", block: "start" });

    const fallback = loadScript({ pages: [] });
    await flush();
    ask(fallback.listener, { type: "soaa:pdf:seek", pageNumber: -4 });
    assert.equal(fallback.historyCalls[0][2].hash, "#page=1");
    assert.deepEqual({ ...fallback.scrollCalls[0] }, { top: 0, behavior: "smooth" });
    assert.equal(fallback.listener({ type: "unknown" }), undefined);

    const drawer = runtime.added.find((item) => item._shadow);
    assert.equal(drawer.shadowRoot, null, "mode closed não expõe shadowRoot");
    assert.equal(drawer._shadow.getElementById("page").textContent, "12");
  });

  it("salva Brain Dump por página, mantém nota em falha e fecha o drawer", async () => {
    const runtime = loadScript({ noteResult: { ok: true } });
    await flush();
    const drawer = runtime.added.find((item) => item._shadow);
    const note = drawer._shadow.getElementById("note");
    const save = drawer._shadow.getElementById("save");
    await save.click();
    assert.equal(runtime.messages.some((message) => message.type === "soaa:study:pdf-note"), false);

    note.value = "  Integração por partes  ";
    await save.click();
    const saved = runtime.messages.at(-1);
    assert.equal(saved.type, "soaa:study:pdf-note");
    assert.equal(saved.payload.pageNumber, 8);
    assert.equal(saved.payload.content, "Integração por partes");
    assert.equal(note.value, "");
    assert.equal(drawer._shadow.getElementById("status").textContent, "Nota salva no SOAA.");

    runtime.setNoteResult({ queued: true });
    note.value = "fila";
    await save.click();
    assert.equal(drawer._shadow.getElementById("status").textContent, "Guardada na fila para sincronizar.");
    assert.equal(note.value, "");

    runtime.setNoteResult({ ok: false });
    note.value = "não apagar";
    await save.click();
    assert.equal(drawer._shadow.getElementById("status").textContent, "Falha ao salvar; verifique a conexão.");
    assert.equal(note.value, "não apagar");
    await drawer._shadow.getElementById("close").click();
    assert.equal(drawer.removed, true);
  });

  it("mostra falha se a mensagem de anotação rejeita e não reinstala drawer existente", async () => {
    const runtime = loadScript({ noteError: true });
    await flush();
    const drawer = runtime.added.find((item) => item._shadow);
    const note = drawer._shadow.getElementById("note");
    note.value = "sem conexão";
    await drawer._shadow.getElementById("save").click();
    assert.equal(drawer._shadow.getElementById("status").textContent, "Falha ao salvar; verifique a conexão.");
    assert.equal(note.value, "sem conexão");

    const existing = loadScript({ drawerAlreadyExists: true });
    await flush();
    assert.equal(existing.added.filter((item) => item.id === "soaa-pdf-note-drawer").length, 0);
  });

  it("deduplica checkpoints, respeita documento oculto e registra progresso após novo conteúdo", async () => {
    const pending = loadScript({ deferRegister: true });
    await flushUntil(() => pending.messages.length > 0);
    assert.equal(pending.messages.length, 1);
    pending.observerCallback();
    pending.windowListeners.get("scroll")();
    assert.equal(pending.messages.length, 1);
    pending.registerResolve({ ok: true, material: { id: 55 } });
    await flush();
    pending.getPageElements()[1].getAttribute = () => "10";
    pending.observerCallback();
    await flush();
    assert.equal(pending.messages.at(-1).type, "soaa:study:pdf-progress");
    assert.equal(pending.messages.at(-1).payload.pdfId, 55);
    const countAfterUpdate = pending.messages.length;
    pending.observerCallback();
    await flush();
    assert.equal(pending.messages.length, countAfterUpdate);
    pending.windowListeners.get("pagehide")();
    await flush();
    assert.equal(pending.messages.at(-1).type, "soaa:study:pdf-progress");
    pending.sentIntervals[0].callback();
    await flush();
    assert.equal(pending.messages.length, countAfterUpdate + 1, "o timer antigo não envia depois do pagehide");
    assert.deepEqual(pending.clearedIntervals, [1], "o timer é cancelado ao sair da página");
    assert.equal(pending.windowListeners.has("scroll"), false, "o listener de scroll é removido");

    const hidden = loadScript({ visibilityState: "hidden" });
    await flush();
    assert.equal(hidden.messages.length, 0);
    hidden.setVisibility("visible");
    hidden.windowListeners.get("hashchange")();
    await flushUntil(() => hidden.messages.length === 1);
    assert.equal(hidden.messages.length, 1);
    assert.equal(hidden.messages[0].type, "soaa:study:pdf-register");

    const noMaterialId = loadScript({ registerResult: { ok: true, material: { id: 0 } } });
    await flush();
    noMaterialId.windowListeners.get("hashchange")();
    await flushUntil(() => noMaterialId.messages.length > 0);
    assert.equal(noMaterialId.messages.at(-1).type, "soaa:study:pdf-register");

    const rejectedRegistration = loadScript({ registerResult: { ok: false, material: { id: 77 } } });
    await flushUntil(() => rejectedRegistration.messages.length > 0);
    rejectedRegistration.windowListeners.get("hashchange")();
    await flush();
    assert.equal(rejectedRegistration.messages.at(-1).type, "soaa:study:pdf-register");
  });

  it("adiciona painel só uma vez, respeita carregamento tardio e usa elemento raiz", async () => {
    const runtime = loadScript({ readyState: "loading", bodyPresent: false });
    assert.equal(runtime.added.length, 0);
    const ready = runtime.documentListeners.get("DOMContentLoaded");
    assert.deepEqual({ ...ready.options }, { once: true });
    ready.callback();
    assert.equal(runtime.added.length, 1);
    runtime.observerCallback();
    await flush();
    assert.equal(runtime.added.filter((item) => item.id === "soaa-pdf-note-drawer").length, 1);
  });

  it("cobre cache e fallback de hash quando Web Crypto falha", async () => {
    const runtime = loadScript({ digestError: true });
    await flush();
    assert.equal(runtime.messages[0].payload.fileHash, "");
    runtime.windowListeners.get("hashchange")();
    await flush();
    assert.equal(runtime.messages.at(-1).type, "soaa:study:pdf-progress");
    assert.equal(runtime.messages[0].payload.fileHash, "");
  });

  it("não injeta duas vezes e ignora número de página inválido", async () => {
    const duplicate = loadScript({ presetLoaded: true });
    assert.equal(duplicate.messages.length, 0);
    assert.equal(duplicate.listener, undefined);

    const runtime = loadScript({ href: "https://books.example/book.pdf?page=invalid", pages: [] });
    await flush();
    const metadata = ask(runtime.listener, { type: "soaa:pdf:metadata" });
    assert.equal(metadata.pageNumber, 1);
  });
});
