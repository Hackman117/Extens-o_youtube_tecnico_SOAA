"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;
function makePlaylist(id, title, videos) {
  const watched = videos.filter((video) => video.watched).length;
  return { id, title, channel: "Canal Técnico", silo: "Engenharia", videos, totals: { videos: videos.length, watched, minutes: 15, percent: videos.length ? Math.round(watched / videos.length * 100) : 0 } };
}
function createPlayer({ playlists = [], search = "" } = {}) {
  const storage = { playlists: structuredClone(playlists) };
  const messages = [];
  const intervals = new Map();
  let intervalId = 0;
  const browser = { storage: { local: {
    async get(key) { return { [key]: storage[key] }; },
    async set(patch) { Object.assign(storage, patch); }
  } } };
  const navigationErrors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => navigationErrors.push(error));
  dom = new JSDOM(fs.readFileSync(path.join(root, "player.html"), "utf8"), { url: `moz-extension://soaa/player.html${search}`, runScripts: "outside-only", virtualConsole });
  const { window } = dom;
  window.browser = browser;
  window.setInterval = (callback) => { const id = ++intervalId; intervals.set(id, callback); return id; };
  window.clearInterval = (id) => intervals.delete(id);
  window.setTimeout = (callback) => { window.__timeouts ??= []; window.__timeouts.push(callback); return window.__timeouts.length; };
  const sent = [];
  Object.defineProperty(window.document.getElementById("frame"), "contentWindow", { value: { postMessage(data, origin) { messages.push({ data, origin }); } } });
  const storePath = path.join(root, "lib/store.js");
  const playerPath = path.join(root, "player.js");
  vm.runInContext(fs.readFileSync(storePath, "utf8"), dom.getInternalVMContext(), { filename: storePath });
  vm.runInContext(fs.readFileSync(playerPath, "utf8"), dom.getInternalVMContext(), { filename: playerPath });
  return { window, storage, messages, intervals, sent, navigationErrors };
}
async function settle() { for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve)); }
function el(id) { return dom.window.document.getElementById(id); }
function playerMessage(data, origin = "https://www.youtube.com") {
  dom.window.dispatchEvent(new dom.window.MessageEvent("message", { origin, data }));
}
afterEach(() => { dom?.window.close(); dom = undefined; });

