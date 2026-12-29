"use strict";

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "background.js");
const chromiumBuild = path.basename(root).includes("chromium");
const DEFAULT_SILO = chromiumBuild ? "Perfil Chrome/Edge" : "conta Técnica";
const CONTAINER_NAMED = chromiumBuild ? "Perfil Chrome/Edge" : "Mecatrônica";
const CONTAINER_FALLBACK = chromiumBuild ? "Perfil Chrome/Edge" : "Padrão";
let harness;

function eventSlot() { return { listeners: [], addListener(fn) { this.listeners.push(fn); } }; }

function loadBackground({ state: initialState = {}, responses = [], fetchError = null, identity = { name: "Mecatrônica" }, oauthResultUrl = "https://soaa.invalid/callback#access_token=oauth&expires_in=3600", tabResponses = [], tabError = null, tabGetError = null, tabStatus = "complete", clockStep = 0, menuError = null, storageSetErrorFor = null, activeTab = { id: 7, status: "complete" } } = {}) {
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
  const runtime = { onMessage: eventSlot(), onInstalled: eventSlot(), onStartup: eventSlot(), getURL: (path) => `moz-extension://soaa/${path}` };
  const alarmEvent = eventSlot();
  const menuClick = eventSlot();
  const commandEvent = eventSlot();
  const browser = {
    runtime,
    storage: {
      onChanged: eventSlot(),
      local: {
        async get(keys) {
          if (typeof keys === "string") return { [keys]: state[keys] };
          if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, state[key]]));
          return { ...state };
        },
        async set(patch) {
          if (storageSetErrorFor && Object.prototype.hasOwnProperty.call(patch, storageSetErrorFor)) throw new Error("falha de escrita local");
          Object.assign(state, patch);
        },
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
      async remove(id) { tabsCreated.push({ removed: id }); return Promise.resolve(); }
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

const flush = async () => { for (let index = 0; index < 5; index += 1) { await Promise.resolve(); await new Promise((resolve) => setImmediate(resolve)); } };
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

describe("background Firefox · ponte local-first e fila de retransmissão", () => {
  it("faz heartbeat autenticado ao instalar ou atualizar a extensão com o navegador aberto", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "pareamento-persistente" } },
      responses: [{ ok: true, status: 200, data: { ok: true } }]
    });

    await runtime.browser.runtime.onInstalled.listeners[0]({ reason: "update" });

    assert.equal(runtime.requests.length, 1);
    assert.equal(runtime.requests[0].url, "http://127.0.0.1:3333/api/extension/status");
    assert.equal(runtime.requests[0].headers.Authorization, "Bearer pareamento-persistente");
    assert.ok(runtime.state.soaaCommStatus.lastOkAt > 0);
    assert.equal(runtime.alarms.filter((alarm) => alarm.name === "soaa-connection-heartbeat").length, 1);
  });

  it("repete GET de status como POST de leitura autenticado quando o browser omite Origin", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "pareamento-persistente" } },
      responses: [
        { ok: false, status: 403, data: { error: "Origem não autorizada" } },
        { ok: true, status: 200, data: { ok: true } }
      ]
    });

    const result = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });

    assert.equal(result.ok, true);
    assert.equal(runtime.requests.length, 2);
    assert.equal(runtime.requests[0].method, "GET");
    assert.equal(runtime.requests[1].method, "POST");
    assert.equal(runtime.requests[1].headers["X-SOAA-Read"], "1");
    assert.equal(runtime.requests[1].headers.Authorization, "Bearer pareamento-persistente");
    assert.equal(runtime.requests[1].body, undefined);
  });

  it("recusa destinos fora do localhost e exige token antes de consultar o backend", async () => {
    const runtime = loadBackground();
    if (chromiumBuild) {
      assert.match((await send(runtime, { type: "soaa:study:request", url: "https://example.com/api/extension/video-progress" })).error, /Destino local SOAA não permitido/);
      assert.match((await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/video-progress" })).error, /Conecte a extensão ao SOAA/);
    } else {
      await assert.rejects(send(runtime, { type: "soaa:study:request", url: "https://example.com/api/extension/video-progress" }), /Destino local SOAA não permitido/);
      await assert.rejects(send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/video-progress" }), /Conecte a extensão ao SOAA/);
    }
    assert.equal(runtime.requests.length, 0);
  });

  it("envia progresso com token, associação por vídeo e contexto do container", async () => {
    const runtime = loadBackground({ state: {
      settings: { soaaToken: "secret" },
      assoc_by_video: { "vid-1": { subjectId: 12, courseId: 8, stepId: 3 } },
      extensionStudyContext: { subjectId: 2, roadmapId: 4 }
    } });
    const result = await send(runtime, { type: "soaa:study:progress", payload: { videoId: "vid-1", playlistId: "list-1", currentTime: 42 } }, { tab: { cookieStoreId: "firefox-container-1" } });
    assert.equal(result.ok, true);
    assert.equal(runtime.requests[0].url, "http://127.0.0.1:3333/api/extension/video-progress");
    assert.equal(runtime.requests[0].headers.Authorization, "Bearer secret");
    const payload = JSON.parse(runtime.requests[0].body);
    assert.deepEqual({ subjectId: payload.subjectId, roadmapId: payload.roadmapId, roadmapNodeId: payload.roadmapNodeId, containerName: payload.containerName }, {
      subjectId: 12, roadmapId: 8, roadmapNodeId: 3, containerName: CONTAINER_NAMED
    });
  });

  it("usa associação de playlist sem vazar contexto global e usa container padrão quando identidade falha", async () => {
    const runtime = loadBackground({ state: {
      settings: { soaaToken: "secret" },
      assoc_by_playlist: { "list": { subjectId: 5, roadmapId: 10 } },
      extensionStudyContext: { roadmapNodeId: 18 }
    }, identity: null });
    await send(runtime, { type: "soaa:study:progress", payload: { videoId: "other", playlistId: "list", subjectId: 1 } }, { tab: { cookieStoreId: "missing" } });
    const payload = JSON.parse(runtime.requests[0].body);
    assert.deepEqual({ subjectId: payload.subjectId, roadmapId: payload.roadmapId, roadmapNodeId: payload.roadmapNodeId, containerName: payload.containerName }, {
      subjectId: 5, roadmapId: 10, roadmapNodeId: null, containerName: CONTAINER_FALLBACK
    });
  });

  it("fila requisições offline, limita tamanho e agenda retransmissão", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } }, fetchError: new Error("offline") });
    const result = await send(runtime, { type: "soaa:study:note", payload: { content: "ideia" } });
    assert.equal(result.queued, true);
    assert.equal(runtime.state.studyRetryQueue.length, 1);
    assert.equal(runtime.state.studyRetryQueue[0].endpoint, "http://127.0.0.1:3333/api/extension/quick-note");
    assert.equal(runtime.alarms.at(-1).name, "soaa-study-retry");
  });

  it("não persiste nem envia no demo da extensão", async () => {
    const runtime = loadBackground({ state: { extensionDemoEnabled: true } });
    const result = await send(runtime, { type: "soaa:study:pdf-note", payload: { content: "nota" } });
    assert.deepEqual({ ...result }, { ok: true, demo: true });
    assert.equal(runtime.requests.length, 0);
    assert.equal(runtime.state.studyRetryQueue, undefined);
  });

  it("processa a fila com backoff e remove entradas retransmitidas", async () => {
    const now = Date.now();
    const runtime = loadBackground({ state: {
      settings: { soaaToken: "secret" },
      studyRetryQueue: [
        { endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { id: 1 }, attempts: 0 },
        { endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { id: 2 }, attempts: 1, nextAttempt: now + 60_000 }
      ]
    }, responses: [{ ok: false, status: 503 }, { ok: true }] });
    await runtime.alarmEvent.listeners[0]({ name: "soaa-study-retry" });
    assert.equal(runtime.requests.length, 1);
    assert.equal(runtime.state.studyRetryQueue.length, 2);
    assert.equal(runtime.state.studyRetryQueue[0].attempts, 1);
    assert.ok(runtime.state.studyRetryQueue[0].nextAttempt > now);
    assert.ok(runtime.alarms.at(-1).when > now);

    const later = loadBackground({ state: { settings: { soaaToken: "secret" }, studyRetryQueue: runtime.state.studyRetryQueue }, responses: [{ ok: true }] });
    later.state.studyRetryQueue.forEach((item) => { item.nextAttempt = 0; });
    await later.alarmEvent.listeners[0]({ name: "soaa-study-retry" });
    assert.deepEqual(Array.from(later.state.studyRetryQueue), []);
  });

  it("consulta retomada de docs localmente e retorna fallback se SOAA estiver desconectado", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "doc-token" } }, responses: [{ ok: true, data: { scrollPosition: 321 } }] });
    const result = await send(runtime, { type: "soaa:docs:get-bookmark", url: "https://docs.example/a?x=1" });
    assert.equal(result.scrollY, 321);
    assert.match(runtime.requests[0].url, /doc-progress\?url=https%3A%2F%2Fdocs.example%2Fa%3Fx%3D1/);

    const offline = loadBackground({ state: { settings: {} } });
    assert.deepEqual({ ...(await send(offline, { type: "soaa:docs:get-bookmark", url: "https://docs.example" })) }, { scrollY: 0, scrollPosition: 0 });
  });

  it("rejeita caminhos locais sem token e preserva resposta textual não JSON", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "secret" } }, responses: [{ ok: true, status: 200, text: async () => "plain response" }] });
    const result = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
    assert.equal(result.data, "plain response");
    if (chromiumBuild) assert.match((await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/elsewhere" })).error, /Destino local SOAA não permitido/);
    else await assert.rejects(send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/elsewhere" }), /Destino local SOAA não permitido/);
  });

  it("agrega contexto do painel pelo SOAA local e encaminha comando de foco com token", async () => {
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [
        { data: { ok: true } },
        { data: [{ id: 4, name: "Cálculo" }] },
        { data: [{ id: 9, title: "Engenharia Mecatrônica" }] },
        { data: { association: { subjectId: 4, courseId: 9, stepId: 3 } } },
        { data: { timestampCurrentSeconds: 125 } },
        { data: { mode: "pomodoro", status: "running", remainingSeconds: 901 } }
      ]
    });
    const panel = await send(runtime, {
      type: "soaa:study:panel-state",
      video: { videoId: "calculo-1", playlistId: "playlist-1", url: "https://www.youtube.com/watch?v=calculo-1" }
    });
    assert.equal(panel.ok, true);
    assert.deepEqual({ ...panel.subject }, { id: 4, name: "Cálculo" });
    assert.deepEqual({ ...panel.course }, { id: 9, name: "Engenharia Mecatrônica" });
    assert.equal(panel.resumeSeconds, 125);
    assert.equal(panel.focus.status, "running");
    assert.equal(runtime.requests.length, 6);
    assert.ok(runtime.requests.every((request) => request.headers.Authorization === "Bearer secret"));

    const command = await send(runtime, {
      type: "soaa:focus:command", action: "start", mode: "pomodoro", subjectId: 4, goal: "Rever derivadas"
    });
    assert.equal(command.ok, true);
    assert.equal(runtime.requests[6].url, "http://127.0.0.1:3333/api/extension/focus-command");
    assert.equal(runtime.requests[6].method, "POST");
    assert.deepEqual(JSON.parse(runtime.requests[6].body), { action: "start", mode: "pomodoro", subjectId: 4, goal: "Rever derivadas" });
  });

  it("expoe catalogos no estado do painel e salva associacao local antes de sincronizar", async () => {
    const subjects = [{ id: 4, name: "Calculo" }, { id: 5, name: "Fisica" }];
    const courses = [{ id: 9, title: "Engenharia" }];
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [
        { data: { ok: true } }, { data: subjects }, { data: courses },
        { data: { association: { subjectId: 4, courseId: 9 } } },
        { data: { timestampCurrentSeconds: 10 } },
        { data: { mode: "pomodoro", status: "idle", remainingSeconds: 0 } },
        { data: {} }, { data: {} }, { data: {} }
      ]
    });
    const panel = await send(runtime, { type: "soaa:study:panel-state", video: { videoId: "v1", url: "https://www.youtube.com/watch?v=v1" } });
    assert.deepEqual(Array.from(panel.subjects, (item) => ({ ...item })), subjects);
    assert.deepEqual(Array.from(panel.courses, (item) => ({ ...item })), [{ id: 9, name: "Engenharia" }]);

    const savedVideo = await send(runtime, { type: "soaa:study:associate", payload: { videoId: "v1", playlistId: null, subjectId: 4, courseId: 9, stepId: null } });
    assert.equal(savedVideo.ok, true);
    assert.equal(runtime.requests[6].url, "http://127.0.0.1:3333/api/extension/associate");
    assert.deepEqual({ ...runtime.state.assoc_by_video.v1 }, { subjectId: 4, courseId: 9, stepId: null });
    assert.deepEqual({ ...runtime.state.extensionStudyContext }, { subjectId: 4, courseId: 9, stepId: null, roadmapId: 9, roadmapNodeId: null });
    assert.equal(runtime.state.assoc_by_playlist, undefined);

    const savedPlaylist = await send(runtime, { type: "soaa:study:associate", payload: { videoId: null, playlistId: "pl1", subjectId: null, courseId: null, stepId: 3 } });
    assert.equal(savedPlaylist.ok, true);
    assert.deepEqual({ ...runtime.state.assoc_by_playlist.pl1 }, { subjectId: null, courseId: null, stepId: 3 });
    assert.deepEqual({ ...runtime.state.extensionStudyContext }, { subjectId: null, courseId: null, stepId: 3, roadmapId: null, roadmapNodeId: 3 });
    assert.deepEqual({ ...runtime.state.assoc_by_video.v1 }, { subjectId: 4, courseId: 9, stepId: null });

    const savedBoth = await send(runtime, { type: "soaa:study:associate", payload: { videoId: "v2", playlistId: "pl1", subjectId: 5, courseId: null, stepId: null } });
    assert.equal(savedBoth.ok, true);
    assert.deepEqual({ ...runtime.state.assoc_by_video.v2 }, { subjectId: 5, courseId: null, stepId: null });
    assert.deepEqual({ ...runtime.state.assoc_by_playlist.pl1 }, { subjectId: 5, courseId: null, stepId: null });
    assert.deepEqual({ ...runtime.state.assoc_by_video.v1 }, { subjectId: 4, courseId: 9, stepId: null });

    const previous = JSON.stringify(runtime.state.extensionStudyContext);
    const missing = await send(runtime, { type: "soaa:study:associate" });
    assert.equal(missing.ok, true);
    assert.equal(JSON.stringify(runtime.state.extensionStudyContext), previous);

    const demo = loadBackground({ state: { extensionDemoEnabled: true } });
    const demoAssociate = await send(demo, { type: "soaa:study:associate", payload: { videoId: "v1", subjectId: 4 } });
    assert.deepEqual({ ...demoAssociate }, { ok: true, demo: true });
    assert.equal(demo.state.assoc_by_video, undefined);
    assert.equal(demo.requests.length, 0);
  });

  it("publica catalogos demo no estado do painel e degrada sem curso configurado", async () => {
    const withCourse = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: { subjectId: 7, subject: "Calculo", courseId: "mech", course: "Engenharia" } } });
    const panel = await send(withCourse, { type: "soaa:study:panel-state", video: { videoId: "v1", playlistId: "pl1", playlistTitle: "Curso X" } });
    assert.deepEqual(Array.from(panel.subjects, (item) => ({ ...item })), [{ id: 7, name: "Calculo" }]);
    assert.deepEqual(Array.from(panel.courses, (item) => ({ ...item })), [{ id: "mech", name: "Engenharia" }]);
    assert.deepEqual({ ...panel.course }, { id: "mech", name: "Engenharia" });
    assert.deepEqual({ ...panel.playlist }, { title: "Curso X" });
    const fallbackPlaylist = await send(withCourse, { type: "soaa:study:panel-state", video: { playlistId: "pl1" } });
    assert.deepEqual({ ...fallbackPlaylist.playlist }, { title: "Playlist atual" });

    const namedFallback = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: { courseId: "mech" } } });
    const namedPanel = await send(namedFallback, { type: "soaa:study:panel-state", video: { videoId: "v1" } });
    assert.deepEqual({ ...namedPanel.subject }, { id: -1, name: "C\u00e1lculo" });
    assert.deepEqual({ ...namedPanel.course }, { id: "mech", name: "Engenharia Mecatr\u00f4nica" });

    const bare = loadBackground({ state: { extensionDemoEnabled: true } });
    const barePanel = await send(bare, { type: "soaa:study:panel-state", video: { videoId: "v1" } });
    assert.deepEqual(Array.from(barePanel.subjects, (item) => ({ ...item })), [{ id: -1, name: "C\u00e1lculo" }]);
    assert.equal(barePanel.courses.length, 0);
    assert.equal(barePanel.course, null);
    assert.equal(barePanel.playlist, null);
  });

  it("cobre nomes e foco demo no estado do painel", async () => {
    const running = loadBackground({
      state: { extensionDemoEnabled: true, extensionDemoState: { subjectId: 7, focusMode: "deep_work", focusDeadline: Date.now() + 90_000 } }
    });
    const runningPanel = await send(running, { type: "soaa:study:panel-state", video: {} });
    assert.deepEqual({ ...runningPanel.subject }, { id: 7, name: "C\u00e1lculo" });
    assert.deepEqual(Array.from(runningPanel.subjects, (item) => ({ ...item })), [{ id: 7, name: "C\u00e1lculo" }]);
    assert.equal(runningPanel.courses.length, 0);
    assert.equal(runningPanel.focus.mode, "deep_work");
    assert.equal(runningPanel.focus.status, "running");
    assert.ok(runningPanel.focus.remainingSeconds > 0);

    const paused = loadBackground({
      state: { extensionDemoEnabled: true, extensionDemoState: { subject: "F\u00edsica", courseId: "mech", course: "Engenharia", focusMode: "deep_work", focusPaused: true, focusRemainingSeconds: 42, focusDeadline: Date.now() + 42_000 } }
    });
    const pausedPanel = await send(paused, { type: "soaa:study:panel-state", video: {} });
    assert.equal(pausedPanel.subject.id, -1);
    assert.equal(pausedPanel.subject.name, "F\u00edsica");
    assert.deepEqual({ ...pausedPanel.course }, { id: "mech", name: "Engenharia" });
    assert.equal(pausedPanel.focus.mode, "deep_work");
    if (chromiumBuild) {
      assert.equal(pausedPanel.focus.status, "running");
      assert.ok(pausedPanel.focus.remainingSeconds > 0);
    } else {
      assert.equal(pausedPanel.focus.status, "paused");
      assert.equal(pausedPanel.focus.remainingSeconds, 42);
    }

    const fallback = loadBackground({
      state: { extensionDemoEnabled: true, extensionDemoState: { focusPaused: true } }
    });
    const fallbackPanel = await send(fallback, { type: "soaa:study:panel-state", video: {} });
    assert.equal(fallbackPanel.focus.remainingSeconds, 0);
    assert.equal(fallbackPanel.focus.status, chromiumBuild ? "idle" : "paused");
    assert.equal(fallbackPanel.subject.id, -1);
    assert.equal(fallbackPanel.subject.name, "C\u00e1lculo");
  });

  it("trata catalogos ausentes, associacao sem vinculo e falha com e sem mensagem no painel online", async () => {
    const empty = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [
        { data: { ok: true } },
        { text: async () => "null" },
        { text: async () => "null" },
        { text: async () => "null" },
        { text: async () => "null" },
        { text: async () => "null" }
      ]
    });
    const emptyPanel = await send(empty, { type: "soaa:study:panel-state", video: {} });
    assert.deepEqual(Array.from(emptyPanel.subjects), []);
    assert.deepEqual(Array.from(emptyPanel.courses), []);
    assert.equal(emptyPanel.subject, null);
    assert.equal(emptyPanel.course, null);
    assert.equal(emptyPanel.playlist, null);
    assert.equal(emptyPanel.resumeSeconds, 0);
    assert.deepEqual({ ...emptyPanel.focus }, { mode: chromiumBuild ? "idle" : "pomodoro", status: "idle", remainingSeconds: 0 });
    assert.equal(emptyPanel.nextCommitment, "");
    for (const request of empty.requests) assert.equal(request.headers.Authorization, "Bearer secret");
    assert.equal(empty.requests[3].url, "http://127.0.0.1:3333/api/extension/association?videoId=&playlistId=");
    assert.equal(empty.requests[4].url, "http://127.0.0.1:3333/api/extension/resume-point?url=");

    const unmatched = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [
        { data: { ok: true } },
        { data: [{ id: 4, name: "C\u00e1lculo" }] },
        { data: [{ id: 9, title: "Engenharia" }] },
        { data: { association: { subjectId: 99, courseId: 99 } } },
        { data: { timestampCurrentSeconds: 0 } },
        { data: { mode: "pomodoro", status: "idle", remainingSeconds: 1500, nextCommitment: "Revisar limites" } }
      ]
    });
    const unmatchedPanel = await send(unmatched, { type: "soaa:study:panel-state", video: { playlistId: "pl9", playlistTitle: "Curso de C\u00e1lculo" } });
    assert.equal(unmatchedPanel.subject, null);
    assert.equal(unmatchedPanel.course, null);
    assert.deepEqual(Array.from(unmatchedPanel.subjects, (item) => ({ ...item })), [{ id: 4, name: "C\u00e1lculo" }]);
    assert.deepEqual(Array.from(unmatchedPanel.courses, (item) => ({ ...item })), [{ id: 9, name: "Engenharia" }]);
    assert.deepEqual({ ...unmatchedPanel.playlist }, { title: "Curso de C\u00e1lculo" });
    assert.equal(unmatchedPanel.resumeSeconds, 0);
    assert.equal(unmatchedPanel.focus.remainingSeconds, 1500);
    assert.equal(unmatchedPanel.nextCommitment, "Revisar limites");

    const failedWithMessage = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [{ ok: false, status: 503, data: { error: "SOAA em manuten\u00e7\u00e3o" } }]
    });
    const messagePanel = await send(failedWithMessage, { type: "soaa:study:panel-state", video: { videoId: "v1", url: "https://www.youtube.com/watch?v=v1" } });
    assert.equal(messagePanel.ok, false);
    assert.equal(messagePanel.error, "SOAA em manuten\u00e7\u00e3o");

    const failedWithoutBody = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      responses: [{ ok: false, status: 503, text: async () => "null" }]
    });
    const statusPanel = await send(failedWithoutBody, { type: "soaa:study:panel-state", video: {} });
    assert.equal(statusPanel.ok, false);
    assert.equal(statusPanel.error, "SOAA HTTP 503");
  });

  it("não envia comandos de foco no demo e preserva erro do painel quando o desktop está offline", async () => {
    const demo = loadBackground({ state: { extensionDemoEnabled: true } });
    const demoCommand = await send(demo, { type: "soaa:focus:command", action: "start", mode: "pomodoro", subjectId: 1 });
    assert.equal(demoCommand.ok, true);
    assert.equal(demoCommand.demo, true);
    assert.equal(demo.state.extensionDemoState.focusMode, "pomodoro");
    assert.equal(demo.requests.length, 0);

    const offline = loadBackground({ state: { settings: { soaaToken: "secret" } }, fetchError: new Error("offline") });
    const panel = await send(offline, { type: "soaa:study:panel-state", video: { videoId: "v1", url: "https://www.youtube.com/watch?v=v1" } });
    assert.equal(panel.ok, false);
    assert.match(panel.error, /offline/);
  });

  it("pausa e retoma o foco demo mantendo o tempo restante sem enviar ao desktop", async () => {
    const demo = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: { subjectId: 7, subject: "Cálculo" } } });
    const started = await send(demo, { type: "soaa:focus:command", action: "start", mode: "deep_work", subjectId: 7, subjectName: "Cálculo", minutes: 2 });
    assert.equal(started.focus.status, "running");
    const paused = await send(demo, { type: "soaa:focus:command", action: "pause", mode: "deep_work", subjectId: 7 });
    assert.equal(paused.focus.status, "paused");
    assert.ok(paused.focus.remainingSeconds > 0 && paused.focus.remainingSeconds <= 120);
    assert.equal(demo.state.extensionDemoState.focusPaused, true);
    const resumed = await send(demo, { type: "soaa:focus:command", action: "resume", mode: "deep_work", subjectId: 7 });
    assert.equal(resumed.focus.status, "running");
    assert.ok(demo.state.extensionDemoState.focusDeadline > Date.now());
    assert.equal(demo.requests.some((request) => request.url.endsWith("/focus-command")), false);
  });

  it("inicia, cancela e conclui foco demo só quando o alarme válido vence", async () => {
    const runtime = loadBackground({ state: { extensionDemoEnabled: true, extensionDemoState: { focusDeadline: 200, focusCount: 2, focusSubject: "Cálculo" } } });
    assert.deepEqual({ ...(await send(runtime, { type: "soaa:demo:focus-start", deadline: Date.now() + 5000 })) }, { ok: true });
    const startAlarm = runtime.alarms[0];
    assert.equal(startAlarm.name, "soaa-demo-focus");
    assert.deepEqual({ ...(await send(runtime, { type: "soaa:demo:focus-start", deadline: "invalid" })) }, { ok: false });
    assert.deepEqual({ ...(await send(runtime, { type: "soaa:demo:focus-cancel" })) }, { ok: true });

    runtime.state.extensionDemoState.focusDeadline = Date.now() - 1;
    await runtime.alarmEvent.listeners[0]({ name: "soaa-demo-focus" });
    assert.equal(runtime.state.extensionDemoState.focusCount, 3);
    assert.equal(runtime.state.extensionDemoState.focusDeadline, null);
    assert.match(runtime.notifications[0].message, /Nenhuma sessão foi gravada/);
    await runtime.alarmEvent.listeners[0]({ name: "unknown" });
  });

  it("instala menu, despacha comando e captura ativo sem aba", async () => {
    const runtime = loadBackground();
    await runtime.browser.runtime.onInstalled.listeners[0]();
    assert.equal(runtime.state.settings.silo, DEFAULT_SILO);
    assert.equal(runtime.menus.length, 1);
    const capture = await send(runtime, { type: "soaa:capture-active", options: { loadAll: true } });
    assert.equal(capture.ok, true);
    assert.equal(runtime.browser.tabs.sendMessage ? true : false, true);
    assert.deepEqual({ ...(await send(runtime, { type: "soaa:open-page", page: "options.html" })) }, { ok: true });
    await runtime.commandEvent.listeners[0]("ignored");
    await runtime.commandEvent.listeners[0]("capture-playlist");
    assert.equal(runtime.state.lastCapture.playlist.title, "Curso");
    const unknown = await send(runtime, { type: "soaa:unknown" });
    assert.equal(unknown.ok, false);
  });

  it("importa playlist pela API, pagina vídeos e aplica progresso salvo", async () => {
    const runtime = loadBackground({
      state: { settings: { apiKey: "youtube-key", silo: "Engenharia" }, watch: { v1: { seconds: 570 } } },
      responses: [
        { data: { items: [{ snippet: { title: "Cálculo I", channelTitle: "Universidade" } }] } },
        { data: { items: [
          { contentDetails: { videoId: "v1" }, snippet: { title: "  Aula 1  ", position: 5 } },
          { snippet: { resourceId: { videoId: "v2" }, title: "   ", position: "inválida" } },
          { snippet: { title: "Sem id" } }
        ] } },
        { data: { items: [
          { id: "v1", contentDetails: { duration: "PT10M" } },
          { id: "v2", contentDetails: { duration: "PT1H" } }
        ] } }
      ]
    });
    const imported = await send(runtime, { type: "soaa:import-playlist", url: "https://www.youtube.com/playlist?list=PL123" });
    assert.equal(imported.ok, true);
    assert.equal(imported.payload.engine, "api");
    assert.equal(imported.payload.playlist.title, "Cálculo I");
    assert.equal(imported.payload.playlist.silo, "Engenharia");
    assert.equal(imported.payload.playlist.totalMinutes, 70);
    assert.equal(imported.payload.videos[0].watched, true);
    assert.equal(imported.payload.videos[0].progressPercent, 95);
    assert.equal(imported.payload.videos[1].title, "Vídeo");
    assert.equal(imported.payload.videos[1].position, 1);
    assert.equal(imported.payload.videos[1].durationSeconds, 3600);
    assert.equal(runtime.requests.length, 3);
    assert.match(runtime.requests[0].url, /key=youtube-key/);
  });

  it("traduz falhas de credencial, playlist ausente e resposta de API", async () => {
    const noCredential = loadBackground();
    const missingAuth = await send(noCredential, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=PL1" });
    assert.match(missingAuth.error, /Não consegui ler a playlist/);

    const missingPlaylist = loadBackground({ state: { settings: { apiKey: "key" } }, responses: [{ data: { items: [] } }] });
    const noList = await send(missingPlaylist, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=PL2" });
    assert.match(noList.error, /Não consegui ler a playlist/);
    assert.match(missingPlaylist.requests[0].url, /youtube\/v3\/playlists/);

    const httpFailure = loadBackground({ state: { settings: { apiKey: "key" } }, responses: [{ ok: false, status: 403, text: async () => "quota exceeded" }] });
    const failed = await send(httpFailure, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=PL3" });
    assert.match(failed.error, /Não consegui ler a playlist/);
    assert.match(httpFailure.requests[0].url, /youtube\/v3\/playlists/);
  });

  it("mapeia watch ticks monotônicos, lista vazia e demo sem gravar progresso", async () => {
    const runtime = loadBackground({ state: {
      watch: { v1: { position: 50, durationSeconds: 100, percent: 50 } },
      playlists: [{ id: "p", videos: [{ id: "v1", watchedSeconds: 60, durationSeconds: 100, progressPercent: 60, watched: false }], totals: { videos: 1, watched: 0, percent: 0 } }]
    } });
    const result = await send(runtime, { type: "soaa:watch-tick", video: { id: "v1", position: 96, durationSeconds: 100, title: "Aula" } });
    assert.equal(result.watch.updated, true);
    assert.equal(runtime.state.watch.v1.seconds, 96);
    assert.equal(runtime.state.playlists[0].videos[0].watched, true);
    assert.equal(runtime.state.playlists[0].totals.percent, 100);

    const noop = await send(runtime, { type: "soaa:watch-tick", video: {} });
    assert.equal(noop.watch.updated, false);
    runtime.state.extensionDemoEnabled = true;
    const demo = await send(runtime, { type: "soaa:watch-tick", video: { id: "v2", position: 20 } });
    assert.equal(demo.demo, true);
    assert.equal(runtime.state.watch.v2, undefined);
  });

  it("mantém checkpoints sem playlist, ignora vídeo inválido e não regride progresso", async () => {
    const runtime = loadBackground({ state: {
      watch: { saved: { position: 80, durationSeconds: 100, percent: 80, title: "Título salvo" } },
      playlists: [{ id: "empty", videos: [], totals: { videos: 0, watched: 0, percent: 0 } }]
    } });
    const invalid = await send(runtime, { type: "soaa:watch-tick", video: { title: "sem id" } });
    assert.equal(invalid.watch.updated, false);

    const result = await send(runtime, { type: "soaa:watch-tick", video: { id: "saved", position: 12 } });
    assert.equal(result.watch.updated, true);
    assert.equal(result.watch.percent, 80);
    assert.equal(runtime.state.watch.saved.position, 80);
    assert.equal(runtime.state.watch.saved.title, "Título salvo");
    assert.deepEqual({ ...runtime.state.playlists[0].totals }, { videos: 0, watched: 0, percent: 0 });

    const withoutPlaylist = loadBackground();
    const standalone = await send(withoutPlaylist, { type: "soaa:watch-tick", video: { id: "solo", position: 15, durationSeconds: 60 } });
    assert.equal(standalone.watch.updated, true);
    assert.equal(standalone.watch.percent, 25);
  });

  it("atualiza duração da aula vinculada sem regredir posição já salva", async () => {
    const runtime = loadBackground({ state: {
      watch: { video: { position: 40, durationSeconds: 100, percent: 40 } },
      playlists: [{ id: "p", videos: [{ id: "video", watchedSeconds: 45, durationSeconds: 90, progressPercent: 50, watched: false }] }]
    } });
    const result = await send(runtime, { type: "soaa:watch-tick", video: { id: "video", position: 20, durationSeconds: 120 } });
    assert.equal(result.watch.updated, true);
    assert.equal(runtime.state.playlists[0].videos[0].watchedSeconds, 45);
    assert.equal(runtime.state.playlists[0].videos[0].durationSeconds, 120);
    assert.equal(runtime.state.playlists[0].videos[0].progressPercent, 50);
  });

  it("ignora mensagens que não pertencem à extensão e mantém o fallback de bookmark HTTP", async () => {
    const runtime = loadBackground({ state: { settings: { soaaToken: "token" } }, responses: [{ ok: false, status: 503 }] });
    assert.equal(await send(runtime, { type: "unrelated:message" }), undefined);
    assert.equal(await send(runtime, {}), undefined);
    const bookmark = await send(runtime, { type: "soaa:docs:get-bookmark", url: "https://docs.example/ref" });
    assert.deepEqual({ ...bookmark }, { scrollY: 0, scrollPosition: 0 });
  });

  it("faz fallback de importação para URL sem playlist id e encerra tab temporária após falhas", async () => {
    const runtime = loadBackground({
      tabResponses: [null, { ok: false, error: "página ainda carregando" }, null, { ok: false }],
      tabError: new Error("content script ausente")
    });
    const result = await send(runtime, { type: "soaa:import-playlist", url: "https://youtube.com/watch?v=video" });
    assert.match(result.error, /Não consegui ler a playlist pela página/);
    assert.equal(runtime.tabsCreated.at(-1).removed, 99);
    assert.equal(runtime.tabMessages.length, 5);

    const playlistPath = loadBackground({ tabError: new Error("sem script") });
    const noList = await send(playlistPath, { type: "soaa:import-playlist", url: "https://youtube.com/playlist" });
    assert.match(noList.error, /Não consegui ler a playlist pela página/);
    assert.equal(playlistPath.tabMessages.length, 5);
  });

  it("conecta OAuth, trata cancelamento/erro, expiração e desconexão", async () => {
    const missingId = loadBackground();
    const missing = await send(missingId, { type: "soaa:oauth-connect" });
    assert.match(missing.error, /Client ID OAuth/);

    const connected = loadBackground({ state: { settings: { clientId: "client-id" } } });
    const auth = await send(connected, { type: "soaa:oauth-connect" });
    assert.equal(auth.auth.connected, true);
    assert.equal(connected.state["session:auth"].token, "oauth");
    assert.equal((await send(connected, { type: "soaa:oauth-status" })).status.connected, true);
    await send(connected, { type: "soaa:oauth-disconnect" });
    assert.equal((await send(connected, { type: "soaa:oauth-status" })).status.connected, false);

    const cancelled = loadBackground({ state: { settings: { clientId: "client" } }, oauthResultUrl: "" });
    assert.match((await send(cancelled, { type: "soaa:oauth-connect" })).error, /Autorização cancelada/);

    const denied = loadBackground({ state: { settings: { clientId: "client" } }, oauthResultUrl: "https://soaa.invalid/callback#error=access_denied" });
    assert.match((await send(denied, { type: "soaa:oauth-connect" })).error, /Google não autorizou \(access_denied\)/);

    const expired = loadBackground({ state: { "session:auth": { token: "old", expiresAt: Date.now() - 1 } } });
    assert.equal((await send(expired, { type: "soaa:oauth-status" })).status.expired, true);
    const unavailableToken = await send(expired, { type: "soaa:my-playlists" });
    assert.match(unavailableToken.error, /Conecte sua conta Google/);
  });

  it("lista playlists OAuth com campos opcionais e credencial bearer", async () => {
    const runtime = loadBackground({ state: { "session:auth": { token: "oauth-token", expiresAt: Date.now() + 60_000 } }, responses: [
      { data: { items: [
        { id: "PL1", snippet: { title: "Engenharia", channelTitle: "Canal" }, contentDetails: { itemCount: 12 } },
        { id: "PL2", snippet: {}, contentDetails: {} }
      ] } }
    ] });
    const result = await send(runtime, { type: "soaa:my-playlists" });
    assert.equal(result.playlists[0].title, "Engenharia");
    assert.equal(result.playlists[0].videoCount, 12);
    assert.equal(result.playlists[1].title, "Playlist");
    assert.equal(result.playlists[1].channel, null);
    assert.equal(result.playlists[1].videoCount, null);
    assert.equal(runtime.requests[0].headers.Authorization, "Bearer oauth-token");
  });

  it("segue paginação, divide mais de 50 vídeos e tolera durações ISO vazias ou inválidas", async () => {
    const videoItems = Array.from({ length: 51 }, (_, index) => ({
      contentDetails: { videoId: `v${index}` },
      snippet: { title: `Vídeo ${index}`, position: index }
    }));
    const runtime = loadBackground({ state: { settings: { apiKey: "key" } }, responses: [
      { data: { items: [{ snippet: {} }] } },
      { data: { items: videoItems.slice(0, 50), nextPageToken: "p2" } },
      { data: { items: [videoItems[50]] } },
      { data: { items: [
        ...videoItems.slice(0, 50).map((video, index) => ({ id: `v${index}`, contentDetails: { duration: index === 0 ? "invalid" : "PT1M" } }))
      ] } },
      { data: { items: [{ id: "v50", contentDetails: {} }] } }
    ] });
    const result = await send(runtime, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=PL51" });
    assert.equal(result.payload.videos.length, 51);
    assert.equal(result.payload.videos[0].durationSeconds, null);
    assert.equal(result.payload.videos[1].durationSeconds, 60);
    assert.equal(result.payload.videos[50].durationSeconds, null);
    assert.equal(result.payload.playlist.totalMinutes, 49);
    assert.equal(runtime.requests.length, 5);
    assert.match(runtime.requests[2].url, /pageToken=p2/);
    assert.match(runtime.requests[3].url, /id=v0%2Cv1/);
    assert.match(runtime.requests[4].url, /id=v50/);
  });

  it("faz scraping assistido, encerra a aba temporária e cai para UI quando falha", async () => {
    const runtime = loadBackground({ state: { settings: { silo: "Leitura" } }, tabResponses: [{
      ok: true,
      payload: { playlist: { id: "WL-private", title: "Privada", channel: "Canal" }, videos: [
        { id: "v1", title: "Aula", durationSeconds: 120, watched: true },
        { id: "v2", title: "Outra", durationSeconds: null, watched: false }
      ] }
    }] });
    const scraped = await send(runtime, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=WL-private" });
    assert.equal(scraped.payload.engine, "scrape");
    assert.equal(scraped.payload.playlist.silo, "Leitura");
    assert.equal(scraped.payload.playlist.watchedCount, 1);
    assert.equal(runtime.tabsCreated.at(-1).removed, 99);
    assert.equal(runtime.tabMessages[0].message.options.loadAll, true);

    const failed = loadBackground({ tabError: new Error("sem content script") });
    const response = await send(failed, { type: "soaa:import-playlist", url: "https://youtube.com/playlist?list=WL-nope" });
    assert.match(response.error, /Não consegui ler a playlist/);
    assert.equal(failed.tabsCreated.at(-1).removed, 99);
    assert.equal(failed.tabMessages.length, 5);
  });

  it("captura e combina histórico com playlists mantendo valores existentes", async () => {
    const runtime = loadBackground({
      state: { playlists: [{ id: "p", videos: [
        { id: "v1", watched: false, seenInHistory: false },
        { id: "v2", watched: true, seenInHistory: true },
        { id: "v3", watched: false, seenInHistory: false }
      ], totals: { videos: 3, watched: 1, percent: 33 } }] },
      tabResponses: [{ ok: true, videos: [{ id: "v1", title: "Aula" }, { id: "v2", title: "Revisão" }] }]
    });
    const result = await send(runtime, { type: "soaa:scan-history" });
    assert.equal(result.history.count, 2);
    assert.deepEqual(Array.from(runtime.state.history.ids), ["v1", "v2"]);
    assert.equal(runtime.state.playlists[0].videos[0].progressPercent, 100);
    assert.equal(runtime.state.playlists[0].videos[1].watched, true);
    assert.equal(runtime.state.playlists[0].totals.percent, 67);
    assert.equal(runtime.tabsCreated.at(-1).removed, 99);
  });

  it("encerra aba e reporta erro quando todas as tentativas de histórico falham", async () => {
    const runtime = loadBackground({ tabError: new Error("content script indisponível") });
    const result = await send(runtime, { type: "soaa:scan-history" });
    assert.equal(result.ok, false);
    assert.match(result.error, /Não consegui ler o histórico do YouTube/);
    assert.equal(runtime.tabMessages.length, 4);
    assert.equal(runtime.tabsCreated.at(-1).removed, 99);
  });

  it("trata falha ao consultar estado da aba e timeout ao carregar histórico", async () => {
    const failedGet = loadBackground({ tabGetError: new Error("aba removida") });
    const failed = await send(failedGet, { type: "soaa:scan-history" });
    assert.equal(failed.ok, false);
    assert.match(failed.error, /aba removida/);
    assert.equal(failedGet.tabsCreated.at(-1).removed, 99);

    const timedOut = loadBackground({ tabStatus: "loading", clockStep: 60_000 });
    const timeout = await send(timedOut, { type: "soaa:scan-history" });
    assert.equal(timeout.ok, false);
    assert.match(timeout.error, /Tempo esgotado/);
    assert.equal(timedOut.tabsCreated.at(-1).removed, 99);

    const recovers = loadBackground({ tabStatus: ["loading", "complete"], tabResponses: [{ ok: true, videos: [] }] });
    const recovered = await send(recovers, { type: "soaa:scan-history" });
    assert.equal(recovered.ok, true);
    assert.equal(recovers.tabsCreated.at(-1).removed, 99);
  });

  it("cobre guardas e falhas dos eventos de instalação, menu e atalho", async () => {
    const runtime = loadBackground({ state: { settings: { silo: "Personalizado" } }, menuError: new Error("já existe") });
    await runtime.browser.runtime.onInstalled.listeners[0]();
    assert.equal(runtime.state.settings.silo, "Personalizado");
    assert.equal(runtime.menus.length, 1);

    const clickMenu = runtime.menuClick.listeners[0];
    await clickMenu({ menuItemId: "other" }, { id: 2 });
    await clickMenu({ menuItemId: "soaa-capture" }, null);
    await clickMenu({ menuItemId: "soaa-capture" }, {});
    await clickMenu({ menuItemId: "soaa-capture" }, { id: 7 });
    assert.equal(runtime.state.lastCapture.playlist.title, "Curso");
    assert.equal(runtime.badges.some((badge) => badge.text?.text === "OK"), true);

    const noActive = loadBackground({ activeTab: null });
    await noActive.commandEvent.listeners[0]("capture-playlist");
    assert.equal(noActive.tabMessages.length, 0);

    const commandFailure = loadBackground({ tabError: new Error("aba sem script") });
    await commandFailure.commandEvent.listeners[0]("capture-playlist");
    assert.equal(commandFailure.state.lastCapture, undefined);
    await commandFailure.menuClick.listeners[0]({ menuItemId: "soaa-capture" }, { id: 7 });
    assert.equal(commandFailure.state.lastCapture, undefined);
  });

  it("persiste por que parei com aula e foco localmente antes de sincronizar, mesmo offline", async () => {
    const record = {
      stopReason: "Dúvida na derivada", note: "Dúvida na derivada", content: "Dúvida na derivada",
      url: "https://www.youtube.com/watch?v=v1", title: "Cálculo I", videoId: "v1", playlistId: "pl1",
      timestampSeconds: 42, subjectId: 4, roadmapId: 9,
      focus: { mode: "deep_work", status: "running", remainingSeconds: 901 }
    };
    const runtime = loadBackground({
      state: { settings: { soaaToken: "secret" }, stopReasonHistory: [{ reason: "antigo" }] },
      responses: [{ data: { ok: true } }]
    });
    const sent = await send(runtime, { type: "soaa:study:note", payload: record });
    assert.equal(sent.ok, true);
    assert.equal(runtime.requests[0].url, "http://127.0.0.1:3333/api/extension/quick-note");
    const body = JSON.parse(runtime.requests[0].body);
    assert.equal(body.stopReason, "Dúvida na derivada");
    assert.deepEqual(body.focus, record.focus);
    assert.equal(runtime.state.stopReasonHistory.length, 2);
    assert.equal(runtime.state.stopReasonHistory[0].stopReason, "Dúvida na derivada");
    assert.equal(runtime.state.stopReasonHistory[0].videoId, "v1");
    assert.equal(runtime.state.stopReasonHistory[0].subjectId, 4);
    assert.equal(runtime.state.stopReasonHistory[0].timestampSeconds, 42);
    assert.deepEqual({ ...runtime.state.stopReasonHistory[0].focus }, record.focus);
    assert.equal(runtime.state.stopReasonHistory[0].createdAt > 0, true);
    assert.equal(runtime.state.stopReasonHistory[1].reason, "antigo");

    const offline = loadBackground({
      state: { settings: { soaaToken: "secret" } },
      fetchError: new Error("ponte indisponível")
    });
    const queued = await send(offline, { type: "soaa:study:note", payload: { ...record, stopReason: "  Pausa offline  " } });
    assert.equal(queued.ok, false);
    assert.equal(queued.queued, true);
    assert.equal(queued.error, "ponte indisponível");
    assert.equal(offline.state.stopReasonHistory.length, 1);
    assert.equal(offline.state.stopReasonHistory[0].stopReason, "Pausa offline");
    assert.deepEqual({ ...offline.state.stopReasonHistory[0].focus }, record.focus);
    assert.equal(offline.state.studyRetryQueue.length, 1);
    assert.equal(offline.state.studyRetryQueue[0].payload.stopReason, "  Pausa offline  ");

    const brokenHistory = loadBackground({
      state: { settings: { soaaToken: "secret" }, stopReasonHistory: "corrompida" },
      responses: [{ data: { ok: true } }]
    });
    const recovered = await send(brokenHistory, { type: "soaa:study:note", payload: { ...record, stopReason: "Nova pausa" } });
    assert.equal(recovered.ok, true);
    assert.equal(brokenHistory.state.stopReasonHistory.length, 1);
    assert.equal(brokenHistory.state.stopReasonHistory[0].stopReason, "Nova pausa");

    const blank = loadBackground({ state: { settings: { soaaToken: "secret" } }, responses: [{ data: { ok: true } }] });
    const blankSent = await send(blank, { type: "soaa:study:note", payload: { stopReason: "   ", note: "só nota" } });
    assert.equal(blankSent.ok, true);
    assert.equal(blank.state.stopReasonHistory, undefined);

    const capped = loadBackground({
      state: {
        settings: { soaaToken: "secret" },
        stopReasonHistory: Array.from({ length: 100 }, (_, index) => ({ stopReason: `antiga-${index}` }))
      },
      responses: [{ data: { ok: true } }]
    });
    const cappedSent = await send(capped, { type: "soaa:study:note", payload: { ...record, stopReason: "Mais recente" } });
    assert.equal(cappedSent.ok, true);
    assert.equal(capped.state.stopReasonHistory.length, 100);
    assert.equal(capped.state.stopReasonHistory[0].stopReason, "Mais recente");
    assert.equal(capped.state.stopReasonHistory[99].stopReason, "antiga-98");

    const demo = loadBackground({ state: { extensionDemoEnabled: true } });
    const demoNote = await send(demo, { type: "soaa:study:note", payload: { ...record, stopReason: "Motivo demo" } });
    assert.deepEqual({ ...demoNote }, { ok: true, demo: true });
    assert.equal(demo.state.stopReasonHistory, undefined);
    assert.equal(demo.state.studyRetryQueue, undefined);
    assert.equal(demo.requests.length, 0);
  });
});

it("mantém apenas a posição mais recente do PDF ou artigo sem apagar notas", async () => {
  for (const type of ["soaa:study:pdf-register","soaa:study:doc-progress"]) {
    const app = loadBackground({responses:[{ok:true},{ok:true}]});
    const position = (page) => send(app,{type,payload:{url:"file:///livro.pdf",sourceUrl:"file:///livro.pdf",currentPage:page,scrollPosition:page}});
    await position(33);
    await send(app,{type:"soaa:study:pdf-note",payload:{sourceUrl:"file:///livro.pdf",content:"nota"}});
    await position(34);
    assert.equal(app.state.studyRetryQueue.length,2);
    app.state.settings={soaaToken:"test"};
    await position(35);
    assert.equal(app.requests.length,2);
    assert.equal(app.state.studyRetryQueue.length,0);
  }
});

it("consulta o SOAA pela URL da ocorrência sem misturar o ponto avulso", async () => {
  const runtime = loadBackground({
    state: {settings: {soaaToken:"secret"}},
    responses: [{data:{}},{data:[]},{data:[]},{data:{}},{data:{timestampCurrentSeconds:750}},{data:{}}]
  });
  const video = {videoId:"abc",playlistId:"PL",index:64,url:"https://www.youtube.com/watch?v=abc"};
  const panel=await send(runtime,{type:"soaa:study:panel-state",video});
  const params=new URL(runtime.requests[4].url).searchParams;
  assert.equal(params.get("context"),"playlist");
  assert.equal(params.get("url"),video.url+"&list=PL&index=64");
  assert.equal(panel.resumeSeconds,750);
});

it("registra erros de consulta no histórico local e agrupa repetições", async () => {
  const runtime = loadBackground({ state: { settings: { soaaToken: "" } } });
  if (chromiumBuild) {
    const invalidUrl = await send(runtime, { type: "soaa:study:request", url: "url-invalida" });
    assert.match(invalidUrl.error, /Invalid URL/i);
  } else {
    await assert.rejects(send(runtime, { type: "soaa:study:request", url: "url-invalida" }), /Invalid URL/i);
  }
  assert.equal(runtime.state.soaaCommLog.length, 1);
  const invalidEntry = runtime.state.soaaCommLog[0];
  assert.equal(invalidEntry.operation, "Consulta SOAA");
  assert.equal(invalidEntry.endpoint, "url-invalida");
  assert.match(invalidEntry.message, /Invalid URL/i);
  assert.equal(invalidEntry.status, null);
  assert.equal(invalidEntry.count, 1);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (chromiumBuild) {
      const result = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status?secret=1" });
      assert.match(result.error, /Conecte a extensão ao SOAA/);
    } else {
      await assert.rejects(send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status?secret=1" }), /Conecte a extensão ao SOAA/);
    }
  }
  assert.equal(runtime.state.soaaCommLog.length, 2);
  assert.equal(runtime.state.soaaCommLog[0].operation, "Consulta status");
  assert.equal(runtime.state.soaaCommLog[0].endpoint, "http://127.0.0.1:3333/api/extension/status");
  assert.equal(runtime.state.soaaCommLog[0].count, 2);
  assert.doesNotMatch(JSON.stringify(runtime.state.soaaCommLog), /secret=1/);
  assert.equal(runtime.state.soaaCommLog[1].count, 1);
});

it("registra falha HTTP com detalhe, sucesso e respeita o limite do histórico", async () => {
  const runtime = loadBackground({
    state: { settings: { soaaToken: "secret" } },
    responses: [
      { ok: false, status: 401, data: { error: "Token de conexão ausente ou inválido" } },
      { ok: false, status: 503, data: {} },
      { ok: true, status: 200, data: { ok: true } }
    ]
  });
  const unauthorized = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
  assert.equal(unauthorized.ok, false);
  assert.equal(unauthorized.status, 401);
  assert.equal(runtime.state.soaaCommLog[0].status, 401);
  assert.equal(runtime.state.soaaCommLog[0].message, "SOAA HTTP 401: Token de conexão ausente ou inválido");
  const unavailable = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/subjects" });
  assert.equal(unavailable.ok, false);
  assert.equal(runtime.state.soaaCommLog[0].message, "SOAA HTTP 503");
  const ok = await send(runtime, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
  assert.equal(ok.ok, true);
  assert.ok(runtime.state.soaaCommStatus.lastOkAt > 0);

  const limit = loadBackground({
    state: { settings: { soaaToken: "secret" } },
    responses: Array.from({ length: 21 }, (_, index) => ({ ok: false, status: 500, data: { error: `falha-${index}` } }))
  });
  for (let index = 0; index < 21; index += 1) {
    await send(limit, { type: "soaa:study:request", url: `http://127.0.0.1:3333/api/extension/recurso-${index}` });
  }
  assert.equal(limit.state.soaaCommLog.length, 20);
  assert.equal(limit.state.soaaCommLog[0].operation, "Consulta recurso-20");
  assert.equal(limit.state.soaaCommLog[19].operation, "Consulta recurso-1");
});

it("tolera histórico corrompido, contagem legada e falha de escrita do diagnóstico", async () => {
  const corrupted = loadBackground({
    state: { settings: { soaaToken: "secret" }, soaaCommLog: "corrompido" },
    fetchError: "rede fora"
  });
  const queued = await send(corrupted, { type: "soaa:study:note", payload: { text: "nota" } });
  assert.equal(queued.queued, true);
  assert.equal(queued.error, "rede fora");
  assert.equal(corrupted.state.soaaCommLog.length, 1);
  assert.equal(corrupted.state.soaaCommLog[0].operation, "Envio quick-note");
  assert.equal(corrupted.state.soaaCommLog[0].message, "rede fora");
  assert.equal(corrupted.state.studyRetryQueue.length, 1);

  const legacy = loadBackground({
    state: {
      settings: { soaaToken: "secret" },
      soaaCommLog: [{ at: 1, operation: "Consulta status", endpoint: "http://127.0.0.1:3333/api/extension/status", status: 503, message: "SOAA HTTP 503" }]
    },
    responses: [{ ok: false, status: 503, data: {} }]
  });
  await send(legacy, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
  assert.equal(legacy.state.soaaCommLog.length, 1);
  assert.equal(legacy.state.soaaCommLog[0].count, 2);

  const logWriteFailure = loadBackground({
    state: { settings: { soaaToken: "secret" } },
    responses: [{ ok: false, status: 401, data: {} }],
    storageSetErrorFor: "soaaCommLog"
  });
  const failed = await send(logWriteFailure, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 401);

  const successWriteFailure = loadBackground({
    state: { settings: { soaaToken: "secret" } },
    responses: [{ ok: true, status: 200, data: {} }],
    storageSetErrorFor: "soaaCommStatus"
  });
  const stillOk = await send(successWriteFailure, { type: "soaa:study:request", url: "http://127.0.0.1:3333/api/extension/status" });
  assert.equal(stillOk.ok, true);
});

it("registra falhas de envio, reenvio da fila e retomada de documento", async () => {
  const offline = loadBackground({
    state: { settings: { soaaToken: "secret" } },
    fetchError: new Error("ponte fora")
  });
  const sent = await send(offline, { type: "soaa:study:note", payload: { text: "nota" } });
  assert.equal(sent.queued, true);
  assert.equal(offline.state.soaaCommLog[0].operation, "Envio quick-note");
  assert.equal(offline.state.soaaCommLog[0].message, "ponte fora");

  const flushFail = loadBackground({
    state: {
      settings: { soaaToken: "secret" },
      studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/pdf/progress", payload: { page: 2 } }]
    },
    responses: [{ ok: false, status: 503 }]
  });
  await flushFail.alarmEvent.listeners[0]({ name: "soaa-study-retry" });
  assert.equal(flushFail.state.soaaCommLog[0].operation, "Reenvio pdf/progress");
  assert.equal(flushFail.state.soaaCommLog[0].status, 503);
  assert.equal(flushFail.state.soaaCommLog[0].message, "SOAA HTTP 503");
  assert.equal(flushFail.state.studyRetryQueue.length, 1);

  const flushOk = loadBackground({
    state: {
      settings: { soaaToken: "secret" },
      studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "nota" } }]
    },
    responses: [{ ok: true }]
  });
  await flushOk.alarmEvent.listeners[0]({ name: "soaa-study-retry" });
  assert.deepEqual(Array.from(flushOk.state.studyRetryQueue), []);
  assert.ok(flushOk.state.soaaCommStatus.lastOkAt > 0);

  const bookmark = loadBackground({ state: {} });
  const fallback = await send(bookmark, { type: "soaa:docs:get-bookmark", url: "https://docs.example/a" });
  assert.deepEqual({ ...fallback }, { scrollY: 0, scrollPosition: 0 });
  assert.equal(bookmark.state.soaaCommLog[0].operation, "Retomada de documento");
  assert.equal(bookmark.state.soaaCommLog[0].message, "SOAA desconectado");

  const bookmarkOk = loadBackground({
    state: { settings: { soaaToken: "doc-token" } },
    responses: [{ ok: true, status: 200, data: { scrollPosition: 42 } }]
  });
  const saved = await send(bookmarkOk, { type: "soaa:docs:get-bookmark", url: "https://docs.example/a" });
  assert.equal(saved.scrollY, 42);
  assert.ok(bookmarkOk.state.soaaCommStatus.lastOkAt > 0);
});

it("reconecta automaticamente no início do Firefox, registra contato e drena a fila", async () => {
  const runtime = loadBackground({
    state: {
      settings: { soaaToken: "pareado" },
      studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "pendente" } }]
    },
    responses: [{ ok: true, status: 200, data: { connected: true } }, { ok: true, status: 200, data: {} }]
  });

  await runtime.browser.runtime.onStartup.listeners[0]();

  assert.equal(runtime.alarms.some((alarm) => alarm.name === "soaa-connection-heartbeat" && alarm.periodInMinutes === 1), true);
  assert.equal(runtime.requests[0].url, "http://127.0.0.1:3333/api/extension/status");
  assert.equal(runtime.requests[0].headers.Authorization, "Bearer pareado");
  assert.deepEqual(Array.from(runtime.state.studyRetryQueue), []);
  assert.ok(runtime.state.soaaCommStatus.lastOkAt > 0);
});

