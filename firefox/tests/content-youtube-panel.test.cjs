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

function loadPanel({ prefs = {}, href = "https://www.youtube.com/watch?v=calculo-1&list=playlist-1", responses = {}, videoMarkup = "<div id='movie_player'><video class='html5-main-video'></video></div>", videoTime = 42, videoDuration = 600, title = "Cálculo I - YouTube" } = {}) {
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
  const browser = { runtime: { id: "soaa-test", sendMessage(message) {
    calls.push(message);
    const response = responses[message.type];
    return Promise.resolve(typeof response === "function" ? response(message) : response ?? { ok: true });
  } } };
  let receive;
  browser.storage = { local: { get: async () => ({...prefs}), set: async data => Object.assign(prefs,data) } };
  browser.runtime.onMessage = { addListener(fn) { receive = fn; }, removeListener() { receive = null; } };
  browser.receive = (...args) => receive?.(...args);
  const sandbox = {
    browser, document: window.document, window, location: window.location, URL, Number, Math, Date, String,
    setInterval(callback, delay) { const id = nextInterval++; intervals.set(id, { callback, delay }); return id; },
    clearInterval(id) { if (intervals.delete(id)) clearedIntervals += 1; },
    console
  };
  const source = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, "utf8") : "";
  vm.runInNewContext(source, sandbox, { filename: scriptPath });
  active = { dom, window, video, browser, calls, intervals, clearedIntervals: () => clearedIntervals, setHref: (value) => { window.history.pushState({}, "", value); window.document.dispatchEvent(new window.Event("yt-navigate-finish")); } };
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

  if (!root.includes("chromium-edge")) it("orienta a atualizar uma aula que perdeu o canal da extensão", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: false, error: "Could not establish connection. Receiving end does not exist." }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    assert.match(shadow(runtime).querySelector("[data-soaa-status]").textContent, /F5.*about:addons/);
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

  it("carrega cursos e matérias do SOAA no painel e confirma o vínculo salvo para vídeo e playlist", async () => {
    const catalog = {
      subjects: [{ id: 4, name: "Cálculo" }, { id: 5, name: "Física" }],
      courses: [{ id: 9, name: "Engenharia" }, { id: 10, name: "Computação" }]
    };
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: catalog.subjects[0], course: catalog.courses[0], ...catalog },
      "soaa:study:associate": { ok: true }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    const courseSelect = panel.querySelector("[data-soaa-course-select]");
    const subjectSelect = panel.querySelector("[data-soaa-subject-select]");
    assert.equal(panel.querySelector('label[for="soaa-panel-course"]').textContent.trim(), "Curso");
    assert.equal(panel.querySelector('label[for="soaa-panel-subject"]').textContent.trim(), "Matéria");
    assert.deepEqual(Array.from(courseSelect.options, (option) => option.textContent), ["Selecione", "Engenharia", "Computação"]);
    assert.deepEqual(Array.from(subjectSelect.options, (option) => option.textContent), ["Selecione", "Cálculo", "Física"]);
    assert.equal(courseSelect.value, "9");
    assert.equal(subjectSelect.value, "4");

    courseSelect.value = "10";
    subjectSelect.value = "5";
    subjectSelect.dispatchEvent(new runtime.window.Event("change"));
    await flush();
    const saved = runtime.calls.find((message) => message.type === "soaa:study:associate");
    assert.deepEqual({ ...saved.payload }, { videoId: "calculo-1", playlistId: null, subjectId: 5, courseId: 10, stepId: null });
    assert.equal(panel.querySelector("[data-soaa-course]").textContent, "Computação");
    assert.equal(panel.querySelector("[data-soaa-subject]").textContent, "Física");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Vínculo salvo no SOAA/);

    const [timer] = runtime.intervals.values();
    timer.callback();
    await flush();
    assert.equal(panel.querySelector("[data-soaa-subject-select]").options.length, 3);

    runtime.window.close();
    const playlist = loadPanel({
      href: "https://www.youtube.com/watch?list=playlist-1",
      responses: {
        "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
        "soaa:study:associate": { ok: true }
      }
    });
    shadow(playlist).querySelector("[data-soaa-launcher]").click();
    await flush();
    const playlistPanel = shadow(playlist);
    playlistPanel.querySelector("[data-soaa-subject-select]").value = "5";
    playlistPanel.querySelector("[data-soaa-course-select]").value = "";
    playlistPanel.querySelector("[data-soaa-subject-select]").dispatchEvent(new playlist.window.Event("change"));
    await flush();
    const playlistSaved = playlist.calls.find((message) => message.type === "soaa:study:associate");
    assert.deepEqual({ ...playlistSaved.payload }, { videoId: null, playlistId: "playlist-1", subjectId: 5, courseId: null, stepId: null });
    assert.equal(playlistPanel.querySelector("[data-soaa-course]").textContent, "Curso não associado");
    assert.equal(playlistPanel.querySelector("[data-soaa-subject]").textContent, "Física");
  });

  it("mostra vínculo enfileirado, demo e erro sem perder o contexto salvo", async () => {
    const catalog = {
      subject: { id: 4, name: "Cálculo" },
      course: { id: 9, name: "Engenharia" },
      subjects: [{ id: 4, name: "Cálculo" }, { id: 5, name: "Física" }],
      courses: [{ id: 9, name: "Engenharia" }, { id: 10, name: "Computação" }]
    };
    const queued = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
      "soaa:study:associate": { ok: false, queued: true, error: "SOAA offline" }
    } });
    shadow(queued).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(queued).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(queued).querySelector("[data-soaa-subject-select]").dispatchEvent(new queued.window.Event("change"));
    await flush();
    assert.match(shadow(queued).querySelector("[data-soaa-status]").textContent, /Vínculo salvo na fila offline/);
    assert.equal(shadow(queued).querySelector("[data-soaa-subject]").textContent, "Física");
    queued.window.close();

    const refused = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
      "soaa:study:associate": { ok: false, error: "Recusado pelo SOAA" }
    } });
    shadow(refused).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(refused).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(refused).querySelector("[data-soaa-subject-select]").dispatchEvent(new refused.window.Event("change"));
    await flush();
    assert.match(shadow(refused).querySelector("[data-soaa-status]").textContent, /Recusado pelo SOAA/);
    assert.equal(shadow(refused).querySelector("[data-soaa-subject-select]").value, "4");
    assert.equal(shadow(refused).querySelector("[data-soaa-subject]").textContent, "Cálculo");

    const demo = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, demo: true, connected: false, ...catalog },
      "soaa:study:associate": { ok: true, demo: true }
    } });
    shadow(demo).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(demo).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(demo).querySelector("[data-soaa-subject-select]").dispatchEvent(new demo.window.Event("change"));
    await flush();
    assert.match(shadow(demo).querySelector("[data-soaa-status]").textContent, /Modo demo/);
    assert.equal(shadow(demo).querySelector("[data-soaa-subject]").textContent, "Física");
  });

  it("trata recusa sem mensagem e exceções ao associar mantendo o vínculo anterior", async () => {
    const catalog = {
      subject: { id: 4, name: "Cálculo" },
      subjects: [{ id: 4, name: "Cálculo" }, { id: 5, name: "Física" }]
    };
    const refused = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
      "soaa:study:associate": { ok: false }
    } });
    shadow(refused).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(refused).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(refused).querySelector("[data-soaa-subject-select]").dispatchEvent(new refused.window.Event("change"));
    await flush();
    assert.match(shadow(refused).querySelector("[data-soaa-status]").textContent, /Não foi possível salvar o vínculo/);
    refused.window.close();

    const thrown = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
      "soaa:study:associate": () => { throw new Error("timeout ao associar"); }
    } });
    shadow(thrown).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(thrown).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(thrown).querySelector("[data-soaa-subject-select]").dispatchEvent(new thrown.window.Event("change"));
    await flush();
    assert.match(shadow(thrown).querySelector("[data-soaa-status]").textContent, /timeout ao associar/);
    assert.equal(shadow(thrown).querySelector("[data-soaa-subject]").textContent, "Cálculo");
    thrown.window.close();

    const empty = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, ...catalog },
      "soaa:study:associate": () => { throw ""; }
    } });
    shadow(empty).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(empty).querySelector("[data-soaa-subject-select]").value = "5";
    shadow(empty).querySelector("[data-soaa-subject-select]").dispatchEvent(new empty.window.Event("change"));
    await flush();
    assert.match(shadow(empty).querySelector("[data-soaa-status]").textContent, /Falha ao salvar o vínculo/);
  });

  it("ignora entradas inválidas no catálogo e bloqueia associação sem matéria ou sem material", async () => {
    const runtime = loadPanel({ responses: { "soaa:study:panel-state": {
      ok: true, connected: true, subject: { id: 4, name: "Cálculo" },
      subjects: [null, { id: 4, name: "Cálculo" }, { id: 5 }, { name: "Sem id" }, { id: 6, name: "" }],
      courses: [{ id: 9 }, { id: 10, name: "Computação" }]
    } } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    assert.deepEqual(Array.from(panel.querySelector("[data-soaa-subject-select]").options, (option) => option.textContent), ["Selecione", "Cálculo"]);
    assert.deepEqual(Array.from(panel.querySelector("[data-soaa-course-select]").options, (option) => option.textContent), ["Selecione", "Computação"]);
    panel.querySelector("[data-soaa-subject-select]").value = "";
    panel.querySelector("[data-soaa-subject-select]").dispatchEvent(new runtime.window.Event("change"));
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Escolha uma matéria/);
    assert.equal(runtime.calls.some((message) => message.type === "soaa:study:associate"), false);
    runtime.window.close();

    const noTarget = loadPanel({
      href: "https://www.youtube.com/watch",
      responses: { "soaa:study:panel-state": {
        ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, subjects: [{ id: 4, name: "Cálculo" }]
      } }
    });
    shadow(noTarget).querySelector("[data-soaa-launcher]").click();
    await flush();
    shadow(noTarget).querySelector("[data-soaa-subject-select]").value = "4";
    shadow(noTarget).querySelector("[data-soaa-subject-select]").dispatchEvent(new noTarget.window.Event("change"));
    await flush();
    assert.match(shadow(noTarget).querySelector("[data-soaa-status]").textContent, /Sem vídeo ou playlist para associar/);
    assert.equal(noTarget.calls.some((message) => message.type === "soaa:study:associate"), false);
  });

  it("registra por que parei vinculado à aula, matéria e foco atual e limpa o campo", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" }, course: { id: 9, name: "Engenharia" }, focus: { mode: "deep_work", status: "running", remainingSeconds: 901 } },
      "soaa:study:note": { ok: true }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    const label = panel.querySelector('label[for="soaa-panel-stop-reason"]');
    const input = panel.querySelector("[data-soaa-stop-reason]");
    assert.match(label.textContent, /Por que parei/);
    assert.equal(label.getAttribute("for"), input.id);
    assert.equal(input.getAttribute("maxlength"), "240");
    input.value = "  Dúvida na derivada  ";
    panel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    const note = runtime.calls.find((message) => message.type === "soaa:study:note");
    assert.equal(note.payload.stopReason, "Dúvida na derivada");
    assert.equal(note.payload.note, "Dúvida na derivada");
    assert.equal(note.payload.content, "Dúvida na derivada");
    assert.equal(note.payload.url, "https://www.youtube.com/watch?v=calculo-1");
    assert.equal(note.payload.title, "Cálculo I");
    assert.equal(note.payload.videoId, "calculo-1");
    assert.equal(note.payload.playlistId, "playlist-1");
    assert.equal(note.payload.timestampSeconds, 42);
    assert.equal(note.payload.subjectId, 4);
    assert.equal(note.payload.roadmapId, 9);
    assert.deepEqual({ ...note.payload.focus }, { mode: "deep_work", status: "running", remainingSeconds: 901 });
    assert.equal(input.value, "");
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Por que parei salvo no SOAA/);
    runtime.window.close();
  });

  it("valida por que parei vazio e mostra erro visível mantendo o texto quando a ponte está indisponível", async () => {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true, focus: { mode: "pomodoro", status: "paused", remainingSeconds: 600 } },
      "soaa:study:note": { ok: false, queued: true, error: "SOAA HTTP 503" }
    } });
    shadow(runtime).querySelector("[data-soaa-launcher]").click();
    await flush();
    const panel = shadow(runtime);
    const input = panel.querySelector("[data-soaa-stop-reason]");
    panel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Digite por que parou/);
    assert.equal(runtime.calls.some((message) => message.type === "soaa:study:note"), false);
    input.value = "Pausa para almoço";
    panel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    const note = runtime.calls.find((message) => message.type === "soaa:study:note");
    assert.deepEqual({ ...note.payload.focus }, { mode: "pomodoro", status: "paused", remainingSeconds: 600 });
    assert.equal(note.payload.subjectId, null);
    assert.equal(note.payload.roadmapId, null);
    assert.equal(input.value, "Pausa para almoço");
    const status = panel.querySelector("[data-soaa-status]");
    assert.match(status.textContent, /SOAA offline.*motivo salvo localmente.*SOAA HTTP 503/);
    assert.match(status.className, /error/);
    runtime.window.close();
  });

  it("salva por que parei em demo e sem foco, mantendo IDs opcionais nulos", async () => {
    const demo = loadPanel({ href: "https://www.youtube.com/watch?v=calculo-1", responses: {
      "soaa:study:panel-state": { ok: true, demo: true, connected: false },
      "soaa:study:note": { ok: true, demo: true }
    } });
    shadow(demo).querySelector("[data-soaa-launcher]").click();
    await flush();
    const demoPanel = shadow(demo);
    demoPanel.querySelector("[data-soaa-stop-reason]").value = "Fim do bloco demo";
    demoPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    const demoNote = demo.calls.find((message) => message.type === "soaa:study:note");
    assert.deepEqual({ ...demoNote.payload.focus }, { mode: null, status: null, remainingSeconds: null });
    assert.equal(demoNote.payload.videoId, "calculo-1");
    assert.equal(demoNote.payload.playlistId, null);
    assert.equal(demoNote.payload.subjectId, null);
    assert.equal(demoNote.payload.roadmapId, null);
    assert.equal(demoPanel.querySelector("[data-soaa-stop-reason]").value, "");
    assert.match(demoPanel.querySelector("[data-soaa-status]").textContent, /Modo demo/);
    demo.window.close();

    const noVideo = loadPanel({ href: "https://www.youtube.com/watch?list=playlist-1", responses: {
      "soaa:study:panel-state": { ok: false, error: "SOAA offline" },
      "soaa:study:note": { ok: true }
    } });
    shadow(noVideo).querySelector("[data-soaa-launcher]").click();
    await flush();
    const noVideoPanel = shadow(noVideo);
    noVideoPanel.querySelector("[data-soaa-stop-reason]").value = "Sem player";
    noVideoPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    const noVideoNote = noVideo.calls.find((message) => message.type === "soaa:study:note");
    assert.equal(noVideoNote.payload.videoId, null);
    assert.equal(noVideoNote.payload.playlistId, "playlist-1");
    assert.deepEqual({ ...noVideoNote.payload.focus }, { mode: null, status: null, remainingSeconds: null });
    assert.match(noVideoPanel.querySelector("[data-soaa-status]").textContent, /Por que parei salvo no SOAA/);
    noVideo.window.close();
  });

  it("mostra fallback de falha ao salvar por que parei sem mensagem e mantém o texto", async () => {
    const queued = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true },
      "soaa:study:note": { ok: false, queued: true }
    } });
    shadow(queued).querySelector("[data-soaa-launcher]").click();
    await flush();
    const queuedPanel = shadow(queued);
    queuedPanel.querySelector("[data-soaa-stop-reason]").value = "Sem detalhe";
    queuedPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(queuedPanel.querySelector("[data-soaa-status]").textContent, /SOAA offline.*ponte indisponível/);
    assert.equal(queuedPanel.querySelector("[data-soaa-stop-reason]").value, "Sem detalhe");
    queued.window.close();

    const refused = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true },
      "soaa:study:note": { ok: false }
    } });
    shadow(refused).querySelector("[data-soaa-launcher]").click();
    await flush();
    const refusedPanel = shadow(refused);
    refusedPanel.querySelector("[data-soaa-stop-reason]").value = "Recusado";
    refusedPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(refusedPanel.querySelector("[data-soaa-status]").textContent, /Não foi possível salvar por que parei/);
    assert.equal(refusedPanel.querySelector("[data-soaa-stop-reason]").value, "Recusado");
    refused.window.close();

    const empty = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true },
      "soaa:study:note": () => undefined
    } });
    shadow(empty).querySelector("[data-soaa-launcher]").click();
    await flush();
    const emptyPanel = shadow(empty);
    emptyPanel.querySelector("[data-soaa-stop-reason]").value = "Sem corpo";
    emptyPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(emptyPanel.querySelector("[data-soaa-status]").textContent, /Não foi possível salvar por que parei/);
    empty.window.close();

    const thrown = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true },
      "soaa:study:note": () => { throw new Error("timeout no motivo"); }
    } });
    shadow(thrown).querySelector("[data-soaa-launcher]").click();
    await flush();
    const thrownPanel = shadow(thrown);
    thrownPanel.querySelector("[data-soaa-stop-reason]").value = "Timeout";
    thrownPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(thrownPanel.querySelector("[data-soaa-status]").textContent, /SOAA offline.*timeout no motivo/);
    assert.equal(thrownPanel.querySelector("[data-soaa-stop-reason]").value, "Timeout");
    thrown.window.close();

    const blankError = loadPanel({ responses: {
      "soaa:study:panel-state": { ok: true, connected: true },
      "soaa:study:note": () => { throw ""; }
    } });
    shadow(blankError).querySelector("[data-soaa-launcher]").click();
    await flush();
    const blankPanel = shadow(blankError);
    blankPanel.querySelector("[data-soaa-stop-reason]").value = "Erro vazio";
    blankPanel.querySelector("[data-soaa-save-stop-reason]").click();
    await flush();
    assert.match(blankPanel.querySelector("[data-soaa-status]").textContent, /SOAA offline.*Falha ao salvar por que parei/);
    blankError.window.close();
  });
});

