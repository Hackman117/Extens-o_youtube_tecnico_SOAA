"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content-youtube-panel.js");
let active;

function flush() { return new Promise((resolve) => setImmediate(resolve)); }
function shadow(runtime) { return runtime.window.document.querySelector("#soaa-study-panel-root")?.shadowRoot; }

function loadPanel({ href = "https://www.youtube.com/watch?v=calculo-1&list=playlist-1", responses = {}, videoMarkup = "<div id='movie_player'><video class='html5-main-video'></video></div>", videoTime = 42, videoDuration = 600, title = "Cálculo I - YouTube" } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head><title>${title}</title></head><body>${videoMarkup}<div id='secondary'></div></body></html>`, { url: href, pretendToBeVisual: true });
  const video = dom.window.document.querySelector("video");
  if (video) Object.defineProperties(video, {
    currentTime: { configurable: true, writable: true, value: videoTime },
    duration: { configurable: true, writable: true, value: videoDuration },
    paused: { configurable: true, writable: true, value: false }
  });
  const calls = [];
  const intervals = new Map();
  let nextInterval = 1;
  let clearedIntervals = 0;
  const windowSetInterval = (callback, delay) => { const id = nextInterval++; intervals.set(id, { callback, delay }); return id; };
  const window = dom.window;
  window.setInterval = windowSetInterval;
  window.clearInterval = (id) => { if (intervals.delete(id)) clearedIntervals += 1; };
  const browser = { runtime: { sendMessage(message) {
    calls.push(message);
    const response = responses[message.type];
    return Promise.resolve(typeof response === "function" ? response(message) : response ?? { ok: true });
  } } };
  const sandbox = {
    browser, document: window.document, window, location: window.location, URL, Number, Math, Date, String,
    setInterval(callback, delay) { const id = nextInterval++; intervals.set(id, { callback, delay }); return id; },
    clearInterval(id) { if (intervals.delete(id)) clearedIntervals += 1; },
    console
  };
  const source = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, "utf8") : "";
  vm.runInNewContext(source, sandbox, { filename: scriptPath });
  active = { dom, window, video, calls, intervals, clearedIntervals: () => clearedIntervals, setHref: (value) => { window.history.pushState({}, "", value); window.document.dispatchEvent(new window.Event("yt-navigate-finish")); } };
  return active;
}

afterEach(() => { active?.dom.window.close(); active = undefined; });

describe("painel contextual YouTube SOAA", () => {
  it("abre pelo botão discreto e apresenta vínculo, progresso, timer e compromisso", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, course: { id: 9, name: "Engenharia Mecatrônica" }, playlist: { title: "Cálculo I", current: 3, total: 18 }, resumeSeconds: 125, focus: { mode: "pomodoro", status: "running", remainingSeconds: 901 }, nextCommitment: "Consulta no posto · 15:00" }
    } });

    const button = shadow(runtime)?.querySelector("[data-soaa-launcher]");
    assert.ok(button, "a página do YouTube deve receber o botão discreto SOAA");
    assert.equal(button.getAttribute("aria-expanded"), "false");
    button.click();
    await flush();

    const root = runtime.window.document.querySelector("#soaa-study-panel-root");
    const panel = root.shadowRoot;
    assert.equal(button.getAttribute("aria-expanded"), "true");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Conectado ao SOAA/);
    assert.equal(panel.querySelector("[data-soaa-course]").textContent, "Engenharia Mecatrônica");
    assert.equal(panel.querySelector("[data-soaa-subject]").textContent, "Cálculo");
    assert.match(panel.querySelector("[data-soaa-progress]").textContent, /Aula 3 de 18/);
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pomodoro.*15:01/);
    assert.match(panel.querySelector("[data-soaa-commitment]").textContent, /Consulta no posto/);
    assert.equal(runtime.intervals.size, 1, "deve manter um único atualizador enquanto aberto");
  });

  it("retoma o timestamp salvo após clique e salva Brain Dump vinculado ao vídeo atual", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, course: { id: 9, name: "Engenharia Mecatrônica" }, resumeSeconds: 125, focus: { mode: "deep_work", status: "idle", remainingSeconds: 0 } },
      "soaa:study:note": { ok: true, saved: true }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-resume]").click();
    assert.equal(runtime.video.currentTime, 125);
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Retomado em 02:05/);

    panel.querySelector("[data-soaa-note]").value = "Rever derivada aos 2 min";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    const note = runtime.calls.find((message) => message.type === "soaa:study:note");
    assert.equal(note.payload.content, "Rever derivada aos 2 min");
    assert.equal(note.payload.videoId, "calculo-1");
    assert.equal(note.payload.playlistId, "playlist-1");
    assert.equal(note.payload.subjectId, 4);
    assert.equal(note.payload.roadmapId, 9);
    assert.equal(panel.querySelector("[data-soaa-note]").value, "");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Nota salva/);
  });

  it("encaminha iniciar e pausar foco ao SOAA e mostra o estado confirmado", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, focus: { mode: "pomodoro", status: "idle", remainingSeconds: 1500 } },
      "soaa:focus:command": (message) => ({ ok: true, focus: { mode: "pomodoro", status: message.action === "start" ? "running" : "paused", remainingSeconds: 1400 } })
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-focus-start]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pomodoro.*23:20/);
    assert.equal(runtime.calls.at(-1).action, "start");
    panel.querySelector("[data-soaa-focus-pause]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pausado/);
    assert.equal(runtime.calls.at(-1).action, "pause");
  });

  it("apresenta falha de conexão e falha ao salvar sem descartar o texto", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: false, error: "SOAA offline" },
      "soaa:study:note": { ok: false, queued: true, error: "SOAA offline" }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /SOAA offline/);
    panel.querySelector("[data-soaa-note]").value = "Ainda não sincronizada";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    assert.equal(panel.querySelector("[data-soaa-note]").value, "Ainda não sincronizada");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /fila offline/);
  });

  it("limpa polling e remove painel ao sair da página de vídeo sem duplicar na navegação SPA", async () => {
    const runtime = loadPanel({ responses: { "soaa:study:panel-state": { ok: true, connected: true, focus: { mode: "deep_work", status: "running", remainingSeconds: 800 } } } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    runtime.setHref("https://www.youtube.com/watch?v=calculo-2&list=playlist-1");
    assert.equal(runtime.window.document.querySelectorAll("#soaa-study-panel-root").length, 1);
    assert.equal(shadow(runtime).querySelectorAll("[data-soaa-launcher]").length, 1);
    runtime.setHref("https://www.youtube.com/results?search_query=calculo");
    assert.equal(runtime.window.document.querySelector("#soaa-study-panel-root"), null);
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.clearedIntervals(), 1);
  });

  it("entra numa rota de vídeo pela navegação SPA e fecha o polling pelo botão", async () => {
    const runtime = loadPanel({ href: "https://www.youtube.com/results?search_query=calculo" });
    assert.equal(shadow(runtime), undefined);
    runtime.setHref("https://www.youtube.com/watch?v=calculo-1");
    const panel = shadow(runtime);
    assert.ok(panel);
    panel.querySelector("[data-soaa-launcher]").click();
    await flush();
    panel.querySelector(".close").click();
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.clearedIntervals(), 1);
  });

  it("valida nota vazia, mantém texto após exceção e formata durações maiores que uma hora", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, resumeSeconds: 3661, focus: { mode: "deep_work", status: "running", remainingSeconds: 3661 } },
      "soaa:study:note": () => { throw new Error("ponte indisponível"); }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /1:01:01/);
    panel.querySelector("[data-soaa-save-note]").click();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Digite uma nota/);
    panel.querySelector("[data-soaa-note]").value = "Anotar conceito";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    assert.equal(panel.querySelector("[data-soaa-note]").value, "Anotar conceito");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /ponte indisponível/);
  });

  it("não inicia foco sem matéria e mostra rejeição do comando sem alterar o estado", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, focus: { mode: "pomodoro", status: "running", remainingSeconds: 900 } },
      "soaa:focus:command": { ok: false, error: "SOAA recusou o início" }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-focus-start]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Escolha uma matéria/);
    assert.equal(runtime.calls.some((message) => message.type === "soaa:focus:command"), false);
    panel.querySelector("[data-soaa-focus-pause]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /SOAA recusou o início/);
  });

  it("mostra exceção ao enviar comando de foco sem esconder o timer existente", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, focus: { mode: "pomodoro", status: "running", remainingSeconds: 900 } },
      "soaa:focus:command": () => { throw new Error("timeout no SOAA"); }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-focus-pause]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /timeout no SOAA/);
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pomodoro.*15:00/);
  });

  it("encerra polling e remove o host quando a página é ocultada", async () => {
    const runtime = loadPanel();
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    runtime.window.dispatchEvent(new runtime.window.Event("pagehide"));
    assert.equal(runtime.window.document.querySelector("#soaa-study-panel-root"), null);
    assert.equal(runtime.intervals.size, 0);
    assert.equal(runtime.clearedIntervals(), 1);
  });

  it("renderiza página sem vídeo, duração desconhecida, vínculo ausente e status não padronizado", async () => {
    const runtime = loadPanel({
      href: "https://www.youtube.com/watch?list=playlist-sem-video",
      videoMarkup: "<div id='movie_player'></div><ytd-player><video></video></ytd-player>",
      videoTime: -5,
      videoDuration: Number.NaN,
      title: "- YouTube",
      responses: { "soaa:study:panel-state": { ok: true, connected: false, focus: { mode: "timer-extra", status: "waiting", remainingSeconds: "inválido" } } }
    });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.match(panel.querySelector("[data-soaa-context]").textContent, /Videoaula atual/);
    assert.match(panel.querySelector("[data-soaa-progress]").textContent, /Vídeo · 00:00/);
    assert.equal(panel.querySelector("[data-soaa-course]").textContent, "Curso não associado");
    assert.equal(panel.querySelector("[data-soaa-subject]").textContent, "Escolha uma matéria");
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pomodoro · waiting/);
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /SOAA desconectado/);
    panel.querySelector("[data-soaa-note]").value = "Sem ID de vídeo";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    const note = runtime.calls.find((message) => message.type === "soaa:study:note");
    assert.equal(note.payload.videoId, null);
    assert.equal(note.payload.playlistId, "playlist-sem-video");
    assert.equal(note.payload.url, "https://www.youtube.com/watch?list=playlist-sem-video");
  });

  it("ignora uma resposta de carregamento que chega depois de fechar o painel", async () => {
    let resolveState;
    const runtime = loadPanel({ responses: { "soaa:study:panel-state": () => new Promise((resolve) => { resolveState = resolve; }) } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(runtime).querySelector(".close").click();
    resolveState({ ok: true, connected: true, subject: { id: 4, name: "Cálculo" } });
    await flush();
    assert.equal(shadow(runtime).querySelector("[data-soaa-panel]").hidden, true);
    assert.equal(runtime.intervals.size, 0);
  });

  it("executa ações de Deep Focus e resume com limite até a duração do player", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, demo: true, connected: false, subject: { id: 4, name: "Cálculo" }, course: { id: 9, name: "Mecatrônica" }, resumeSeconds: 900, focus: { mode: "deep_work", status: "paused", remainingSeconds: 600 }, playlist: { current: 0, total: 4 } },
      "soaa:focus:command": (message) => ({ ok: true, demo: true, focus: { mode: message.mode, status: message.action === "resume" ? "running" : "paused", remainingSeconds: 600 } })
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.equal(panel.querySelector("[data-soaa-progress]").textContent, "Aula 1 de 4");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Modo demo/);
    panel.querySelector("[data-soaa-resume]").click();
    assert.equal(runtime.video.currentTime, 600);
    panel.querySelector("[data-soaa-focus-resume]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Modo demo/);
    panel.querySelector("[data-soaa-focus-deep]").click();
    await flush();
    assert.equal(runtime.calls.at(-1).mode, "deep_work");
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Deep Focus/);
  });

  it("mantém um único host em navegação repetida e guarda defesa contra retomada sem checkpoint/player", async () => {
    const runtime = loadPanel({ href: "https://www.youtube.com/watch?v=calculo-1", videoMarkup: "<div id='movie_player'></div>", responses: { "soaa:study:panel-state": { ok: true, connected: true, resumeSeconds: 120 } } });
    runtime.setHref("https://www.youtube.com/watch?v=calculo-2");
    runtime.setHref("https://www.youtube.com/live/live-1");
    const panel = shadow(runtime);
    assert.equal(runtime.window.document.querySelectorAll("#soaa-study-panel-root").length, 1);
    panel.querySelector("[data-soaa-launcher]").click();
    await flush();
    panel.querySelector("[data-soaa-resume]").click();
    assert.equal(panel.querySelector("[data-soaa-context]").textContent, "Cálculo I");
    assert.equal(runtime.calls.filter((message) => message.type === "soaa:study:panel-state").length, 1);
  });

  it("fecha pelo mesmo launcher e descarta callback de polling que já estava agendado", async () => {
    const runtime = loadPanel();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-launcher]").click();
    await flush();
    const [timer] = runtime.intervals.values();
    panel.querySelector("[data-soaa-launcher]").click();
    assert.equal(runtime.intervals.size, 0);
    timer.callback();
    await flush();
    assert.equal(runtime.calls.filter((message) => message.type === "soaa:study:panel-state").length, 1);
  });

  it("usa fallback para nota recusada sem mensagem, confirma nota enfileirada e preserva erro sem mensagem", async () => {
    let noteCall = 0;
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" } },
      "soaa:study:note": () => { noteCall += 1; return noteCall === 1 ? { ok: false } : { ok: true, queued: true }; },
      "soaa:focus:command": { ok: false }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-note]").value = "Primeira nota";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Não foi possível salvar a nota/);
    assert.equal(panel.querySelector("[data-soaa-note]").value, "Primeira nota");
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Nota salva na fila offline/);
    assert.equal(panel.querySelector("[data-soaa-note]").value, "");
    panel.querySelector("[data-soaa-focus-start]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /não confirmou o comando/);
  });

  it("aplica fallback de estado quando a ponte lança erro vazio e ignora duração zero ao retomar", async () => {
    const runtime = loadPanel({ videoDuration: 0, responses: { "soaa:study:panel-state": () => { throw ""; } } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    assert.match(shadow(runtime).querySelector("[data-soaa-status]").textContent, /SOAA offline/);
    shadow(runtime).querySelector("[data-soaa-resume]").click();
    assert.equal(runtime.video.currentTime, 42);
  });

  it("usa modo e status padrão, trata respostas vazias e envia IDs opcionais nulos", async () => {
    const runtime = loadPanel({ href: "https://www.youtube.com/watch?v=calculo-1", responses: {
      "soaa:study:panel-state": { ok: true, connected: true, focus: { status: "running", remainingSeconds: 900 } },
      "soaa:focus:command": { ok: true }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.match(panel.querySelector("[data-soaa-focus-state]").textContent, /Pomodoro · 15:00/);
    panel.querySelector("[data-soaa-focus-pause]").click();
    await flush();
    const command = runtime.calls.find((message) => message.type === "soaa:focus:command");
    assert.equal(command.mode, "pomodoro");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Comando enviado ao SOAA/);
    panel.querySelector("[data-soaa-note]").value = "Nota sem playlist";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    const note = runtime.calls.find((message) => message.type === "soaa:study:note");
    assert.equal(note.payload.playlistId, null);
    runtime.dom.window.close();
    const blankStatus = loadPanel({ responses: { "soaa:study:panel-state": { ok: true, connected: true, focus: { status: "" } } } });
    shadow(blankStatus).querySelector("[data-soaa-launcher]").click();
    await flush();
    assert.match(shadow(blankStatus).querySelector("[data-soaa-focus-state]").textContent, /Pomodoro · pronto/);
    blankStatus.dom.window.close();
    const paused = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, focus: { status: "paused" } },
      "soaa:focus:command": () => { throw ""; }
    } });
    shadow(paused).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(paused).querySelector("[data-soaa-focus-resume]").click();
    await flush();
    assert.equal(paused.calls.find((message) => message.type === "soaa:focus:command").mode, "pomodoro");
    assert.match(shadow(paused).querySelector("[data-soaa-status]").textContent, /Falha ao enviar comando/);
  });

  it("apresenta resposta sem corpo e fallback ao salvar nota após rejeição vazia", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": {},
      "soaa:study:note": () => { throw ""; }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Não foi possível carregar o contexto/);
    panel.querySelector("[data-soaa-note]").value = "Tentar depois";
    panel.querySelector("[data-soaa-save-note]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Falha ao salvar a nota/);
    assert.equal(panel.querySelector("[data-soaa-note]").value, "Tentar depois");
  });

  it("retoma de checkpoint quando o player ainda não informa duração", async () => {
    const runtime = loadPanel({ videoDuration: 0, responses: { "soaa:study:panel-state": { ok: true, connected: true, resumeSeconds: 125 } } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(runtime).querySelector("[data-soaa-resume]").click();
    assert.equal(runtime.video.currentTime, 125);
    assert.match(shadow(runtime).querySelector("[data-soaa-status]").textContent, /Retomado em 02:05/);
  });

  it("lê o título da playlist visível e usa vazio quando o painel lateral não tem título", async () => {
    const runtime = loadPanel({
      videoMarkup: "<div id='movie_player'><video class='html5-main-video'></video></div><ytd-playlist-panel-renderer><div id='title'>  Curso de Cálculo I  </div></ytd-playlist-panel-renderer>"
    });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const request = runtime.calls.find((message) => message.type === "soaa:study:panel-state");
    assert.equal(request.video.playlistTitle, "Curso de Cálculo I");
    assert.equal(request.video.playlistId, "playlist-1");
    runtime.window.close();

    const blank = loadPanel({
      videoMarkup: "<div id='movie_player'><video class='html5-main-video'></video></div><ytd-playlist-panel-renderer><div id='title'>   </div></ytd-playlist-panel-renderer>"
    });
    shadow(blank).querySelector("[data-soaa-launcher]").click();
    await flush();
    const blankRequest = blank.calls.find((message) => message.type === "soaa:study:panel-state");
    assert.equal(blankRequest.video.playlistTitle, "");
  });
});
