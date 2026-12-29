"use strict";

/**
 * Contratos específicos do service worker MV3 do Chromium:
 * `chrome` como origem da API `browser`, fallback `contextMenus` e as
 * rejeições assíncronas respondidas por `sendResponse`.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scriptPath = path.join(__dirname, "..", "background.js");
let harness;

function eventSlot() { return { listeners: [], addListener(fn) { this.listeners.push(fn); } }; }

function loadWorker({
  provideBrowser = true,
  provideChrome = false,
  menus = "menus",
  initialState = {},
  fetchResponses = [],
  storageFailure = null,
  alarmClearFailure = null
} = {}) {
  const state = structuredClone(initialState);
  const notifications = [];
  const menusCreated = [];
  let alarmCleared = null;
  const runtime = { onMessage: eventSlot(), onInstalled: eventSlot(), onStartup: eventSlot(), getURL: (p) => `chrome-extension://soaa/${p}` };
  const alarmEvent = eventSlot();
  const alarms = [];
  const requests = [];
  const fetchQueue = [...fetchResponses];
  const menuClick = eventSlot();
  const commandEvent = eventSlot();
  const makeMenusApi = () => ({
    create(input) { menusCreated.push(input); return Promise.resolve("menu"); },
    onClicked: menuClick
  });
  const browser = {
    runtime,
    storage: {
      local: {
        async get(keys) {
          const failed = storageFailure && (typeof keys === "string"
            ? keys === storageFailure
            : Array.isArray(keys) && keys.includes(storageFailure));
          if (failed) throw new Error(`falha ao ler ${storageFailure}`);
          if (typeof keys === "string") return { [keys]: state[keys] };
          if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, state[key]]));
          return { ...state };
        },
        async set(patch) { Object.assign(state, patch); },
        async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete state[key]; }
      },
      session: {
        async get(key) { return { [key]: state[`session:${key}`] }; },
        async set(patch) { for (const [key, value] of Object.entries(patch)) state[`session:${key}`] = value; },
        async remove(key) { delete state[`session:${key}`]; }
      }
    },
    alarms: {
      onAlarm: alarmEvent,
      create(name, info) { alarms.push({ name, ...info }); },
      async clear(name) { alarmCleared = name; if (alarmClearFailure) throw new Error(alarmClearFailure); return true; }
    },
    notifications: { async create(id, input) { notifications.push({ id, ...input }); } },
    tabs: {
      async query() { return []; },
      async create(input) { return { id: 1, ...input }; },
      async sendMessage() { return { ok: true }; },
      async remove() {},
      async get() { return { id: 1, status: "complete" }; }
    },
    action: {
      async setBadgeBackgroundColor() {},
      async setBadgeText() {}
    },
    identity: { getRedirectURL: () => "chrome-extension://soaa/callback", async launchWebAuthFlow() { return ""; } },
    commands: { onCommand: commandEvent }
  };
  if (menus === "contextMenus") browser.contextMenus = makeMenusApi();
  else browser.menus = makeMenusApi();

  const sandbox = {
    fetch: async (url, options = {}) => {
      requests.push({ url: String(url), ...options });
      const response = fetchQueue.shift() ?? {};
      return { ok: response.ok ?? true, status: response.status ?? 200, text: async () => response.text || JSON.stringify(response.data || {}), json: async () => response.data || {} };
    },
    URL, URLSearchParams, Date, Math, Number, String, Object, Array, Boolean, Map, Set, Promise, JSON, Error,
    setTimeout(callback) { callback(); return 1; },
    clearTimeout() {}
  };
  if (provideBrowser) sandbox.browser = browser;
  if (provideChrome) sandbox.chrome = browser;
  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });
  harness = {
    alarmEvent, commandEvent, global: sandbox, menuClick, menusCreated, notifications,
    runtime, state, alarms, requests, alarmsCleared: () => alarmCleared
  };
  return harness;
}

const send = (worker, message) => new Promise((resolve) => {
  let settled = false;
  const finish = (value) => {
    if (settled) return;
    settled = true;
    resolve(value);
  };
  const returned = worker.runtime.onMessage.listeners[0](message, {}, finish);
  // Contrato estrito Chrome/Edge MV3: ignorar Promise retornada.
  if (returned !== true && !settled) {
    finish(undefined);
  }
});

it("faz heartbeat autenticado ao instalar ou atualizar com o navegador ainda aberto", async () => {
  const worker = loadWorker({
    initialState: { settings: { soaaToken: "pareamento-persistente" } },
    fetchResponses: [{ ok: true, status: 200, data: { ok: true } }]
  });

  await worker.runtime.onInstalled.listeners[0]({ reason: "update" });

  assert.equal(worker.requests.length, 1);
  assert.equal(worker.requests[0].url, "http://127.0.0.1:3333/api/extension/status");
  assert.equal(worker.requests[0].headers.Authorization, "Bearer pareamento-persistente");
  assert.ok(worker.state.soaaCommStatus.lastOkAt > 0);
  assert.equal(worker.alarms.filter((alarm) => alarm.name === "soaa-connection-heartbeat").length, 1);
});

it("repete GET de status como POST de leitura autenticado quando o browser omite Origin", async () => {
  const worker = loadWorker({
    initialState: { settings: { soaaToken: "pareamento-persistente" } },
    fetchResponses: [
      { ok: false, status: 403, data: { error: "Origem não autorizada" } },
      { ok: true, status: 200, data: { ok: true } }
    ]
  });

  const result = await send(worker, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });

  assert.equal(result.ok, true);
  assert.equal(worker.requests.length, 2);
  assert.equal(worker.requests[0].method, "GET");
  assert.equal(worker.requests[1].method, "POST");
  assert.equal(worker.requests[1].headers["X-SOAA-Read"], "1");
  assert.equal(worker.requests[1].headers.Authorization, "Bearer pareamento-persistente");
  assert.equal(worker.requests[1].body, undefined);
});

function loadContentListener(fileName, url, extra = {}) {
  let listener;
  const fullPath = path.join(__dirname, "..", fileName);
  const fakeElement = {
    style: { cssText: "" },
    shadowRoot: null,
    attachShadow: () => ({
      innerHTML: "",
      getElementById: () => ({ addEventListener() {}, textContent: "", value: "" }),
      querySelector: () => ({ style: {} })
    }),
    append() {}, remove() {}, getAttribute: () => null,
    getBoundingClientRect: () => ({ top: 0, bottom: 100 }),
    scrollIntoView() {}
  };
  const sandbox = {
    location: new URL(url),
    innerHeight: 800, scrollY: 0,
    document: {
      readyState: "complete", visibilityState: "visible", title: "Doc",
      body: fakeElement, documentElement: { scrollHeight: 1600, append() {} },
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => fakeElement, getElementById: () => null,
      addEventListener() {}
    },
    browser: {
      runtime: {
        onMessage: { addListener(fn) { listener = fn; } },
        sendMessage: async () => ({ ok: true })
      }
    },
    URL, TextEncoder, Uint8Array, Promise, Math, Number, String, Array, Date,
    crypto: { subtle: { digest: async () => new Uint8Array([1, 2, 3]).buffer } },
    history: { replaceState() {} },
    MutationObserver: class { observe() {} },
    addEventListener() {}, requestAnimationFrame() {}, setInterval() { return 1; },
    scrollTo() {}, ...extra
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(fullPath, "utf8"), sandbox, { filename: fullPath });
  return listener;
}

function callStrictMv3Sync(listener, message) {
  let response;
  let called = false;
  const returned = listener(message, {}, (value) => {
    called = true;
    response = value;
  });
  return { returned, called, response };
}

afterEach(() => { harness = undefined; });

describe("service worker MV3 do Chromium — compatibilidade e rejeições", () => {
  it("restabelece conexão local no startup e retransmite a fila usando o token do SOAA", async () => {
    const worker = loadWorker({
      initialState: {
        settings: { soaaToken: "pareado" },
        studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "fila" } }]
      },
      fetchResponses: [{ data: { connected: true } }, {}]
    });

    await worker.runtime.onStartup.listeners[0]();

    assert.equal(worker.alarms.some((alarm) => alarm.name === "soaa-connection-heartbeat" && alarm.periodInMinutes === 1), true);
    assert.equal(worker.requests[0].url, "http://127.0.0.1:3333/api/extension/status");
    assert.equal(worker.requests[0].headers.Authorization, "Bearer pareado");
    assert.deepEqual(Array.from(worker.state.studyRetryQueue), []);
    assert.ok(worker.state.soaaCommStatus.lastOkAt > 0);
  });

  it("heartbeat periódico repete a tentativa e mantém fila ao receber HTTP 401 ou falha de rede", async () => {
    const unauthorized = loadWorker({
      initialState: { settings: { soaaToken: "antigo" }, studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: {} }] },
      fetchResponses: [{ ok: false, status: 401, data: { error: "pareamento inválido" } }]
    });
    await unauthorized.alarmEvent.listeners[0]({ name: "soaa-connection-heartbeat" });
    assert.equal(unauthorized.requests.length, 1);
    assert.equal(unauthorized.state.studyRetryQueue.length, 1);
    assert.equal(unauthorized.state.soaaCommLog[0].status, 401);

    const offline = loadWorker({ initialState: { settings: { soaaToken: "pareado" } } });
    offline.global.fetch = async () => { throw new Error("SOAA fechado"); };
    await offline.alarmEvent.listeners[0]({ name: "soaa-connection-heartbeat" });
    assert.match(offline.state.soaaCommLog[0].message, /SOAA fechado/);
    assert.equal(offline.state.studyRetryQueue, undefined);

    const startupOffline = loadWorker({ initialState: { settings: { soaaToken: "pareado" } } });
    startupOffline.global.fetch = async () => { throw new Error("SOAA fechado"); };
    await startupOffline.runtime.onStartup.listeners[0]();
    assert.equal(startupOffline.alarms.some((alarm) => alarm.name === "soaa-connection-heartbeat"), true);
  });

  it("adapta a API exposta apenas em chrome e registra os ouvintes", async () => {
    const worker = loadWorker({ provideBrowser: false, provideChrome: true });

    assert.equal(worker.global.browser, worker.global.chrome);
    assert.equal(worker.runtime.onMessage.listeners.length, 1);
    await worker.runtime.onInstalled.listeners[0]();
    assert.equal(worker.menusCreated.length, 1);
    assert.deepEqual({ ...worker.state.settings }, {
      endpoint: "http://127.0.0.1:47831/import",
      apiKey: "",
      clientId: "",
      soaaToken: "",
      silo: "Perfil Chrome/Edge"
    });
  });

  it("usa contextMenus quando o navegador não expõe menus", async () => {
    const worker = loadWorker({ menus: "contextMenus" });

    await worker.runtime.onInstalled.listeners[0]();
    assert.equal(worker.menusCreated.length, 1);
    assert.equal(worker.menusCreated[0].id, "soaa-capture");
    await worker.menuClick.listeners[0]({ menuItemId: "soaa-capture" }, null);
    assert.equal(worker.state.lastCapture, undefined);
  });

  it("responde falha quando a leitura do modo demo rejeita no início do foco", async () => {
    const worker = loadWorker({ storageFailure: "extensionDemoEnabled" });

    const response = await send(worker, { type: "soaa:demo:focus-start", deadline: Date.now() + 5_000 });

    assert.deepEqual({ ...response }, { ok: false });
  });

  it("confirma o cancelamento de foco mesmo quando alarms.clear rejeita", async () => {
    const worker = loadWorker({ alarmClearFailure: "alarme travado" });

    const response = await send(worker, { type: "soaa:demo:focus-cancel" });

    assert.deepEqual({ ...response }, { ok: true });
    assert.equal(worker.alarmsCleared(), "soaa-demo-focus");
  });

  it("traduz a rejeição inesperada de studySend em resposta de erro", async () => {
    const worker = loadWorker({
      initialState: { settings: { soaaToken: "secret" } },
      storageFailure: "extensionDemoEnabled"
    });

    const response = await send(worker, { type: "soaa:study:note", payload: { text: "nota" } });

    assert.equal(response.ok, false);
    assert.match(response.error, /falha ao ler extensionDemoEnabled/);
  });

  it("responde soaa:study:request pelo contrato sendResponse (sucesso e rejeição)", async () => {
    const okWorker = loadWorker({ initialState: { settings: { soaaToken: "secret" } } });
    const okResponse = await send(okWorker, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/subjects" });
    assert.deepEqual({ ...okResponse }, { ok: true, status: 200, data: {} });

    const errWorker = loadWorker({ initialState: { settings: {} } });
    const errResponse = await send(errWorker, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/subjects" });
    assert.equal(errResponse.ok, false);
    assert.match(errResponse.error, /Conecte a extensão ao SOAA/);

    const errNonError = loadWorker({ storageFailure: "settings" });
    const nonErrorResponse = await send(errNonError, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/subjects" });
    assert.equal(nonErrorResponse.ok, false);
    assert.match(nonErrorResponse.error, /falha ao ler settings/);
  });

  it("content-docs.js e content-pdf.js usam sendResponse sem retornar Promise no MV3", () => {
    const docsListener = loadContentListener("content-docs.js", "https://developer.mozilla.org/pt-BR/docs/Web");
    const docsMeta = callStrictMv3Sync(docsListener, { type: "soaa:docs:metadata" });
    assert.equal(docsMeta.returned, false);
    assert.equal(docsMeta.called, true);
    assert.equal(docsMeta.response.title, "Doc");
    const docsScroll = callStrictMv3Sync(docsListener, { type: "soaa:docs:scroll-to", scrollY: 120 });
    assert.equal(docsScroll.returned, false);
    assert.equal(docsScroll.called, true);
    assert.deepEqual({ ...docsScroll.response }, { ok: true });

    const pdfListener = loadContentListener("content-pdf.js", "https://example.org/aula.pdf#page=2");
    const pdfMeta = callStrictMv3Sync(pdfListener, { type: "soaa:pdf:metadata" });
    assert.equal(pdfMeta.returned, false);
    assert.equal(pdfMeta.called, true);
    assert.equal(pdfMeta.response.isPdf, true);
    const pdfSeek = callStrictMv3Sync(pdfListener, { type: "soaa:pdf:seek", pageNumber: 3 });
    assert.equal(pdfSeek.returned, false);
    assert.equal(pdfSeek.called, true);
    assert.deepEqual({ ...pdfSeek.response }, { ok: true });
  });
});
