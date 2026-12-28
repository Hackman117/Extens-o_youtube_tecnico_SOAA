"use strict";

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const extensionRoot = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const storePath = path.join(extensionRoot, "lib", "store.js");
const defaultSilo = /chromium/i.test(extensionRoot) ? "Perfil Chrome/Edge" : "conta T\u00e9cnica";
let state;
let revoked;
let downloads;
let timers;
let sandbox;

function loadStore() {
  state = {};
  revoked = [];
  downloads = [];
  timers = [];
  const browser = {
    storage: { local: {
      async get(key) { return key === null ? state : { [key]: state[key] }; },
      async set(patch) { Object.assign(state, patch); },
      async remove(keys) { for (const key of keys) delete state[key]; }
    } },
    downloads: { async download(input) { downloads.push(input); return 7; } }
  };
  sandbox = {
    browser,
    window: {},
    Blob,
    URL: {
      createObjectURL(blob) { sandbox.lastBlob = blob; return "blob:soaa-test"; },
      revokeObjectURL(url) { revoked.push(url); }
    },
    setTimeout(callback, delay) { timers.push({ callback, delay }); return timers.length; },
    clearTimeout() {},
    Date,
    Map,
    Number,
    String,
    Math,
    Array,
    Boolean,
    JSON
  };
  vm.runInNewContext(fs.readFileSync(storePath, "utf8"), sandbox, { filename: storePath });
  return sandbox.window.SOAA;
}