it("não tenta heartbeat em demo/sem pareamento e conserva fila após token inválido", async () => {
  const demo = loadBackground({ state: { extensionDemoEnabled: true, settings: { soaaToken: "pareado" } } });
  await demo.browser.runtime.onStartup.listeners[0]();
  assert.equal(demo.requests.length, 0);
  assert.equal(demo.alarms.some((alarm) => alarm.name === "soaa-connection-heartbeat"), true);

  const missing = loadBackground({ state: {} });
  await missing.browser.runtime.onStartup.listeners[0]();
  assert.equal(missing.requests.length, 0);

  const unauthorized = loadBackground({
    state: { settings: { soaaToken: "vencido" }, studyRetryQueue: [{ endpoint: "http://127.0.0.1:3333/api/extension/quick-note", payload: { text: "não perder" } }] },
    responses: [{ ok: false, status: 401, data: { error: "Token inválido" } }]
  });
  await unauthorized.browser.runtime.onStartup.listeners[0]();
  assert.equal(unauthorized.state.studyRetryQueue.length, 1);
  assert.equal(unauthorized.state.soaaCommLog[0].status, 401);
});

it("heartbeat periódico tenta de novo após falha e tolera fila local malformada", async () => {
  const offline = loadBackground({ state: { settings: { soaaToken: "pareado" } }, fetchError: new Error("SOAA fechado") });
  await offline.alarmEvent.listeners[0]({ name: "soaa-connection-heartbeat" });
  assert.match(offline.state.soaaCommLog[0].message, /SOAA fechado/);

  const corruptQueue = loadBackground({
    state: { settings: { soaaToken: "pareado" }, studyRetryQueue: "inválida" },
    responses: [{ ok: true, status: 200, data: {} }]
  });
  await corruptQueue.alarmEvent.listeners[0]({ name: "soaa-connection-heartbeat" });
  assert.ok(corruptQueue.state.soaaCommStatus.lastOkAt > 0);
  assert.equal(corruptQueue.state.studyRetryQueue, "inválida");

  const startupOffline = loadBackground({ state: { settings: { soaaToken: "pareado" } }, fetchError: new Error("SOAA fechado") });
  await assert.doesNotReject(startupOffline.browser.runtime.onStartup.listeners[0]());
  assert.equal(startupOffline.alarms.some((alarm) => alarm.name === "soaa-connection-heartbeat"), true);
});

