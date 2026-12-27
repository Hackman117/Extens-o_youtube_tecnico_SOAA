"use strict";

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content-docs.js");
let harness;

function makeElement() {
  const listeners = new Map();
  const element = {
    style: {},
    dataset: {},
    hidden: false,
    removed: false,
    children: [],
    _html: "",
    set innerHTML(value) {
      this._html = value;
      for (const [, id] of value.matchAll(/id="([^"]+)"/g)) {
        const button = {
          addEventListener(type, callback) { listeners.set(`${id}:${type}`, callback); },
          click(event = {}) { listeners.get(`${id}:click`)?.(event); }
        };
        this.shadowRoot.elements.set(id, button);
      }
    },
    get innerHTML() { return this._html; },
    attachShadow(options = {}) {
      const shadow = {
        elements: new Map(),
        progressBar: { style: {} },
        set innerHTML(value) {
          for (const [, id] of value.matchAll(/id="([^"]+)"/g)) {
            this.elements.set(id, {
              addEventListener(type, callback) { listeners.set(`${id}:${type}`, callback); },
              click(event = {}) { listeners.get(`${id}:click`)?.(event); }
            });
          }
        },
        getElementById(id) { return this.elements.get(id); },
        querySelector() { return this.progressBar; }
      };
      this._shadow = shadow;
      // Comportamento real do DOM: mode "closed" mantém host.shadowRoot === null.
      this.shadowRoot = options.mode === "closed" ? null : shadow;
      return shadow;
    },
    append(child) { this.children.push(child); },
    remove() { this.removed = true; }
  };
  return element;
}

function loadScript({
  href = "https://developer.mozilla.org/en-US/docs/Web/JavaScript?session_id=secret#examples",
  canonicalHref = "https://developer.mozilla.org/en-US/docs/Web/JavaScript?token=secret&lang=en#intro",
  hostname = "developer.mozilla.org",
  scrollY = 0,
  scrollHeight = 2_000,
  innerHeight = 800,
  readyState = "complete",
  savedBookmark = null,
  selectedText = "",
  headings = [{ innerText: "Guia inicial", top: 20 }, { innerText: "Funções", top: 160 }],
  hasCanonical = true,
  presetLoaded = false,
  bookmarkError = false,
  messageError = false,
  bodyPresent = true
} = {}) {
  let currentScroll = scrollY;
  let selectionText = selectedText;
  const messages = [];
  const windowListeners = new Map();
  const documentListeners = new Map();
  const rafCallbacks = new Map();
  const elements = [];
  const messageListeners = [];
  let nextFrame = 1;
  let scrollTarget = null;
  const body = bodyPresent ? { append(child) { elements.push(child); } } : null;
  const docElement = { scrollHeight, append(child) { elements.push(child); } };
  const canonical = { href: canonicalHref };
  const document = {
    title: "JavaScript Guide",
    body,
    documentElement: docElement,
    readyState,
    querySelector(selector) { return selector === 'link[rel="canonical"]' && hasCanonical ? canonical : null; },
    querySelectorAll() {
      return headings.map((heading) => ({
        innerText: heading.innerText,
        getBoundingClientRect: () => ({ top: heading.top })
      }));
    },
    createElement: () => makeElement(),
    addEventListener(type, callback, options) { documentListeners.set(type, { callback, options }); }
  };
  const window = {
    innerHeight,
    get scrollY() { return currentScroll; },
    getSelection: () => ({ toString: () => selectionText }),
    addEventListener(type, callback) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(callback);
    },
    scrollTo(options) { scrollTarget = options; currentScroll = options.top; }
  };
  const browser = {
    runtime: {
      sendMessage(message) {
        messages.push(message);
        if (message.type === "soaa:docs:get-bookmark") {
          return bookmarkError ? Promise.reject(new Error("SOAA offline")) : Promise.resolve(savedBookmark);
        }
        return messageError ? Promise.reject(new Error("SOAA offline")) : Promise.resolve({ ok: true });
      },
      onMessage: { addListener(callback) { messageListeners.push(callback); } }
    }
  };
  const sandbox = {
    browser, document, window, URL,
    location: { href, hostname, origin: new URL(href).origin, pathname: new URL(href).pathname },
    globalThis: {},
    requestAnimationFrame(callback) { const id = nextFrame++; rafCallbacks.set(id, callback); return id; },
    Math, Number, String, Promise
  };
  if (presetLoaded) sandbox.globalThis.__soaaDocsToolsLoaded = true;
  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });
  harness = {
    body, document, documentListeners, elements, global: sandbox.globalThis,
    messages, messageListeners, rafCallbacks, scroll: (value) => { currentScroll = value; },
    scrollTarget: () => scrollTarget, setSelectedText: (value) => { selectionText = value; }, windowListeners
  };
  return harness;
}

const flushPromises = async () => { await Promise.resolve(); await new Promise((resolve) => setImmediate(resolve)); };
const sendToListener = (listener, message) => {
  let response;
  const returned = listener(message, {}, (value) => { response = value; });
  return { returned, response };
};

