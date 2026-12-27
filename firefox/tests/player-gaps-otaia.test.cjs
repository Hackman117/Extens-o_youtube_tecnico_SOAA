"use strict";

/**
 * Recorte exclusivo otaia — branches não exercitados de player.js
 * (medição anterior a este lote: 100% linhas, 89,06% branches, 100% funções).
 * Cada caso simula o uso real do player (cliques, mensagens do iframe do
 * YouTube, tic-tac do cronômetro) e verifica o efeito visível ou a ausência
 * de gravação no armazenamento da extensão.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

function makePlaylist(id, title, videos, extras = {}) {
  const watched = videos.filter((video) => video.watched).length;
  return {
    id,
    title,
    channel: "Canal Técnico",
    silo: "Engenharia",
    videos,
    totals: {
      videos: videos.length,
      watched,
      minutes: 15,
      percent: videos.length ? Math.round((watched / videos.length) * 100) : 0
    },
    ...structuredClone(extras)
  };
}

function createPlayer({ playlists = [], search = "" } = {}) {
  const storage = { playlists: structuredClone(playlists) };
  const messages = [];
  const intervals = new Map();
  const writeCalls = [];
  let intervalId = 0;
  const browser = {
    storage: {
      local: {
        async get(key) {
          return { [key]: storage[key] };
        },
        async set(patch) {
          Object.assign(storage, patch);
        }
      }
    }
  };
  const navigationErrors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => navigationErrors.push(error));
  dom = new JSDOM(fs.readFileSync(path.join(root, "player.html"), "utf8"), {
    url: `moz-extension://soaa/player.html${search}`,
    runScripts: "outside-only",
    virtualConsole
  });
  const { window } = dom;
  window.browser = browser;
  window.setInterval = (callback) => {
    const id = ++intervalId;
    intervals.set(id, callback);
    return id;
  };
  window.clearInterval = (id) => intervals.delete(id);
  window.setTimeout = (callback) => {
    window.__timeouts ??= [];
    window.__timeouts.push(callback);
    return window.__timeouts.length;
  };
  Object.defineProperty(window.document.getElementById("frame"), "contentWindow", {
    configurable: true,
    value: {
      postMessage(data, origin) {
        messages.push({ data, origin });
      }
    }
  });
  const storePath = path.join(root, "lib/store.js");
  const playerPath = path.join(root, "player.js");
  vm.runInContext(fs.readFileSync(storePath, "utf8"), dom.getInternalVMContext(), { filename: storePath });
  vm.runInContext(fs.readFileSync(playerPath, "utf8"), dom.getInternalVMContext(), { filename: playerPath });

  // Espião que só registra: a persistência continua sendo a do store real.
  const realUpdateVideo = window.SOAA.updateVideo;
  window.SOAA.updateVideo = async (...args) => {
    writeCalls.push(args);
    return realUpdateVideo.apply(window.SOAA, args);
  };

  return { window, storage, messages, intervals, writeCalls, navigationErrors };
}

async function settle() {
  for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve));
}
function el(id) {
  return dom.window.document.getElementById(id);
}
function playerMessage(data, origin = "https://www.youtube.com") {
  dom.window.dispatchEvent(new dom.window.MessageEvent("message", { origin, data }));
}
function tickFor(app) {
  return app.intervals.values().next().value;
}
/** O payload nasce dentro do contexto do vm; trazê-lo para este realm torna a comparação estável. */
function patchOf(call) {
  return { seconds: call?.[2]?.seconds, durationSeconds: call?.[2]?.durationSeconds };
}

afterEach(() => {
  dom?.window.close();
  dom = undefined;
});