it("reconecta após GET 403 com leitura autenticada e retransmite a fila só uma vez", async()=>{
  const state={settings:{soaaToken:"saved"},studyRetryQueue:[{endpoint:"http://127.0.0.1:3333/api/extension/quick-note",payload:{text:"x"}}]};
  const r=loadBackground({state,responses:[{ok:false,status:403},{ok:true,status:200,data:{ok:true}},{ok:true,status:200}]});
  const msg={type:"soaa:study:reconnect"};
  const [a,b]=await Promise.all([send(r,msg),send(r,msg)]);
  assert.equal(a.ok,true);
  assert.equal(b.ok,true);
  assert.equal(r.requests.length,3);
  assert.equal(r.requests[1].method,"POST");
  assert.equal(r.requests[1].headers["X-SOAA-Read"],"1");
  assert.equal(r.requests[1].headers.Authorization,"Bearer saved");
  assert.equal(r.state.studyRetryQueue.length,0);
});
it("reconecta sem expor token e diferencia modo demo, falta de código, recusa e offline",async()=>{
  for(const [extra,reason] of [[{extensionDemoEnabled:true},"demo"],[{},"unpaired"]]){
    const r=loadBackground({state:extra});
    assert.equal((await send(r,{type:"soaa:study:reconnect"})).reason,reason);
    assert.equal(r.requests.length,0);
  }
  for(const [response,reason] of [[{ok:false,status:401},"invalid"],[new Error("offline"),"offline"],[{ok:false,status:503},"offline"]]){
    const r=loadBackground({state:{settings:{soaaToken:"private"},studyRetryQueue:[{}]},responses:[response]});
    const answer=await send(r,{type:"soaa:study:reconnect"});
    assert.equal(answer.reason,reason);
    assert.equal(r.state.studyRetryQueue.length,1);
    assert.doesNotMatch(JSON.stringify(answer),/private/);
  }
});
it("nunca repete uma gravação recusada nem converte uma rota desconhecida em POST", async()=>{
  for(const [path,method] of [["quick-note","POST"],["anything","GET"]]){
    const r=loadBackground({state:{settings:{soaaToken:"saved"}},responses:[{ok:false,status:403}]});
    const reply=await send(r,{type:"soaa:study:request",url:"http://127.0.0.1:3333/api/extension/"+path,options:{method}});
    assert.equal(reply.status,403);
    assert.equal(r.requests.length,1);
  }
});