beforeEach(() => { harness = undefined; });
afterEach(() => { harness = undefined; });

describe("content script de documentação da extensão Firefox", () => {
  it("canoniza URL, mostra título/seção e atualiza barra, retomada e marcação manual", async () => {
    const runtime = loadScript({ savedBookmark: { scrollY: 900 } });
    await flushPromises();
    const [host, banner] = runtime.elements;
    assert.equal(host.shadowRoot, null, "mode closed não expõe shadowRoot");
    assert.equal(banner.shadowRoot, null, "mode closed não expõe shadowRoot");
    assert.equal(host._shadow.elements.has("mark"), true);
    assert.equal(banner._shadow.elements.has("continue"), true);
    assert.equal(runtime.messages[0].url, "https://developer.mozilla.org/en-US/docs/Web/JavaScript?lang=en");

    const { returned, response: details } = sendToListener(runtime.messageListeners[0], { type: "soaa:docs:metadata" });
    assert.equal(returned, false);
    assert.deepEqual({ ...details }, {
      url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript?lang=en",
      title: "JavaScript Guide", scrollY: 0, maxScrollY: 1_200, heading: "Guia inicial"
    });

    banner._shadow.elements.get("continue").click();
    assert.deepEqual({ ...runtime.scrollTarget() }, { top: 900, behavior: "smooth" });
    assert.equal(banner.removed, true);

    host._shadow.elements.get("mark").click();
    await flushPromises();
    assert.equal(runtime.messages.at(-1).type, "soaa:study:doc-progress");
    assert.equal(runtime.messages.at(-1).payload.scrollPosition, 900);
    host._shadow.elements.get("top").click();
    assert.deepEqual({ ...runtime.scrollTarget() }, { top: 0, behavior: "smooth" });

    runtime.scroll(600);
    runtime.windowListeners.get("scroll")[0]();
    assert.equal(host._shadow.progressBar.style.width, "50%");
    assert.equal(host._shadow.elements.size, 2);
  });

  it("salva rolagem significativa uma vez por frame e captura seleção pelo atalho", async () => {
    const runtime = loadScript({ selectedText: "  const answer = 42;  " });
    runtime.scroll(350);
    runtime.windowListeners.get("scroll")[0]();
    runtime.windowListeners.get("scroll")[1]();
    runtime.windowListeners.get("scroll")[1]();
    assert.equal(runtime.rafCallbacks.size, 1);
    [...runtime.rafCallbacks.values()][0]();
    assert.equal(runtime.messages.filter((message) => message.type === "soaa:study:doc-progress").length, 1);
    assert.equal(runtime.messages.at(-1).payload.scrollPosition, 350);

    runtime.scroll(400);
    runtime.windowListeners.get("scroll")[0]();
    runtime.windowListeners.get("scroll")[1]();
    [...runtime.rafCallbacks.values()].at(-1)();
    assert.equal(runtime.messages.filter((message) => message.type === "soaa:study:doc-progress").length, 1);

    const keydown = runtime.documentListeners.get("keydown").callback;
    keydown({ ctrlKey: true, shiftKey: true, code: "KeyS" });
    assert.equal(runtime.messages.at(-1).type, "soaa:study:bookmark");
    assert.equal(runtime.messages.at(-1).payload.text, "const answer = 42;");
    keydown({ ctrlKey: false, shiftKey: true, code: "KeyS" });
    assert.equal(runtime.messages.at(-1).type, "soaa:study:bookmark");
    keydown({ ctrlKey: true, shiftKey: false, code: "KeyS" });
    keydown({ ctrlKey: true, shiftKey: true, code: "KeyA" });
    assert.equal(runtime.messages.at(-1).type, "soaa:study:bookmark");
    runtime.setSelectedText("x".repeat(10_050));
    keydown({ ctrlKey: true, shiftKey: true, code: "KeyS" });
    assert.equal(runtime.messages.at(-1).payload.text.length, 10_000);
  });

  it("usa o evento de carregamento tardio, limpa atalho vazio e retoma ao fechar a página", async () => {
    const runtime = loadScript({ readyState: "loading", selectedText: "  " });
    assert.equal(runtime.elements.length, 0);
    runtime.windowListeners.get("scroll")[0]();
    const ready = runtime.documentListeners.get("DOMContentLoaded");
    assert.deepEqual({ ...ready.options }, { once: true });
    ready.callback();
    assert.equal(runtime.elements.length, 1);

    runtime.documentListeners.get("keydown").callback({ ctrlKey: true, shiftKey: true, code: "KeyS" });
    assert.equal(runtime.messages.some((message) => message.type === "soaa:study:bookmark"), false);
    runtime.windowListeners.get("pagehide")[0]();
    await flushPromises();
    assert.equal(runtime.messages.filter((message) => message.type === "soaa:study:doc-progress").length, 1);
  });

  it("restaura posição via mensagem, rejeita URL inválida com fallback e fecha o banner", async () => {
    const runtime = loadScript({
      href: "https://docs.rs/crate/example/latest/index.html",
      canonicalHref: "invalid url",
      scrollY: 500,
      savedBookmark: { scrollY: -20 },
      headings: [{ innerText: "Fora da viewport", top: 300 }]
    });
    await flushPromises();
    assert.equal(runtime.elements.length, 1);
    const { returned: metaRet, response: metadata } = sendToListener(runtime.messageListeners[0], { type: "soaa:docs:metadata" });
    assert.equal(metaRet, false);
    assert.equal(metadata.url, "https://docs.rs/crate/example/latest/index.html");
    assert.equal(metadata.heading, "");
    const scrollRes = sendToListener(runtime.messageListeners[0], { type: "soaa:docs:scroll-to", scrollY: -10 });
    assert.equal(scrollRes.returned, false);
    assert.deepEqual({ ...scrollRes.response }, { ok: true });
    assert.deepEqual({ ...runtime.scrollTarget() }, { top: 0, behavior: "smooth" });
    sendToListener(runtime.messageListeners[0], { type: "soaa:docs:scroll-to", scrollY: "inválido" });
    assert.deepEqual({ ...runtime.scrollTarget() }, { top: 0, behavior: "smooth" });
    assert.equal(runtime.messageListeners[0]({ type: "unknown" }), undefined);
    assert.equal(runtime.messageListeners[0](null), undefined);
  });

  it("ignora posição já próxima, fecha aviso e tolera falha ao consultar o SOAA", async () => {
    const nearby = loadScript({ scrollY: 450, savedBookmark: { scrollY: 500 } });
    await flushPromises();
    assert.equal(nearby.elements.length, 1);

    const dismiss = loadScript({ savedBookmark: { scrollY: 700 } });
    await flushPromises();
    const banner = dismiss.elements[1];
    banner._shadow.elements.get("dismiss").click();
    assert.equal(banner.removed, true);

    const offline = loadScript({ bookmarkError: true, messageError: true, selectedText: "nota" });
    await flushPromises();
    assert.equal(offline.elements.length, 1);
    offline.documentListeners.get("keydown").callback({ ctrlKey: true, shiftKey: true, code: "KeyS" });
    await flushPromises();
    assert.equal(offline.messages.at(-1).type, "soaa:study:bookmark");
  });

  it("mostra progresso zero quando a página não tem área rolável e tolera heading sem título", async () => {
    const runtime = loadScript({ scrollHeight: 800, innerHeight: 800 });
    const host = runtime.elements[0];
    assert.equal(host._shadow.progressBar.style.width, "0%");
    runtime.windowListeners.get("resize")[0]();
    assert.equal(host._shadow.progressBar.style.width, "0%");
    const untitled = loadScript({ headings: [{ top: 0 }] });
    const { response: metadata } = sendToListener(untitled.messageListeners[0], { type: "soaa:docs:metadata" });
    assert.equal(metadata.heading, "");
  });

  it("anexa o painel ao elemento raiz quando o body ainda não existe", () => {
    const runtime = loadScript({ bodyPresent: false });
    assert.equal(runtime.elements.length, 1);
  });

  it("usa URL atual sem canonical e anexa banner à raiz sem body", async () => {
    const runtime = loadScript({ hasCanonical: false, bodyPresent: false, savedBookmark: { scrollY: 800 } });
    await flushPromises();
    assert.equal(runtime.messages[0].url, "https://developer.mozilla.org/en-US/docs/Web/JavaScript");
    assert.equal(runtime.elements.length, 2);
  });

  it("não injeta ferramentas duplicadas nem registra YouTube", async () => {
    const duplicate = loadScript({ presetLoaded: true });
    assert.equal(duplicate.elements.length, 0);
    const youtube = loadScript({ hostname: "www.youtube.com", href: "https://www.youtube.com/watch?v=1" });
    assert.equal(youtube.elements.length, 0);
    assert.equal(youtube.messages.length, 0);
  });
});

it("acompanha o painel de leitura interno e ignora uma barra lateral", async () => {
  const runtime = loadScript({savedBookmark:{scrollY:650}});
  await flushPromises();
  const panel = {scrollHeight:2200,clientHeight:600,scrollTop:800,
    matches:()=>false,closest:()=>null,scrollTo({top}){this.scrollTop=top;}};
  runtime.documentListeners.get("scroll").callback({target:panel});
  const [host,banner] = runtime.elements;
  assert.equal(host._shadow.progressBar.style.width,"50%");
  runtime.documentListeners.get("scroll").callback({target:{...panel,scrollTop:12,closest:()=>true}});
  host._shadow.getElementById("mark").click();
  assert.equal(runtime.messages.at(-1).payload.scrollPosition,800);
  host._shadow.getElementById("top").click();
  assert.equal(panel.scrollTop,0);
  banner._shadow.getElementById("continue").click();
  assert.equal(panel.scrollTop,650);
  sendToListener(runtime.messageListeners[0], {type:"soaa:docs:scroll-to",scrollY:300});
  assert.equal(panel.scrollTop,300);
});
