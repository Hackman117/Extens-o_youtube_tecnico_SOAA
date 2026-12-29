"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;
function createPopup({
  state = {},
  tab = { id: 7, url: "https://www.youtube.com/watch?v=v1&list=pl1", title: "Aula de Cálculo", cookieStoreId: "firefox-container-1" },
  tabMessages = {},
  api = {},
  permission = true,
  identityError = null,
  tabCreateError = null,
  tabsQueryErrors = [],
  storageGetErrors = [],
  storageRemoveError = null,
  tabsCreateUnavailable = false,
  scriptingUnavailable = false,
  scriptResults = [],
  scriptError = null,
  fetchError = null,
  fetchResponse = { ok: true, status: 200 },
  storageReadErrorFor = null,
  timerHooks = null,
  removeElements = []
} = {}) {
  dom?.window.close();
  const storage = structuredClone(state);
  const runtimeCalls = [];
  const tabCalls = [];
  const createdTabs = [];
  const scripts = [];
  const intervals = [];
  const listeners = [];
  const browser = {
    storage: {
      local: {
        async get(keys) {
          if (keys === storageReadErrorFor) throw new Error("falha de leitura local");
          if (typeof keys === "string" && storageGetErrors.includes(keys)) {
            storageGetErrors.splice(storageGetErrors.indexOf(keys), 1);
            throw new Error("falha de leitura local");
          }
          if (typeof keys === "string") return { [keys]: storage[keys] };
          if (Array.isArray(keys)) {
            const failed = keys.find((key) => storageGetErrors.includes(key));
            if (failed) {
              storageGetErrors.splice(storageGetErrors.indexOf(failed), 1);
              throw new Error("falha de leitura local");
            }
            return Object.fromEntries(keys.map((key) => [key, storage[key]]));
          }
          return { ...storage };
        },
        async set(patch) {
          for (const [key, newValue] of Object.entries(patch)) {
            const oldValue = storage[key]; storage[key] = newValue;
            for (const fn of listeners) fn({ [key]: { oldValue, newValue } }, "local");
          }
        },
        async remove(keys) {
          if (storageRemoveError) throw storageRemoveError;
          for (const key of [].concat(keys)) delete storage[key];
        }
      },
      onChanged: { addListener(fn) { listeners.push(fn); } }
    },
    runtime: {
      async sendMessage(message) {
        runtimeCalls.push(message);
        if (message.type === "soaa:study:request") {
          const pathname = new URL(message.url).pathname.replace("/api/extension/", "");
          const endpoint = pathname.split("/").at(-1);
          const value = api[pathname] ?? api[endpoint];
          if (value instanceof Error) throw value;
          return typeof value === "function" ? value(message) : value ?? { ok: true, status: 200, data: {} };
        }
        const response = api[message.type];
        if (response instanceof Error) throw response;
        return typeof response === "function" ? response(message) : response ?? { ok: true };
      }
    },
    tabs: {
      async query() {
        if (tabsQueryErrors.length) throw tabsQueryErrors.shift();
        return tab ? [tab] : [];
      },
      async sendMessage(tabId, message) {
        tabCalls.push({ tabId, message });
        const value = tabMessages[message.type];
        if (value instanceof Error) throw value;
        return typeof value === "function" ? value(message) : value ?? null;
      },
      ...(!tabsCreateUnavailable ? { async create(input) { if (tabCreateError) throw tabCreateError; createdTabs.push(input); return input; } } : {})
    },
    contextualIdentities: { async get(id) { if (identityError) throw identityError; return { id, name: "Mecatrônica" }; } },
    ...(!scriptingUnavailable ? { scripting: { async executeScript(input) { scripts.push(input); if (scriptError) throw scriptError; return scriptResults; } } } : {}),
    permissions: { async request() { return permission; } },
    downloads: { async download(input) { (storage.downloads ||= []).push(input); return 1; } }
  };
  dom = new JSDOM(fs.readFileSync(path.join(root, "popup.html"), "utf8"), { url: "moz-extension://soaa/popup.html", runScripts: "outside-only" });
  const { window } = dom;
  for (const id of removeElements) window.document.getElementById(id)?.remove();
  const chromiumBuild = path.basename(root).includes("chromium");
  if (chromiumBuild) window.chrome = browser;
  else window.browser = browser;
  window.fetch = async (...args) => {
    window.__fetchCalls ??= [];
    window.__fetchCalls.push(args);
    if (fetchError) throw fetchError;
    return fetchResponse;
  };
  const closeWindow = window.close.bind(window);
  window.close = () => { window.__closed = true; closeWindow(); };
  if (timerHooks) {
    window.setInterval = (callback, delay) => {
      const id = 90 + timerHooks.intervals.length;
      timerHooks.intervals.push({ callback, delay, id });
      return id;
    };
    window.clearInterval = (id) => timerHooks.cleared.push(id);
  }
  window.URL.createObjectURL = () => "blob:popup-test";
  window.URL.revokeObjectURL = () => {};
  for (const file of [...(chromiumBuild ? ["compat.js"] : []), "lib/store.js", "demo.js", "popup.js"]) {
    const fullPath = path.join(root, file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), dom.getInternalVMContext(), { filename: fullPath });
  }
  return { window, storage, runtimeCalls, tabCalls, createdTabs, scripts, intervals, storageGetErrors };
}
async function settle() { for (let index = 0; index < 8; index += 1) await new Promise((resolve) => setImmediate(resolve)); }
function el(id) { return dom.window.document.getElementById(id); }
const videoPayload = { page: { kind: "watch-playlist" }, playlist: { id: "pl1", title: "Cálculo I", channel: "Universidade" }, videos: [{ id: "v1", title: "Limites", durationSeconds: 600, watched: false }] };
const videoMetadata = { url: "https://www.youtube.com/watch?v=v1&list=pl1", title: "Limites", videoId: "v1", playlistId: "pl1", currentTime: 120, duration: 600 };
const studyApi = {
  status: { ok: true, status: 200, data: { connected: true } },
  subjects: { ok: true, status: 200, data: [{ id: 4, name: "Cálculo" }] },
  courses: { ok: true, status: 200, data: [{ id: 9, title: "Mecatrônica", nodes: [{ id: 3, title: "Derivadas" }] }] },
  association: { ok: true, status: 200, data: { association: null } },
  "material-subject": { ok: true, status: 200, data: { subjectId: 4 } },
  "recent-context": { ok: true, status: 200, data: { materials: [] } },
  "resume-point": { ok: true, status: 200, data: { timestampCurrentSeconds: 125 } }
};
afterEach(() => { dom?.window.close(); dom = undefined; });