it("salva a playlist ou ambos com a matéria já selecionada", async () => {
  const runtime = loadPanel({ responses: {
    "soaa:study:panel-state": { ok: true, connected: true, subject: { id: 4, name: "Cálculo" } }
  } });
  const panel = shadow(runtime);
  panel.querySelector("[data-soaa-launcher]").click();
  await flush();
  for (const scope of ["playlist", "both"]) {
    panel.querySelector("[data-scope]").value = scope;
    panel.querySelector("[data-save-scope]").click();
    await flush();
    const result = runtime.calls.filter(m => m.type === "soaa:study:associate").at(-1);
    assert.equal(result.payload.playlistId, "playlist-1");
    assert.equal(result.payload.videoId, scope === "both" ? "calculo-1" : null);
  }
  runtime.window.close();
});

it("orienta recarregar a aba e interrompe consultas após atualização da extensão", async () => {
  const runtime = loadPanel({ responses: {
    "soaa:study:panel-state": () => { throw new Error("Extension context invalidated."); }
  } });
  const panel = shadow(runtime);
  panel.querySelector("[data-soaa-launcher]").click();
  await flush();
  assert.equal(runtime.intervals.size, 0);
  assert.match(panel.querySelector("[data-soaa-status]").textContent, /Recarregue a aba/);
  runtime.window.close();
});

