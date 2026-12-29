"use strict";

/**
 * Recorte exclusivo otaia — branches não exercitados de background.js
 * (medição anterior: 99,21% linhas, 83,57% branches, 92,31% funções).
 * Tudo é conduzido pelos ouvintes reais (onMessage, onAlarm, onClicked,
 * onCommand, onInstalled) e conferido pelo efeito no armazenamento, nas
 * requisições fetch ou na tela (badge/notificação).
 */

const { afterEach, beforeEach, describe, it} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "background.js");
const chromiumBuild = path.basename(root).includes("chromium");
const CONTAINER_FALLBACK = chromiumBuild ? "Perfil Chrome/Edge" : "Padrão";
let harness;

function eventSlot() { return { listeners: [], addListener(fn) { this.listeners.push(fn); } }; }

function loadBackground({ state: initialState = {}, responses = [], fetchError = null, identity = { name: "Mecatrônica" }, oauthResultUrl = "https://soaa.invalid/callback#access_token=oauth&expires_in=3600", tabResponses = [], tabError = null, tabGetError = null, tabRemoveError = null, tabStatus = "complete", clockStep = 0, menuError = null, activeTab = { id: 7, status: "complete" } } = {}) {
  const state = structuredClone(initialState);
  const requests = [];
  const alarms = [];
  const notifications = [];
  const menus = [];
  const badges = [];
  const tabsCreated = [];
  const timers = [];
  let clockValue = 0;
  const ClockDate = class extends Date { static now() { clockValue += clockStep; return clockValue || Date.now(); } };
  const fetchQueue = [...responses];
  const tabResponseQueue = [...tabResponses];
  const tabStatusQueue = Array.isArray(tabStatus) ? [...tabStatus] : null;
  const tabMessages = [];
  let fetchFailure = fetchError;
  const runtime = { onMessage: eventSlot(), onInstalled: eventSlot(), onStartup: eventSlot(), getURL: (p) => `moz-extension://soaa/${p}` };
  const alarmEvent = eventSlot();
  const menuClick = eventSlot();
  const commandEvent = eventSlot();
  const browser = {
    runtime,
    storage: {
      local: {
        async get(keys) {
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
      async clear(name) { return alarms.splice(alarms.findIndex((alarm) => alarm.name === name), 1).length > 0; }
    },
    notifications: { async create(id, input) { notifications.push({ id, ...input }); } },
    contextualIdentities: { async get(id) { if (!identity) throw new Error("unknown identity"); return { name: identity.name, id }; } },
    tabs: {
      async query() { return activeTab ? [activeTab] : []; },
      async sendMessage(tabId, message) {
        tabMessages.push({ tabId, message });
        if (tabError) throw tabError;
        return tabResponseQueue.shift() ?? { ok: true, payload: { playlist: { id: "PL-1", title: "Curso" }, videos: [] }, tabId, message };
      },
      async create(input) { tabsCreated.push(input); return { id: 99, ...input }; },
      async get(id) { if (tabGetError) throw tabGetError; return { id, status: tabStatusQueue ? (tabStatusQueue.shift() ?? "complete") : tabStatus }; },
      async remove(id) { tabsCreated.push({ removed: id }); if (tabRemoveError) throw tabRemoveError; return Promise.resolve(); }
    },
    menus: { create(input) { menus.push(input); return menuError ? Promise.reject(menuError) : Promise.resolve("menu"); }, onClicked: menuClick },
    commands: { onCommand: commandEvent },
    action: {
      async setBadgeBackgroundColor(input) { badges.push({ background: input }); },
      async setBadgeText(input) { badges.push({ text: input }); }
    },
    identity: { getRedirectURL: () => "https://soaa.invalid/callback", async launchWebAuthFlow() { return oauthResultUrl; } }
  };
  const fetch = async (url, options = {}) => {
    requests.push({ url: String(url), ...options });
    if (fetchFailure) throw fetchFailure;
    const next = fetchQueue.shift() ?? { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    if (next instanceof Error) throw next;
    return {
      ok: next.ok ?? true,
      status: next.status ?? 200,
      async json() { return next.json ? next.json() : (next.data ?? {}); },
      async text() { return next.text ? next.text() : JSON.stringify(next.data ?? {}); }
    };
  };
  const sandbox = {
    browser, fetch, URL, URLSearchParams, Date: ClockDate, Math, Number, String, Object, Array, Boolean, Map, Set, Promise, JSON, Error,
    setTimeout(callback, ms) { timers.push({ callback, ms }); queueMicrotask(callback); return timers.length; },
    clearTimeout() {}
  };
  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });
  harness = {
    alarmEvent, alarms, badges, browser, commandEvent, fetch: (error) => { fetchFailure = error; }, menus, menuClick,
    messages: runtime.onMessage.listeners, notifications, requests, state, tabsCreated, tabMessages, timers
  };
  return harness;
}

const flush = async () => { for (let index = 0; index < 8; index += 1) { await Promise.resolve(); await new Promise((resolve) => setImmediate(resolve)); } };
const send = (runtime, message, sender) => new Promise((resolve, reject) => {
  let settled = false;
  const finish = (callback) => (value) => {
    if (settled) return;
    settled = true;
    callback(value);
  };
  const respond = finish(resolve);
  const returned = runtime.messages[0](message, sender, respond);
  if (!chromiumBuild && returned && typeof returned.then === "function") {
    returned.then(finish(resolve), finish(reject));
    return;
  }
  if (returned !== true && !settled) {
    settled = true;
    resolve(chromiumBuild ? undefined : returned);
  }
});
beforeEach(() => { harness = undefined; });
afterEach(() => { harness = undefined; });

describe("background Firefox — lacunas de branch (otaia)", () => {
  it("usa método e corpo opcionais somente quando o chamador informa", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } } });

    const getOnly = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
    assert.equal(getOnly.ok, true);
    assert.equal(runtime.requests[0].method, "GET");
    assert.equal(runtime.requests[0].body, undefined);

    await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status", options: { method: "PUT", body: "{\"a\":1}" } });
    assert.equal(runtime.requests[1].method, "PUT");
    assert.equal(runtime.requests[1].body, "{\"a\":1}");
  });

  it("mantém o texto quando o JSON do backend é inválido e devolve nulo quando vem vazio", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [{ text: async () => "{quebrado" }, { text: async () => "" }]
    });

    const broken = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
    assert.equal(broken.data, "{quebrado");

    const empty = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
    assert.equal(empty.data, null);
  });

  it("descarta mensagens sem tipo válido e traduz comando desconhecido", async () => {
    const runtime = loadBackground();

    assert.equal(await send(runtime, null), undefined);
    assert.equal(runtime.messages[0]({ type: 42 }), undefined);
    assert.equal(runtime.messages[0]({ type: "outra:coisa" }), undefined);
    assert.equal(runtime.messages[0]({}), undefined);

    const unknown = await send(runtime, { type: "soaa:inexistente" });
    assert.equal(unknown.ok, false);
    assert.match(unknown.error, /Mensagem desconhecida/);
  });

  it("pesquisa playlists públicas pela YouTube Data API e valida consultas", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "youtube-key" } },
      responses: [{ data: { items: [
        { id: { playlistId: "PL-eletronica" }, snippet: { title: "Circuitos e Eletrônica", channelTitle: "MIT OCW", description: "Aulas" } },
        { id: { playlistId: "PL-harvard" }, snippet: { title: "CS50", channelTitle: "Harvard" } },
        { id: { playlistId: "PL-fallback" } },
        { id: { videoId: "video-only" }, snippet: { title: "Não é playlist" } },
        { id: {}, snippet: { title: "Sem id" } }
      ] } }]
    });

    const result = await send(runtime, { type: "soaa:search-playlists", query: "  eletrônica MIT  " });

    assert.equal(result.ok, true);
    assert.deepEqual(result.playlists.map((item) => ({ ...item })), [
      { id: "PL-eletronica", title: "Circuitos e Eletrônica", channel: "MIT OCW", description: "Aulas", url: "https://www.youtube.com/playlist?list=PL-eletronica" },
      { id: "PL-harvard", title: "CS50", channel: "Harvard", description: "", url: "https://www.youtube.com/playlist?list=PL-harvard" },
      { id: "PL-fallback", title: "Playlist", channel: "Canal não informado", description: "", url: "https://www.youtube.com/playlist?list=PL-fallback" }
    ]);
    const request = new URL(runtime.requests[0].url);
    assert.equal(request.pathname, "/youtube/v3/search");
    assert.equal(request.searchParams.get("type"), "playlist");
    assert.equal(request.searchParams.get("part"), "snippet");
    assert.equal(request.searchParams.get("q"), "eletrônica MIT");
    assert.equal(request.searchParams.get("maxResults"), "10");
    assert.equal(request.searchParams.get("key"), "youtube-key");

    const noItems = await send(runtime, { type: "soaa:search-playlists", query: "sem resultado" });
    assert.equal(noItems.playlists.length, 0);

    const noCredential = loadBackground();
    const missing = await send(noCredential, { type: "soaa:search-playlists", query: "eletrônica" });
    assert.equal(missing.ok, false);
    assert.match(missing.error, /Sem credencial/);
    assert.equal(noCredential.requests.length, 0);

    const blank = loadBackground({ state: { settings: { apiKey: "youtube-key" } } });
    const empty = await send(blank, { type: "soaa:search-playlists", query: "   " });
    assert.equal(empty.ok, false);
    assert.match(empty.error, /Digite um tema/);
    assert.equal(blank.requests.length, 0);
    const nonString = await send(blank, { type: "soaa:search-playlists", query: null });
    assert.match(nonString.error, /Digite um tema/);
    assert.equal(blank.requests.length, 0);
  });

  it("aplica a tabela de backoff do primeiro ao último estágio", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        studyRetryQueue: [
          { endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { id: "novo" } },
          { endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { id: "velho" }, attempts: 9, nextAttempt: 0 }
        ]
      },
      fetchError: new Error("offline")
    });

    await runtime.alarmEvent.listeners[0]({ name: "soaa-study-retry" });

    const agora = Date.now();
    const primeira = runtime.state.studyRetryQueue[0].nextAttempt - agora;
    const ultima = runtime.state.studyRetryQueue[1].nextAttempt - agora;

    assert.equal(runtime.state.studyRetryQueue.length, 2);
    assert.equal(runtime.state.studyRetryQueue[0].attempts, 1);
    assert.ok(primeira > 0 && primeira <= 1_000, `primeira etapa deve retransmitir em ~1s, marcou ${primeira}ms`);
    assert.equal(runtime.state.studyRetryQueue[1].attempts, 10);
    assert.ok(ultima > 119_000 && ultima <= 120_000, `última etapa deve travar em ~2min, marcou ${ultima}ms`);
    assert.equal(runtime.alarms.at(-1).name, "soaa-study-retry");
    assert.ok(runtime.alarms.at(-1).when >= runtime.state.studyRetryQueue[0].nextAttempt);
  });

  it("não reagenda retransmissão depois que a fila esvazia", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { id: "unico" }, nextAttempt: 0 }]
      },
      responses: [{ ok: true }]
    });

    await runtime.alarmEvent.listeners[0]({ name: "soaa-study-retry" });

    assert.deepEqual(Array.from(runtime.state.studyRetryQueue), []);
    assert.equal(runtime.alarms.length, 0);
  });

  it("ignora foco demo desligado, sem deadline ou ainda em andamento", async () => {
    const desligado = loadBackground({ state: { extensionDemoState: { focusDeadline: 1, focusSubject: "Cálculo" } } });
    assert.deepEqual({ ...(await send(desligado, { type: "soaa:demo:focus-start", deadline: Date.now() + 1000 })) }, { ok: false });
    await desligado.alarmEvent.listeners[0]({ name: "soaa-demo-focus" });
    assert.equal(desligado.notifications.length, 0);

    const semNumero = loadBackground({ state: { extensionDemoEnabled: true } });
    assert.deepEqual({ ...(await send(semNumero, { type: "soaa:demo:focus-start", deadline: "depois" })) }, { ok: false });

    const semPrazo = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: {} } });
    await semPrazo.alarmEvent.listeners[0]({ name: "soaa-demo-focus" });
    assert.equal(semPrazo.state.extensionDemoState.focusCount, undefined);

    const prazo = Date.now() + 600_000;
    const futuro = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: { focusDeadline: prazo, focusSubject: "Física" } } });
    await futuro.alarmEvent.listeners[0]({ name: "soaa-demo-focus" });
    assert.equal(futuro.notifications.length, 0);
    assert.equal(futuro.state.extensionDemoState.focusDeadline, prazo);
    assert.equal(futuro.state.extensionDemoState.focusSubject, "Física");
  });

  it("conclui o bloco demo usando a matéria genérica quando não há foco", async () => {
    const runtime = loadBackground({
      state: { extensionDemoEnabled: true, extensionDemoState: { subject: "Aeronáutica", focusDeadline: Date.now() - 1000 } }
    });
    runtime.browser.notifications = undefined;

    await runtime.alarmEvent.listeners[0]({ name: "soaa-demo-focus" });

    assert.equal(runtime.state.extensionDemoState.focusDeadline, null);
    assert.equal(runtime.state.extensionDemoState.focusCount, 1);
    assert.match(runtime.state.extensionDemoState.focusDoneMessage, /^Bloco concluído: Aeronáutica/);
  });

  it("diz que o OAuth está desconectado, expirado ou vivo conforme a sessão", async () => {
    const vazio = loadBackground();
    assert.deepEqual(JSON.parse(JSON.stringify(await send(vazio, { type: "soaa:oauth-status" }))), {
      ok: true, status: { connected: false }
    });

    const semExpiracao = loadBackground({ state: { "session:auth": { token: "abc" } } });
    const vivoSemPrazo = await send(semExpiracao, { type: "soaa:oauth-status" });
    assert.equal(vivoSemPrazo.status.connected, true);
    assert.equal(vivoSemPrazo.status.expired, false);
    assert.equal(vivoSemPrazo.status.expiresAt, null);
    assert.equal(vivoSemPrazo.status.redirectUri, "https://soaa.invalid/callback");

    const expirado = loadBackground({ state: { "session:auth": { token: "abc", expiresAt: Date.now() - 1 } } });
    assert.equal((await send(expirado, { type: "soaa:oauth-status" })).status.expired, true);

    const futuro = loadBackground({ state: { "session:auth": { token: "abc", expiresAt: Date.now() + 600_000 } } });
    assert.equal((await send(futuro, { type: "soaa:oauth-status" })).status.expired, false);
  });

  it("reclama do Client ID ausente e explica quando o Google devolve erro ou nada", async () => {
    const semClient = loadBackground({ state: { settings: {} } });
    const semId = await send(semClient, { type: "soaa:oauth-connect" });
    assert.match(semId.error, /Client ID OAuth/);

    const comErro = loadBackground({ state: { settings: { clientId: "cid" } }, oauthResultUrl: "https://soaa.invalid/callback#error=access_denied" });
    const recusado = await send(comErro, { type: "soaa:oauth-connect" });
    assert.match(recusado.error, /access_denied/);

    const semNada = loadBackground({ state: { settings: { clientId: "cid" } }, oauthResultUrl: "https://soaa.invalid/callback#fragmento=inutile" });
    assert.match((await send(semNada, { type: "soaa:oauth-connect" })).error, /sem token/);

    const cancelado = loadBackground({ state: { settings: { clientId: "cid" } }, oauthResultUrl: "" });
    assert.match((await send(cancelado, { type: "soaa:oauth-connect" })).error, /Autorização cancelada/);
  });

  it("tolera itens da conta sem snippet, sem canal e com contagem zero", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave" }, "session:auth": { token: "abc", expiresAt: Date.now() + 600_000 } },
      responses: [{ data: { items: [{ id: "PL-a" }, { id: "PL-b", snippet: { title: "Turma", channelTitle: "Canal B" }, contentDetails: { itemCount: 0 } }] } }]
    });

    const listed = await send(runtime, { type: "soaa:my-playlists" });

    assert.deepEqual({ ...listed.playlists[0] }, {
      id: "PL-a", title: "Playlist", channel: null, url: "https://www.youtube.com/playlist?list=PL-a", videoCount: null
    });
    assert.equal(listed.playlists[1].videoCount, 0);
    assert.equal(listed.playlists[1].title, "Turma");
    assert.match(runtime.requests[0].url, /Authorization|mine=true/);
    assert.equal(runtime.requests[0].headers.Authorization, "Bearer abc");
    assert.doesNotMatch(runtime.requests[0].url, /key=/);
  });

  it("pede a URL quando ela falta e cai para a leitura da página em URL sem lista", async () => {
    const semUrl = loadBackground({ state: { settings: { apiKey: "chave" } } });
    assert.match((await send(semUrl, { type: "soaa:import-playlist" })).error, /Informe a URL/);

    const semLista = loadBackground({ state: { settings: { apiKey: "chave" } } });
    const falhou = await send(semLista, { type: "soaa:import-playlist", url: "https://www.youtube.com/watch?v=abc" });
    assert.match(falhou.error, /Não consegui ler a playlist/);
    assert.equal(semLista.tabsCreated.filter((entry) => entry.removed).length, 1);

    // URL impossível de analisar: sem id de lista, o único caminho é a leitura da página.
    const urlQuebrada = loadBackground({ state: { settings: { apiKey: "chave" } } });
    const quebrada = await send(urlQuebrada, { type: "soaa:import-playlist", url: "http://[" });
    assert.match(quebrada.error, /Não consegui ler a playlist pela página/);
    assert.equal(urlQuebrada.tabMessages.length, 5);
    assert.equal(urlQuebrada.requests.length, 0);
  });

  it("trata prefixo privado como leitura de página e grava o resultado raspado", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave", silo: "Mecatrônica" } },
      tabResponses: [{ ok: true, payload: { playlist: { id: "RD9", title: "Histórico" }, videos: [{ id: "v1", title: "Aula", durationSeconds: 120 }], engine: undefined } }]
    });

    const imported = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=RD9" });

    assert.equal(imported.ok, true);
    assert.equal(imported.payload.engine, "scrape");
    assert.equal(imported.payload.playlist.silo, "Mecatrônica");
    assert.equal(imported.payload.videos.length, 1);
    assert.equal(imported.payload.playlist.totalMinutes, 2);
    assert.equal(runtime.requests.length, 0);
  });

  it("aceita playlist salvada sem vídeos e ignora itens sem id na raspagem", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave" } },
      tabResponses: [{ ok: true, payload: { playlist: { id: "PL-1", title: "Curso" }, videos: [{}] } }]
    });

    const imported = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=HL1" });

    assert.equal(imported.ok, true);
    assert.equal(imported.payload.videos[0].id, undefined);
    assert.equal(imported.payload.playlist.videoCount, 1);
    assert.equal(imported.payload.playlist.totalMinutes, 0);
  });

  it("espera a aba carregar e desiste quando o status nunca fica completo", async () => {
    // O relógio avança 50s por consulta: o prazo de 45s vence na segunda verificação.
    const runtime = loadBackground({ state: { settings: { apiKey: "chave" } }, tabStatus: "loading", clockStep: 50_000 });
    const falhou = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=PL9" });
    assert.match(falhou.error, /Tempo esgotado/);
    assert.equal(runtime.tabMessages.length, 0);
    assert.equal(runtime.tabsCreated.filter((entry) => entry.removed).length, 1);
  });

  it("traduz erro de leitura quando a aba não responde ao scan", async () => {
    const runtime = loadBackground({ state: { settings: { apiKey: "chave" } }, tabError: new Error("content script ausente") });
    const falhou = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=PL8" });
    assert.match(falhou.error, /Não consegui ler a playlist/);
    assert.equal(runtime.tabMessages.length, 5);
  });

  it("registra a posição máxima atingida e não deixa o tempo retroceder", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } } });

    const primeiro = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 100.4, durationSeconds: 200, title: "Aula 1" } });
    assert.equal(primeiro.watch.updated, true);
    assert.equal(runtime.state.watch.v1.seconds, 100);
    assert.equal(runtime.state.watch.v1.percent, 50);
    assert.equal(runtime.state.watch.v1.watched, false);

    const retrocesso = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 40, durationSeconds: 200 } });
    assert.equal(retrocesso.watch.percent, 50);
    assert.equal(runtime.state.watch.v1.seconds, 100);

    // Sem duração na mensagem vale a duração já conhecida; o título herda o anterior.
    const semDuracao = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 120 } });
    assert.equal(semDuracao.watch.percent, 60);
    assert.equal(runtime.state.watch.v1.seconds, 120);
    assert.equal(runtime.state.watch.v1.title, "Aula 1");

    // Tique sem posição não zera o que já foi atingido.
    const semPosicao = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1" } });
    assert.equal(runtime.state.watch.v1.seconds, 120);
    assert.equal(semPosicao.watch.percent, 60);

    const estourado = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 900, durationSeconds: 200 } });
    assert.equal(estourado.watch.percent, 100);
    assert.equal(estourado.watch.watched, true);

    // Duração desconhecida mantém o percentual já guardado.
    const semNada = loadBackground({ state: { settings: { soaaToken: "secret" }, watch: { v9: { position: 30, percent: 40, title: "Sem duração" } } } });
    const guardado = await send(semNada, { type: "soaa:watch-tick", video: { id: "v9", position: 50 } });
    assert.deepEqual({ ...guardado.watch }, { updated: true, percent: 40, watched: false });
    assert.equal(semNada.state.watch.v9.title, "Sem duração");
    assert.equal(semNada.state.watch.v9.seconds, 50);
    assert.equal(semNada.state.watch.v9.durationSeconds, null);

    // Entrada antiga sem percentual algum devolve nulo, sem inventar conclusão.
    const zerado = loadBackground({ state: { settings: { soaaToken: "secret" }, watch: { v8: { position: 10 } } } });
    const semPercentual = await send(zerado, { type: "soaa:watch-tick", video: { id: "v8", position: 20 } });
    assert.equal(semPercentual.watch.percent, null);
    assert.equal(zerado.state.watch.v8.title, null);
  });

  it("não grava tique sem vídeo nem sem id de vídeo", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } } });

    const semVideo = await send(runtime, { type: "soaa:watch-tick" });
    assert.deepEqual({ ...semVideo.watch }, { updated: false });
    assert.equal(runtime.state.watch, undefined);

    const semId = await send(runtime, { type: "soaa:watch-tick", video: { position: 30, durationSeconds: 90 } });
    assert.deepEqual({ ...semId.watch }, { updated: false });
    assert.equal(runtime.state.watch, undefined);

    const demo = loadBackground({ state: { settings: { soaaToken: "secret" }, extensionDemoEnabled: true, watch: {} } });
    assert.deepEqual({ ...(await send(demo, { type: "soaa:watch-tick", video: { id: "vd", position: 10, durationSeconds: 100 } })) }, { ok: true, demo: true });
    assert.equal(demo.state.watch.vd, undefined);

    // Biblioteca vazia: o progresso é gravado, mas não há trilhas para recalcular.
    const semTrilhas = loadBackground({ state: { settings: { soaaToken: "secret" }, playlists: [] } });
    const vazio = await send(semTrilhas, { type: "soaa:watch-tick", video: { id: "v1", position: 100, durationSeconds: 100 } });
    assert.deepEqual({ ...vazio.watch }, { updated: true, percent: 100, watched: true });
    assert.equal(semTrilhas.state.watch.v1.seconds, 100);
  });

  it("replica o progresso para a trilha salva e recalcula os totais", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        playlists: [
          { id: "PL-1", title: "Curso", videos: [{ id: "v1", title: "Aula 1", durationSeconds: 100, watchedSeconds: 10, progressPercent: 10, watched: false }, { id: "v2", title: "Outra", durationSeconds: 50 }], totals: { videos: 2, watched: 0, minutes: 3 } },
          { id: "PL-2", title: "Sem vídeos" },
          { id: "PL-3", title: "Já concluída", videos: [{ id: "v1", title: "Aula 1", durationSeconds: 120, watchedSeconds: 200, progressPercent: 100, watched: true }], totals: { videos: 1, watched: 1, minutes: 2 } }
        ]
      }
    });

    const resultado = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 120, durationSeconds: 120 } });

    assert.deepEqual({ ...resultado.watch }, { updated: true, percent: 100, watched: true });
    const playlist = runtime.state.playlists[0];
    assert.equal(playlist.videos[0].watchedSeconds, 120);
    assert.equal(playlist.videos[0].durationSeconds, 120);
    assert.equal(playlist.videos[0].watched, true);
    assert.equal(playlist.videos[0].progressPercent, 100);
    assert.equal(playlist.videos[1].watchedSeconds, undefined);
    assert.equal(playlist.totals.watched, 1);
    assert.equal(playlist.totals.percent, 50);
    assert.equal(playlist.totals.minutes, 3);
    assert.deepEqual(Object.keys(playlist.totals).sort(), ["minutes", "percent", "videos", "watched"]);
    assert.equal(typeof playlist.updatedAt, "string");
    assert.equal(runtime.state.playlists[1].videos, undefined);

    // Trilha que já está adiante não é reescrita nem ganha totais novos.
    assert.equal(runtime.state.playlists[2].updatedAt, undefined);
    assert.equal(runtime.state.playlists[2].totals.percent, undefined);
    assert.equal(runtime.state.playlists[2].videos[0].watchedSeconds, 200);
  });

  it("propaga o histórico lido apenas para os vídeos que mudam", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        playlists: [
          { id: "PL-1", title: "Curso", videos: [{ id: "h1", title: "Novo", durationSeconds: 60, watched: false }], totals: { videos: 1, watched: 0, minutes: 1 } },
          { id: "PL-2", title: "Já vista", videos: [{ id: "h2", title: "Velho", durationSeconds: 60, watched: true, seenInHistory: true, progressPercent: 100 }], totals: { videos: 1, watched: 1, minutes: 1 } }
        ]
      },
      tabResponses: [{ ok: true, videos: [{ id: "h1", title: "Novo" }, { id: "h2", title: "Velho" }, { id: "h3", title: "Fora da trilha" }] }]
    });

    const lido = await send(runtime, { type: "soaa:scan-history" });

    assert.equal(lido.history.count, 3);
    assert.deepEqual(lido.history.ids, ["h1", "h2", "h3"]);
    assert.equal(runtime.state.playlists[0].videos[0].seenInHistory, true);
    assert.equal(runtime.state.playlists[0].videos[0].watched, true);
    assert.equal(runtime.state.playlists[0].videos[0].progressPercent, 100);
    assert.equal(runtime.state.playlists[0].totals.percent, 100);
    assert.equal(runtime.state.playlists[1].updatedAt, undefined);
  });

  it("avisa quando o histórico não pôde ser lido e preserva a mensagem da página", async () => {
    const recusa = () => ({ ok: false });
    const semResposta = loadBackground({ state: { settings: {} }, tabResponses: [recusa(), recusa(), recusa(), recusa()] });
    assert.match((await send(semResposta, { type: "soaa:scan-history" })).error, /Não consegui ler o histórico/);
    assert.equal(semResposta.tabMessages.length, 4);
    assert.equal(semResposta.state.history, undefined);
    assert.equal(semResposta.tabsCreated.filter((entry) => entry.removed).length, 1);

    const motivo = () => ({ ok: false, error: "login necessário" });
    const comMotivo = loadBackground({ state: { settings: {} }, tabResponses: [motivo(), motivo(), motivo(), motivo()] });
    assert.match((await send(comMotivo, { type: "soaa:scan-history" })).error, /login necessário/);

    const muda = loadBackground({ state: { settings: {} }, tabError: new Error("content script ausente") });
    assert.match((await send(muda, { type: "soaa:scan-history" })).error, /Não consegui ler o histórico/);
    assert.equal(muda.tabMessages.length, 4);

    // A leitura pode falhar nas primeiras tentativas e ainda assim ser aceita depois.
    const tarde = loadBackground({
      state: { settings: {} },
      tabResponses: [recusa(), { ok: true, videos: [{ id: "h9", title: "Aula no histórico" }] }]
    });
    const lido = await send(tarde, { type: "soaa:scan-history" });
    assert.equal(lido.history.count, 1);
    assert.deepEqual(Array.from(lido.history.ids), ["h9"]);
    assert.deepEqual(Array.from(lido.history.titles), ["Aula no histórico"]);
    assert.equal(typeof lido.history.updatedAt, "string");
    assert.equal(tarde.state.history.count, 1);
    assert.equal(tarde.tabMessages.length, 2);
    assert.equal(tarde.tabMessages[0].message.options.maxScrollMs, 22000);
  });

  it("devolve zeros quando o bookmark de docs falha ou não traz posição", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [{ ok: false, status: 500 }, { data: { scrollPosition: 0 } }, { data: { scrollPosition: 410 } }]
    });

    assert.deepEqual({ ...(await send(runtime, { type: "soaa:docs:get-bookmark" })) }, { scrollY: 0, scrollPosition: 0 });
    assert.match(runtime.requests[0].url, /doc-progress\?url=$/);

    const zerada = await send(runtime, { type: "soaa:docs:get-bookmark", url: "https://docs.example/x" });
    assert.equal(zerada.scrollY, 0);

    const salva = await send(runtime, { type: "soaa:docs:get-bookmark", url: "https://docs.example/y" });
    assert.equal(salva.scrollY, 410);
  });

  it("recusa captura ativa sem aba, sem id ou com leitura malsucedida", async () => {
    const semAba = loadBackground({ activeTab: null });
    assert.match((await send(semAba, { type: "soaa:capture-active" })).error, /Nenhuma aba ativa/);

    const semId = loadBackground({ activeTab: { status: "complete" } });
    assert.match((await send(semId, { type: "soaa:capture-active" })).error, /Nenhuma aba ativa/);

    const falha = loadBackground({ tabResponses: [{ ok: false }] });
    assert.match((await send(falha, { type: "soaa:capture-active" })).error, /Falha ao ler a página/);

    const comMotivo = loadBackground({ tabResponses: [{ ok: false, error: "página protegida" }] });
    assert.match((await send(comMotivo, { type: "soaa:capture-active" })).error, /página protegida/);
  });

  it("ignora instalação com menu existente e cliques que não são do SOAA", async () => {
    const runtime = loadBackground({ menuError: new Error("menu já existe") });
    await runtime.browser.runtime.onInstalled.listeners[0]();
    assert.equal(runtime.menus.length, 1);
    assert.equal(runtime.state.settings.endpoint, "http://127.0.0.1:47831/import");

    await runtime.menuClick.listeners[0]({ menuItemId: "outra-coisa" }, { id: 3 });
    await runtime.menuClick.listeners[0]({ menuItemId: "soaa-capture" });
    await runtime.menuClick.listeners[0]({ menuItemId: "soaa-capture" }, { status: "complete" });
    assert.equal(runtime.badges.length, 0);

    await runtime.menuClick.listeners[0]({ menuItemId: "soaa-capture" }, { id: 3 });
    await runtime.menuClick.listeners[0]({ menuItemId: "soaa-capture" }, { id: 4 });
    assert.deepEqual(runtime.badges.map((badge) => ("text" in badge ? badge.text.text : "cor")), [
      "cor", "OK", "", "cor", "OK", ""
    ]);
    assert.equal(runtime.state.lastCapture.playlist.title, "Curso");
  });

  it("não marca nada quando a captura do comando falha", async () => {
    const semComando = loadBackground();
    await semComando.commandEvent.listeners[0]("outra");
    assert.equal(semComando.badges.length, 0);

    const semAba = loadBackground({ activeTab: null });
    await semAba.commandEvent.listeners[0]("capture-playlist");
    assert.equal(semAba.badges.length, 0);

    const quebrada = loadBackground({ tabError: new Error("sem content script") });
    await quebrada.commandEvent.listeners[0]("capture-playlist");
    await flush();
    assert.equal(quebrada.badges.length, 0);

    const vazio = loadBackground({ tabResponses: [{ ok: false }] });
    await vazio.commandEvent.listeners[0]("capture-playlist");
    assert.equal(vazio.state.lastCapture, undefined);
    assert.equal(vazio.badges.length, 0);
  });

  it("converte durações ISO parciais e descarta as que não são duração", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave" }, watch: { d2: { seconds: 7000 }, d3: { seconds: "inválido" } } },
      responses: [
        { data: { items: [{ snippet: {} }] } },
        { data: { items: [
          { contentDetails: { videoId: "d1" }, snippet: { title: "Aula d1", position: 5 } },
          { snippet: { resourceId: { videoId: "d2" }, title: "Aula d2", position: "2" } },
          { contentDetails: {} }
        ], nextPageToken: "p2" } },
        { data: { items: [{ contentDetails: { videoId: "d3" }, snippet: { title: "  " } }] } },
        { data: { items: [
          { id: "d1", contentDetails: { duration: "P1DT2H" } },
          { id: "d2", contentDetails: { duration: "PT2H3M4S" } },
          { id: "d3", contentDetails: {} },
          { id: "d4", contentDetails: { duration: "garbage" } }
        ] } }
      ]
    });

    const imported = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=PLiso" });
    const payload = imported.payload;

    assert.equal(imported.ok, true);
    assert.equal(payload.engine, "api");
    assert.equal(payload.playlist.title, "Playlist do YouTube");
    assert.equal(payload.playlist.channel, null);
    assert.equal(payload.playlist.videoCount, 3);
    assert.equal(payload.playlist.watchedCount, 1);
    assert.equal(payload.playlist.totalMinutes, 1683);

    // Um dia e duas horas viram 93600s; o item sem contentDetails é descartado.
    assert.equal(payload.videos[0].durationSeconds, 93600);
    assert.deepEqual(Array.from(payload.videos.map((video) => video.id)), ["d1", "d2", "d3"]);
    assert.deepEqual(Array.from(payload.videos.map((video) => video.position)), [0, 1, 2]);
    assert.equal(payload.videos[1].durationSeconds, 7384);
    assert.equal(payload.videos[1].title, "Aula d2");
    assert.equal(payload.videos[2].title, "Vídeo");
    assert.equal(payload.videos[2].durationSeconds, null);

    // Progresso vindo do watch: 7000/7384 = 95% conclui a aula; segundos inválidos não contam.
    assert.equal(payload.videos[1].progressPercent, 95);
    assert.equal(payload.videos[1].watched, true);
    assert.equal(payload.videos[1].watchedSeconds, 7000);
    assert.equal(payload.videos[0].progressPercent, null);
    assert.equal(payload.videos[0].watched, false);
    assert.equal(payload.videos[0].watchedSeconds, null);
    assert.equal(payload.videos[2].watchedSeconds, null);
    assert.equal(payload.videos[0].url, "https://www.youtube.com/watch?v=d1");

    // metadados + 2 páginas de itens + vídeos das durações
    assert.equal(runtime.requests.length, 4);
    assert.match(runtime.requests[0].url, /key=chave/);
    assert.doesNotMatch(runtime.requests[1].url, /pageToken=/);
    assert.match(runtime.requests[2].url, /pageToken=p2/);
    assert.match(runtime.requests[3].url, /id=d1%2Cd2%2Cd3/);
  });

  it("associa por vídeo, por playlist sem vazar contexto global, ou usa fallback quando sem vínculo", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        assoc_by_video: { "vid-1": { subjectId: 1, courseId: 2, stepId: 3 } },
        assoc_by_playlist: { "list-1": { subjectId: 4 } },
        extensionStudyContext: { roadmapId: 9, roadmapNodeId: 12 }
      },
      identity: null
    });

    await send(runtime, { type: "soaa:study:progress", payload: { videoId: "vid-1", playlistId: "list-1" } }, { tab: { cookieStoreId: "container-2" } });
    let payload = JSON.parse(runtime.requests[0].body);
    assert.deepEqual([payload.subjectId, payload.roadmapId, payload.roadmapNodeId, payload.containerName], [1, 2, 3, CONTAINER_FALLBACK]);

    await send(runtime, { type: "soaa:study:progress", payload: { playlistId: "list-1" } });
    payload = JSON.parse(runtime.requests[1].body);
    assert.deepEqual([payload.subjectId, payload.roadmapId, payload.roadmapNodeId, payload.containerName], [4, null, null, CONTAINER_FALLBACK]);

    await send(runtime, { type: "soaa:study:progress", payload: { videoId: "desconhecido" } });
    payload = JSON.parse(runtime.requests[2].body);
    assert.deepEqual([payload.subjectId, payload.roadmapId, payload.roadmapNodeId], [null, 9, 12]);

    await send(runtime, { type: "soaa:study:associate", payload: { playlistId: "list-2", subjectId: 5, courseId: null, stepId: null } });
    payload = JSON.parse(runtime.requests[3].body);
    assert.deepEqual([payload.playlistId, payload.subjectId, payload.courseId, payload.stepId, payload.roadmapId, payload.roadmapNodeId], ["list-2", 5, null, null, undefined, undefined]);

    runtime.state.assoc_by_playlist["list-empty"] = { courseId: 7 };
    await send(runtime, { type: "soaa:study:progress", payload: { playlistId: "list-empty" } });
    payload = JSON.parse(runtime.requests[4].body);
    assert.deepEqual([payload.subjectId, payload.roadmapId, payload.roadmapNodeId], [null, 7, null]);
  });

  it("dispensa o seletor de contexto quando o navegador não oferece identidade", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } } });
    runtime.browser.contextualIdentities = undefined;

    await send(runtime, { type: "soaa:study:progress", payload: { videoId: "v1" } }, { tab: { cookieStoreId: "container-9" } });

    const payload = JSON.parse(runtime.requests[0].body);
    assert.equal(payload.containerName, CONTAINER_FALLBACK);
    assert.equal(payload.subjectId, null);
  });

  it("roteia cada tipo de registro de estudo para o endpoint correspondente", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } } });
    const rota = [
      ["soaa:study:associate", "/api/extension/associate"],
      ["soaa:study:progress", "/api/extension/video-progress"],
      ["soaa:study:bookmark", "/api/extension/doc-bookmark"],
      ["soaa:study:doc-progress", "/api/extension/doc-progress"],
      ["soaa:study:pdf-register", "/api/extension/pdf/register"],
      ["soaa:study:pdf-progress", "/api/extension/pdf/progress"],
      ["soaa:study:pdf-note", "/api/extension/pdf/annotation"],
      ["soaa:study:note", "/api/extension/quick-note"]
    ];

    for (const [type] of rota) {
      const resposta = await send(runtime, { type, payload: { url: "https://www.youtube.com/watch?v=v1" } });
      assert.equal(resposta.ok, true, `${type} deve ser aceito pelo SOAA`);
    }

    assert.deepEqual(runtime.requests.map((request) => new URL(request.url).pathname), rota.map(([, pathname]) => pathname));
    assert.equal(runtime.requests.length, 8, "cada tipo gera uma única requisição");
  });

  it("põe na fila o registro feito antes de conectar o token", async () => {
    const runtime = loadBackground({ state: { settings: { apiKey: "chave" } } });

    const resposta = await send(runtime, { type: "soaa:study:note", payload: { text: "anotação sem conexão" } });

    assert.equal(resposta.ok, false);
    assert.equal(resposta.queued, true);
    assert.equal(resposta.error, "Conecte a extensão ao SOAA nas opções usando o código temporário.");
    assert.equal(runtime.requests.length, 0, "sem token não se fala com o SOAA");
    assert.equal(runtime.state.studyRetryQueue[0].endpoint, "http://127.0.0.1:3333/api/extension/quick-note");
    assert.equal(runtime.state.studyRetryQueue[0].payload.text, "anotação sem conexão");
    assert.equal(runtime.alarms[0].name, "soaa-study-retry");
  });

  it("traduz o HTTP recusado, engole corpo ilegível e despeja a fila depois do sucesso", async () => {
    const recusado = loadBackground({ state: { settings: { soaaToken: "secret" } }, responses: [{ ok: false, status: 503 }] });
    const falha = await send(recusado, { type: "soaa:study:pdf-note", payload: { text: "nota" } });
    assert.equal(falha.error, "SOAA HTTP 503");
    assert.equal(recusado.state.studyRetryQueue.length, 1, "a recusa entra na fila local");

    const corpoQuebrado = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [{ ok: true, status: 200, json: async () => { throw new Error("corpo ilegível"); } }]
    });
    const aceito = await send(corpoQuebrado, { type: "soaa:study:pdf-register", payload: { url: "https://example.com/a.pdf" } });
    assert.deepEqual({ ...aceito }, { ok: true }, "sucesso com corpo ilegível não quebra a resposta");

    const comFila = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "velha" } }]
      },
      responses: [{ ok: true, status: 200, data: { saved: true } }, { ok: true, status: 200 }]
    });
    const despejada = await send(comFila, { type: "soaa:study:note", payload: { text: "nova" } });
    assert.equal(despejada.saved, true);
    assert.deepEqual(Array.from(comFila.state.studyRetryQueue), [], "o envio novo bem-sucedido retransmite a fila antiga");
    assert.equal(comFila.requests.length, 2);
    assert.equal(comFila.alarms.length, 0, "fila vazia não reagenda nada");
  });

  it("guarda o registro e explica em texto a recusa que não chega como Error", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      fetchError: "rede indisponível"
    });

    const resposta = await send(runtime, { type: "soaa:study:progress", payload: { videoId: "v1", position: 12 } });

    assert.equal(resposta.ok, false);
    assert.equal(resposta.queued, true);
    assert.equal(resposta.error, "rede indisponível", "o texto solto não vira [object Object] nem undefined");
    assert.equal(runtime.state.studyRetryQueue.length, 1);
    assert.equal(runtime.state.studyRetryQueue[0].endpoint, "http://127.0.0.1:3333/api/extension/video-progress");
  });

  it("não retransmite nada quando o alarme dispara sem token salvo", async () => {
    const runtime = loadBackground({
      state: { studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "velha" } }] }
    });

    await runtime.alarmEvent.listeners[0]({ name: "soaa-study-retry" });

    assert.equal(runtime.requests.length, 0, "sem token a fila não vira requisição");
    assert.equal(runtime.state.studyRetryQueue.length, 1, "a fila continua aguardando a conexão");
    assert.equal(runtime.alarms.length, 0);
  });

  it("traduz a recusa da Data API mesmo quando o corpo de erro não é legível", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave" }, "session:auth": { token: "abc", expiresAt: Date.now() + 600_000 } },
      responses: [{ ok: false, status: 403, text: async () => { throw new Error("corpo de erro travado"); } }]
    });

    const listed = await send(runtime, { type: "soaa:my-playlists" });

    assert.equal(listed.ok, false);
    assert.equal(listed.error, "YouTube API 403: ", "o status continua legível sem o corpo");
    assert.equal(runtime.requests.length, 1);
  });

  it("tolera páginas da API sem items e título de vídeo em branco", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave" }, watch: { d1: { seconds: 30 } } },
      responses: [
        { ok: true, status: 200, data: { items: [{ snippet: { title: "Trilha", channelTitle: "Canal X" } }] } },
        {
          ok: true,
          status: 200,
          data: {
            items: [
              { contentDetails: { videoId: "d1" }, snippet: { title: "   " } },
              { contentDetails: { videoId: "d2" } },
              { contentDetails: {} }
            ],
            nextPageToken: "p2"
          }
        },
        { ok: true, status: 200, data: {} },
        { ok: true, status: 200, data: {} }
      ]
    });

    const imported = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=PLM" });

    assert.equal(imported.ok, true);
    assert.equal(imported.payload.engine, "api");
    assert.equal(imported.payload.playlist.title, "Trilha");
    assert.equal(imported.payload.videos.length, 2, "item sem vídeo não entra na lista");
    assert.equal(imported.payload.videos[0].title, "Vídeo", "título em branco vira o rótulo padrão");
    assert.equal(imported.payload.videos[1].title, "Vídeo", "item sem snippet nenhum também");
    assert.equal(imported.payload.videos[0].durationSeconds, null, "resposta sem items não inventa duração");
    assert.equal(imported.payload.videos[1].watchedSeconds, null, "sem histórico o vídeo começa sem segundos");
    assert.equal(imported.payload.videos[0].watchedSeconds, 30);
    assert.equal(runtime.requests.length, 4);
    assert.match(runtime.requests[2].url, /pageToken=p2/);
    assert.match(runtime.requests[3].url, /id=d1%2Cd2/);
  });

  it("pula a Data API quando o usuário força a leitura da página", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "chave", silo: "Elétrica" } },
      tabResponses: [{
        ok: true,
        payload: { playlist: { id: "PLX", title: "Lida da página" }, videos: [{ id: "v1", title: "Aula", durationSeconds: 60 }] }
      }]
    });

    const imported = await send(runtime, {
      type: "soaa:import-playlist",
      url: "https://www.youtube.com/playlist?list=PLX",
      options: { forceScrape: true }
    });

    assert.equal(imported.ok, true);
    assert.equal(imported.payload.engine, "scrape");
    assert.equal(imported.payload.playlist.silo, "Elétrica");
    assert.equal(runtime.requests.length, 0, "forceScrape não chama a Data API");
    assert.equal(runtime.tabMessages.length, 1);
  });

  it("grava o tique na trilha salva mesmo sem segundos nem percentual anteriores", async () => {
    const runtime = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        playlists: [{
          id: "p1",
          title: "Trilha",
          videos: [{ id: "v1", title: "Aula", durationSeconds: null, watched: false }],
          totals: { videos: 1, watched: 0, percent: 0 }
        }]
      }
    });

    const resposta = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 60 } });
    const video = runtime.state.playlists[0].videos[0];

    assert.equal(resposta.watch.updated, true);
    assert.equal(resposta.watch.percent, null, "sem duração não há percentual a reportar");
    assert.equal(video.watchedSeconds, 60, "o primeiro segundo salvo parte do zero");
    assert.equal(video.durationSeconds, null);
    assert.equal(video.progressPercent, undefined, "percentual que não existia continua sem existir");
    assert.notEqual(video.watched, true);
    assert.equal(runtime.state.playlists[0].totals.watched, 0);
    assert.equal(runtime.state.watch.v1.position, 60);
  });

  it("não inventa lista de vídeos ao propagar o histórico para uma playlist antiga", async () => {
    const runtime = loadBackground({
      state: {
        settings: { apiKey: "chave" },
        playlists: [{ id: "p1", title: "Sem vídeos", totals: { videos: 0, watched: 0, percent: 0 } }]
      },
      tabResponses: [{ ok: true, videos: [{ id: "h1", title: "Aula vista" }] }]
    });

    const lido = await send(runtime, { type: "soaa:scan-history" });

    assert.equal(lido.ok, true);
    assert.equal(lido.history.count, 1);
    assert.equal(runtime.state.history.count, 1);
    assert.equal(runtime.state.playlists[0].videos, undefined, "a playlist antiga continua sem lista");
    assert.equal(runtime.state.playlists[0].updatedAt, undefined, "sem vídeos não há cartão tocado");
  });

  it("assume uma hora de validade quando o Google devolve o token sem expires_in", async () => {
    const runtime = loadBackground({
      state: { settings: { clientId: "cid" } },
      oauthResultUrl: "https://soaa.invalid/callback#access_token=abc"
    });

    const conectado = await send(runtime, { type: "soaa:oauth-connect" });

    assert.equal(conectado.ok, true);
    assert.equal(conectado.auth.expiresAt - Date.now() > 3595_000, true, "a validade padrão é de ~1 hora");
    assert.equal(runtime.state["session:auth"].token, "abc");
    const status = await send(runtime, { type: "soaa:oauth-status" });
    assert.equal(status.status.connected, true);
    assert.equal(status.status.expired, false);
  });

  it("devolve lista vazia quando a conta responde sem items e traduz recusa que não é Error", async () => {
    const semItens = loadBackground({
      state: { settings: { apiKey: "chave" }, "session:auth": { token: "abc", expiresAt: Date.now() + 600_000 } },
      responses: [{ ok: true, status: 200, data: {} }]
    });
    const listed = await send(semItens, { type: "soaa:my-playlists" });
    assert.equal(listed.ok, true);
    assert.deepEqual(Array.from(listed.playlists), [], "resposta sem items não derruba a consulta");

    const textoSolto = loadBackground({ state: { settings: { apiKey: "chave" } }, activeTab: { id: 12 }, tabError: "aba sem leitor" });
    const capturado = await send(textoSolto, { type: "soaa:capture-active" });
    assert.equal(capturado.ok, false);
    assert.equal(capturado.error, "aba sem leitor", "recusa que não chega como Error ainda vira texto legível");
  });

  it("finaliza a leitura mesmo quando a aba já se fechou antes da limpeza", async () => {
    const raspada = loadBackground({
      state: { settings: { apiKey: "chave" } },
      tabRemoveError: "a aba já foi fechada",
      tabResponses: [{
        ok: true,
        payload: { playlist: { id: "PL-Z", title: "Z" }, videos: [{ id: "v1", title: "Aula", durationSeconds: 60 }] }
      }]
    });
    const imported = await send(raspada, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=RDZ" });
    assert.equal(imported.ok, true);
    assert.equal(imported.payload.videos.length, 1, "a falha da limpeza não descarta a leitura");
    assert.equal(raspada.tabsCreated.filter((entry) => entry.removed).length, 1);

    const historico = loadBackground({
      state: { settings: { apiKey: "chave" } },
      tabRemoveError: "a aba já foi fechada",
      tabResponses: [{ ok: true, videos: [{ id: "h1", title: "Aula" }] }]
    });
    const lido = await send(historico, { type: "soaa:scan-history" });
    assert.equal(lido.ok, true);
    assert.equal(lido.history.count, 1);
    assert.equal(historico.tabsCreated.filter((entry) => entry.removed).length, 1);
  });

  it("explica a falta de credencial quando o OAuth é desconectado antes da chamada à API", async () => {
    const runtime = loadBackground({
      state: { "session:auth": { token: "abc", expiresAt: Date.now() + 600_000 } }
    });
    const originalGet = runtime.browser.storage.session.get;
    let reads = 0;
    runtime.browser.storage.session.get = async (key) => {
      reads += 1;
      const snapshot = await originalGet(key);
      if (reads === 1) delete runtime.state["session:auth"];
      return snapshot;
    };

    const listed = await send(runtime, { type: "soaa:my-playlists" });

    assert.equal(listed.ok, false);
    assert.match(listed.error, /Sem credencial/);
    assert.equal(runtime.requests.length, 0, "sem token nem API key não se chama o Google");
  });
});