describe(`popup da extensão ${path.basename(root).includes("chromium") ? "Chromium" : "Firefox"}`, () => {
  it("separa estudo, YouTube e pesquisa em abas acessíveis que exibem o painel escolhido", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    const tablist = app.window.document.querySelector('[role="tablist"]');
    assert.ok(tablist);
    const studyTab = el("popup-tab-study");
    const youtubeTab = el("popup-tab-youtube");
    const searchTab = el("popup-tab-search");
    assert.equal(studyTab.getAttribute("aria-selected"), "true");
    assert.equal(el("panel-study").hidden, false);
    assert.equal(el("panel-youtube").hidden, true);
    assert.equal(el("panel-search").hidden, true);

    youtubeTab.click();
    assert.equal(youtubeTab.getAttribute("aria-selected"), "true");
    assert.equal(el("panel-youtube").hidden, false);
    assert.equal(el("playlist-title").textContent, "Cálculo I");
    assert.equal(el("panel-study").hidden, true);

    searchTab.click();
    assert.equal(searchTab.getAttribute("aria-selected"), "true");
    assert.equal(el("panel-search").hidden, false);
    assert.ok(el("book-search-title"));
    assert.equal(el("panel-youtube").hidden, true);

    studyTab.click();
    assert.equal(studyTab.getAttribute("aria-selected"), "true");
    assert.equal(el("panel-study").hidden, false);

    const unsupported = new app.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    studyTab.dispatchEvent(unsupported);
    assert.equal(unsupported.defaultPrevented, false);
    const left = new app.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
    studyTab.dispatchEvent(left);
    assert.equal(left.defaultPrevented, true);
    assert.equal(searchTab.getAttribute("aria-selected"), "true");
    assert.equal(app.window.document.activeElement, searchTab);
    const home = new app.window.KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true });
    searchTab.dispatchEvent(home);
    assert.equal(studyTab.getAttribute("aria-selected"), "true");
    const end = new app.window.KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true });
    studyTab.dispatchEvent(end);
    assert.equal(searchTab.getAttribute("aria-selected"), "true");
    const right = new app.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
    searchTab.dispatchEvent(right);
    assert.equal(studyTab.getAttribute("aria-selected"), "true");
  });

  it("mostra no topo se o SOAA está conectado, offline ou em demonstração", async () => {
    let online = true;
    const connected = createPopup({ state: { studyRetryQueue: [{ id: 1 }] }, api: { ...studyApi, status: () => online ? studyApi.status : { ok: false, status: 503 } } });
    const intervals = [];
    let nextIntervalId = 1;
    connected.window.setInterval = (callback, delay) => { intervals.push({ callback, delay, id: nextIntervalId }); return nextIntervalId++; };
    connected.window.clearInterval = () => {};
    await settle();
    assert.equal(el("connection-indicator").getAttribute("data-state"), "connected");
    assert.match(el("connection-indicator").textContent, /SOAA conectado/i);
    assert.match(el("connection-indicator").textContent, /1 pendência/);
    assert.equal(intervals[0].delay, 5000);
    online = false;
    intervals[0].callback();
    await settle();
    assert.equal(el("connection-indicator").getAttribute("data-state"), "offline");
    assert.match(el("connection-indicator").textContent, /1 pendência na fila/);

    const offline = createPopup({ api: { ...studyApi, status: new Error("offline") } });
    await settle();
    assert.equal(el("connection-indicator").getAttribute("data-state"), "offline");
    assert.match(el("connection-indicator").textContent, /SOAA offline/i);

    const invalid = createPopup({ state: { studyRetryQueue: [{ id: 1 }, { id: 2 }] }, api: { ...studyApi, status: { ok: false, status: 401 } } });
    await settle();
    assert.equal(el("connection-indicator").getAttribute("data-state"), "invalid");
    assert.match(el("connection-indicator").textContent, /Token inválido/);
    assert.match(el("connection-indicator").textContent, /2 pendências/);

    const demo = createPopup({ state: { extensionDemoEnabled: true } });
    await settle();
    assert.equal(el("connection-indicator").getAttribute("data-state"), "demo");
    assert.match(el("connection-indicator").textContent, /Demonstração/i);
    assert.equal(demo.runtimeCalls.some((call) => call.type === "soaa:study:request"), false);
  });

  it("pausa o monitor ao entrar em demo e o reinicia ao voltar ao modo real", async () => {
    const timerHooks = { intervals: [], cleared: [] };
    const app = createPopup({ api: studyApi, timerHooks });
    await settle();
    assert.equal(timerHooks.intervals.length, 1);
    el("toggle-demo").click();
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "demo");
    assert.deepEqual(timerHooks.cleared, [timerHooks.intervals[0].id]);
    const requestsInDemo = app.runtimeCalls.filter((call) => call.type === "soaa:study:request").length;
    timerHooks.intervals[0].callback();
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "demo");
    assert.equal(app.runtimeCalls.filter((call) => call.type === "soaa:study:request").length, requestsInDemo);
    el("toggle-demo").click();
    await settle();
    assert.equal(timerHooks.intervals.length, 2);
    assert.equal(timerHooks.intervals[1].delay, 5000);
    assert.equal(el("connection-indicator").dataset.state, "connected");
    assert.ok(app.runtimeCalls.filter((call) => call.type === "soaa:study:request").length > requestsInDemo);
  });

  it("não cria dois monitores quando o evento de retorno ao modo real se repete", async () => {
    const app = createPopup({ state: { extensionDemoEnabled: true }, api: studyApi });
    const intervals = [];
    app.window.setInterval = (callback, delay) => { intervals.push({ callback, delay }); return intervals.length; };
    el("toggle-demo").click();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      app.window.dispatchEvent(new app.window.CustomEvent("soaa:extension-demo-mode", { detail: { enabled: false } }));
    }
    await settle();
    assert.equal(intervals.length, 1);
    assert.equal(intervals[0].delay, 5000);
  });

  it("mostra conexão sem pendências quando a fila ainda não foi criada", async () => {
    createPopup({ api: studyApi });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "connected");
    assert.doesNotMatch(el("connection-indicator").textContent, /pendência/i);
  });

  it("formata contagens plurais no estado conectado e offline e omite fila vazia no token inválido", async () => {
    createPopup({ state: { studyRetryQueue: [{ id: 1 }, { id: 2 }] }, api: studyApi });
    await settle();
    assert.match(el("connection-indicator").textContent, /2 pendências/);
    createPopup({ state: { studyRetryQueue: [{ id: 1 }, { id: 2 }] }, api: { ...studyApi, status: { ok: false, status: 503 } } });
    await settle();
    assert.match(el("connection-indicator").textContent, /2 pendências na fila/);
    createPopup({ api: { ...studyApi, status: { ok: false, status: 401 } } });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "invalid");
    assert.doesNotMatch(el("connection-indicator").textContent, /na fila/);
  });

  it("mantém rótulo seguro se uma chamada interna fornecer um estado de conexão desconhecido", async () => {
    const app = createPopup({ state: { extensionDemoEnabled: true } });
    await settle();
    app.window.setConnectionIndicator("unexpected-state");
    assert.equal(el("connection-indicator").dataset.state, "unexpected-state");
    assert.match(el("connection-indicator").textContent, /Verificando conexão com SOAA/);
  });

  it("ignora fila local malformada no indicador e mantém o estado conectado", async () => {
    createPopup({ state: { studyRetryQueue: { broken: true } }, api: studyApi });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "connected");
    assert.doesNotMatch(el("connection-indicator").textContent, /pendência/i);
  });

  it("mostra offline quando o servidor local responde com erro HTTP diferente de 401", async () => {
    createPopup({ state: { studyRetryQueue: [{ id: 1 }] }, api: { ...studyApi, status: { ok: false, status: 503 } } });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "offline");
    assert.match(el("connection-indicator").textContent, /1 pendência na fila/);
  });

  it("mostra offline e não inventa pendências quando a leitura da fila local falha", async () => {
    createPopup({ api: studyApi, storageReadErrorFor: "studyRetryQueue" });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "offline");
    assert.doesNotMatch(el("connection-indicator").textContent, /pendência/i);
  });

  it("não analisa resultados servidos por HTTP nem limpa resultados anteriores como sucesso", async () => {
    const app = createPopup({ tab: { id: 32, url: "http://www.google.com/search?q=livro", title: "Google" }, scriptResults: [{ result: ["openstax.org"] }] });
    await settle();
    const oldResult = app.window.document.createElement("li");
    oldResult.textContent = "resultado anterior";
    el("book-sites-results").append(oldResult);
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Abra uma pesquisa do Google/);
    assert.equal(el("book-sites-results").children.length, 0);
    assert.equal(app.scripts.length, 0);
    assert.equal(el("book-sites-check").disabled, false);
  });

  it("recupera-se de resposta de injeção sem array de domínios", async () => {
    const app = createPopup({ tab: { id: 33, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptResults: [{ result: { domain: "openstax.org" } }] });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Nenhum domínio externo/);
    assert.equal(el("book-sites-results").children.length, 0);
    assert.equal(el("book-sites-check").disabled, false);
  });

  it("remove domínios repetidos e malformados retornados pelo script de pesquisa", async () => {
    createPopup({ tab: { id: 34, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptResults: [{ result: ["openstax.org", "openstax.org", "bad host", "https://wrong.example/path", "unknown.example"] }] });
    await settle();
    el("book-sites-check").click();
    await settle();
    const hosts = [...el("book-sites-results").querySelectorAll("strong")].map((node) => node.textContent);
    assert.deepEqual(hosts, ["openstax.org", "unknown.example"]);
    assert.match(el("book-sites-status").textContent, /2 domínios analisados/);
  });

  it("limita a lista de fontes externas aos primeiros cem domínios únicos", async () => {
    const result = Array.from({ length: 120 }, (_, index) => `book${index}.example`);
    createPopup({ tab: { id: 35, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptResults: [{ result }] });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.equal(el("book-sites-results").children.length, 100);
    assert.match(el("book-sites-status").textContent, /100 domínios analisados/);
  });

  it("mantém o popup funcional se a área de contexto recente ou o indicador não estiverem no HTML", async () => {
    const app = createPopup({ api: studyApi, removeElements: ["recent-context", "connection-indicator"] });
    await settle();
    assert.equal(el("recent-context"), null);
    assert.equal(el("connection-indicator"), null);
    assert.equal(el("popup-tab-study").getAttribute("aria-selected"), "true");
    assert.equal(el("study-connection").textContent, "Conectado ao SOAA");
    assert.equal(app.runtimeCalls.some((call) => call.url?.endsWith("/recent-context")), false);
  });

  it("atualiza o contexto sem tentar vincular matéria quando curso ou etapa mudam sem matéria selecionada", async () => {
    const app = createPopup({
      tab: { id: 41, url: "https://docs.example.org/calculus", title: "Cálculo" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example.org/calculus", title: "Cálculo", scrollY: 0, maxScrollY: 100 } },
      api: studyApi
    });
    await settle();
    el("study-course").value = "9";
    el("study-course").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("study-course-node").disabled, false);
    assert.match(el("study-subject-status").textContent, /Contexto de estudo atualizado/);
    el("study-course-node").value = "3";
    el("study-course-node").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /Contexto de estudo atualizado/);
    assert.equal(app.runtimeCalls.some((call) => call.type === "soaa:study:associate"), false);
  });

  it("associa curso e etapa à playlist sem confundir a chave do vídeo", async () => {
    const app = createPopup({
      tab: { id: 48, url: "https://www.youtube.com/playlist?list=PL-calc", title: "Cálculo" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    el("study-video-subject").value = "4";
    el("study-course").value = "9";
    el("study-course").dispatchEvent(new app.window.Event("change"));
    await settle();
    el("study-course-node").value = "3";
    el("study-course-node").dispatchEvent(new app.window.Event("change"));
    await settle();
    const associations = app.runtimeCalls.filter((call) => call.type === "soaa:study:associate");
    assert.equal(associations.length, 2);
    assert.ok(associations.every((call) => call.payload.videoId === null && call.payload.playlistId === "PL-calc"));
    assert.ok(associations.every((call) => call.payload.courseId === 9));
    assert.deepEqual(associations.map((call) => call.payload.stepId), [null, 3]);
    assert.match(el("study-subject-status").textContent, /Vínculo ativo: Cálculo/);
  });

  it("continua abrindo a área de estudo quando a mensagem de metadados do YouTube rejeita", async () => {
    const app = createPopup({
      tab: { id: 42, url: "https://www.youtube.com/watch?v=lesson", title: "Aula" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": new Error("content script reiniciou") },
      api: studyApi
    });
    await settle();
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/);
    assert.equal(el("reading-tools").hidden, true);
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:study:metadata"), true);
    assert.equal(app.runtimeCalls.some((call) => call.url?.includes("resume-point")), false);
  });

  it("usa título padrão para uma playlist aberta sem título e permite anotar a página", async () => {
    const app = createPopup({
      tab: { id: 45, url: "https://www.youtube.com/playlist?list=PL-sem-titulo", title: "" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    el("quick-note").value = "Revisar a sequência da playlist";
    el("save-note").click();
    await settle();
    const note = app.runtimeCalls.find((call) => call.type === "soaa:study:note");
    assert.equal(note.payload.title, "Playlist do YouTube");
    assert.match(el("status").textContent, /Anotação salva/);
    assert.equal(el("quick-note").value, "");
  });

  it("preserva título vazio de anotação quando tanto a página quanto os metadados não têm título", async () => {
    const app = createPopup({
      tab: { id: 46, url: "https://docs.example.org/untitled", title: "" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example.org/untitled", title: "", scrollY: 0, maxScrollY: 0 } },
      api: studyApi
    });
    await settle();
    el("quick-note").value = "Ideia sem título de página";
    el("save-note").click();
    await settle();
    const note = app.runtimeCalls.find((call) => call.type === "soaa:study:note");
    assert.equal(note.payload.title, "");
    assert.equal(note.payload.url, "https://docs.example.org/untitled");
    assert.match(el("status").textContent, /Anotação salva/);
  });

  it("exibe rejeição não Error do download sem trocar por uma mensagem genérica", async () => {
    const app = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    app.window.SOAA.download = async () => { throw "download recusado pelo navegador"; };
    el("download").click();
    await settle();
    assert.match(el("status").textContent, /download recusado pelo navegador/);
    assert.equal(el("download").disabled, false);
  });

  it("não interrompe o vínculo se o checkpoint do content script rejeitar", async () => {
    const app = createPopup({
      tabMessages: {
        "soaa:pdf:metadata": null,
        "soaa:study:metadata": videoMetadata,
        "soaa:scan": { ok: true, payload: videoPayload },
        "soaa:study:checkpoint": new Error("aba navegou durante o vínculo")
      },
      api: studyApi
    });
    await settle();
    el("study-video-subject").value = "4";
    el("study-video-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /Vínculo ativo: Cálculo/);
    assert.equal(el("study-video-subject").disabled, false);
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:study:checkpoint"), true);
  });

  it("usa os fallbacks de leitura quando a primeira consulta do PDF e a injeção são recusadas", async () => {
    const app = createPopup({
      tab: { id: 43, url: "https://books.example.org/fundamentos.pdf#page=7", title: "" },
      tabMessages: { "soaa:pdf:metadata": new Error("viewer bloqueado") },
      scriptError: new Error("injeção bloqueada"),
      api: { ...studyApi, "pdf/register": { ok: true, status: 200, data: { material: { id: 77, currentPage: 7, totalPages: 0 } } } }
    });
    await settle();
    assert.equal(el("reading-tools").hidden, false);
    assert.equal(el("study-page").value, "7");
    assert.match(el("reading-position").textContent, /página 7.*fundamentos\.pdf/i);
    assert.match(el("study-connection").textContent, /visualizador bloqueado/);
    assert.equal(app.scripts.length, 1);
  });

  it("usa o fallback de página aproximada se a segunda consulta do PDF rejeitar", async () => {
    let reads = 0;
    const app = createPopup({
      tab: { id: 44, url: "https://books.example.org/book.pdf?pageNumber=12", title: "" },
      tabMessages: { "soaa:pdf:metadata": () => { reads += 1; if (reads === 2) throw new Error("viewer bloqueado"); return null; } },
      api: { ...studyApi, "pdf/register": { ok: true, status: 200, data: { material: { id: 78, currentPage: 12, totalPages: 0 } } } }
    });
    await settle();
    assert.equal(reads, 2);
    assert.equal(el("study-page").value, "12");
    assert.match(el("reading-position").textContent, /página 12/);
    assert.match(el("study-connection").textContent, /visualizador bloqueado/);
  });

  it("registra o PDF associado à matéria escolhida previamente no contexto de estudo", async () => {
    const app = createPopup({
      state: { extensionStudyContext: { subjectId: 4 } },
      tab: { id: 47, url: "https://books.example.org/physics.pdf", title: "Fundamentos de Física" },
      tabMessages: { "soaa:pdf:metadata": { isPdf: true, url: "https://books.example.org/physics.pdf", title: "Fundamentos de Física", pageNumber: 2, currentPage: 2, totalPages: 10 } },
      api: { ...studyApi, "pdf/register": { ok: true, status: 200, data: { material: { id: 79, currentPage: 2, totalPages: 10 } } } }
    });
    await settle();
    const registration = app.runtimeCalls.find((call) => call.url?.endsWith("/pdf/register"));
    assert.equal(el("study-video-subject").value, "4");
    assert.equal(JSON.parse(registration.options.body).subjectId, 4);
    assert.equal(el("reading-progress-bar").style.width, "20%");
  });

  it("pesquisa um livro por título e autor em qualquer site e abre no navegador atual", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    if (path.basename(root).includes("chromium")) assert.ok(app.window.browser, "compat.js deve adaptar chrome para browser no popup");
    el("book-search-title").value = "Introduction to Flight";
    el("book-search-author").value = "John D. Anderson";
    el("book-search").click();
    await settle();
    assert.equal(app.createdTabs.length, 1);
    const search = new URL(app.createdTabs[0].url);
    assert.equal(search.origin, "https://www.google.com");
    assert.equal(search.pathname, "/search");
    assert.match(search.searchParams.get("q"), /intitle:"Introduction to Flight"/);
    assert.match(search.searchParams.get("q"), /"John D\. Anderson"/);
    assert.doesNotMatch(search.searchParams.get("q"), /\bsite:|filetype:pdf|download/i);
    assert.equal(app.createdTabs[0].active, true);
    assert.match(el("book-search-status").textContent, /Pesquisa aberta/);
    assert.equal(app.window.__closed, undefined);
    assert.equal((app.window.__fetchCalls || []).length, 0);

    const sanitized = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("book-search-title").value = 'Introduction "to" Flight';
    el("book-search-author").value = "";
    el("book-search").click();
    await settle();
    assert.match(new URL(sanitized.createdTabs[0].url).searchParams.get("q"), /intitle:"Introduction to Flight"/);
    assert.doesNotMatch(new URL(sanitized.createdTabs[0].url).searchParams.get("q"), /""/);
  });

  it("valida título e apresenta falha ao abrir a nova aba", async () => {
    const empty = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /Informe o título/);
    assert.equal(empty.createdTabs.length, 0);
    el("book-search-title").value = "L".repeat(201);
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /no máximo 200 caracteres/);
    assert.equal(empty.createdTabs.length, 0);
    el("book-search-title").value = "Livro válido";
    el("book-search-author").value = "A".repeat(201);
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /autor deve ter no máximo 200/);

    const failed = createPopup({ tabCreateError: new Error("tabs.create indisponível"), tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("book-search-title").value = "Fundamentos de Física";
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /Não foi possível abrir a pesquisa/);
    assert.match(el("book-search-status").textContent, /tabs\.create indisponível/);
    assert.equal((failed.window.__fetchCalls || []).length, 0);

    const noMessage = createPopup({ tabCreateError: {}, tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("book-search-title").value = "Livro";
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /erro do navegador/);

    const unavailable = createPopup({ tabsCreateUnavailable: true, tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("book-search-title").value = "Livro";
    el("book-search").click();
    await settle();
    assert.match(el("book-search-status").textContent, /API de abas do navegador indisponível/);

  });

  it("pesquisa também no modo demo sem sincronizar dados de estudo", async () => {
    const app = createPopup({ state: { extensionDemoEnabled: true }, tab: { id: 8, url: "https://www.google.com/search?q=book", title: "Google" }, scriptResults: [{ result: ["openstax.org"] }] });
    await settle();
    assert.equal(app.window.document.body.classList.contains("demo-mode"), true);
    el("demo-book-search-title").value = "Rocket Propulsion Elements";
    el("demo-book-search").click();
    await settle();
    assert.equal(app.createdTabs.length, 1);
    const query = new URL(app.createdTabs[0].url).searchParams.get("q");
    assert.match(query, /intitle:"Rocket Propulsion Elements"/);
    assert.doesNotMatch(query, /\bsite:|filetype:pdf|download/i);
    assert.match(el("demo-book-search-status").textContent, /Pesquisa aberta/);
    assert.equal((app.window.__fetchCalls || []).length, 0);
    assert.equal(app.runtimeCalls.some((call) => call.type === "soaa:study:request"), false);
    el("demo-book-sites-check").click();
    await settle();
    assert.match(el("demo-book-sites-status").textContent, /1 domínios analisados/);
    assert.match(el("demo-book-sites-results").textContent, /Fonte reconhecida/);
  });

  it("classifica os domínios dos resultados Google por fonte reconhecida ou não verificada", async () => {
    const app = createPopup({
      tab: { id: 23, url: "https://www.google.com/search?q=livro", title: "Google" },
      scriptResults: [{ result: ["books.google.com", "sub.nasa.gov", "unknown.example"] }]
    });
    await settle();
    el("book-sites-check").click();
    await settle();
    const rows = [...el("book-sites-results").querySelectorAll("li")];
    assert.equal(rows.length, 3);
    assert.match(rows[0].textContent, /books\.google\.com.*Fonte reconhecida/i);
    assert.match(rows[1].textContent, /sub\.nasa\.gov.*Fonte reconhecida/i);
    assert.match(rows[2].textContent, /unknown\.example.*Não verificado/i);
    assert.equal(app.scripts.at(-1).target.tabId, 23);
    assert.match(el("book-sites-status").textContent, /3 domínios analisados/);
    assert.equal(app.window.__fetchCalls?.length || 0, 0);

    const wrapped = app.window.document.createElement("a");
    wrapped.href = "https://www.google.com/url?q=https%3A%2F%2Fbooks.google.com%2Fbooks%3Fid%3D1";
    app.window.document.body.append(wrapped);
    const external = app.window.document.createElement("a");
    external.href = "https://publisher.example/title";
    app.window.document.body.append(external);
    const internal = app.window.document.createElement("a");
    internal.href = "https://www.google.com/search?q=another";
    app.window.document.body.append(internal);
    assert.deepEqual(Array.from(app.scripts.at(-1).func()), ["books.google.com", "publisher.example"]);
  });

  it("só analisa resultados Google e informa ausência de resultados ou erro do script", async () => {
    const otherSite = createPopup({ tab: { id: 1, url: "https://example.org/book", title: "Livro" } });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Abra uma pesquisa do Google/);
    assert.equal(otherSite.scripts.length, 0);

    const empty = createPopup({ tab: { id: 2, url: "https://www.google.com/search?q=livro", title: "Google" } });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Nenhum domínio externo encontrado/);

    const failed = createPopup({ tab: { id: 3, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptError: new Error("injeção bloqueada") });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Não foi possível analisar os resultados/);
    assert.match(el("book-sites-status").textContent, /injeção bloqueada/);

    const noScripting = createPopup({ tab: { id: 4, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptingUnavailable: true });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /leitura dos resultados não está disponível/);

    const noTab = createPopup({ tab: null });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /Não encontrei uma aba ativa/);
  });

  it("extrai destinos alternativos do Google e ignora protocolos ou URLs inválidos", async () => {
    const app = createPopup({
      tab: { id: 24, url: "https://www.google.com/search?q=livro", title: "Google" },
      scriptResults: [{ result: ["openstax.org"] }]
    });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /1 domínios analisados/);
    assert.match(el("book-sites-results").textContent, /openstax.org/);
    assert.equal(el("book-sites-results").querySelectorAll("li").length, 1);
    const links = [
      "https://www.google.com/url?url=https%3A%2F%2Fopenstax.org%2Fdetails%2Fbooks",
      "javascript:alert(1)", "https://[invalid", "https://www.google.com/url?url=mailto%3Atest%40example.org"
    ];
    for (const href of links) {
      const anchor = app.window.document.createElement("a");
      anchor.setAttribute("href", href);
      app.window.document.body.append(anchor);
    }
    assert.deepEqual(Array.from(app.scripts.at(-1).func()), ["openstax.org"]);
  });

  it("mantém o popup utilizável sem aba ativa e ao receber resposta local vazia", async () => {
    const noTab = createPopup({ tab: null, api: { ...studyApi, status: () => null } });
    await settle();
    assert.match(el("study-connection").textContent, /SOAA offline/);
    assert.equal(noTab.tabCalls.length, 0);
    assert.equal(el("recent-context").children.length, 0);
    el("book-search-title").value = "Fundamentos de Física";
    el("book-search").click();
    await settle();
    assert.equal(noTab.createdTabs.length, 1);
    assert.match(el("book-search-status").textContent, /Pesquisa aberta/);
  });

  it("renderiza contextos recentes com conteúdo, posição, títulos ausentes e ignora itens sem URL", async () => {
    const materials = [
      { kind: "future-kind", title: "Conceito", content: "Ideia rápida", openUrl: "https://docs.example/note" },
      { kind: "documentation", position: "Seção 4", openUrl: "https://docs.example/section" },
      { kind: "bookmark", position: "linha 20", openUrl: "https://docs.example/bookmark" },
      { kind: "note", content: "Sem título", openUrl: "https://docs.example/quick-note" },
      { kind: "video", title: "Sem URL" }
    ];
    const app = createPopup({
      tab: { id: 25, url: "https://docs.example/current", title: "Docs" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example/current", title: "Docs", scrollY: 0, maxScrollY: 0 } },
      api: { ...studyApi, "recent-context": { ok: true, status: 200, data: { materials } } }
    });
    await settle();
    const cards = [...el("recent-context").querySelectorAll("article")];
    assert.equal(cards.length, 4);
    assert.match(cards[0].textContent, /MaterialConceito · Ideia rápida/);
    assert.match(cards[1].textContent, /DocumentaçãoMaterial · Seção 4/);
    assert.match(cards[2].textContent, /MarcadorMaterial · linha 20/);
    assert.match(cards[3].textContent, /Brain DumpAnotação · Sem título/);
    cards[0].querySelector("button").click();
    assert.equal(app.createdTabs[0].url, "https://docs.example/note");
  });

  it("usa vínculos locais quando a consulta de associação falha e informa a fila offline", async () => {
    const app = createPopup({
      state: {
        assoc_by_video: { v1: { subjectId: 4, courseId: 9, stepId: 3 } },
        extensionStudyContext: { roadmapId: 9, roadmapNodeId: 3 }
      },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, association: new Error("rede indisponível"), "soaa:study:associate": { queued: true } }
    });
    await settle();
    assert.equal(el("study-video-subject").value, "4");
    assert.equal(el("study-course").value, "9");
    assert.equal(el("study-course-node").value, "3");
    el("study-video-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /aguardando conexão/);
    assert.equal(el("study-video-subject").disabled, false);
    assert.equal(app.storage.extensionStudyContext.subjectId, 4);
  });

  it("recupera a matéria do contexto local e trata vínculo remoto indisponível", async () => {
    const app = createPopup({
      state: { extensionStudyContext: { subjectId: 4, roadmapId: 9 } },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, association: { ok: true, status: 200, data: { association: null } }, "material-subject": { ok: false, status: 503 } }
    });
    await settle();
    assert.equal(el("study-video-subject").value, "4");
    assert.equal(el("study-course").value, "9");
    el("study-video-subject").value = "";
    el("study-video-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /Vínculo ativo: matéria/);
    assert.equal(el("study-video-subject").disabled, false);
  });

  it("lida com URL malformada e erro do analisador sem mensagem", async () => {
    const malformed = createPopup({ tab: { id: 26, url: "https://[", title: "Página inválida" }, api: studyApi });
    await settle();
    assert.equal(el("reading-tools").hidden, true);
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/);
    assert.equal(malformed.runtimeCalls.some((call) => call.type === "soaa:study:request"), true);

    const google = createPopup({ tab: { id: 27, url: "https://www.google.com/search?q=livro", title: "Google" }, scriptError: {} });
    await settle();
    el("book-sites-check").click();
    await settle();
    assert.match(el("book-sites-status").textContent, /erro desconhecido/);
    assert.equal(el("book-sites-check").disabled, false);
  });

  it("mostra fallbacks quando a leitura está vazia e quando não há página para anotar", async () => {
    const app = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: { page: { kind: "unknown" }, videos: [{ title: "Aula vista", watched: true, durationSeconds: 0 }] } } },
      api: studyApi
    });
    await settle();
    assert.equal(el("page-kind").textContent, "Página do YouTube");
    assert.equal(el("playlist-title").textContent, "—");
    assert.equal(el("playlist-meta").textContent, "canal desconhecido · 1 vídeos lidos");
    assert.equal(el("stat-total").textContent, "1");
    assert.equal(el("stat-watched").textContent, "1");
    assert.equal(el("stat-minutes").textContent, "0");
    assert.equal(el("progress-bar").style.width, "100%");
    assert.equal(el("video-list").firstElementChild.className, "watched");
    assert.equal(el("video-list").firstElementChild.querySelector(".mark").textContent, "✓");

    const empty = createPopup({ tabMessages: { "soaa:scan": { ok: true, payload: {} } }, api: studyApi });
    await settle();
    assert.equal(el("stat-total").textContent, "0");
    assert.equal(el("progress-bar").style.width, "0%");
    assert.equal(el("video-list").children.length, 0);
    const noPage = createPopup({ tab: null, api: studyApi });
    await settle();
    el("quick-note").value = "Anotação sem material";
    el("save-note").click();
    await settle();
    assert.match(el("status").textContent, /Abra primeiro um material/);
    assert.equal(noPage.runtimeCalls.some((call) => call.type === "soaa:study:note"), false);
  });

  it("restaura materiais legados e respeita limites vazios de PDF e documentação", async () => {
    const app = createPopup({
      api: { ...studyApi, "recent-context": { ok: true, status: 200, data: {
        materials: [],
        video: { videoId: "legacy" },
        pdf: { title: "Livro legado", currentPage: 1, totalPages: 0, url: "https://docs.example/legacy.pdf" },
        documentation: { url: "https://developer.mozilla.org/legacy", scrollPosition: 0 }
      } } }
    });
    await settle();
    const cards = [...el("recent-context").querySelectorAll("article")];
    assert.equal(cards.length, 3);
    assert.match(cards[0].textContent, /YouTube/);
    assert.match(cards[1].textContent, /Livro \/ PDFLivro legado · página 1/);
    assert.match(cards[2].textContent, /developer\.mozilla\.org · 0 px/);
    assert.equal(app.createdTabs.length, 0);
  });

  it("conecta ao SOAA, identifica contêiner, rastreia YouTube e mostra ponto de retomada", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/);
    assert.match(el("study-container").textContent, /Mecatrônica/);
    assert.equal(el("page-kind").textContent, "Vídeo dentro de playlist");
    assert.equal(el("playlist-title").textContent, "Cálculo I");
    assert.equal(el("stat-total").textContent, "1");
    assert.equal(el("study-subject-links").hidden, false);
    assert.match(el("resume-video").textContent, /Continuar de 2:05/);
    el("resume-video").click();
    await settle();
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:study:seek" && call.message.seconds === 125), true);
    assert.equal(app.window.__closed, true);
  });

  it("associa vídeo/curso/matéria, salva comentário rápido e limpa o formulário", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    assert.equal(el("study-video-subject").value, "4");
    el("study-course").value = "9";
    el("study-course").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("study-course").value, "9");
    el("study-course-node").value = "3";
    el("study-course-node").dispatchEvent(new app.window.Event("change"));
    await settle();
    el("study-video-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    const associate = app.runtimeCalls.find((message) => message.type === "soaa:study:associate");
    assert.equal(associate.payload.videoId, "v1");
    assert.equal(associate.payload.subjectId, 4);
    assert.match(el("study-subject-status").textContent, /Vínculo ativo/);
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:study:checkpoint"), true);

    el("quick-note").value = "Rever derivada pela definição";
    el("stop-reason").value = "Parei para resolver exercício";
    el("study-page").value = "12";
    el("save-note").click();
    await settle();
    const note = app.runtimeCalls.find((message) => message.type === "soaa:study:note");
    assert.equal(note.payload.note, "Rever derivada pela definição");
    assert.equal(note.payload.subjectId, 4);
    assert.equal(note.payload.roadmapId, 9);
    assert.equal(note.payload.roadmapNodeId, 3);
    assert.equal(note.payload.stopReason, "Parei para resolver exercício");
    assert.equal(el("quick-note").value, "");
    assert.equal(el("study-page").value, "");
    assert.match(el("status").textContent, /Anotação salva/);
  });

  it("acompanha documentação, retoma posição, salva bookmark e abre materiais recentes", async () => {
    const docs = { url: "https://developer.mozilla.org/docs/test", title: "Fetch API", scrollY: 250, maxScrollY: 500, heading: "Request" };
    const app = createPopup({
      tab: { id: 8, url: docs.url, title: docs.title },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": docs },
      api: {
        ...studyApi,
        "recent-context": { ok: true, status: 200, data: { materials: [{ kind: "documentation", title: "MDN Fetch", openUrl: "https://developer.mozilla.org/docs/fetch" }] } },
        "soaa:docs:get-bookmark": { scrollY: 380 },
        "soaa:study:bookmark": { ok: true, queued: true }
      }
    });
    await settle();
    assert.equal(el("reading-progress-bar").style.width, "50%");
    assert.match(el("reading-position").textContent, /Request/);
    assert.equal(el("recent-context").querySelectorAll("article").length, 1);
    el("study-course").value = "9";
    el("study-course").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /Contexto de estudo atualizado/);
    el("study-course-node").value = "3";
    el("study-course-node").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /Contexto de estudo atualizado/);
    el("recent-context").querySelector("button").click();
    assert.equal(app.createdTabs[0].url, "https://developer.mozilla.org/docs/fetch");
    el("resume-reading").click();
    await settle();
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:docs:scroll-to" && call.message.scrollY === 380), true);
    el("save-reading").click();
    await settle();
    assert.equal(app.runtimeCalls.some((message) => message.type === "soaa:study:bookmark" && message.payload.scrollY === 250), true);
    assert.match(el("status").textContent, /guardada localmente/);
  });

  it("registra PDF, retoma página, salva nota por página e usa fallback do viewer bloqueado", async () => {
    const pdf = { isPdf: true, url: "https://docs.example/book.pdf", sourceUrl: "https://docs.example/book.pdf", title: "Cálculo", pageNumber: 8, currentPage: 8, totalPages: 20, scrollPosition: 0 };
    const app = createPopup({
      tab: { id: 3, url: pdf.url, title: pdf.title },
      tabMessages: { "soaa:pdf:metadata": pdf },
      api: { ...studyApi, "pdf/register": { ok: true, status: 200, data: { material: { id: 41, currentPage: 9, totalPages: 20 } } } }
    });
    await settle();
    assert.equal(el("study-page").value, "9");
    assert.equal(el("reading-progress-bar").style.width, "45%");
    assert.match(el("reading-position").textContent, /PDF · página 9 de 20/);
    el("quick-note").value = "Conferir o exemplo da página";
    el("save-note").click();
    await settle();
    const note = app.runtimeCalls.find((message) => message.type === "soaa:study:pdf-note");
    assert.equal(note.payload.pdfId, 41);
    assert.equal(note.payload.pageNumber, 9);
    el("resume-reading").click();
    await settle();
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:pdf:seek" && call.message.pageNumber === 9), true);

    app.window.close();
    const fallback = createPopup({
      tab: { id: 4, url: "https://docs.example/book.pdf?page=12&token=secret", title: "Livro" },
      tabMessages: { "soaa:pdf:metadata": null },
      api: { ...studyApi, "pdf/register": { ok: true, status: 200, data: { material: { id: 42, currentPage: 12, totalPages: 0 } } } }
    });
    await settle();
    assert.match(el("study-connection").textContent, /visualizador bloqueado/);
    assert.equal(el("study-page").value, "12");
    assert.equal(fallback.scripts.length, 1);
    assert.doesNotMatch(fallback.runtimeCalls.find((message) => message.type === "soaa:study:request" && message.url.includes("pdf/register")).options.body, /token=secret/);
  });

  it("captura playlist aberta, associa matéria padrão e trata bookmark ainda inexistente", async () => {
    const app = createPopup({
      tab: { id: 11, url: "https://www.youtube.com/playlist?list=PL-OPEN", title: "Playlist de Cálculo" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:scan": { ok: true, payload: { ...videoPayload, page: { kind: "playlist" } } } },
      api: { ...studyApi, "soaa:docs:get-bookmark": { scrollY: 0 } }
    });
    await settle();
    assert.equal(el("study-playlist-subject-wrap").hidden, false);
    assert.equal(el("page-kind").textContent, "Playlist aberta");
    el("study-playlist-subject").value = "4";
    el("study-playlist-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    const association = app.runtimeCalls.find((message) => message.type === "soaa:study:associate");
    assert.equal(association.payload.playlistId, "PL-OPEN");
    assert.equal(association.payload.videoId, null);

    app.window.close();
    const docs = createPopup({
      tab: { id: 12, url: "https://docs.example/intro", title: "Docs" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example/intro", title: "Docs", scrollY: 0, maxScrollY: 0 } },
      api: { ...studyApi, "soaa:docs:get-bookmark": { scrollY: 0 } }
    });
    await settle();
    el("resume-reading").click();
    await settle();
    assert.match(el("status").textContent, /Ainda não há posição salva/);
    el("quick-note").value = "Nota sem material ativo";
    el("save-note").click();
    await settle();
    assert.match(el("status").textContent, /Anotação salva/);
  });

  it("trata falhas de associação/catálogo e usa cache de contexto quando SOAA falha", async () => {
    const app = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, subjects: { ok: true, status: 200, data: null }, "soaa:study:associate": new Error("backend recusou vínculo") }
    });
    await settle();
    assert.match(el("study-subject-status").textContent, /não é iterável|Abra o SOAA Desktop/i);

    app.window.close();
    const failedAssociation = createPopup({
      state: { cache_subjects: [{ id: 4, name: "Cálculo" }], cache_courses: [{ id: 9, title: "Mecatrônica", nodes: [] }] },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, subjects: new Error("offline subjects"), courses: new Error("offline courses"), "soaa:study:associate": new Error("backend recusou vínculo") }
    });
    await settle();
    el("study-video-subject").value = "4";
    el("study-video-subject").dispatchEvent(new failedAssociation.window.Event("change"));
    await settle();
    assert.match(el("study-subject-status").textContent, /backend recusou vínculo/);
    assert.equal(el("study-video-subject").disabled, false);
  });

  it("mantém popup responsivo no modo demo e reativa o painel ao sair", async () => {
    const app = createPopup({ state: { extensionDemoEnabled: true }, tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:scan"), false);
    assert.equal(app.window.document.querySelector("main").classList.contains("demo-active"), true);
    el("toggle-demo").click();
    await settle();
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:scan"), true);
    assert.equal(app.window.document.querySelector("main").classList.contains("demo-active"), false);
  });

  it("escaneia novamente, respeita carregar playlist inteira e salva na biblioteca", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("load-all").checked = true;
    el("load-all").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(app.tabCalls.filter((call) => call.message.type === "soaa:scan").at(-1).message.options.loadAll, true);
    el("save").click();
    await settle();
    assert.equal(app.storage.playlists[0].title, "Cálculo I");
    assert.match(el("status").textContent, /salva na biblioteca/);
  });

  it("falha de leitura, aba não YouTube e estados vazios têm mensagens e controles restaurados", async () => {
    const app = createPopup({ tab: { id: 7, url: "https://example.org", title: "Docs" }, tabMessages: { "soaa:docs:metadata": new Error("sem content script") }, api: studyApi });
    await settle();
    assert.equal(el("page-kind").textContent, "Abra uma playlist ou um vídeo do YouTube.");
    assert.match(el("status").textContent, /Esta aba não é do YouTube/);
    assert.equal(el("rescan").disabled, false);

    const youtube = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": new Error("recarregue") }, api: studyApi });
    await settle();
    assert.match(el("status").textContent, /Recarregue a página/);
    assert.equal(el("rescan").disabled, false);
  });

  it("salva/exporta JSON, valida endpoint e trata falha do receptor local", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("download").click();
    await settle();
    assert.match(el("status").textContent, /JSON baixado/);
    el("endpoint").value = "";
    el("send").click();
    await settle();
    assert.match(el("status").textContent, /Informe o endpoint local/);
    el("endpoint").value = "http://127.0.0.1:3333/import";
    el("send").click();
    await settle();
    assert.equal(app.window.__fetchCalls[0][0], "http://127.0.0.1:3333/import");
    assert.match(el("status").textContent, /Enviado para o app/);
    assert.equal(el("send").disabled, false);
  });

  it("abre páginas internas e pede permissão opcional para o site atual", async () => {
    const permissionApp = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    permissionApp.window.document.getElementById("enable-current-site").click();
    await settle();
    assert.equal(permissionApp.scripts.length, 1);
    assert.match(permissionApp.window.document.getElementById("enable-current-site").textContent, /ativado neste site/);

    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    app.window.document.getElementById("open-library").click();
    await settle();
    assert.equal(app.runtimeCalls.some((message) => message.page === "library.html"), true);
    assert.equal(app.window.__closed, true);
  });

  it("abre o player e as opções a partir dos botões do popup", async () => {
    const player = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("open-player").click();
    await settle();
    assert.equal(player.runtimeCalls.some((message) => message.page === "player.html"), true);
    assert.equal(player.window.__closed, true);

    const options = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    assert.equal(el("login-soaa").textContent.trim(), "Login / conectar ao SOAA");
    el("login-soaa").click();
    await settle();
    assert.equal(options.runtimeCalls.some((message) => message.page === "options.html"), true);
    assert.equal(options.window.__closed, true);

    const optionsAgain = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("open-options").click();
    await settle();
    assert.equal(optionsAgain.runtimeCalls.some((message) => message.page === "options.html"), true);
    assert.equal(optionsAgain.window.__closed, true);
  });

  it("mostra falha da página quando o scan responde com erro ou resposta vazia", async () => {
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: false, error: "Player ainda carregando" } }, api: studyApi });
    await settle();
    assert.match(el("status").textContent, /Player ainda carregando/);
    app.tabCalls.length = 0;
    el("rescan").click();
    await settle();
    assert.match(el("status").textContent, /Player ainda carregando/);
    assert.equal(el("rescan").disabled, false);
  });

  it("renderiza excedente de playlist e restaura botões após falha ao salvar/exportar", async () => {
    const manyVideos = Array.from({ length: 42 }, (_, index) => ({ id: `v${index}`, title: `Aula ${index}`, durationSeconds: 60, watched: false }));
    const app = createPopup({ tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: { ...videoPayload, videos: manyVideos } } }, api: studyApi });
    await settle();
    assert.equal(el("video-list").children.length, 41);
    assert.match(el("video-list").lastElementChild.textContent, /2 vídeos/);
    app.window.SOAA.savePlaylists = async () => { throw new Error("storage read-only"); };
    el("save").click();
    await settle();
    assert.match(el("status").textContent, /storage read-only/);
    assert.equal(el("save").disabled, false);
    el("download").click();
    await settle();
    assert.match(el("status").textContent, /storage read-only/);
    assert.equal(el("download").disabled, false);
  });

  it("persiste endpoint e converte falha HTTP do receptor em orientação de fallback", async () => {
    const app = createPopup({ state: { settings: { endpoint: "" } }, fetchResponse: { ok: false, status: 503 }, tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("endpoint").value = "http://127.0.0.1:3333/import";
    el("endpoint").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(app.storage.settings.endpoint, "http://127.0.0.1:3333/import");
    el("send").click();
    await settle();
    assert.match(el("status").textContent, /Sem receptor local/);
    assert.equal(el("send").disabled, false);
  });

  it("informa permissão recusada e URL protegida pelo navegador", async () => {
    const denied = createPopup({ permission: false, tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } }, api: studyApi });
    await settle();
    el("enable-current-site").click();
    await settle();
    assert.match(el("enable-current-site").textContent, /permissão do site não foi concedida/);
    assert.equal(el("enable-current-site").disabled, false);

    const protectedTab = createPopup({ tab: { id: 2, url: "about:config", title: "Configuração" }, api: studyApi });
    await settle();
    el("enable-current-site").click();
    await settle();
    assert.match(el("enable-current-site").textContent, /navegador protege esta página/);
  });

  it("apresenta contexto recente legado de vídeo, PDF e docs quando lista materiais está vazia", async () => {
    const app = createPopup({
      tab: { id: 13, url: "about:blank", title: "Nova aba", cookieStoreId: "gone" },
      identityError: new Error("identity removida"),
      state: { studyRetryQueue: [{ id: 1 }, { id: 2 }] },
      api: {
        ...studyApi,
        "recent-context": { ok: true, status: 200, data: {
          materials: [],
          video: { title: "Aula recente", videoId: "vid", timestampCurrentSeconds: 87 },
          pdf: { title: "Livro recente", currentPage: 14, totalPages: 30, url: "https://docs.example/book.pdf" },
          documentation: { url: "https://developer.mozilla.org/docs", scrollPosition: 1234 }
        } }
      }
    });
    await settle();
    assert.match(el("study-container").textContent, /Contêiner padrão/);
    assert.match(el("study-connection").textContent, /2 envio\(s\) pendente/);
    assert.equal(el("recent-context").querySelectorAll("article").length, 3);
    const resumeButtons = [...el("recent-context").querySelectorAll("button")];
    resumeButtons[0].click();
    resumeButtons[1].click();
    resumeButtons[2].click();
    assert.equal(app.createdTabs[0].url, "https://www.youtube.com/watch?v=vid&t=87s");
    assert.equal(app.createdTabs[1].url, "https://docs.example/book.pdf#page=14");
    assert.equal(app.createdTabs[2].url, "https://developer.mozilla.org/docs");
    el("quick-note").value = "Nota sem material acessível";
    el("save-note").click();
    await settle();
    assert.match(el("status").textContent, /Anotação salva/);
  });

  it("mostra token inválido e falha ao pedir material recente sem quebrar o restante do popup", async () => {
    const app = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, status: { ok: false, status: 401 }, "recent-context": new Error("timeout recent") }
    });
    await settle();
    assert.match(el("study-connection").textContent, /Token inválido/);
    assert.equal(el("playlist-title").textContent, "Cálculo I");
    assert.equal(el("recent-context").children.length, 0);
    app.window.close();
    const offline = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, status: { ok: false, status: 503 } }
    });
    await settle();
    assert.match(el("study-connection").textContent, /SOAA offline/);
    assert.equal(offline.tabCalls.some((call) => call.message.type === "soaa:study:metadata"), true);
  });

  it("abre o leitor de PDF local e trata aba file: PDF sem injetar script", async () => {
    const app = createPopup({
      tab: { id: 30, url: "file:///C:/docs/Livro.pdf#page=7", title: "Livro.pdf" },
      tabMessages: { "soaa:pdf:metadata": null },
      permission: false,
      api: studyApi
    });
    await settle();
    assert.match(el("page-kind").textContent, /^PDF local/);
    assert.equal(el("enable-current-site").textContent, "Acompanhar PDF no leitor SOAA");
    assert.equal(app.tabCalls.some((call) => call.message.type === "soaa:pdf:metadata"), false);
    assert.equal(app.scripts.length, 0);
    assert.ok(el("open-pdf-reader"), "o popup deve oferecer o leitor de PDF local");
    el("rescan").click();
    await settle();
    assert.equal(el("page-kind").textContent, "PDF local · abra no leitor SOAA");
    assert.match(el("status").textContent, /Use Escolher PDF ou PDFs recentes no leitor SOAA/);
    el("open-pdf-reader").click();
    await settle();
    assert.equal(app.createdTabs.at(-1).url, "pdf-reader.html");
    el("enable-current-site").click();
    await settle();
    assert.equal(app.createdTabs.at(-1).url, "pdf-reader.html#tab=30");
    assert.equal(app.window.__closed, true);
  });

  it("abre PDF recente local no leitor e informa falha ao abrir material recente", async () => {
    const app = createPopup({
      tab: { id: 31, url: "https://docs.example/current", title: "Docs" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example/current", title: "Docs", scrollY: 0, maxScrollY: 0 } },
      api: {
        ...studyApi,
        "recent-context": { ok: true, status: 200, data: { materials: [
          { kind: "pdf", title: "Apostila local", position: "página 4", openUrl: "file:///C:/docs/Apostila.pdf#page=4" },
          { kind: "documentation", title: "Docs", position: "seção 2", openUrl: "https://docs.example/section" }
        ] } }
      }
    });
    await settle();
    const buttons = [...el("recent-context").querySelectorAll("button")];
    assert.equal(buttons.length, 2);
    buttons[0].click();
    await settle();
    assert.equal(app.createdTabs[0].url, "pdf-reader.html#recent");
    buttons[1].click();
    await settle();
    assert.equal(app.createdTabs[1].url, "https://docs.example/section");

    app.window.close();
    const failed = createPopup({
      tab: { id: 32, url: "https://docs.example/current", title: "Docs" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example/current", title: "Docs", scrollY: 0, maxScrollY: 0 } },
      tabCreateError: new Error("aba bloqueada"),
      api: {
        ...studyApi,
        "recent-context": { ok: true, status: 200, data: { materials: [
          { kind: "documentation", title: "Docs", position: "seção 2", openUrl: "https://docs.example/section" }
        ] } }
      }
    });
    await settle();
    el("recent-context").querySelector("button").click();
    await settle();
    assert.match(el("status").textContent, /Não foi possível abrir o material/);
  });

  it("preserva a nota e informa indisponibilidade quando o serviço falha ao retomar ou salvar", async () => {
    const app = createPopup({
      tab: { id: 33, url: "https://docs.example/guia", title: "Guia" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": { url: "https://docs.example/guia", title: "Guia", scrollY: 50, maxScrollY: 100 } },
      api: { ...studyApi, "soaa:docs:get-bookmark": new Error("background caiu"), "soaa:study:bookmark": new Error("background caiu"), "soaa:study:note": new Error("background caiu") }
    });
    await settle();
    el("resume-reading").click();
    await settle();
    assert.match(el("status").textContent, /Serviço indisponível/);
    el("save-reading").click();
    await settle();
    assert.match(el("status").textContent, /Serviço indisponível/);
    el("quick-note").value = "Manter esta anotação";
    el("save-note").click();
    await settle();
    assert.match(el("status").textContent, /Serviço indisponível/);
    assert.equal(el("quick-note").value, "Manter esta anotação");
  });

  it("recorre à abertura direta de páginas internas e informa falha do leitor", async () => {
    const fallback = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, "soaa:open-page": new Error("sem background") }
    });
    await settle();
    el("open-library").click();
    await settle();
    assert.equal(fallback.createdTabs.at(-1).url, "library.html");
    assert.equal(fallback.window.__closed, true);

    const failing = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: { ...studyApi, "soaa:open-page": new Error("sem background") },
      tabsCreateUnavailable: true
    });
    await settle();
    el("open-player").click();
    await settle();
    assert.match(el("status").textContent, /Não foi possível abrir a página da extensão/);
    assert.notEqual(failing.window.__closed, true);

    failing.window.close();
    const readerFailure = createPopup({
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      tabCreateError: new Error("aba bloqueada"),
      api: studyApi
    });
    await settle();
    el("open-pdf-reader").click();
    await settle();
    assert.match(el("status").textContent, /Reabra a extensão para abrir o leitor/);
  });

  it("recupera o painel de estudo quando a primeira leitura da aba falha", async () => {
    const app = createPopup({
      tabsQueryErrors: [new Error("leitura inicial falhou")],
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    assert.match(el("study-connection").textContent, /Verificando/);
    app.window.dispatchEvent(new app.window.CustomEvent("soaa:extension-demo-mode", { detail: { enabled: false } }));
    await settle();
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/);
  });

  it("avisa quando o modo demonstração não inicia", async () => {
    createPopup({
      storageGetErrors: ["extensionDemoState"],
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    assert.match(el("status").textContent, /Falha ao iniciar a extensão/);
    assert.match(el("study-connection").textContent, /Verificando/);
  });

  it("avisa quando o painel não inicia ao carregar ou sair do modo demo", async () => {
    createPopup({
      storageGetErrors: ["settings"],
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    assert.match(el("status").textContent, /Não foi possível iniciar o painel/);

    const app = createPopup({
      state: { extensionDemoEnabled: true },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:study:metadata": videoMetadata, "soaa:scan": { ok: true, payload: videoPayload } },
      api: studyApi
    });
    await settle();
    app.storageGetErrors.push("extensionDemoEnabled");
    el("toggle-demo").click();
    await settle();
    assert.match(el("status").textContent, /Não foi possível iniciar o painel/);
  });

  it("pede permissão de arquivo para página HTML local em vez de abrir o leitor de PDF", async () => {
    const page = createPopup({
      tab: { id: 34, url: "file:///C:/docs/notas.html", title: "Notas" },
      tabMessages: { "soaa:pdf:metadata": null, "soaa:docs:metadata": new Error("sem script") },
      api: studyApi
    });
    await settle();
    el("enable-current-site").click();
    await settle();
    assert.equal(page.scripts.length, 1);
    assert.deepEqual(Array.from(page.scripts[0].files), ["content-docs.js", "content-pdf.js"]);
    assert.equal(el("enable-current-site").textContent, "Acompanhamento ativado neste site");
    assert.equal(el("enable-current-site").disabled, false);
  });

  it("abre o diagnóstico da conexão pelo indicador e lista os erros registrados", async () => {
    createPopup({
      state: {
        settings: { soaaToken: "token-secreto" },
        studyRetryQueue: [{ id: 1 }, { id: 2 }],
        soaaCommStatus: { lastOkAt: Date.UTC(2026, 0, 1, 15, 0, 0) },
        soaaCommLog: [
          { at: Date.UTC(2026, 0, 1, 15, 5, 0), operation: "Consulta status", endpoint: "http://127.0.0.1:3333/api/extension/status", status: 503, message: "SOAA HTTP 503", count: 2 },
          { at: 0, operation: "", endpoint: "", status: null, message: "", count: 1 },
          null,
          "corrompido"
        ]
      },
      api: studyApi
    });
    await settle();
    assert.equal(el("connection-diagnostics").hidden, true);
    assert.equal(el("connection-indicator").getAttribute("aria-expanded"), "false");
    el("connection-indicator").click();
    await settle();
    assert.equal(el("connection-diagnostics").hidden, false);
    assert.equal(el("connection-indicator").getAttribute("aria-expanded"), "true");
    assert.equal(el("connection-token-state").textContent, "Token configurado");
    assert.match(el("connection-last-ok").textContent, /\d{2}\/\d{2}\/\d{4}/);
    assert.equal(el("connection-queue").textContent, "2 envio(s) na fila");
    assert.equal(el("connection-log-empty").hidden, true);
    const items = [...el("connection-log-list").children];
    assert.equal(items.length, 2);
    assert.match(items[0].querySelector("strong").textContent, /Consulta status/);
    assert.match(items[0].querySelector(".connection-log-head span").textContent, /2x/);
    assert.match(items[0].querySelector("p").textContent, /SOAA HTTP 503/);
    assert.equal(items[0].querySelector("code").textContent, "http://127.0.0.1:3333/api/extension/status");
    assert.equal(items[1].querySelector("strong").textContent, "Comunicação com SOAA");
    assert.doesNotMatch(items[1].querySelector(".connection-log-head span").textContent, /x/);
    assert.equal(items[1].querySelector("p").textContent, "Falha sem detalhes.");
    assert.equal(items[1].querySelector("code"), null);
    assert.equal(el("connection-diagnostics-message").textContent, "");
    el("connection-indicator").click();
    assert.equal(el("connection-diagnostics").hidden, true);
    assert.equal(el("connection-indicator").getAttribute("aria-expanded"), "false");
  });

  it("mostra diagnóstico sem pareamento, sem erros e com fila ou histórico malformados", async () => {
    createPopup({ state: { studyRetryQueue: "corrompida", soaaCommLog: "corrompido" }, api: studyApi });
    await settle();
    el("connection-indicator").click();
    await settle();
    assert.equal(el("connection-token-state").textContent, "Sem token · conecte nas Opções");
    assert.equal(el("connection-last-ok").textContent, "Nenhum contato registrado");
    assert.equal(el("connection-queue").textContent, "0 envio(s) na fila");
    assert.equal(el("connection-log-empty").hidden, false);
    assert.equal(el("connection-log-list").children.length, 0);
  });

  it("atualiza o diagnóstico ao testar a conexão e limpa o histórico local", async () => {
    let online = false;
    const api = { ...studyApi, status: () => online ? studyApi.status : new Error("offline") };
    const app = createPopup({
      state: {
        settings: { soaaToken: "abc" },
        studyRetryQueue: [{ id: 1 }],
        soaaCommLog: [{ at: 10, operation: "Consulta status", endpoint: "http://127.0.0.1:3333/api/extension/status", status: null, message: "offline", count: 1 }]
      },
      api
    });
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "offline");
    el("connection-indicator").click();
    await settle();
    assert.equal(el("connection-log-list").children.length, 1);
    online = true;
    el("connection-log-refresh").click();
    await settle();
    assert.equal(el("connection-indicator").dataset.state, "connected");
    assert.equal(el("connection-diagnostics").hidden, false);
    el("connection-log-clear").click();
    await settle();
    assert.equal(app.storage.soaaCommLog, undefined);
    assert.equal(el("connection-log-list").children.length, 0);
    assert.equal(el("connection-log-empty").hidden, false);
    assert.equal(el("connection-diagnostics-message").textContent, "");
  });

  it("informa falhas ao ler ou limpar o histórico local de comunicação", async () => {
    const readError = createPopup({
      state: { soaaCommLog: [{ at: 10, operation: "Consulta status", endpoint: "http://127.0.0.1:3333/api/extension/status", status: 401, message: "SOAA HTTP 401", count: 1 }] },
      api: studyApi,
      storageGetErrors: ["soaaCommLog"]
    });
    await settle();
    el("connection-indicator").click();
    await settle();
    assert.equal(el("connection-diagnostics-message").textContent, "Não foi possível ler o histórico local de erros.");
    assert.equal(readError.storage.soaaCommLog.length, 1);

    const removeError = createPopup({
      state: { soaaCommLog: [{ at: 10, operation: "Consulta status", endpoint: "http://127.0.0.1:3333/api/extension/status", status: 401, message: "SOAA HTTP 401", count: 1 }] },
      api: studyApi,
      storageRemoveError: new Error("disco cheio")
    });
    await settle();
    el("connection-indicator").click();
    await settle();
    el("connection-log-clear").click();
    await settle();
    assert.equal(el("connection-diagnostics-message").textContent, "Não foi possível limpar o histórico local.");
    assert.equal(el("connection-log-list").children.length, 1);
  });

  it("protege o diagnóstico ausente e não abre durante o modo demonstração", async () => {
    const withoutPanel = createPopup({ api: studyApi, removeElements: ["connection-diagnostics"] });
    await settle();
    await withoutPanel.window.refreshConnectionDiagnostics();
    assert.equal(withoutPanel.window.document.getElementById("connection-diagnostics"), null);
    const demo = createPopup({ state: { extensionDemoEnabled: true } });
    await settle();
    el("connection-indicator").click();
    await settle();
    assert.equal(el("connection-diagnostics").hidden, true);
    assert.equal(el("connection-indicator").getAttribute("aria-expanded"), "false");
  });
});

it("restaura o SOAA pela aba Estudo e informa quando o YouTube precisa de recarga", async () => {
  const key = "soaa:study:show-panel";
  const messages = { [key]: {ok:true}, "soaa:study:metadata":videoMetadata };
  const app=createPopup({tabMessages:messages,api:studyApi});
  await settle();
  const button=el("show-youtube-panel");
  assert.equal(button.hidden,false);
  for (const [response,label] of [[{ok:true},/Painel aberto/],[{error:"Saia da tela cheia"},/tela cheia/],[null,/Recarregue/],[new Error("offline"),/Recarregue/]]) {
    messages[key]=response;
    button.click();
    await settle();
    assert.match(button.textContent,label);
  }
  assert.equal(app.tabCalls.filter(call=>call.message.type===key && call.tabId===7).length,4);
});

it("reconecta pelo diagnóstico e explica quando o pareamento manual é necessário",async()=>{
  let answer={ok:true};
  const app=createPopup({api:{...studyApi,"soaa:study:reconnect":()=>answer}});
  await settle();
  el("connection-indicator").click();
  await settle();
  for(const [reason,text] of [["",/conectado/i],["demo",/demo/i],["unpaired",/manual/i],["invalid",/recusado/i],["offline",/abra o SOAA/i]]){
    answer=reason?{ok:false,reason}:{ok:true};
    el("soaa-reconnect").click();
    await settle();
    assert.match(el("connection-result").textContent,text);
    assert.equal(el("soaa-reconnect").disabled,false);
  }
  assert.ok(app.runtimeCalls.some(m=>m.type==="soaa:study:reconnect"));
});

it("diferencia código ausente e SOAA antigo de uma queda de conexão",async()=>{
  for(const [status,expected] of [[new Error("Conecte a extensão ao SOAA nas opções."),"unpaired"],[{ok:false,status:404},"update"]]){
    const app=createPopup({api:{...studyApi,status,"soaa:study:reconnect":new Error("worker suspenso")}});
    await settle();
    assert.equal(el("connection-indicator").dataset.state,expected);
    el("connection-indicator").click();
    el("soaa-reconnect").click();
    await settle();
    assert.match(el("connection-result").textContent,/Reabra a extensão/);
    el("soaa-manual").click();
    await settle();
    assert.ok(app.runtimeCalls.some(m => m.type === "soaa:open-page" && m.page === "options.html"));
    app.window.close();
  }
});
