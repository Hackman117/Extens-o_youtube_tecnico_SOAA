"use strict";

/**
 * Recorte exclusivo otaia — `content.js` da extensão Firefox.
 * Antes deste arquivo o script (450 linhas, declarado no manifest como
 * content script de youtube.com) não era carregado por teste algum: a
 * cobertura era NÃO MEDIDA. Os casos dirigem os dois contratos reais do
 * script — as mensagens `soaa:scan` / `soaa:scan-history` respondidas por
 * `sendResponse` e o tique de 5 s que fala com o background.
 */

const { afterEach, beforeEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content.js");
let harness;

/** Os seletores são o contrato com o DOM do YouTube: mudá-los deve quebrar aqui. */
const SEL = {
  playlist: "ytd-playlist-video-renderer",
  panel: "ytd-playlist-panel-video-renderer",
  history: "ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-rich-item-renderer",
  link: 'a#video-title, a#wc-endpoint, a[href*="watch?v="]',
  historyLink: 'a#video-title, a#video-title-link, a[href*="watch?v="]',
  title: "#video-title, #video-title-link, span#video-title",
  historyTitle: "#video-title, #video-title-link, h3",
  duration: "#time-status span, #time-status, ytd-thumbnail-overlay-time-status-renderer span, ytd-thumbnail-overlay-time-status-renderer, #length-text",
  progress: "ytd-thumbnail-overlay-resume-playback-renderer #progress, #progress.ytd-thumbnail-overlay-resume-playback-renderer",
  badge: '[aria-label*="Assistido" i], [aria-label*="Watched" i], [overlay-style="WATCHED"]',
  header: "ytd-playlist-header-renderer",
  panelHeader: "ytd-playlist-panel-renderer",
  headerTitle: "h1, #title, ytd-playlist-header-renderer #title",
  headerChannel: "#channel-name a, #owner #channel-name a, ytd-playlist-header-renderer #channel-name a, a.yt-simple-endpoint[href*='/@']",
  watchTitle: "h1.ytd-watch-metadata #title, ytd-watch-metadata #title",
  watchChannel: "ytd-watch-metadata #owner #channel-name a, #owner #channel-name a, #channel-name a",
  video: "video.html5-main-video"
};

function el({ text = "", href = null, title = null, width = null, subs = {} } = {}) {
  return {
    textContent: text,
    href,
    style: width === null ? {} : { width },
    getAttribute(name) {
      if (name === "href") return href;
      return title;
    },
    querySelector(selector) { return subs[selector] ?? null; }
  };
}

/** Item de playlist com link, título, duração e marcação de progresso opcionais. */
function item({ id = "v1", title = "Aula", duration = "10:00", width = null, badge = false, withLink = true, withTitle = true } = {}) {
  const subs = {};
  if (withLink) subs[SEL.link] = el({ href: `https://www.youtube.com/watch?v=${id}` });
  if (withTitle) subs[SEL.title] = el({ text: title });
  if (duration !== null) subs[SEL.duration] = el({ text: duration });
  if (width !== null) subs[SEL.progress] = el({ width });
  if (badge) subs[SEL.badge] = el({ text: "Assistido" });
  return el({ subs });
}

function historyItem({ id = "h1", title = "Assistido", withLink = true, withTitle = true, href = `https://www.youtube.com/watch?v=${id}` } = {}) {
  const subs = {};
  if (withLink) subs[SEL.historyLink] = el({ href });
  if (withTitle) subs[SEL.historyTitle] = el({ text: title });
  return el({ subs });
}

function videoNode({ duration = 100, currentTime = 0, paused = false, ended = false, readyState = 4 } = {}) {
  return { duration, currentTime, paused, ended, readyState };
}

/** Resumo textual de um tique enviado — evita comparar objetos criados dentro do vm. */
const tickText = (message) => (message ? `${message.type}|${message.video.id}|${message.video.title}|${message.video.position}|${message.video.durationSeconds}` : null);

function loadContent({
  href = "https://www.youtube.com/playlist?list=PL1",
  title = "Curso Técnico - YouTube",
  one = {},
  all = {},
  scrollHeight = 900,
  innerHeight = 800,
  clockStep = 1000,
  sendMessage = async () => ({ ok: true })
} = {}) {
  let currentHref = href;
  let hidden = false;
  let clock = 1000;
  const scrolls = [];
  const sent = [];
  const intervals = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const messageListeners = [];
  const timers = [];
  let nextId = 1;

  const queryAll = (selector) => {
    const value = all[selector];
    const list = typeof value === "function" ? value() : value;
    return Array.isArray(list) ? list : [];
  };

  const fakeDocument = {
    title,
    get hidden() { return hidden; },
    documentElement: { scrollHeight },
    querySelector(selector) { const value = one[selector]; return value === undefined ? null : value; },
    querySelectorAll: queryAll,
    addEventListener(type, callback) { documentListeners.set(type, callback); }
  };

  const fakeWindow = {
    innerHeight,
    scrollY: 0,
    scrollBy(dx, dy) { scrolls.push({ dx, dy }); fakeWindow.scrollY += dy; },
    scrollTo(x, y) { scrolls.push({ to: [x, y] }); fakeWindow.scrollY = y; },
    addEventListener(type, callback) { windowListeners.set(type, callback); },
    setInterval(callback, delay) { const id = nextId++; intervals.set(id, { callback, delay }); return id; },
    clearInterval(id) { intervals.delete(id); }
  };

  const browser = {
    runtime: {
      sendMessage: async (message) => {
        sent.push(message);
        return sendMessage(message);
      },
      onMessage: { addListener(callback) { messageListeners.push(callback); } }
    }
  };

  class ClockDate extends Date {
    static now() { clock += clockStep; return clock; }
  }

  const sandbox = {
    browser,
    document: fakeDocument,
    window: fakeWindow,
    location: {
      get href() { return currentHref; },
      get pathname() { return new URL(currentHref).pathname; },
      get search() { return new URL(currentHref).search; },
      set href(value) { currentHref = value; }
    },
    URL, URLSearchParams, Set, Map, Number, Math, String, Boolean, Object, Array, JSON, Promise, Date: ClockDate, Error,
    setTimeout(callback, ms) { timers.push(ms); queueMicrotask(callback); return nextId++; },
    clearTimeout() {}
  };

  vm.runInNewContext(fs.readFileSync(scriptPath, "utf8"), sandbox, { filename: scriptPath });

  const respond = (message) => new Promise((resolve) => {
    messageListeners[0](message, {}, resolve);
  });

  harness = {
    document: fakeDocument, intervals, messageListeners, one, respond, scrolls, sent, timers,
    tick: () => intervals.get(1).callback(),
    setHidden: (value) => { hidden = value; },
    setHref: (value) => { currentHref = value; },
    setTitle: (text) => { one[SEL.watchTitle] = el({ text }); },
    setVideo: (node) => { one[SEL.video] = node; },
    fire: (target, type) => (target === "window" ? windowListeners : documentListeners).get(type)()
  };
  return harness;
}

const settle = async (rounds = 8) => {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }
};