it("conecta ao salvar o pareamento e ao sair do demo, sem reagir aos próprios logs",async()=>{
  const r=loadBackground({state:{settings:{soaaToken:"saved"}}});
  const changed=r.browser.storage.onChanged.listeners[0];
  await changed({settings:{newValue:{soaaToken:"saved"}}},"local");
  await changed({extensionDemoEnabled:{oldValue:true,newValue:false}},"local");
  await changed({settings:{oldValue:{soaaToken:"saved"},newValue:{soaaToken:"saved"}}},"local");
  await changed({settings:{oldValue:{soaaToken:"saved"},newValue:{}}},"local");
  await changed({soaaCommStatus:{newValue:{}}},"local");
  await changed({settings:{newValue:{soaaToken:"saved"}}},"sync");
  assert.equal(r.requests.length,2);
});
it("não retransmite a fila real durante a demonstração",async()=>{
  const r=loadBackground({state:{settings:{soaaToken:"saved"},extensionDemoEnabled:true,studyRetryQueue:[{endpoint:"http://127.0.0.1:3333/api/extension/quick-note",payload:{}}]}});
  await r.alarmEvent.listeners[0]({name:"soaa-study-retry"});
  assert.equal(r.requests.length,0);
  assert.equal(r.state.studyRetryQueue.length,1);
});
it("explica ponte antiga e preserva a consulta original na nova ponte",async()=>{
  const state={settings:{soaaToken:"saved"}};
  const denied={ok:false,status:403,data:{error:"Origem não autorizada"}};
  const old=loadBackground({state,responses:[denied,{ok:false,status:404}]});
  assert.equal((await send(old,{type:"soaa:study:reconnect"})).reason,"update");
  const r=loadBackground({state,responses:[denied,{data:{subjectId:9}}]});
  const url="http://127.0.0.1:3333/api/extension/association?videoId=abc&playlistId=pl";
  const result=await send(r,{type:"soaa:study:request",url});
  assert.equal(r.requests[1].url,url);
  assert.equal(result.data.subjectId,9);
});
