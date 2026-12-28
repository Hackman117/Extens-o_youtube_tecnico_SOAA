"use strict";

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content-youtube.js");
let harness;

function loadScript(options = {}) {
  const { href = "https://www.youtube.com/watch?v=video-1&list=playlist-1", video = makeVideo(), messageError = false, syncMessageError = null, runtimeRemovalError = null, elements = {}, timerIdStart = 1 } = options;
  const hasMessageResult = Object.prototype.hasOwnProperty.call(options, "messageResult");
  let clock = 0;
  let listener;
  const messages = [];
  const intervals = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  const pendingFrames = new Map();
  let nextId = timerIdStart;
  let selectedVideo = video;
  let observed = null;
  let observeOptions = null;
  let disconnectCount = 0;
  let mutationCallback = null;
  const body = {};
  const observer = {
    observe(target, options) { observed = target; observeOptions = options; },
    disconnect() { disconnectCount += 1; observed = null; }
  };
  const document = {
    title: "Cálculo I - YouTube",
    body,
    querySelector: (selector) => Object.prototype.hasOwnProperty.call(elements, selector) ? elements[selector] : selectedVideo,
    addEventListener: (type, callback) => documentListeners.set(type, callback),
    removeEventListener: (type) => documentListeners.delete(type)
  };
  const window = {
    setInterval(callback, delay) { const id = nextId++; intervals.set(id, { callback, delay }); return id; },
    clearInterval(id) { intervals.delete(id); },
    addEventListener: (type, callback) => windowListeners.set(type, callback),
    removeEventListener: (type) => windowListeners.delete(type)
  };
  class FakeDate extends Date { static now() { return clock; } }
  class FakeMutationObserver {
    constructor(callback) { mutationCallback = callback; }
    observe(target, options) { observer.observe(target, options); }
    disconnect() { observer.disconnect(); }
  }
  const browser = {
    runtime: {
      id: "soaa-test",
      onMessage: { addListener(callback) { if (options.registrationError) throw options.registrationError; listener = callback; }, removeListener(callback) { if (runtimeRemovalError) throw runtimeRemovalError; if (listener === callback) listener = null; } },
      sendMessage(message) {
        messages.push(message);
        if (syncMessageError) throw syncMessageError;
        if (hasMessageResult) return options.messageResult;
        return messageError ? Promise.reject(messageError === true ? new Error("SOAA offline") : messageError) : Promise.resolve({ ok: true });
      }
    }
  };
  const sandbox = {
    browser,
    document,
    window,
    location: { href, get pathname() { return new URL(this.href).pathname; } },
    URL,
    Date: FakeDate,
    Number,
    Math,
    encodeURIComponent,
    MutationObserver: FakeMutationObserver,
    requestAnimationFrame(callback) {
      const id = nextId++;
      pendingFrames.set(id, () => { pendingFrames.delete(id); callback(); });
      return id;
    },
    cancelAnimationFrame(id) { pendingFrames.delete(id); },
    clearInterval(id) { intervals.delete(id); }
  };
  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });
  harness = {
    body, browser, document, disconnectCount: () => disconnectCount,
    documentListeners, intervals,
    listener: (message, sender) => {
      let responded = false;
      let response;
      const returned = listener?.(message, sender, (value) => { responded = true; response = value; });
      if (returned && typeof returned.then === "function") {
        throw new Error("content-youtube.js não deve depender de Promise retornada no onMessage");
      }
      if (responded) return Promise.resolve(response);
      return returned;
    },
    getListener: () => listener,
    messages, mutate: () => mutationCallback?.(), observeOptions: () => observeOptions, observed: () => observed,
    pendingFrames, setClock: (value) => { clock = value; }, setHref: (value) => { sandbox.location.href = value; },
    setVideo: (value) => { selectedVideo = value; }, windowListeners
  };
  return harness;
}

function makeVideo({ currentTime = 12.9, duration = 100, paused = false } = {}) {
  const listeners = new Map();
  return {
    currentTime, duration, paused,
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); },
    fire(type) {
      this.paused = type === "pause";
      listeners.get(type)?.();
    },
    hasListener(type) { return listeners.has(type); }
  };
}

beforeEach(() => { harness = undefined; });
afterEach(() => { harness = undefined; });