beforeEach(() => { harness = undefined; });
afterEach(() => { harness = undefined; });

describe("content.js do YouTube (Firefox) — lacunas (otaia)", () => {

  it("converte durações em h:mm:ss e mm:ss e recusa lives, estreias e lixo", async () => {
    const runtime = loadContent({
      all: { [SEL.playlist]: [
        item({ id: "a", title: "Longa", duration: "1:02:03" }),
        item({ id: "b", title: "Média", duration: " 12:34 " }),
        item({ id: "c", title: "Ao vivo", duration: "AO VIVO" }),
        item({ id: "d", title: "Estreia", duration: "Premiere" }),
        item({ id: "e", title: "Sem texto", duration: "" }),
        item({ id: "f", title: "Lixo", duration: "duração" }),
        item({ id: "g", title: "Sem nó de duração", duration: null })
      ] }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.ok, true);
    assert.equal(answer.payload.source, "youtube-tecnico-soaa");
    assert.equal(answer.payload.version, 1);
    assert.equal(answer.payload.page.kind, "playlist");
    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.durationSeconds)), [3723, 754, null, null, null, null, null]);
    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.position)), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual({ ...answer.payload.videos[0] }, {
      id: "a", title: "Longa", durationSeconds: 3723, watched: false, progressPercent: null, position: 0,
      url: "https://www.youtube.com/watch?v=a"
    });
    assert.equal(typeof answer.payload.exportedAt, "string");
  });

  it("normaliza o espaço do título e descarta itens sem link, sem id ou repetidos", async () => {
    const runtime = loadContent({
      all: { [SEL.playlist]: [
        el({ subs: { [SEL.title]: el({ text: "Órfão" }) } }),
        el({ subs: { [SEL.link]: el({ href: "https://www.youtube.com/feed" }), [SEL.title]: el({ text: "Sem vídeo" }) } }),
        item({ id: "v1", title: "  Muitos   espaços  aqui  " }),
        item({ id: "v1", title: "Repetida" })
      ] }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.payload.videos.length, 1);
    assert.equal(answer.payload.videos[0].title, "Muitos espaços aqui");
    assert.equal(answer.payload.videos[0].id, "v1");
  });

  it("lê o id em link youtu.be, o título no atributo ou no link e descarta link sem código ou quebrado", async () => {
    const peloAtributo = item({ id: "t1", withTitle: false });
    peloAtributo.querySelector = (selector) => (selector === SEL.link
      ? el({ href: "https://youtu.be/t1", title: "  Título pelo atributo  " })
      : null);

    const peloTexto = item({ id: "t2", withTitle: false });
    peloTexto.querySelector = (selector) => (selector === SEL.link
      ? el({ href: "https://youtu.be/t2", text: "Título pelo texto" })
      : null);

    const semPropriedadeHref = item({ id: "t3" });
    semPropriedadeHref.querySelector = (selector) => (selector === SEL.link
      ? { textContent: "", href: undefined, style: {}, getAttribute: (name) => (name === "href" ? "https://youtu.be/SHORT3" : null) }
      : el({ text: "Aula t3" }));

    const semTitulo = item({ id: "t4", withTitle: false });
    semTitulo.querySelector = (selector) => (selector === SEL.link ? el({ href: "https://youtu.be/t4" }) : null);

    /** Link youtu.be sem código e endereço que o construtor URL recusa: os dois somem. */
    const semCodigo = item({ id: "t5", withTitle: false });
    semCodigo.querySelector = (selector) => (selector === SEL.link
      ? el({ href: "https://youtu.be/", text: "Sem código de vídeo" })
      : null);

    const enderecoQuebrado = item({ id: "t6", withTitle: false });
    enderecoQuebrado.querySelector = (selector) => (selector === SEL.link
      ? el({ href: "http://[", text: "Endereço quebrado" })
      : null);

    const runtime = loadContent({ all: { [SEL.playlist]: [peloAtributo, peloTexto, semPropriedadeHref, semTitulo, semCodigo, enderecoQuebrado] } });
    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.deepEqual(Array.from(answer.payload.videos.map((video) => `${video.id}=${video.title}`)), [
      "t1=Título pelo atributo",
      "t2=Título pelo texto",
      "SHORT3=Aula t3"
    ]);
  });

  it("lê o percentual da barra, do selo Assistido ou de nada", async () => {
    const runtime = loadContent({
      all: { [SEL.playlist]: [
        item({ id: "p1", width: "72%" }),
        item({ id: "p2", width: "0%", badge: true }),
        item({ id: "p3", width: "140%" }),
        item({ id: "p4", width: "abc" }),
        item({ id: "p5" }),
        item({ id: "p6", badge: true })
      ] }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.progressPercent)), [72, 100, 100, null, null, 100]);
    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.watched)), [false, true, true, false, false, true]);
    assert.equal(answer.payload.playlist.videoCount, 6);
  });

  it("monta o cabeçalho da playlist com título e canal do renderer", async () => {
    const runtime = loadContent({
      one: {
        [SEL.header]: el({
          subs: {
            [SEL.headerTitle]: el({ text: "  Eletrotécnica 2026  " }),
            [SEL.headerChannel]: el({ text: "Canal do Professor" })
          }
        })
      },
      all: { [SEL.playlist]: [item({})] }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.deepEqual({ ...answer.payload.playlist }, {
      id: "PL1",
      title: "Eletrotécnica 2026",
      channel: "Canal do Professor",
      url: "https://www.youtube.com/playlist?list=PL1",
      videoCount: 1
    });
  });

  it("usa o cabeçalho do painel e cai para o título do documento quando o título vem vazio", async () => {
    const comPainel = loadContent({
      one: { [SEL.panelHeader]: el({ subs: { [SEL.headerTitle]: el({ text: "Painel lateral" }) } }) },
      all: { [SEL.playlist]: [] }
    });
    const respostaPainel = await comPainel.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaPainel.payload.playlist.title, "Painel lateral");
    assert.equal(respostaPainel.payload.playlist.channel, null);

    const semCabecalho = loadContent({ title: "Lista Direta", all: { [SEL.playlist]: [] } });
    const respostaDireta = await semCabecalho.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaDireta.payload.playlist.title, "Lista Direta");

    const comSufixo = loadContent({ title: "  Outra Lista - YouTube  ", all: { [SEL.playlist]: [] } });
    const respostaSufixo = await comSufixo.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaSufixo.payload.playlist.title, "Outra Lista");
  });

  it("usa o endereço atual como URL quando a página não tem parâmetro list", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/playlist?t=1&x=2",
      all: { [SEL.playlist]: [item({ id: "z" })] }
    });
    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.payload.playlist.id, null);
    assert.equal(answer.payload.playlist.url, "https://www.youtube.com/playlist?t=1");
    assert.equal(answer.payload.page.url, "https://www.youtube.com/playlist?t=1&x=2");
  });

  it("role a página até o fim e recolhe os itens que surgiram com loadAll", async () => {
    let calls = 0;
    const runtime = loadContent({
      all: {
        [SEL.playlist]: () => {
          calls += 1;
          return calls <= 2 ? [item({ id: "a" })] : [item({ id: "a" }), item({ id: "b" }), item({ id: "c" })];
        }
      }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: { loadAll: true } });

    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.id)), ["a", "b", "c"]);
    assert.equal(answer.payload.playlist.videoCount, 3);
    assert.ok(runtime.scrolls.filter((scroll) => scroll.dy === 720).length >= 2);
    assert.deepEqual(runtime.scrolls.at(-1).to, [0, 0]);
    assert.deepEqual(Array.from(runtime.timers).slice(0, 4), [420, 420, 420, 420]);
  });

  it("não rola a playlist quando a captura é rápida", async () => {
    const runtime = loadContent({ all: { [SEL.playlist]: [item({ id: "a" })] } });
    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.payload.videos.length, 1);
    assert.equal(runtime.scrolls.length, 0);
    assert.equal(runtime.timers.length, 0);
  });

  it("trata watch com lista lateral como watch-playlist e completa o id da lista", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=V1&list=PL9",
      all: {
        [SEL.playlist]: [item({ id: "da-pagina" })],
        [SEL.panel]: [item({ id: "p1", title: "Painel 1" }), item({ id: "p2", title: "Painel 2" })]
      },
      one: { [SEL.header]: el({ subs: { [SEL.headerTitle]: el({ text: "Lista do painel" }) } }) }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.payload.page.kind, "watch-playlist");
    assert.deepEqual(Array.from(answer.payload.videos.map((video) => video.id)), ["p1", "p2"]);
    assert.equal(answer.payload.playlist.id, "PL9");
    assert.equal(answer.payload.playlist.title, "Lista do painel");
  });

  it("lê o vídeo aberto: progresso do player, título e canal", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=V7",
      one: {
        [SEL.video]: videoNode({ duration: 200, currentTime: 150 }),
        [SEL.watchTitle]: el({ text: "Aula 7 - Termodinamica" }),
        [SEL.watchChannel]: el({ text: "Prof. Ana" })
      }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.equal(answer.payload.page.kind, "watch");
    assert.deepEqual({ ...answer.payload.videos[0] }, {
      id: "V7",
      title: "Aula 7 - Termodinamica",
      durationSeconds: 200,
      watched: false,
      progressPercent: 75,
      position: 0,
      url: "https://www.youtube.com/watch?v=V7"
    });
    assert.deepEqual({ ...answer.payload.playlist }, {
      id: null, title: "Aula 7 - Termodinamica", channel: "Prof. Ana", url: "https://www.youtube.com/watch?v=V7", videoCount: 1
    });
  });

  it("conclui o vídeo aberto a 95% e descarta duração inválida ou zero do player", async () => {
    const quase = loadContent({
      href: "https://www.youtube.com/watch?v=V8",
      one: { [SEL.video]: videoNode({ duration: 200.4, currentTime: 190 }) }
    });
    const respostaQuase = await quase.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaQuase.payload.videos[0].durationSeconds, 200);
    assert.equal(respostaQuase.payload.videos[0].progressPercent, 95);
    assert.equal(respostaQuase.payload.videos[0].watched, true);

    const quebrado = loadContent({
      href: "https://www.youtube.com/watch?v=V9",
      one: { [SEL.video]: { duration: Number.NaN, currentTime: 30, paused: true, ended: false, readyState: 0 } }
    });
    const respostaQuebrado = await quebrado.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaQuebrado.payload.videos[0].durationSeconds, null);
    assert.equal(respostaQuebrado.payload.videos[0].progressPercent, null);
    assert.equal(respostaQuebrado.payload.videos[0].watched, false);

    const zerado = loadContent({
      href: "https://www.youtube.com/watch?v=VA",
      one: { [SEL.video]: videoNode({ duration: 0, currentTime: 0 }) }
    });
    const respostaZerado = await zerado.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaZerado.payload.videos[0].durationSeconds, null);
    assert.equal(respostaZerado.payload.videos[0].progressPercent, null);
  });

  it("mantém o título da página e devolve lista vazia quando o watch não tem v", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?feature=share",
      one: { [SEL.watchTitle]: el({ text: "Página sem vídeo" }) }
    });
    const answer = await runtime.respond({ type: "soaa:scan", options: {} });

    assert.deepEqual(Array.from(answer.payload.videos), []);
    assert.equal(answer.payload.playlist.title, "Página sem vídeo");
    assert.equal(answer.payload.page.kind, "watch");
  });

  it("recusa páginas que não são playlist nem vídeo e páginas sem título", async () => {
    const fora = loadContent({ href: "https://www.youtube.com/feed/subscriptions", all: { [SEL.playlist]: [item({})] } });
    const resposta = await fora.respond({ type: "soaa:scan", options: {} });
    assert.equal(resposta.ok, false);
    assert.match(resposta.error, /Não encontrei uma playlist ou vídeo nesta página/);

    const semTitulo = loadContent({
      href: "https://www.youtube.com/watch?v=V1",
      title: " - YouTube",
      one: { [SEL.watchTitle]: el({ text: "" }) }
    });
    const respostaSemTitulo = await semTitulo.respond({ type: "soaa:scan", options: {} });
    assert.equal(respostaSemTitulo.ok, false);
    assert.match(respostaSemTitulo.error, /Não encontrei/);
  });

  it("responde ao histórico com itens únicos, ignorando quem não tem link ou título", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/feed/history",
      all: {
        [SEL.history]: [
          historyItem({ id: "h1" }),
          historyItem({ id: "h1", title: "Repetido" }),
          historyItem({ id: "h2", withLink: false }),
          historyItem({ id: "h3", withTitle: false }),
          historyItem({ id: "h4", title: "Grade" })
        ]
      }
    });

    const answer = await runtime.respond({ type: "soaa:scan-history", options: { maxScrollMs: 20000 } });

    assert.equal(answer.ok, true);
    assert.deepEqual(Array.from(answer.videos.map((video) => `${video.id}|${video.title}|${video.url}`)), [
      "h1|Assistido|https://www.youtube.com/watch?v=h1",
      "h4|Grade|https://www.youtube.com/watch?v=h4"
    ]);
    assert.ok(runtime.scrolls.length >= 3);
    assert.deepEqual(Array.from(runtime.timers).slice(0, 3), [450, 450, 450]);
  });

  it("interrompe a rolagem do histórico quando o prazo da mensagem vence", async () => {
    let calls = 0;
    const runtime = loadContent({
      href: "https://www.youtube.com/feed/history",
      scrollHeight: 100_000,
      clockStep: 9000,
      all: { [SEL.history]: () => { calls += 1; return [historyItem({ id: `h${calls}`, title: `Aula ${calls}` })]; } }
    });

    const answer = await runtime.respond({ type: "soaa:scan-history", options: {} });

    assert.equal(answer.ok, true);
    assert.equal(runtime.scrolls.length, 2);
    assert.equal(calls, 3);
    assert.deepEqual(Array.from(answer.videos.map((video) => video.id)), ["h3"]);
  });

  it("ignora mensagens sem tipo válido ou de outro assunto", async () => {
    const runtime = loadContent({ all: { [SEL.playlist]: [item({})] } });
    const listener = runtime.messageListeners[0];

    assert.equal(listener(null, {}, () => {}), undefined);
    assert.equal(listener({ type: 9 }, {}, () => {}), undefined);
    assert.equal(listener({ type: "soaa:outro" }, {}, () => {}), undefined);
    assert.equal(runtime.sent.length, 0);
  });

  it("envia o tique só a cada 15 segundos de avanço enquanto o vídeo toca", async () => {
    const video = videoNode({ duration: 600, currentTime: 4 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=V1",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Aula unica" }) }
    });

    runtime.tick();
    assert.equal(runtime.sent.length, 0, "abaixo de 5s nada é enviado");

    video.currentTime = 12;
    runtime.tick();
    assert.equal(runtime.sent.length, 0, "avanço menor que 15s não envia");

    video.currentTime = 20;
    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent[0]), "soaa:watch-tick|V1|Aula unica|20|600");

    video.currentTime = 24;
    runtime.tick();
    assert.equal(runtime.sent.length, 1);

    video.paused = true;
    video.currentTime = 40;
    runtime.tick();
    assert.equal(runtime.sent.length, 1, "pausado não conta como assistido");

    video.paused = false;
    video.ended = true;
    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|V1|Aula unica|40|600");
  });

  it("não deixa a posição retroceder quando o usuário revisa o começo", async () => {
    const video = videoNode({ duration: 300, currentTime: 120, readyState: 3 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=VR",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Revisao" }) }
    });

    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VR|Revisao|120|300");

    video.currentTime = 3;
    video.ended = true;
    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VR|Revisao|120|300");
  });

  it("troca o rastreador ao mudar de vídeo, descarregando o anterior", async () => {
    const video = videoNode({ duration: 100, currentTime: 30 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=A",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Aula A" }) }
    });

    runtime.tick();
    await settle();

    runtime.setHref("https://www.youtube.com/watch?v=B");
    runtime.setTitle("Aula B");
    video.currentTime = 8;
    runtime.tick();
    await settle();
    assert.deepEqual(runtime.sent.map(tickText), [
      "soaa:watch-tick|A|Aula A|30|100",
      "soaa:watch-tick|A|Aula A|30|100"
    ]);

    video.currentTime = 25;
    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|B|Aula B|25|100");
  });

  it("esquece o rastreador ao sair da página de vídeo", async () => {
    const video = videoNode({ duration: 100, currentTime: 20 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=VZ",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Aula Z" }) }
    });

    runtime.tick();
    await settle();
    assert.equal(runtime.sent.length, 1);

    runtime.setHref("https://www.youtube.com/playlist?list=PL1");
    runtime.tick();
    await settle();
    assert.equal(runtime.sent.length, 2);
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VZ|Aula Z|20|100");

    runtime.tick();
    await settle();
    assert.equal(runtime.sent.length, 2, "sem rastreador ativo nada mais é enviado");
  });

  it("descarrega ao esconder a aba, ignora aba visível e descarrega no pagehide", async () => {
    const video = videoNode({ duration: 100, currentTime: 20 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=VH",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Aula H" }) }
    });

    runtime.tick();
    await settle();
    assert.equal(runtime.sent.length, 1);

    video.currentTime = 24;
    runtime.tick();
    assert.equal(runtime.sent.length, 1, "avanço pequeno ainda não é enviado sozinho");

    runtime.setHidden(true);
    runtime.fire("document", "visibilitychange");
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VH|Aula H|24|100");

    runtime.setHidden(false);
    runtime.fire("document", "visibilitychange");
    await settle();
    assert.equal(runtime.sent.length, 2, "aba visível não descarrega");

    runtime.fire("window", "pagehide");
    await settle();
    assert.equal(runtime.sent.length, 3);
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VH|Aula H|24|100");
  });

  it("engole a falha do background e tenta de novo na volta seguinte", async () => {
    const video = videoNode({ duration: 100, currentTime: 20 });
    let recusas = 0;
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=VE",
      one: { [SEL.video]: video, [SEL.watchTitle]: el({ text: "Aula E" }) },
      sendMessage: async () => { recusas += 1; throw new Error("extensão recarregada"); }
    });

    runtime.tick();
    await settle();
    assert.equal(recusas, 1);

    video.currentTime = 40;
    runtime.tick();
    await settle();
    assert.equal(recusas, 2);
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VE|Aula E|40|100");
  });

  it("sem elemento de vídeo o tique não inventa progresso", async () => {
    const runtime = loadContent({ href: "https://www.youtube.com/watch?v=VN", one: {} });

    runtime.tick();
    await settle();
    assert.equal(runtime.sent.length, 0);

    runtime.setVideo(videoNode({ duration: 50, currentTime: 40 }));
    runtime.tick();
    await settle();
    assert.equal(tickText(runtime.sent.at(-1)), "soaa:watch-tick|VN|Curso Técnico|40|50");
  });

  it("registra o vídeo sem título nenhum quando o cabeçalho e a aba estão vazios", async () => {
    const video = videoNode({ duration: 100, currentTime: 20 });
    const runtime = loadContent({
      href: "https://www.youtube.com/watch?v=VT",
      title: "",
      one: { [SEL.video]: video }
    });

    runtime.tick();
    await settle();

    assert.equal(runtime.sent.length, 1);
    assert.equal(runtime.sent[0].video.title, null, "sem cabeçalho e sem título de aba o tique grava null");
    assert.equal(tickText(runtime.sent[0]), "soaa:watch-tick|VT|null|20|100");
  });

  it("responde erro quando o próprio scan lança dentro da ponte de mensagens", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/playlist?list=PL1",
      all: { [SEL.playlist]: () => { throw new Error("DOM indisponível"); } }
    });

    const answer = await runtime.respond({ type: "soaa:scan", options: {} });
    assert.equal(answer.ok, false);
    assert.match(answer.error, /DOM indisponível/);

    const historico = loadContent({
      href: "https://www.youtube.com/feed/history",
      all: { [SEL.history]: () => { throw new Error("histórico bloqueado"); } }
    });
    const respostaHistorico = await historico.respond({ type: "soaa:scan-history", options: {} });
    assert.equal(respostaHistorico.ok, false);
    assert.match(respostaHistorico.error, /histórico bloqueado/);
  });

  it("responde a uma mensagem sem options usando a coleta rápida e o prazo padrão", async () => {
    const runtime = loadContent({ all: { [SEL.playlist]: [item({ id: "v1", title: "Aula 1" })] } });

    const varredura = await runtime.respond({ type: "soaa:scan" });

    assert.equal(varredura.ok, true);
    assert.equal(varredura.payload.page.kind, "playlist");
    assert.deepEqual(Array.from(varredura.payload.videos.map((video) => video.id)), ["v1"]);
    assert.equal(runtime.scrolls.length, 0, "sem options a página não é rolada");

    const historico = loadContent({
      href: "https://www.youtube.com/feed/history",
      all: { [SEL.history]: [historyItem({ id: "h1" })] }
    });
    const lido = await historico.respond({ type: "soaa:scan-history" });

    assert.equal(lido.ok, true);
    assert.deepEqual(Array.from(lido.videos.map((video) => video.id)), ["h1"]);
    assert.ok(historico.scrolls.length >= 3, "sem prazo informado a rolagem usa o padrão de 20s");
  });

  it("traduz recusa que não chega como Error nas duas pontes de mensagem", async () => {
    const varredura = loadContent({ all: { [SEL.playlist]: () => { throw "varredura travada"; } } });
    const falhaLeitura = await varredura.respond({ type: "soaa:scan", options: {} });
    assert.equal(falhaLeitura.ok, false);
    assert.equal(falhaLeitura.error, "varredura travada", "a mensagem solta chega legível ao popup");

    const historico = loadContent({
      href: "https://www.youtube.com/feed/history",
      all: { [SEL.history]: () => { throw "histórico travado"; } }
    });
    const falhaHistorico = await historico.respond({ type: "soaa:scan-history", options: { maxScrollMs: 1 } });
    assert.equal(falhaHistorico.ok, false);
    assert.equal(falhaHistorico.error, "histórico travado");
  });

  it("descarta item de histórico cujo link não anuncia destino nenhum", async () => {
    const runtime = loadContent({
      href: "https://www.youtube.com/feed/history",
      all: { [SEL.history]: [
        historyItem({ id: "h1", title: "Assistida" }),
        historyItem({ id: "h2", href: null, title: "Sem destino" }),
        historyItem({ id: "h3", href: "", title: "Href vazio" })
      ] }
    });

    const answer = await runtime.respond({ type: "soaa:scan-history", options: { maxScrollMs: 1 } });

    assert.equal(answer.ok, true);
    assert.deepEqual(Array.from(answer.videos.map((video) => video.id)), ["h1"], "link sem href não vira vídeo");
    assert.deepEqual(Array.from(answer.videos.map((video) => video.url)), ["https://www.youtube.com/watch?v=h1"]);
  });
});