describe("player da extensão Firefox — lacunas de branch (otaia)", () => {
  it("playlist sem vídeos exibe o aviso de seleção e não grava nada", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Trilha vazia", [])] });
    await settle();

    assert.equal(el("video-title").textContent, "Selecione um vídeo na fila.");
    assert.equal(el("video-channel").textContent, "");
    assert.equal(el("queue").children.length, 0);
    assert.equal(el("open").getAttribute("href"), "https://www.youtube.com");

    el("mark").click();
    el("play").click();
    tickFor(app)();
    await settle();

    assert.equal(app.writeCalls.length, 0);
    assert.equal(el("status").textContent, "");
  });

  it("não avança nem regrava quando a fila está vazia e o usuário pede o próximo", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Trilha vazia", [])] });
    await settle();

    el("next").click();
    await settle();

    assert.match(el("status").textContent, /Fim da playlist/);
    assert.equal(app.writeCalls.length, 0);

    el("prev").click();
    await settle();
    assert.equal(el("video-title").textContent, "Selecione um vídeo na fila.");
  });

  it("usa o rótulo padrão de canal, omite silo ausente e abre a URL do vídeo", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist(
          "p",
          "Sem silo",
          [{ id: "v1", title: "Aula com link", durationSeconds: 90, url: "https://www.youtube.com/watch?v=abc123" }],
          { channel: "", silo: null }
        )
      ]
    });
    await settle();

    assert.match(el("playlist-meta").textContent, /^canal · 0\/1 assistidos · 15 min$/);
    assert.doesNotMatch(el("playlist-meta").textContent, /silo:/);
    assert.equal(el("open").getAttribute("href"), "https://www.youtube.com/watch?v=abc123");
    assert.equal(el("video-channel").textContent, " · vídeo 1 de 1");
    assert.equal(app.writeCalls.length, 0);
  });

  it("aceita subdomínios legítimos do YouTube e rejeita payload que não é objeto", async () => {
    createPlayer({ playlists: [makePlaylist("p", "Playlist", [{ id: "v", title: "Aula", durationSeconds: 100 }])] });
    await settle();

    playerMessage(JSON.stringify(42));
    playerMessage(JSON.stringify("texto solto"));
    playerMessage(JSON.stringify({ event: "onReady", info: { currentTime: 80 } }));
    assert.equal(el("bar").style.width, "0%");

    playerMessage({ event: "infoDelivery", info: { currentTime: 40, duration: 100 } }, "https://m.youtube.com");
    assert.equal(el("bar").style.width, "40%");

    playerMessage({ event: "infoDelivery", info: { currentTime: 60, duration: 100 } }, "https://s.youtube-nocookie.com");
    assert.equal(el("bar").style.width, "60%");
  });

  it("pausar antes de qualquer reprodução não conclui o vídeo nem avança a fila", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist("p", "Playlist", [
          { id: "v1", title: "Aula 1", durationSeconds: 100 },
          { id: "v2", title: "Aula 2", durationSeconds: 100 }
        ])
      ]
    });
    await settle();

    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(el("video-title").textContent, "Aula 1");
    assert.doesNotMatch(el("status").textContent, /Fim da playlist/);
    assert.equal(app.writeCalls.length, 0);

    playerMessage({ event: "onStateChange", info: 3 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();
    assert.equal(el("video-title").textContent, "Aula 1");
    assert.equal(app.writeCalls.length, 0);
  });

  it("reinicia a referência de tempo ao pausar sem nada acumulado e não grava", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100 }])]
    });
    await settle();
    const tick = tickFor(app);

    playerMessage({ event: "infoDelivery", info: { currentTime: 8, duration: 100, playerState: 1 } });
    tick();
    playerMessage({ event: "infoDelivery", info: { currentTime: 4, duration: 100, playerState: 1 } });
    tick();
    await settle();

    assert.equal(app.writeCalls.length, 0);
    assert.equal(el("bar").style.width, "4%");

    playerMessage({ event: "onStateChange", info: 2 });
    tick();
    tick();
    await settle();
    assert.equal(app.writeCalls.length, 0);
  });

  it("ignora saltos grandes e tempo retrocedente até acumular um segundo", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100 }])]
    });
    await settle();
    const tick = tickFor(app);

    for (const seconds of [10, 30, 25, 25]) {
      playerMessage({ event: "infoDelivery", info: { currentTime: seconds, duration: 100, playerState: 1 } });
      tick();
    }
    await settle();
    assert.equal(app.writeCalls.length, 0);

    playerMessage({ event: "infoDelivery", info: { currentTime: 27, duration: 100, playerState: 1 } });
    tick();
    playerMessage({ event: "onStateChange", info: 2 });
    tick();
    await settle();

    assert.equal(app.writeCalls.length, 1);
    assert.equal(app.writeCalls[0][0], "p");
    assert.equal(app.writeCalls[0][1], "v1");
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 2, durationSeconds: 100 });
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 2);
  });

  it("não inventa progresso quando o infoDelivery chega sem tempo informado", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100 }])]
    });
    await settle();
    const tick = tickFor(app);

    playerMessage(JSON.stringify({ event: "infoDelivery", info: { duration: 100, playerState: 1 } }));
    tick();
    tick();
    await settle();

    assert.equal(el("bar").style.width, "0%");
    assert.equal(el("time").textContent, "— / 1:40");
    assert.equal(app.writeCalls.length, 0);
  });

  it("grava checkpoint ao passar de dez segundos e não repete sem novo acúmulo", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100, watchedSeconds: 40 }])]
    });
    await settle();
    const tick = tickFor(app);

    for (const seconds of [42, 46, 50, 54, 58]) {
      playerMessage({ event: "infoDelivery", info: { currentTime: seconds, duration: 100, playerState: 1 } });
      tick();
    }
    await settle();

    assert.equal(app.writeCalls.length, 1);
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 52, durationSeconds: 100 });
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 52);

    playerMessage({ event: "infoDelivery", info: { currentTime: 58, duration: 100, playerState: 1 } });
    tick();
    await settle();
    assert.equal(app.writeCalls.length, 1);
  });

  it("não conclui de novo um vídeo já marcado ao passar dos 95%", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist("p", "Playlist", [
          { id: "v1", title: "Já vista", durationSeconds: 100, watched: true, watchedSeconds: 97 }
        ])
      ]
    });
    await settle();
    const tick = tickFor(app);

    playerMessage({ event: "infoDelivery", info: { currentTime: 98, duration: 100, playerState: 1 } });
    tick();
    await settle();

    assert.doesNotMatch(el("status").textContent, /marcado como assistido/);
    assert.equal(el("video-title").textContent, "Já vista");
    assert.equal(el("queue").children[0].className.includes("done"), true);
    assert.equal(app.writeCalls.length, 0);
  });

  it("silencia o handshake quando o iframe não expõe contentWindow", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100 }])]
    });
    await settle();

    Object.defineProperty(el("frame"), "contentWindow", { configurable: true, value: undefined });
    el("frame").dispatchEvent(new app.window.Event("load"));
    assert.equal(app.messages.length, 0);

    el("play").click();
    assert.equal(app.messages.length, 0);
    assert.equal(app.navigationErrors.length, 0);
  });

  it("mantém a tela coerente quando a playlist some do armazenamento", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 100 }])]
    });
    await settle();
    const tick = tickFor(app);

    app.storage.playlists = [];
    for (const seconds of [12, 16, 20, 24]) {
      playerMessage({ event: "infoDelivery", info: { currentTime: seconds, duration: 100, playerState: 1 } });
      tick();
    }
    await settle();

    assert.equal(app.writeCalls.length, 1);
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 12, durationSeconds: 100 });
    assert.equal(el("video-title").textContent, "Aula 1");
    assert.equal(el("playlist-title").textContent, "Playlist");
    assert.equal(el("bar").style.width, "24%");
  });

  it("sair da página grava o progresso acumulado uma única vez", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula 1", durationSeconds: 200 }])]
    });
    await settle();
    const tick = tickFor(app);

    playerMessage({ event: "infoDelivery", info: { currentTime: 50, duration: 200, playerState: 1 } });
    tick();
    playerMessage({ event: "infoDelivery", info: { currentTime: 53, duration: 200, playerState: 1 } });
    tick();
    app.window.dispatchEvent(new app.window.Event("beforeunload"));
    await settle();

    assert.equal(app.writeCalls.length, 1);
    assert.equal(app.writeCalls[0][1], "v1");
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 3, durationSeconds: 200 });
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 3);

    app.window.dispatchEvent(new app.window.Event("beforeunload"));
    await settle();
    assert.equal(app.writeCalls.length, 1);
  });

  it("ignora evento do player que não traz info e estado sem valor", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist("p", "Playlist", [
          { id: "v1", title: "Aula 1", durationSeconds: 100 },
          { id: "v2", title: "Aula 2", durationSeconds: 100 }
        ])
      ]
    });
    await settle();
    const tick = tickFor(app);

    playerMessage({ event: "infoDelivery" });
    playerMessage({ event: "onStateChange" });
    playerMessage(JSON.stringify({ event: "infoDelivery", info: null }));
    tick();
    await settle();

    assert.equal(el("bar").style.width, "0%");
    assert.equal(el("time").textContent, "— / 1:40");
    assert.equal(el("video-title").textContent, "Aula 1");
    assert.equal(app.writeCalls.length, 0, "evento vazio não pode concluir nem gravar nada");
    assert.doesNotMatch(el("status").textContent, /Fim da playlist/);

    playerMessage({ event: "infoDelivery", info: { currentTime: 40, duration: 100, playerState: 1 } });
    tick();
    await settle();
    assert.equal(el("bar").style.width, "40%", "o player volta a responder depois do evento vazio");
  });

  it("concluir sem vídeo na fila só avisa o fim da playlist", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Trilha vazia", [])] });
    await settle();

    playerMessage({ event: "onStateChange", info: 1 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(el("status").textContent, "Fim da playlist.");
    assert.equal(el("video-title").textContent, "Selecione um vídeo na fila.");
    assert.equal(app.writeCalls.length, 0, "sem vídeo não há o que descarregar");
    assert.equal(el("bar").style.width, "0%");
  });

  it("grava segundos mesmo sem conhecer a duração e recusa duração zero", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula sem duração", durationSeconds: null }])]
    });
    await settle();
    const tick = tickFor(app);

    for (const seconds of [3, 6, 9, 12]) {
      playerMessage({ event: "infoDelivery", info: { currentTime: seconds, duration: 0, playerState: 1 } });
      tick();
    }
    await settle();

    assert.equal(el("bar").style.width, "0%", "duração zero não pode virar progresso");
    assert.equal(el("time").textContent, "0:12 / —");

    playerMessage({ event: "onStateChange", info: 2 });
    tick();
    await settle();

    assert.equal(app.writeCalls.length, 1, "a pausa descarrega o que foi assistido");
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 9, durationSeconds: null });
    const video = app.storage.playlists[0].videos[0];
    assert.equal(video.watchedSeconds, 9);
    assert.equal(video.durationSeconds, null, "não se inventa duração a partir do tempo assistido");
    assert.notEqual(video.watched, true, "sem duração o vídeo não pode ser dado como assistido");
    assert.doesNotMatch(el("status").textContent, /marcado como assistido/);
  });

  it("sair da página com a fila vazia não chega a gravar nada", async () => {
    const app = createPlayer({ playlists: [makePlaylist("p", "Trilha vazia", [])] });
    await settle();

    app.window.dispatchEvent(new app.window.Event("beforeunload"));
    await settle();

    assert.equal(app.writeCalls.length, 0, "sem vídeo na fila não há o que descarregar");
    assert.equal(el("video-title").textContent, "Selecione um vídeo na fila.");
    assert.equal(el("bar").style.width, "0%");
  });

  it("encerrar uma aula que o YouTube não informou a duração não avança sozinha nem grava", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist("p", "Transmissões", [
          { id: "live1", title: "Aula ao vivo sem duração", durationSeconds: 0, watchedSeconds: 0 }
        ])
      ]
    });
    await settle();

    playerMessage({ event: "onStateChange", info: 1 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(app.writeCalls.length, 0, "duração zero não vira segundos inventados");
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 0);
    assert.notEqual(app.storage.playlists[0].videos[0].watched, true);
    assert.equal(el("video-title").textContent, "Aula ao vivo sem duração");
    assert.match(el("status").textContent, /Fim da playlist/);
    assert.equal(el("bar").style.width, "0%");
  });

  it("vídeo que termina sozinho descarrega o resto da duração e chama o próximo", async () => {
    const app = createPlayer({
      playlists: [
        makePlaylist("p", "Playlist", [
          { id: "v1", title: "Aula 1", durationSeconds: 100, watchedSeconds: 20 },
          { id: "v2", title: "Aula 2", durationSeconds: 60 }
        ])
      ]
    });
    await settle();

    playerMessage({ event: "onStateChange", info: 1 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(app.writeCalls.length, 1, "o término grava uma vez e a troca não regrava");
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 100, durationSeconds: 100 });
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 100);
    assert.equal(app.storage.playlists[0].videos[0].watched, true, "assistido até o fim entra como concluído");
    assert.equal(el("video-title").textContent, "Aula 2");
    assert.equal(el("queue").children[0].className.includes("done"), true);
    assert.equal(el("queue").children[1].className.includes("active"), true);
    assert.match(el("playlist-meta").textContent, /1\/2 assistidos/);
    assert.equal(el("bar").style.width, "0%", "o vídeo novo começa do zero");
  });

  it("aula nunca iniciada que termina grava a duração inteira a partir de zero", async () => {
    const app = createPlayer({
      playlists: [makePlaylist("p", "Playlist", [{ id: "v1", title: "Aula inédita", durationSeconds: 120 }])]
    });
    await settle();

    playerMessage({ event: "onStateChange", info: 1 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(app.writeCalls.length, 1);
    assert.equal(app.writeCalls[0][1], "v1");
    assert.deepEqual(patchOf(app.writeCalls[0]), { seconds: 120, durationSeconds: 120 });
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 120);
    assert.equal(app.storage.playlists[0].videos[0].progressPercent, 100);
    assert.equal(app.storage.playlists[0].videos[0].watched, true);
    assert.match(el("status").textContent, /Fim da playlist/);
  });

  it("mensagem do player sem nenhuma playlist salva não conclui nem avança", async () => {
    const app = createPlayer({ playlists: [] });
    await settle();

    assert.equal(el("playlist-title").textContent, "Nenhuma playlist salva");
    assert.equal(el("play").disabled, true);
    assert.equal(el("queue").children.length, 0);

    playerMessage({ event: "onStateChange", info: 1 });
    playerMessage({ event: "onStateChange", info: 0 });
    await settle();

    assert.equal(app.writeCalls.length, 0, "sem playlist não há a que gravar");
    assert.equal(el("status").textContent, "");
    assert.equal(el("video-title").textContent, "Selecione um vídeo na fila.", "o aviso fixo do HTML não é substituído");
    assert.equal(el("bar").style.width, "0%");
  });
});
