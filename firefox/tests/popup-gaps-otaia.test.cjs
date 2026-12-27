"use strict";

/**
 * Recorte exclusivo otaia — ramos nunca executados de `popup.js`
 * (medição anterior: 100% linhas, 87,50% branches, 94,29% funções).
 *
 * A lista de alvos veio da análise do perfil V8 (`coverage-tmp/branches.mjs`),
 * não de suposição: cada caso abaixo provoca o caminho real pelo contrato
 * observável (mensagem para o background, mensagem para a aba, texto na tela),
 * incluindo a resposta `undefined`/`ok:false` do SOAA local e as recusas que
 * não chegam como `Error`.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

const API_PADRAO = {
  status: { ok: true, status: 200, data: { connected: true } },
  subjects: { ok: true, status: 200, data: [{ id: 4, name: "Cálculo" }] },
  courses: { ok: true, status: 200, data: [{ id: 9, title: "Mecatrônica", nodes: [{ id: 3, title: "Derivadas" }] }] },
  association: { ok: true, status: 200, data: { association: null } },
  "material-subject": { ok: true, status: 200, data: { subjectId: 4 } },
  "recent-context": { ok: true, status: 200, data: { materials: [] } },
  "resume-point": { ok: true, status: 200, data: { timestampCurrentSeconds: 125 } },
  "pdf/register": { ok: true, status: 200, data: { material: { id: 12, currentPage: 7, totalPages: 20 } } }
};

const ABA_YOUTUBE = {
  id: 7,
  url: "https://www.youtube.com/watch?v=v1&list=pl1",
  title: "Aula de Cálculo",
  cookieStoreId: "firefox-container-1"
};

const METADADOS_VIDEO = {
  url: "https://www.youtube.com/watch?v=v1&list=pl1",
  title: "Limites",
  videoId: "v1",
  playlistId: "pl1",
  currentTime: 120,
  duration: 600
};

const PAYLOAD_VIDEO = {
  page: { kind: "watch-playlist" },
  playlist: { id: "pl1", title: "Cálculo I", channel: "Universidade" },
  videos: [{ id: "v1", title: "Limites", durationSeconds: 600, watched: false }]
};

function createPopup({
  state = {},
  tab = ABA_YOUTUBE,
  tabMessages = {},
  api = {},
  permission = true,
  scriptResults = [],
  scriptError = null
} = {}) {
  dom?.window.close();
  const storage = structuredClone(state);
  const runtimeCalls = [];
  const tabCalls = [];
  const createdTabs = [];
  const scripts = [];
  const permissionRequests = [];
  const endpoints = { ...API_PADRAO, ...api };
  const browser = {
    storage: {
      local: {
        async get(keys) {
          if (typeof keys === "string") return { [keys]: storage[keys] };
          if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, storage[key]]));
          return { ...storage };
        },
        async set(patch) { Object.assign(storage, patch); },
        async remove(keys) { for (const key of keys) delete storage[key]; }
      },
      onChanged: { addListener() {} }
    },
    runtime: {
      async sendMessage(message) {
        runtimeCalls.push(message);
        if (message.type === "soaa:study:request") {
          const pathname = new URL(message.url).pathname.replace("/api/extension/", "");
          const value = endpoints[pathname] ?? endpoints[pathname.split("/").at(-1)];
          if (value instanceof Error) throw value;
          return typeof value === "function" ? value(message) : value ?? { ok: true, status: 200, data: {} };
        }
        const value = endpoints[message.type];
        if (value instanceof Error) throw value;
        return typeof value === "function" ? value(message) : value ?? { ok: true };
      }
    },
    tabs: {
      async query() { return tab ? [tab] : []; },
      async sendMessage(tabId, message) {
        tabCalls.push({ tabId, message });
        const value = tabMessages[message.type];
        if (value instanceof Error) throw value;
        return typeof value === "function" ? value(message) : value ?? null;
      },
      async create(input) { createdTabs.push(input); return input; }
    },
    contextualIdentities: { async get(id) { return { id, name: "Mecatrônica" }; } },
    scripting: { async executeScript(input) { scripts.push(input); if (scriptError) throw scriptError; return scriptResults; } },
    permissions: {
      async request(input) { permissionRequests.push(input); return permission; }
    },
    downloads: { async download(input) { (storage.downloads ||= []).push(input); return 1; } }
  };

  dom = new JSDOM(fs.readFileSync(path.join(root, "popup.html"), "utf8"), {
    url: "moz-extension://soaa/popup.html",
    runScripts: "outside-only"
  });
  const { window } = dom;
  const chromiumBuild = path.basename(root).includes("chromium");
  if (chromiumBuild) window.chrome = browser;
  else window.browser = browser;
  window.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
  const closeWindow = window.close.bind(window);
  window.close = () => { window.__closed = true; closeWindow(); };
  window.URL.createObjectURL = () => "blob:popup-test";
  window.URL.revokeObjectURL = () => {};

  for (const file of [...(chromiumBuild ? ["compat.js"] : []), "lib/store.js", "demo.js", "popup.js"]) {
    const fullPath = path.join(root, file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), dom.getInternalVMContext(), { filename: fullPath });
  }
  return { window, storage, runtimeCalls, tabCalls, createdTabs, scripts, permissionRequests };
}

async function settle(rounds = 8) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const el = (id) => dom.window.document.getElementById(id);
const statusText = () => el("status").textContent;
const leitura = (type) => (mensagens) => mensagens.filter((item) => item.message.type === type);
const scanMessages = (app) => leitura("soaa:scan")(app.tabCalls);
const buscaMensagem = (app, type) => app.runtimeCalls.filter((message) => message.type === type);

describe("popup.js da extensão Firefox — lacunas (otaia)", () => {

  it("ignora os materiais recentes quando o SOAA responde sem sucesso", async () => {
    createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "recent-context": { ok: false, status: 200, data: {} } }
    });
    await settle();

    assert.equal(el("recent-context").children.length, 0, "resposta ruim não desenha card de retomada");
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/);
  });

  it("dá rótulo e título alternativos a cada tipo de material recente", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: {
        "recent-context": {
          ok: true,
          status: 200,
          data: {
            materials: [
              { kind: "folha", title: "Apostila de cálculo", openUrl: "https://example.com/a" },
              { kind: "note", content: "resumo do capítulo três ".repeat(6), openUrl: "https://example.com/b" },
              { kind: "bookmark", position: "p. 12", openUrl: "https://example.com/c" },
              { kind: "pdf", title: "Sem endereço" },
              { kind: "pdf", openUrl: "https://example.com/e" }
            ]
          }
        }
      }
    });
    await settle();

    const cards = [...el("recent-context").querySelectorAll("article")];
    assert.equal(cards.length, 4, "material sem endereço não entra na lista");
    assert.deepEqual(Array.from(cards, (card) => card.querySelector(".context-kind").textContent), [
      "Material", "Brain Dump", "Marcador", "Livro / PDF"
    ]);
    assert.match(cards[0].querySelector(".context-title").textContent, /^MaterialApostila de cálculo$/);
    assert.match(cards[1].textContent, /Anotação · resumo do capítulo três/);
    assert.match(cards[2].textContent, /Material · p\. 12/);
    assert.equal(cards[3].querySelector(".context-title").textContent, "Livro / PDFMaterial", "pdf conhecido sem título mostra só o rótulo genérico");

    cards[0].querySelector("button").click();
    await settle();
    assert.deepEqual(app.createdTabs.map((aba) => aba.url), ["https://example.com/a"]);
  });

  it("mostra a videoaula recente mesmo sem título e sem código", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "recent-context": { ok: true, status: 200, data: { materials: [], video: { timestampCurrentSeconds: 70 } } } }
    });
    await settle();

    const card = el("recent-context").querySelector("article");
    assert.equal(card.querySelector(".context-kind").textContent, "Videoaula");
    assert.match(card.textContent, /YouTube/);

    card.querySelector("button").click();
    await settle();
    assert.equal(new URL(app.createdTabs[0].url).searchParams.get("t"), "70s");
    assert.equal(new URL(app.createdTabs[0].url).searchParams.get("v"), "");
  });

  it("recupera matérias e cursos do cache quando o SOAA recusa as listas", async () => {
    createPopup({
      state: {
        cache_subjects: [{ id: 7, name: "Termodinâmica" }],
        cache_courses: [{ id: 5, title: "Química", nodes: [{ id: 2, title: "Mols" }] }]
      },
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: {
        subjects: { ok: false, status: 500, data: {} },
        courses: { ok: false, status: 500, data: {} }
      }
    });
    await settle();

    const materias = [...el("study-video-subject").options].map((opcao) => opcao.textContent);
    assert.deepEqual(materias, ["Sem matéria vinculada", "Termodinâmica"]);
    assert.deepEqual([...el("study-course").options].map((opcao) => opcao.textContent), [
      "Sem curso selecionado", "Química"
    ]);
    assert.equal(el("study-course-node").disabled, true, "sem curso escolhido a etapa fica travada");

    el("study-course").value = "5";
    el("study-course").dispatchEvent(new dom.window.Event("change"));
    await settle();
    assert.deepEqual([...el("study-course-node").options].map((opcao) => opcao.textContent), ["Escolha uma etapa", "Mols"]);
    assert.equal(el("study-course-node").disabled, false);
  });

  it("desiste do vínculo quando não há endereço para consultar ou a consulta não traz matéria", async () => {
    const semEndereco = createPopup({
      tabMessages: { "soaa:study:metadata": { ...METADADOS_VIDEO, url: "", playlistId: "" }, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } }
    });
    await settle();
    assert.equal(el("study-video-subject").value, "", "sem endereço não há vínculo a consultar");
    assert.equal(
      semEndereco.runtimeCalls.filter((message) => message.type === "soaa:study:request" && message.url.includes("material-subject")).length,
      0,
      "a chave vazia encerra a consulta antes de falar com o SOAA"
    );
    semEndereco.window.close();
    dom = undefined;

    const semMateria = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "material-subject": { ok: true, status: 200, data: {} } }
    });
    await settle();
    const consultas = semMateria.runtimeCalls
      .filter((message) => message.type === "soaa:study:request" && message.url.includes("material-subject"))
      .map((message) => new URL(message.url).searchParams.get("materialType"));
    assert.deepEqual(consultas, ["video", "playlist"], "vídeo e playlist são consultados pelo próprio endereço");
    assert.equal(el("study-video-subject").value, "", "resposta sem subjectId não inventa matéria");
    assert.equal(el("study-playlist-subject").value, "", "tampouco a lista lateral");
  });

  it("salva a posição de uma página sem título e usa a matéria escolhida", async () => {
    const app = createPopup({
      tab: { id: 11, url: "https://example.com/lecture?token=abc#nota", title: "" },
      api: { "soaa:study:bookmark": { ok: true } }
    });
    await settle();

    assert.equal(el("reading-tools").hidden, true, "página sem leitura de documento esconde as ferramentas");

    el("save-reading").click();
    await settle();
    const primeiro = buscaMensagem(app, "soaa:study:bookmark").at(-1);
    assert.deepEqual({ ...primeiro.payload }, {
      url: "https://example.com/lecture", title: "Página web", text: "", scrollY: 0, heading: "", subjectId: null
    }, "o endereço salvo perde o token, a âncora e o título da aba vazia");
    assert.equal(statusText(), "Posição de leitura salva no SOAA.");

    const app2 = createPopup({
      tab: { id: 12, url: "https://example.com/doces", title: "" },
      tabMessages: { "soaa:docs:metadata": { url: "https://example.com/doces", title: "", scrollY: 400, maxScrollY: 1000, heading: "" } },
      api: { "soaa:study:bookmark": { ok: true, queued: true } }
    });
    await settle();

    el("study-video-subject").value = "4";
    el("study-video-subject").dispatchEvent(new dom.window.Event("change"));
    await settle();

    el("save-reading").click();
    await settle();
    const segundo = buscaMensagem(app2, "soaa:study:bookmark").at(-1);
    assert.equal(segundo.payload.title, "", "título vazio não cai no título da aba porque a aba também está vazia");
    assert.equal(segundo.payload.scrollY, 400, "a posição lida da página é a gravada");
    assert.equal(segundo.payload.subjectId, 4);
    assert.equal(statusText(), "Posição guardada localmente para sincronizar.");
  });

  it("registra PDF com visualizador bloqueado e pede a página salva", async () => {
    const app = createPopup({
      tab: { id: 14, url: "https://example.com/livro.pdf", title: "Livro de cálculo" },
      tabMessages: { "soaa:pdf:metadata": { isPdf: true, url: "https://example.com/livro.pdf", title: "Livro", currentPage: null, pageNumber: undefined, totalPages: undefined, heading: "" } },
      api: { "pdf/register": { ok: true, status: 200, data: {} } }
    });
    await settle();

    assert.equal(el("study-page").value, "1", "sem página do app o campo começa na 1");
    assert.match(el("reading-position").textContent, /página undefined/, "o app respondeu sem material: nada de página inventada");
    assert.equal(el("reading-progress-bar").style.width, "0%", "sem total de páginas não há progresso");
    assert.equal(el("resume-reading").textContent, "Retomar página salva");

    el("resume-reading").click();
    await settle();
    const seek = leitura("soaa:pdf:seek")(app.tabCalls).at(-1);
    assert.equal(seek.message.pageNumber, 1, "página desconhecida vira a primeira");
    assert.equal(app.window.__closed, true, "retomar fecha o popup");
    app.window.close();
    dom = undefined;

    const recusado = createPopup({
      tab: { id: 15, url: "https://example.com/livro.pdf", title: "Livro" },
      tabMessages: { "soaa:pdf:metadata": new Error("o visualizador nativo bloqueia scripts") },
      scriptResults: [[]],
      api: { "pdf/register": { ok: false, status: 500, data: {} } }
    });
    await settle();
    assert.match(el("study-connection").textContent, /SOAA offline/, "registro recusado cai na fila local");
    assert.equal(el("study-page").value, "", "com o registro recusado a página continua em branco");
    assert.equal(recusado.scripts.length, 1, "o leitor de PDF é injetado uma única vez");
    assert.equal(leitura("soaa:pdf:metadata")(recusado.tabCalls).length, 2, "tentativa, injeção e nova leitura");
    assert.equal(
      buscaMensagem(recusado, "soaa:study:request").filter((message) => message.url.endsWith("/pdf/register")).length,
      1
    );
  });

  it("aproxima o PDF quando o visualizador não responde a nenhuma leitura", async () => {
    const app = createPopup({
      tab: { id: 16, url: "https://example.com/aula.pdf#page=7", title: "" },
      tabMessages: { "soaa:pdf:metadata": new Error("visualizador nativo") },
      scriptResults: [[]]
    });
    await settle();

    assert.match(el("study-connection").textContent, /visualizador bloqueado/, "avisa que a leitura é aproximada");
    assert.equal(el("study-page").value, "7", "a página vem do endereço quando o app não responde");
    assert.equal(app.scripts.length, 1, "injeta o leitor de PDF uma única vez");

    el("save-note").click();
    await settle();
    assert.deepEqual(buscaMensagem(app, "soaa:study:pdf-note"), [], "anotação vazia não é enviada");

    el("quick-note").value = "  ";
    el("save-note").click();
    await settle();
    assert.deepEqual(buscaMensagem(app, "soaa:study:pdf-note"), [], "espaço em branco não é anotação");

    el("quick-note").value = "capítulo 3";
    el("save-note").click();
    await settle();
    const nota = buscaMensagem(app, "soaa:study:pdf-note").at(-1);
    assert.equal(nota.payload.pageNumber, 7);
    assert.equal(statusText(), "Anotação salva no SOAA.");
  });

  it("avisa quando a anotação fica na fila local", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "soaa:study:note": { ok: true, queued: true } }
    });
    await settle();

    el("quick-note").value = "revê limites aos 12 min";
    el("save-note").click();
    await settle();

    assert.equal(statusText(), "SOAA offline: anotação salva na fila local.");
    assert.equal(el("status").dataset.tone, "ok");
    assert.equal(el("quick-note").value, "", "o campo é limpo depois do envio");
    assert.equal(buscaMensagem(app, "soaa:study:note").length, 1);
  });

  it("reescaneia a página quando o popup já estava pronto", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } }
    });
    await settle();
    assert.equal(scanMessages(app).length, 1);
    const contêiner = el("study-container").textContent;

    app.window.dispatchEvent(new app.window.CustomEvent("soaa:extension-demo-mode", { detail: { enabled: false } }));
    await settle();

    assert.equal(scanMessages(app).length, 2, "o reabrir do painel não duplica o painel de estudo, só relê a página");
    assert.equal(el("study-container").textContent, contêiner);
    assert.equal(scanMessages(app).at(-1).message.options.loadAll, false);
  });

  it("prepara nada quando o modo demonstração continua ligado", async () => {
    const app = createPopup({ state: { extensionDemoEnabled: true } });
    await settle();

    app.window.dispatchEvent(new app.window.CustomEvent("soaa:extension-demo-mode", { detail: { enabled: false } }));
    await settle();

    assert.equal(el("endpoint").value, "", "com o demo ligado o endpoint real não é carregado");
    assert.equal(scanMessages(app).length, 0, "nenhuma leitura de aba é pedida");
  });

  it("pede a permissão do arquivo local e traduz recusas de injeção", async () => {
    const local = createPopup({ tab: { id: 18, url: "file:///C:/docs/livro.pdf", title: "Livro" } });
    await settle();
    el("enable-current-site").click();
    await settle();
    if (path.basename(root) === "chromium-edge") {
      assert.equal(local.scripts.length, 0);
      assert.equal(local.runtimeCalls.some(m => m.url?.endsWith("/pdf/register")), false);
      assert.match(local.createdTabs.at(-1).url, /pdf-reader\.html/);
      assert.equal(el("reading-tools").hidden, true);
    } else {
      assert.deepEqual(local.permissionRequests.map((pedido) => pedido.origins.join("+")), ["file:///*"]);
      assert.deepEqual(Array.from(local.scripts.at(-1).files), ["content-docs.js", "content-pdf.js"]);
      assert.equal(el("enable-current-site").textContent, "Acompanhamento ativado neste site");
    }
    assert.equal(el("enable-current-site").disabled, false);
    local.window.close();
    dom = undefined;

    createPopup({ tab: { id: 19, url: "https://example.com/doc", title: "Doc" }, scriptError: "o visualizador recusou a injeção" });
    await settle();
    el("enable-current-site").click();
    await settle();
    assert.equal(el("enable-current-site").textContent, "Não foi possível ativar neste site.", "recusa sem mensagem usa o aviso padrão");
    assert.equal(el("enable-current-site").disabled, false);
    dom.window.close();
    dom = undefined;

    createPopup({ tab: { id: 20, url: "https://example.com/doc", title: "Doc" }, permission: false });
    await settle();
    el("enable-current-site").click();
    await settle();
    assert.equal(el("enable-current-site").textContent, "A permissão do site não foi concedida.");
  });

  it("diz que a aba não é do YouTube e não exporta nada sem leitura", async () => {
    const app = createPopup({ tab: { id: 21, url: "", title: "" } });
    await settle();

    assert.equal(el("page-kind").textContent, "Abra uma playlist ou um vídeo do YouTube.");
    assert.equal(statusText(), "Esta aba não é do YouTube.");

    el("save").click();
    el("download").click();
    el("send").click();
    await settle();
    assert.equal(app.storage.downloads, undefined, "nada é baixado sem payload");
    assert.equal(el("playlist-title").textContent, "—");

    el("quick-note").value = "anotação solta";
    el("save-note").click();
    await settle();
    assert.equal(statusText(), "Abra primeiro um material para vincular a anotação.");
    assert.equal(el("quick-note").value, "anotação solta", "sem material a anotação não é descartada");
  });

  it("recusa exportar quando a leitura não trouxe playlist", async () => {
    const app = createPopup({
      tabMessages: {
        "soaa:study:metadata": METADADOS_VIDEO,
        "soaa:scan": { ok: true, payload: { page: { kind: "other" }, videos: [], playlists: [] } }
      }
    });
    await settle();

    el("save").click();
    await settle();
    assert.equal(statusText(), "Nada para exportar.");
    assert.equal(el("save").disabled, false);

    el("download").click();
    await settle();
    assert.equal(statusText(), "Nada para exportar.");
    assert.equal(app.storage.downloads, undefined);
    app.window.close();
    dom = undefined;

    const semMensagem = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } }
    });
    await settle();
    semMensagem.window.SOAA.getSettings = () => { throw "arquivo de preferências travado"; };
    el("save").click();
    await settle();
    assert.equal(statusText(), "arquivo de preferências travado", "falha que não é Error aparece por extenso");
    assert.equal(el("save").disabled, false);
  });

  it("mostra os domínios dos resultados e limita nomes ilegíveis", async () => {
    const app = createPopup({
      tab: { id: 22, url: "https://www.google.com/search?q=c%C3%A1lculo", title: "Busca" },
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      scriptResults: [{ result: ["www.Springer.com", null, undefined, "???", "", "worldcat.org"] }]
    });
    await settle();

    el("book-sites-check").click();
    await settle();

    const itens = [...el("book-sites-results").querySelectorAll("li")];
    assert.deepEqual(itens.map((item) => item.querySelector("strong").textContent), ["springer.com", "worldcat.org"]);
    assert.deepEqual(itens.map((item) => item.className), ["recognized", "recognized"]);
    assert.match(el("book-sites-status").textContent, /2 domínios analisados/);
    assert.equal(el("book-sites-check").disabled, false, "o botão volta a ficar utilizável");
    assert.equal(app.scripts.length, 1, "a leitura dos resultados é uma injeção só");
  });

  it("usa o aviso padrão quando a pesquisa do livro falha sem mensagem", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } }
    });
    await settle();

    app.window.buildBookSearchUrl = () => { throw "endereço recusado"; };
    el("book-search-title").value = "Qualquer título";
    el("book-search").click();
    await settle();

    assert.equal(el("book-search-status").textContent, "Não foi possível preparar a pesquisa.");
    assert.ok(el("book-search-status").classList.contains("error"));
    assert.equal(app.createdTabs.length, 0, "sem URL válida nenhuma aba é aberta");
    assert.equal(el("book-search").disabled, false);
  });

  it("ignora o link do Google que não anuncia destino e mantém os demais", async () => {
    const app = createPopup({
      tab: { id: 24, url: "https://www.google.com/search?q=mecatrônica", title: "Busca" },
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      scriptResults: [{ result: [] }]
    });
    await settle();

    el("book-sites-check").click();
    await settle();

    const semDestino = app.window.document.createElement("a");
    semDestino.setAttribute("href", "https://www.google.com/url?sa=T&source=web");
    app.window.document.body.append(semDestino);
    const comDestino = app.window.document.createElement("a");
    comDestino.setAttribute("href", "https://www.google.com/url?q=https%3A%2F%2Fopenstax.org%2Fdetails%2Fbooks");
    app.window.document.body.append(comDestino);
    const direta = app.window.document.createElement("a");
    direta.setAttribute("href", "https://worldcat.org/title/1");
    app.window.document.body.append(direta);

    assert.deepEqual(Array.from(app.scripts.at(-1).func()), ["openstax.org", "worldcat.org"]);
    assert.equal(el("book-sites-results").querySelectorAll("li").length, 0, "a leitura injetada não desenha a lista sozinha");
  });

  it("desiste do vínculo remoto quando a consulta de matéria estoura e o curso não responde", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: {
        "material-subject": new Error("o SOAA fechou no meio da consulta"),
        association: { ok: false, status: 503, data: {} }
      }
    });
    await settle();

    assert.equal(el("study-video-subject").value, "", "consulta estourada não inventa matéria vinculada");
    assert.equal(el("study-playlist-subject").value, "");
    assert.equal(el("study-course").value, "", "sem resposta do curso nada é pré-selecionado");
    assert.equal(
      buscaMensagem(app, "soaa:study:request").filter((message) => message.url.includes("association")).length,
      1
    );
    assert.equal(el("study-subject-status").textContent, "Escolha a matéria do vídeo e, se quiser, uma matéria padrão para a playlist.");
  });

  it("escolhe curso e etapa de um vídeo sem matéria sem tentar gravar vínculo", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "material-subject": { ok: true, status: 200, data: {} } }
    });
    await settle();

    el("study-course").value = "9";
    el("study-course").dispatchEvent(new dom.window.Event("change"));
    await settle();
    assert.equal(el("study-course-node").disabled, false);

    el("study-course-node").value = "3";
    el("study-course-node").dispatchEvent(new dom.window.Event("change"));
    await settle();

    assert.deepEqual(buscaMensagem(app, "soaa:study:associate"), [], "sem matéria escolhida não há vínculo a enviar");
    assert.equal(app.storage.assoc_by_video, undefined, "nada é escrito na tabela de vínculo por vídeo");
    assert.equal(el("study-subject-status").textContent, "Escolha a matéria do vídeo e, se quiser, uma matéria padrão para a playlist.");
    assert.equal(el("study-course-node").value, "3", "a etapa escolhida continua na tela");
  });

  it("usa o leitor injetado quando a segunda leitura do PDF responde de fato", async () => {
    const app = createPopup({
      tab: { id: 26, url: "https://example.com/apostila.pdf", title: "Apostila" },
      tabMessages: {
        "soaa:study:metadata": METADADOS_VIDEO,
        "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO },
        "soaa:pdf:metadata": (() => {
          let leituras = 0;
          return () => {
            leituras += 1;
            return leituras === 1
              ? { isPdf: false }
              : {
                  isPdf: true, url: "https://example.com/apostila.pdf", sourceUrl: "https://example.com/apostila.pdf",
                  title: "Apostila de Mecatrônica", fileName: "apostila.pdf", pageNumber: 3, currentPage: 3,
                  totalPages: 12, scrollPosition: 600, pdfId: 21
                };
          };
        })()
      },
      api: { "pdf/register": { ok: true, status: 200, data: { material: { id: 21, currentPage: 3, totalPages: 12 } } } }
    });
    await settle();

    assert.equal(app.scripts.length, 1, "o leitor é injetado uma única vez");
    assert.doesNotMatch(el("study-connection").textContent, /visualizador bloqueado/, "a leitura real não é aproximada");
    assert.equal(el("study-page").value, "3");
    assert.equal(el("reading-progress-bar").style.width, "25%", "3 de 12 páginas é um quarto do documento");
    assert.equal(el("reading-position").textContent, "PDF · página 3 de 12 · Apostila de Mecatrônica");
  });

  it("chama o arquivo de PDF de PDF quando o endereço é uma pasta com consulta", async () => {
    const app = createPopup({
      tab: { id: 27, url: "https://example.com/biblioteca/?file=aula%20de%20c%C3%A1lculo.pdf", title: "" },
      tabMessages: { "soaa:pdf:metadata": new Error("visualizador nativo") },
      scriptResults: [[]],
      api: { "pdf/register": { ok: true, status: 200, data: {} } }
    });
    await settle();

    const registro = buscaMensagem(app, "soaa:study:request").find((message) => message.url.endsWith("/pdf/register"));
    const corpo = JSON.parse(registro.options.body);
    assert.equal(corpo.fileName, "PDF", "a pasta terminada em barra não tem nome de arquivo");
    assert.equal(corpo.title, "PDF", "sem título de aba e sem nome de arquivo o rótulo é o genérico");
    assert.equal(corpo.url, "https://example.com/biblioteca/?file=aula%20de%20c%C3%A1lculo.pdf");
    assert.equal(el("study-page").value, "1", "o app ainda não conhece o material: começa na página 1");
    assert.equal(el("reading-progress-bar").style.width, "0%");
  });

  it("registra o PDF já com o curso e a matéria do contexto salvo", async () => {
    const app = createPopup({
      state: { extensionStudyContext: { roadmapId: 9, subjectId: 4, roadmapNodeId: 3 } },
      tab: { id: 28, url: "https://example.com/livro.pdf", title: "Livro" },
      tabMessages: {
        "soaa:pdf:metadata": {
          isPdf: true, url: "https://example.com/livro.pdf", sourceUrl: "https://example.com/livro.pdf",
          title: "Livro", fileName: "livro.pdf", pageNumber: 5, currentPage: 5, totalPages: 10, scrollPosition: 900, pdfId: 12
        }
      }
    });
    await settle();

    const registro = buscaMensagem(app, "soaa:study:request").find((message) => message.url.endsWith("/pdf/register"));
    const corpo = JSON.parse(registro.options.body);
    assert.equal(corpo.courseId, 9, "o curso salvo no contexto de estudo vai para o registro");
    assert.equal(corpo.subjectId, 4);
    assert.equal(el("study-course").value, "9");
  });

  it("usa a matéria que o próprio SOAA já conhece quando o navegador não guarda vínculo", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: {
        association: { ok: true, status: 200, data: { association: { subjectId: 4, courseId: 9, stepId: 3 } } },
        "material-subject": new Error("a consulta por chave não é necessária")
      }
    });
    await settle();

    assert.equal(el("study-video-subject").value, "4", "o vínculo do servidor manda no vídeo");
    assert.equal(el("study-playlist-subject").value, "4", "e vale também para a playlist aberta");
    assert.equal(el("study-course").value, "9");
    assert.equal(el("study-course-node").value, "3");
    assert.equal(
      app.runtimeCalls.filter((message) => message.type === "soaa:study:request" && message.url.includes("material-subject")).length,
      0,
      "com matéria no vínculo remoto a busca por chave nem é feita"
    );
  });

  it("respeita o vínculo salvo só para a playlist quando o servidor não tem nada", async () => {
    createPopup({
      state: { assoc_by_playlist: { pl1: { subjectId: 4, courseId: 9, stepId: 3 } } },
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: {
        association: { ok: true, status: 200, data: { association: null } },
        "material-subject": { ok: true, status: 200, data: {} }
      }
    });
    await settle();

    assert.equal(el("study-playlist-subject").value, "4", "a playlist guarda a própria matéria");
    assert.equal(el("study-video-subject").value, "", "o vídeo sem vínculo local fica sem matéria");
    assert.equal(el("study-course").value, "9", "o curso da playlist vale para o vídeo da mesma tela");
    assert.equal(el("study-course-node").value, "3");
  });

  it("mantém o painel de pé quando a conexão cai no meio da leitura recente", async () => {
    const app = createPopup({
      tabMessages: { "soaa:study:metadata": METADADOS_VIDEO, "soaa:scan": { ok: true, payload: PAYLOAD_VIDEO } },
      api: { "recent-context": { ok: true, status: 200, error: "o SOAA fechou a conexão" } }
    });
    await settle();

    assert.equal(el("recent-context").children.length, 0, "sem resposta não há cartão de retomada");
    assert.match(el("study-connection").textContent, /Conectado ao SOAA/, "a queda isolada não derruba o painel");
    assert.deepEqual([...el("study-video-subject").options].map((opcao) => opcao.textContent), [
      "Sem matéria vinculada", "Cálculo"
    ], "as matérias continuam carregadas");
    assert.equal(scanMessages(app).length, 1, "a leitura do YouTube não é repetida por causa da queda");
  });
});

afterEach(() => {
  dom?.window.close();
  dom = undefined;
});