describe("store da extensão Firefox", () => {
  let api;
  beforeEach(() => { api = loadStore(); });
  afterEach(() => { state = {}; });

  it("exporta versão, defaults e mescla/atualiza configurações", async () => {
    assert.equal(api.SOURCE, "youtube-tecnico-soaa");
    assert.equal(api.VERSION, 2);
    assert.deepEqual({ ...api.DEFAULT_SETTINGS }, {
      endpoint: "http://127.0.0.1:47831/import", apiKey: "", clientId: "", soaaToken: "", silo: defaultSilo
    });
    assert.equal((await api.getSettings()).silo, defaultSilo);
    state.settings = { silo: "Mecatrônica", soaaToken: "abc" };
    assert.deepEqual({ ...(await api.getSettings()) }, { ...api.DEFAULT_SETTINGS, silo: "Mecatrônica", soaaToken: "abc" });
    assert.equal((await api.saveSettings({ clientId: "browser-1" })).clientId, "browser-1");
    assert.equal(state.settings.silo, "Mecatrônica");
  });

  it("normaliza formatos suportados, valores inválidos, vídeos e agregados", () => {
    assert.deepEqual(Array.from(api.normalize(null, "Fallback")), []);
    assert.deepEqual(Array.from(api.normalize({}, "Fallback")), []);
    assert.deepEqual(Array.from(api.normalize({ playlists: null, playlist: null }, "Fallback")), []);
    const [record] = api.normalize({ playlist: {
      title: "  Cálculo I ", videos: [null, {}, { id: "v1", title: " Aula 1 ", durationSeconds: "61", watched: true, progressPercent: "95", watchedSeconds: "59" }, { title: "Sem id", position: 4, durationSeconds: "inválido" }]
    }, engine: "dom" }, "Engenharia");
    assert.equal(record.title, "  Cálculo I ");
    assert.equal(record.silo, "Engenharia");
    assert.equal(record.source, "dom");
    assert.equal(record.totals.videos, 2);
    assert.equal(record.totals.watched, 1);
    assert.equal(record.totals.minutes, 1);
    assert.equal(record.videos[0].title, "Aula 1");
    assert.equal(record.videos[0].url, "https://www.youtube.com/watch?v=v1");
    assert.equal(record.videos[0].position, 0);
    assert.equal(record.videos[1].durationSeconds, null);
    assert.equal(record.videos[1].url, "");
    assert.equal(record.totals.percent, 50);

    const [empty] = api.normalize([{ videos: "bad" }], "");
    assert.equal(empty.title, "Playlist do YouTube");
    assert.equal(empty.silo, "");
    assert.equal(empty.totals.percent, 0);
    assert.equal(empty.id, "local-");
    const [batch] = api.normalize({ playlists: [{ id: "p2", title: "Batch", videos: [] }] }, "Default");
    assert.equal(batch.silo, "Default");
    const [withoutEngine] = api.normalize({ playlist: { id: "p3", title: "No engine" } });
    assert.equal(withoutEngine.source, "");
  });

  it("persiste, substitui pelo id, ordena, remove e limpa somente chaves da extensão", async () => {
    await api.savePlaylists([{ id: "b", title: "Zulu" }, { id: "a", title: "Alpha" }]);
    await api.savePlaylists([{ id: "a", title: "Beta" }, { id: "c", title: "Charlie" }]);
    assert.deepEqual(Array.from((await api.getPlaylists()).map((item) => item.title)), ["Beta", "Charlie", "Zulu"]);
    assert.deepEqual(Array.from((await api.deletePlaylist("c")).map((item) => item.id)), ["a", "b"]);
    state.watch = { v1: 10 };
    state.history = { count: 1, ids: ["v1"] };
    state.lastCapture = "capture";
    state.settings = { soaaToken: "keep" };
    state["tmc-point:test"] = { seconds: 42 };
    await api.clearAll();
    assert.equal(state.settings.soaaToken, "keep");
    assert.deepEqual(state, { settings: { soaaToken: "keep" } });
    assert.deepEqual(Array.from(await api.getPlaylists()), []);
    const defaultHistory = await api.getHistory();
    assert.deepEqual({ ...defaultHistory, ids: Array.from(defaultHistory.ids) }, { count: 0, ids: [] });
    assert.deepEqual({ ...(await api.getWatch()) }, {});
    state.history = { count: 3 };
    state.watch = { v2: 20 };
    assert.equal((await api.getHistory()).count, 3);
    assert.equal((await api.getWatch()).v2, 20);
  });

  it("atualiza progresso monotônico, conclusão, duração, totais e recusa IDs ausentes", async () => {
    const [playlist] = api.normalize([{ id: "p", title: "Curso", videos: [
      { id: "v", title: "Aula", durationSeconds: 100, watchedSeconds: 10, progressPercent: 10 },
      { id: "v2", title: "Outra", durationSeconds: 0, watchedSeconds: 0, progressPercent: null }
    ] }]);
    await api.savePlaylists([playlist]);
    assert.equal(await api.updateVideo("missing", "v", { seconds: 50 }), null);
    assert.equal(await api.updateVideo("p", "missing", { seconds: 50 }), null);
    const updated = await api.updateVideo("p", "v", { seconds: 96, durationSeconds: 100 });
    assert.equal(updated.videos[0].watchedSeconds, 96);
    assert.equal(updated.videos[0].progressPercent, 96);
    assert.equal(updated.videos[0].watched, true);
    assert.equal(updated.totals.watched, 1);
    assert.equal(updated.totals.percent, 50);
    const noRegression = await api.updateVideo("p", "v", { seconds: 3 });
    assert.equal(noRegression.videos[0].watchedSeconds, 96);
    const withoutDuration = await api.updateVideo("p", "v2", { seconds: 12 });
    assert.equal(withoutDuration.videos[1].progressPercent, 0);
    assert.equal(withoutDuration.videos[1].watched, false);
    const newDuration = await api.updateVideo("p", "v2", { durationSeconds: 12 });
    assert.equal(newDuration.videos[1].durationSeconds, 12);
    assert.equal(newDuration.videos[1].progressPercent, 100);

  });

  it("mantém percentual zero ao recuperar um registro local inconsistente sem vídeos", async () => {
    const video = { id: "stale", watched: false, watchedSeconds: 0, progressPercent: 0 };
    const inconsistentVideos = [];
    inconsistentVideos.find = () => video;
    inconsistentVideos.filter = () => [];
    state.playlists = [{
      id: "corrupted",
      videos: inconsistentVideos,
      totals: { videos: 0, watched: 0, minutes: 0, percent: 0 }
    }];

    const recovered = await api.updateVideo("corrupted", "stale", { seconds: 5 });

    assert.equal(recovered.totals.watched, 0);
    assert.equal(recovered.totals.percent, 0);
  });

  it("exporta todas, seleção vazia ou IDs escolhidos", async () => {
    const [a, b] = api.normalize([
      { id: "a", title: "A", videos: [{ id: "va", title: "Aula A" }] },
      { id: "b", title: "B", videos: [{ id: "vb", title: "Aula B", watched: true }] }
    ], "Perfil");
    await api.savePlaylists([a, b]);
    await api.saveSettings({ silo: "Estudo" });
    assert.equal((await api.buildExport()).playlists.length, 2);
    assert.equal((await api.buildExport([])).playlists.length, 2);
    const selected = await api.buildExport(["b"]);
    assert.equal(selected.source, "youtube-tecnico-soaa");
    assert.equal(selected.version, 2);
    assert.equal(selected.silo, "Estudo");
    assert.deepEqual(Array.from(selected.playlists.map((item) => item.id)), ["b"]);
  });

  it("formata durações, minutos, nomes e slugs em limites", () => {
    assert.equal(api.formatDuration(NaN), "—");
    assert.equal(api.formatDuration(0), "—");
    assert.equal(api.formatDuration(65), "1:05");
    assert.equal(api.formatDuration(3661), "1:01:01");
    assert.equal(api.formatMinutes(-3), "0 min");
    assert.equal(api.formatMinutes(undefined), "0 min");
    assert.equal(api.formatMinutes(Number.NaN), "0 min");
    assert.equal(api.formatMinutes(59.6), "1h");
    assert.equal(api.formatMinutes(61), "1h 1min");
    assert.equal(api.slugify("  Cálculo Linear! "), "calculo-linear");
    assert.equal(api.slugify(""), "");
    assert.match(api.fileName("curso", "Cálculo I"), /^curso-calculo-i-\d{4}-\d{2}-\d{2}\.json$/);
    assert.match(api.fileName("curso", ""), /^curso-playlist-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it("faz download e revoga URL em finally; toast controla texto, tom e temporizador", async () => {
    await api.download({ ok: true }, "export.json");
    assert.equal(downloads.length, 1);
    assert.deepEqual({ ...downloads[0] }, { url: "blob:soaa-test", filename: "export.json", saveAs: true });
    assert.equal(sandbox.lastBlob.type, "application/json");
    assert.equal(timers[0].delay, 60000);
    timers[0].callback();
    assert.deepEqual(revoked, ["blob:soaa-test"]);

    api.toast(null, "ignored");
    const element = { dataset: {}, hidden: true, textContent: "" };
    api.toast(element, "Guardado");
    assert.equal(element.textContent, "Guardado");
    assert.equal(element.dataset.tone, "info");
    assert.equal(element.hidden, false);
    assert.equal(timers.at(-1).delay, 6000);
    timers.at(-1).callback();
    assert.equal(element.hidden, true);
    api.toast(element, "Falhou", "error");
    assert.equal(element.dataset.tone, "error");
  });
});

it("reimporta por ocorrência e restaura progresso de aulas arquivadas", async () => {
  const api = loadStore();
  const list = ids => api.normalize([{id:"PL", videos:ids.map(id=>({id,title:id}))}])[0];
  const first = list(["a","b","a"]);
  first.videos[0].watchedSeconds=10;
  first.videos[1].watched=true;
  first.videos[2].watchedSeconds=30;
  await api.savePlaylists([first]);
  const [removed]=await api.savePlaylists([list(["a"])]);
  assert.equal(removed.archivedVideos.length,2);
  const [restored]=await api.savePlaylists([list(["b","a","a"])]);
  assert.deepEqual(Array.from(restored.videos,v=>v.watchedSeconds),[0,10,30]);
  assert.equal(restored.totals.watched,1);
  assert.equal(restored.archivedVideos.length,0);
});