it("mantém ocorrências, ignora zero e substitui o ponto pendente da mesma aula",async()=>{
  const runtime=loadBackground({state:{assoc_by_video:{abc:{subjectId:3}}}});
  for(const [index,seconds] of [[64,730],[64,750],[65,22],[null,180],[null,0]]){
    await send(runtime,{type:"soaa:study:progress",payload:{videoId:"abc",playlistId:index?"PL":null,index,timestampCurrentSeconds:seconds}});
  }
  assert.deepEqual(Array.from(runtime.state.dailyPoints,p=>p.seconds),[180,22,750]);
  assert.equal(runtime.state.studyRetryQueue.length,3);
});

it("separa no SOAA o vídeo avulso da ocorrência na playlist",async()=>{
  const urlVideo="https://www.youtube.com/watch?v=abc";
  const runtime=loadBackground({state:{assoc_by_video:{abc:{subjectId:4}},playlists:[{id:"PL",videos:[{id:"abc"},{id:"abc"}]}]}});
  for(const index of [1,2,null]){
    await send(runtime,{type:"soaa:study:progress",payload:{urlVideo,videoId:"abc",playlistId:index?"PL":null,index,timestampCurrentSeconds:30}});
  }
  assert.deepEqual(Array.from(runtime.state.studyRetryQueue,x=>x.payload.urlVideo),[urlVideo+"&list=PL&index=1",urlVideo+"&list=PL&index=2",urlVideo]);
  assert.equal(runtime.state.dailyPoints[1].occurrence,2);
});