describe("player da extensão Firefox", () => {
  it("exibe estado vazio e desabilita reprodução sem playlists", async () => {
    createPlayer();
    await settle();
    assert.equal(el("playlist-title").textContent, "Nenhuma playlist salva");
    assert.equal(el("play").disabled, true);
    assert.equal(el("queue").children.length, 0);
  });

  it("carrega playlist solicitada, fila, metadados e primeiro vídeo pendente", async () => {
    const p1 = makePlaylist("p1", "Cálculo", [{ id: "v1", title: "Aula vista", durationSeconds: 60, watched: true, watchedSeconds: 60 }]);
    const p2 = makePlaylist("p2", "Física", [
      { id: "v2", title: "Introdução", durationSeconds: 120, watched: true, watchedSeconds: 120 },
      { id: "v3", title: "Dinâmica orbital", durationSeconds: 600, watched: false, watchedSeconds: 0 }
    ]);
    const app = createPlayer({ playlists: [p1, p2], search: "?id=p2" });
    await settle();
    assert.equal(el("playlist-title").textContent, "Física");
    assert.equal(el("playlist-select").value, "p2");
    assert.equal(el("video-title").textContent, "Dinâmica orbital");
    assert.match(el("frame").src, /youtube-nocookie.com\/embed\/v3/);
    assert.equal(el("queue").children.length, 2);
    assert.equal(el("queue").children[1].className, "active");
    assert.match(el("playlist-meta").textContent, /silo: Engenharia/);
    assert.match(el("queue-meta").textContent, /50% concluído/);
    el("frame").dispatchEvent(new app.window.Event("load"));
    assert.match(app.messages[0].data, /listening/);
    assert.equal(app.messages[0].origin, "https://www.youtube-nocookie.com");
    assert.equal(app.window.__timeouts.length, 1);
    app.window.__timeouts[0]();
    assert.match(app.messages[1].data, /playVideo/);
    assert.equal(app.messages[1].origin, "https://www.youtube-nocookie.com");
  });

  it("selecionar outra playlist solicita navegação com o id escolhido", async () => {
    const app = createPlayer({ playlists: [
      makePlaylist("p1", "Cálculo", [{ id: "a", title: "Aula A", durationSeconds: 60 }]),
      makePlaylist("p2", "Física", [{ id: "b", title: "Aula B", durationSeconds: 120 }])
    ] });
    await settle();
    el("playlist-select").value = "p2";
    el("playlist-select").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(app.navigationErrors.some((error) => /navigation/.test(error.message)), true);
  });

  it("navega anterior/próximo e seleciona vídeo clicando na fila", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Playlist", [
      { id: "a", title: "Primeira", durationSeconds: 60 },
      { id: "b", title: "Segunda", durationSeconds: 90 },
      { id: "c", title: "Terceira", durationSeconds: 120 }
    ])] });
    await settle();
    el("prev").click();
    assert.equal(el("video-title").textContent, "Primeira");
    el("next").click();
    assert.equal(el("video-title").textContent, "Segunda");
    el("queue").children[2].click();
    assert.equal(el("video-title").textContent, "Terceira");
    el("prev").click();
    assert.equal(el("video-title").textContent, "Segunda");
    el("play").click();
    assert.match(app.messages.at(-1).data, /playVideo/);
    el("next").click();
    assert.equal(el("video-title").textContent, "Terceira");
    el("next").click();
    assert.match(el("status").textContent, /Fim da playlist/);
  });

  it("filtra origens/mensagens inválidas e apresenta progresso de infoDelivery", async () => {
    createPlayer({ playlists: [makePlaylist("p", "Playlist", [{ id: "v", title: "Aula", durationSeconds: 100 }])] });
    await settle();
    playerMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: 30, duration: 100, playerState: 1 } }), "https://malicious.example");
    playerMessage("not json");
    playerMessage(JSON.stringify(null));
    playerMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: 30, duration: 100, playerState: 1 } }), "https://www.youtube-nocookie.com");
    assert.equal(el("bar").style.width, "30%");
    assert.equal(el("time").textContent, "0:30 / 1:40");
    assert.equal(el("video-title").textContent, "Aula");
  });

  it("acumula somente tempo crescente e persiste checkpoint com percentual", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Playlist", [{ id: "v", title: "Aula", durationSeconds: 100, watchedSeconds: 0 }])] });
    await settle();
    const tick = app.intervals.values().next().value;
    for (const seconds of [10, 13, 16, 19, 22]) {
      playerMessage({ event: "infoDelivery", info: { currentTime: seconds, duration: 100, playerState: 1 } });
      tick();
    }
    await settle();
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 12);
    assert.equal(app.storage.playlists[0].videos[0].progressPercent, 12);
    assert.equal(el("bar").style.width, "22%");
  });

  it("marca aula assistida, conclui automaticamente e avança para a próxima", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Playlist", [
      { id: "v1", title: "Aula 1", durationSeconds: 100, watchedSeconds: 0 },
      { id: "v2", title: "Aula 2", durationSeconds: 200, watchedSeconds: 0 }
    ])] });
    await settle();
    playerMessage({ event: "infoDelivery", info: { currentTime: 100, duration: 100, playerState: 1 } });
    el("mark").click();
    await settle();
    assert.equal(app.storage.playlists[0].videos[0].watched, true);
    assert.match(el("status").textContent, /marcado como assistido/);

    el("queue").children[0].click();
    playerMessage({ event: "infoDelivery", info: { currentTime: 20, duration: 100, playerState: 1 } });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();
    assert.equal(app.storage.playlists[0].videos[0].watched, true);
    assert.equal(el("video-title").textContent, "Aula 2");
  });

  it("marca automaticamente ao atingir 95% e descarrega progresso parcial ao pausar/sair", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Playlist", [
      { id: "v1", title: "Quase concluída", durationSeconds: 100, watchedSeconds: 0 },
      { id: "v2", title: "Progresso parcial", durationSeconds: 100, watchedSeconds: 0 }
    ])] });
    await settle();
    let tick = app.intervals.values().next().value;
    playerMessage({ event: "infoDelivery", info: { currentTime: 96, duration: 100, playerState: 1 } });
    tick();
    await settle();
    assert.equal(app.storage.playlists[0].videos[0].watched, true);
    assert.equal(app.storage.playlists[0].videos[0].progressPercent, 100);

    el("queue").children[1].click();
    tick = app.intervals.values().next().value;
    playerMessage({ event: "infoDelivery", info: { currentTime: 10, duration: 100, playerState: 1 } });
    tick();
    playerMessage({ event: "infoDelivery", info: { currentTime: 14, duration: 100, playerState: 1 } });
    tick();
    playerMessage({ event: "onStateChange", info: 2 });
    tick();
    await settle();
    assert.equal(app.storage.playlists[0].videos[1].watchedSeconds, 4);
    app.window.dispatchEvent(new app.window.Event("beforeunload"));
    await settle();
    assert.equal(app.storage.playlists[0].videos[1].progressPercent, 4);
  });

  it("não inventa conclusão sem duração conhecida e ignora URL de origem inválida", async () => {
    createPlayer({ playlists: [makePlaylist("p", "Playlist", [{ id: "v", title: "Aula", durationSeconds: null }])] });
    await settle();
    el("mark").click();
    await settle();
    assert.match(el("status").textContent, /Duração desconhecida/);
    playerMessage("{bad", "https://youtube.com.evil.invalid");
    playerMessage({ event: "onStateChange", info: 0 }, "not a url");
    assert.equal(el("bar").style.width, "0%");
  });
});