it("não envia ao painel sem runtime e aceita rejeição textual de contexto inválido", async () => {
  for (const missing of [true, false]) {
    const runtime = loadPanel({ responses: {
      "soaa:study:panel-state": () => Promise.reject("Extension context invalidated.")
    } });
    if (missing) runtime.browser.runtime = undefined;
    const panel = shadow(runtime);
    panel.querySelector("[data-soaa-launcher]").click();
    await flush();
    assert.equal(runtime.calls.length, missing ? 0 : 1);
    assert.equal(runtime.intervals.size, 0);
    assert.match(panel.querySelector("[data-soaa-status]").textContent, /Recarregue a aba/);
    runtime.window.close();
  }
});

it("move o SOAA, lembra a posição, oculta e restaura pelo popup", async () => {
  const prefs = {};
  const r = loadPanel({prefs});
  await flush();
  const root = shadow(r);
  const dock = root.querySelector(".dock");
  const grip = root.querySelector("[data-move]");
  const pointer = (name,x,y) => grip.dispatchEvent(new r.window.PointerEvent(name,{clientX:x,clientY:y,pointerId:2}));
  pointer("pointerdown",10,10);
  pointer("pointermove",140,90);
  pointer("pointerup",140,90);
  assert.equal(dock.style.left,"130px");
  assert.equal(dock.style.top,"80px");
  root.querySelector("[data-soaa-launcher]").click();
  root.querySelector("[data-hide]").click();
  assert.ok(dock.hidden);
  assert.equal(r.intervals.size,0);
  r.window.close();
  const next = loadPanel({prefs});
  await flush();
  const saved = shadow(next).querySelector(".dock");
  assert.equal(saved.hidden,true);
  next.browser.receive({type:"unrelated"});
  assert.equal(saved.style.top,"80px");
  next.browser.receive({type:"soaa:study:show-panel"},{},result=>assert.equal(result.ok,true));
  assert.equal(saved.hidden,false);
  assert.equal(shadow(next).querySelector(".panel").hidden,false);
  Object.defineProperty(next.window.document,"fullscreenElement",{value:next.video,configurable:true});
  next.window.document.dispatchEvent(new next.window.Event("fullscreenchange"));
  assert.equal(saved.hidden,true);
  assert.equal(next.intervals.size,0);
  next.browser.receive({type:"soaa:study:show-panel"},{},result=>assert.match(result.error,/tela cheia/));
  Object.defineProperty(next.window.document,"fullscreenElement",{value:null});
  next.window.document.dispatchEvent(new next.window.Event("fullscreenchange"));
  assert.equal(saved.hidden,false);
  const grip2=saved.querySelector("[data-move]");
  grip2.dispatchEvent(new next.window.KeyboardEvent("keydown",{key:"ArrowDown"}));
  assert.equal(saved.style.top,"96px");
  next.window.innerWidth=96;
  next.window.dispatchEvent(new next.window.Event("resize"));
  assert.ok(parseFloat(saved.style.left)<96);
  next.window.close();
});