describe("content script YouTube da extensão Firefox", () => {
  it("lê metadados e limita a retomada à duração do vídeo", async () => {
    const video = makeVideo({ currentTime: 12.9, duration: 100 });
    const runtime = loadScript({ video });

    assert.equal(video.hasListener("play"), true);
    assert.equal(video.hasListener("pause"), true);
    assert.equal(runtime.observed(), runtime.body);
    assert.deepEqual({ ...runtime.observeOptions() }, { childList: true, subtree: true });
    assert.equal(runtime.intervals.size, 1);

    const metadata = await runtime.listener({ type: "soaa:study:metadata" });
    assert.deepEqual({ ...metadata }, {
      url: "https://www.youtube.com/watch?v=video-1",
      videoId: "video-1",
      playlistId: "playlist-1",
      title: "Cálculo I",
      currentTime: 12,
      duration: 100
    });

    assert.deepEqual({ ...(await runtime.listener({ type: "soaa:study:seek", seconds: 140 })) }, { ok: true });
    assert.equal(video.currentTime, 100);
    await runtime.listener({ type: "soaa:study:seek", seconds: Number.NaN });
    assert.equal(video.currentTime, 100);
    await runtime.listener({ type: "soaa:study:seek", seconds: -5 });
    assert.equal(video.currentTime, 0);
    assert.equal(runtime.listener({ type: "unknown" }), undefined);
    assert.equal(runtime.listener(null), undefined);

    const zeroVideo = makeVideo({ currentTime: 0, duration: 0 });
    const zeroDuration = loadScript({ video: zeroVideo });
    await zeroDuration.listener({ type: "soaa:study:seek", seconds: 15 });
    assert.equal(zeroVideo.currentTime, 15);
    zeroVideo.currentTime = 0;
    const zeroMetadata = await zeroDuration.listener({ type: "soaa:study:metadata" });
    assert.equal(zeroMetadata.currentTime, 0);
    assert.equal(zeroMetadata.duration, 0);
  });

  it("envia checkpoints ao pausar e respeita o intervalo de amostragem", () => {
    const video = makeVideo();
    const runtime = loadScript({ video });
    const tick = [...runtime.intervals.values()][0].callback;

    video.fire("pause");
    assert.equal(runtime.messages.length, 1);
    assert.equal(runtime.messages[0].type, "soaa:study:progress");
    assert.equal(runtime.messages[0].payload.timestampCurrentSeconds, 12);
    assert.equal(runtime.messages[0].payload.completed, false);

    tick();
    assert.equal(runtime.messages.length, 1);
    video.fire("play");
    runtime.setClock(10_000);
    tick();
    assert.equal(runtime.messages.length, 2);
    tick();
    assert.equal(runtime.messages.length, 2);
    runtime.setClock(20_000);
    tick();
    assert.equal(runtime.messages.length, 3);

    runtime.listener({ type: "soaa:study:checkpoint" });
    assert.equal(runtime.messages.length, 4);
    video.currentTime = 95;
    video.fire("pause");
    assert.equal(runtime.messages.length, 5);
    assert.equal(runtime.messages[4].payload.completed, true);
  });

  it("encerra o rastreamento sem erro visível quando a extensão foi recarregada", () => {
    const runtime = loadScript({ syncMessageError: new Error("Extension context invalidated.") });
    const tick = [...runtime.intervals.values()][0].callback;
    const syncPage = runtime.documentListeners.get("yt-navigate-finish");
    const onPageHide = runtime.windowListeners.get("pagehide");
    const onRuntimeMessage = runtime.getListener();
    runtime.setClock(10_000);
    runtime.mutate();
    assert.equal(runtime.pendingFrames.size, 1);

    assert.doesNotThrow(() => tick());
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.pendingFrames.size, 0);
    runtime.mutate();
    assert.equal(runtime.pendingFrames.size, 0);
    assert.equal(runtime.documentListeners.has("yt-navigate-finish"), false);
    assert.equal(runtime.windowListeners.has("pagehide"), false);
    assert.equal(runtime.disconnectCount(), 2);
    assert.doesNotThrow(() => tick());
    assert.doesNotThrow(() => syncPage());
    assert.doesNotThrow(() => onPageHide());
    assert.equal(onRuntimeMessage({ type: "soaa:study:metadata" }), undefined);
    assert.equal(runtime.listener({ type: "soaa:study:metadata" }), undefined);
  });

  it("encerra o rastreamento quando a invalidação chega como rejeição assíncrona", async () => {
    const video = makeVideo();
    const runtime = loadScript({ video, messageError: new Error("Extension context invalidated.") });

    assert.doesNotThrow(() => video.fire("pause"));
    assert.doesNotThrow(() => video.fire("pause"));
    await Promise.resolve();
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.documentListeners.has("yt-navigate-finish"), false);
    assert.equal(runtime.windowListeners.has("pagehide"), false);
  });

  it("reconhece invalidação assíncrona quando a bridge rejeita com texto", async () => {
    const runtime = loadScript({ messageError: "Extension context invalidated." });
    runtime.setClock(10_000);
    [...runtime.intervals.values()][0].callback();
    await Promise.resolve();
    assert.equal(runtime.intervals.size, 0);
  });

  it("tolera uma ponte síncrona sem Promise retornada", () => {
    const runtime = loadScript({ messageResult: {} });
    runtime.setClock(10_000);
    assert.doesNotThrow(() => [...runtime.intervals.values()][0].callback());
    assert.equal(runtime.intervals.size, 1);
    assert.equal(runtime.messages.length, 1);
  });

  it("limpa um timer cujo identificador válido é zero após a invalidação", () => {
    const runtime = loadScript({ timerIdStart: 0, syncMessageError: new Error("Extension context invalidated.") });
    runtime.setClock(10_000);
    const tick = [...runtime.intervals.values()][0].callback;
    assert.doesNotThrow(() => tick());
    assert.equal(runtime.intervals.size, 0);
  });

  it("conclui a limpeza mesmo se o navegador rejeitar a remoção do listener", () => {
    const runtime = loadScript({
      syncMessageError: new Error("Extension context invalidated."),
      runtimeRemovalError: new Error("Invalidated event page")
    });
    runtime.setClock(10_000);
    assert.doesNotThrow(() => [...runtime.intervals.values()][0].callback());
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.windowListeners.has("pagehide"), false);
    assert.equal(runtime.documentListeners.has("yt-navigate-finish"), false);
  });

  it("ignora páginas sem vídeo, vídeos sem ID e navegação para fora do player", () => {
    const runtime = loadScript({ href: "https://www.youtube.com/results?search_query=calculo", video: null });
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.listener({ type: "soaa:study:checkpoint" }), undefined);
    assert.equal(runtime.listener({ type: "soaa:study:metadata" }), undefined);

    runtime.setHref("https://www.youtube.com/watch?v=");
    runtime.documentListeners.get("yt-navigate-finish")();
    assert.equal(runtime.intervals.size, 1);
    [...runtime.intervals.values()][0].callback();
    runtime.listener({ type: "soaa:study:checkpoint" });
    assert.equal(runtime.messages.length, 0);
    runtime.windowListeners.get("pagehide")();
    assert.equal(runtime.messages.length, 0);

    runtime.setHref("https://www.youtube.com/results?search_query=calculo");
    runtime.documentListeners.get("yt-navigate-finish")();
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.observed(), null);
    assert.equal(runtime.disconnectCount() > 0, true);
  });

  it("reatacha o player após mutação, desconecta o vídeo antigo e registra pagehide", () => {
    const first = makeVideo({ currentTime: 33, duration: 200 });
    const runtime = loadScript({ video: first });
    const second = makeVideo({ currentTime: 49, duration: 200 });
    runtime.setVideo(second);
    runtime.mutate();
    runtime.mutate();
    assert.equal(runtime.pendingFrames.size, 1);
    const observer = [...runtime.pendingFrames.values()][0];
    observer();
    assert.equal(first.hasListener("pause"), false);
    assert.equal(second.hasListener("pause"), true);

    runtime.windowListeners.get("pagehide")();
    assert.equal(runtime.messages.length, 1);
    assert.equal(runtime.messages[0].payload.timestampCurrentSeconds, 49);
    assert.equal(runtime.intervals.size, 1);
  });

  it("aceita rota live para leitura, mas não inventa ID de vídeo", async () => {
    const video = makeVideo({ currentTime: 8, duration: Number.NaN });
    const runtime = loadScript({ href: "https://www.youtube.com/live/stream-1", video });
    const metadata = await runtime.listener({ type: "soaa:study:metadata" });
    assert.equal(metadata.videoId, null);
    assert.equal(metadata.duration, 0);
    assert.equal(metadata.url, "https://www.youtube.com/watch?v=");
    runtime.listener({ type: "soaa:study:checkpoint" });
    assert.equal(runtime.messages.length, 0);
  });

  it("lê o contador da playlist sem concatenar a cópia oculta e envia index e total", async () => {
    const panel = {
      querySelectorAll: () => [
        { textContent: "Mecatrônica & Robótica22 / 62922 / 629" },
        { textContent: "22 / 629" }
      ]
    };
    const runtime = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1",
      video: makeVideo({ currentTime: 12, duration: 100, paused: true }),
      elements: {
        "ytd-playlist-panel-renderer": panel,
        "ytd-playlist-panel-renderer #title": { textContent: " Mecatrônica & Robótica " }
      }
    });
    const metadata = await runtime.listener({ type: "soaa:study:metadata" });
    assert.equal(metadata.index, 22);
    assert.equal(metadata.total, 629);
    assert.equal(metadata.playlistTitle, "Mecatrônica & Robótica");
    runtime.listener({ type: "soaa:study:checkpoint" });
    const progress = runtime.messages.find((message) => message.type === "soaa:study:progress");
    assert.equal(progress.payload.index, 22);
    assert.equal(progress.payload.total, 629);
    assert.equal(progress.payload.playlistTitle, "Mecatrônica & Robótica");

    const byUrl = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1&index=7",
      video: makeVideo({ currentTime: 12, duration: 100, paused: true })
    });
    const indexed = await byUrl.listener({ type: "soaa:study:metadata" });
    assert.equal(indexed.index, 7);
    assert.equal(indexed.total, null);

    const noPanel = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1",
      elements: { "ytd-playlist-panel-renderer": null }
    });
    assert.equal((await noPanel.listener({ type: "soaa:study:metadata" })).total, undefined);

    const noMatch = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1",
      elements: { "ytd-playlist-panel-renderer": { querySelectorAll: () => [{ textContent: "sem contador" }] } }
    });
    assert.equal((await noMatch.listener({ type: "soaa:study:metadata" })).total, undefined);

    const brokenPanel = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1",
      elements: { "ytd-playlist-panel-renderer": { textContent: "22 / 629" } }
    });
    assert.equal((await brokenPanel.listener({ type: "soaa:study:metadata" })).total, undefined);

    const zero = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1&index=0",
      elements: { "ytd-playlist-panel-renderer": { querySelectorAll: () => [{ textContent: "0 / 10" }] } }
    });
    const zeroMeta = await zero.listener({ type: "soaa:study:metadata" });
    assert.equal(zeroMeta.index, null);
    assert.equal(zeroMeta.total, 10);
  });

  it("ignora anúncios e checkpoint sem mídia no envio e no pagehide", () => {
    const ad = { classList: { contains: (name) => name === "ad-showing" } };
    const withAd = loadScript({ video: makeVideo({ currentTime: 12, duration: 100 }), elements: { "#movie_player": ad } });
    withAd.listener({ type: "soaa:study:checkpoint" });
    withAd.windowListeners.get("pagehide")();
    assert.equal(withAd.messages.length, 0);

    const empty = loadScript({
      video: makeVideo({ currentTime: 0, duration: 0 }),
      elements: { "#movie_player": { classList: { contains: () => false } } }
    });
    empty.listener({ type: "soaa:study:checkpoint" });
    empty.windowListeners.get("pagehide")();
    assert.equal(empty.messages.length, 0);

    const indexed = loadScript({
      href: "https://www.youtube.com/watch?v=video-1&list=playlist-1&index=5",
      video: makeVideo({ currentTime: 12, duration: 100 })
    });
    indexed.windowListeners.get("pagehide")();
    assert.equal(indexed.messages.length, 1);
    assert.equal(indexed.messages[0].payload.index, 5);
    assert.equal(indexed.messages[0].payload.total, null);
  });

  it("não envia durante a navegação SPA, cancela frame pendente e absorve falha da bridge", async () => {
    const video = makeVideo();
    const runtime = loadScript({ video, messageError: true });
    runtime.documentListeners.get("yt-navigate-finish")();
    video.fire("pause");
    await Promise.resolve();
    assert.equal(runtime.messages.length, 1);

    runtime.windowListeners.get("pagehide")();
    await Promise.resolve();
    assert.equal(runtime.messages.length, 2);
    runtime.mutate();
    runtime.setHref("https://www.youtube.com/results?search_query=calculo");
    [...runtime.pendingFrames.values()][0]();
    assert.equal(runtime.listener({ type: "soaa:study:checkpoint" }), undefined);
    assert.equal(runtime.listener({ type: "soaa:study:metadata" }), undefined);
    video.fire("pause");
    runtime.windowListeners.get("pagehide")();
    runtime.mutate();
    runtime.documentListeners.get("yt-navigate-finish")();
    assert.equal(runtime.pendingFrames.size, 0);
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.messages.length, 2);
    assert.equal(video.hasListener("pause"), false);
  });
});

it("interrompe a aula 32 antes de enviar ao runtime já descarregado", () => {
  const runtime = loadScript({ href: "https://www.youtube.com/watch?v=OGtElTMJidE&list=PLEzCz96wfn4g&index=32" });
  runtime.browser.runtime.id = undefined;
  runtime.setClock(10000);
  [...runtime.intervals.values()][0].callback();
  assert.equal(runtime.messages.length, 0);
  assert.equal(runtime.intervals.size, 0);
  assert.equal(runtime.getListener(), null);
});
it("não instala temporizadores se o contexto for perdido durante o registro", () => {
  const runtime = loadScript({ registrationError: new Error("Extension context invalidated.") });
  assert.equal(runtime.intervals.size, 0);
  assert.equal(runtime.documentListeners.size, 0);
  assert.throws(() => loadScript({ registrationError: new Error("outro erro") }), /outro erro/);
});