it("limita o painel ao mover para baixo, ignora outros ponteiros e suporta voltar à página", async () => {
  const r = loadPanel({prefs:{soaaYoutubeDock:{x:900,y:710}}});
  await flush();
  const root=shadow(r);
  const grip=root.querySelector("[data-move]");
  assert.equal(root.querySelector(".panel").style.top,"auto");
  const send=(type,id,button=0)=>grip.dispatchEvent(new r.window.PointerEvent(type,{button,pointerId:id}));
  send("pointerdown",1,2);
  send("pointermove",1);
  send("pointerup",1);
  send("pointerdown",2);
  send("pointermove",3);
  send("pointerup",3);
  send("pointercancel",2);
  grip.dispatchEvent(new r.window.KeyboardEvent("keydown",{key:"Escape"}));
  assert.equal(root.querySelector(".dock").style.top,"710px");
  for(let i=0;i<2;i++) r.browser.receive({type:"soaa:study:show-panel"},{},result=>assert.ok(result.ok));
  assert.equal(r.intervals.size,1);
  r.window.dispatchEvent(new r.window.PageTransitionEvent("pagehide",{persisted:true}));
  assert.ok(shadow(r));
  r.setHref("https://www.youtube.com/");
  r.window.dispatchEvent(new r.window.Event("resize"));
  assert.equal(r.browser.receive({type:"soaa:study:show-panel"}),undefined);
  r.window.close();
});
