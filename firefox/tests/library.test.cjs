"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

function createLibrary({ state = {}, responses = {}, confirm = true } = {}) {
  const storage = structuredClone(state);
  const calls = [];
  const downloads = [];
  const browser = {
    storage: { local: {
      async get(key) { return { [key]: storage[key] }; },
      async set(patch) { Object.assign(storage, patch); },
      async remove(keys) { for (const key of keys) delete storage[key]; }
    } },
    runtime: { async sendMessage(message) { calls.push(message); const value = responses[message.type]; if (value instanceof Error) throw value; return typeof value === "function" ? value(message) : value ?? { ok: false, error: "sem resposta" }; } },
    downloads: { async download(input) { downloads.push(input); return 1; } }
  };
  dom = new JSDOM(fs.readFileSync(path.join(root, "library.html"), "utf8"), { url: "moz-extension://soaa/library.html", runScripts: "outside-only" });
  const { window } = dom;
  window.browser = browser;
  window.confirm = () => confirm;
  window.open = (url, target, features) => { window.__opened = { url, target, ...(features === undefined ? {} : { features }) }; };
  window.URL.createObjectURL = () => "blob:soaa-test";
  window.URL.revokeObjectURL = () => {};
  for (const file of ["lib/store.js", "course-catalog.js", "library.js"]) {
    const fullPath = path.join(root, file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), dom.getInternalVMContext(), { filename: fullPath });
  }
  return { window, storage, calls, downloads };
}

async function settle() { for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve)); }
function el(id) { return dom.window.document.getElementById(id); }
function record({ id = "p1", title = "Cálculo I", channel = "Canal", watched = false } = {}) {
  return { id, title, channel, url: `https://youtube.com/playlist?list=${id}`, videos: [{ id: "v1", title: "Aula 1", durationSeconds: 600, watched }], totals: { videos: 1, watched: watched ? 1 : 0, minutes: 10, percent: watched ? 100 : 0 } };
}
afterEach(() => { dom?.window.close(); dom = undefined; });

describe("biblioteca da extensão Firefox", () => {
  it("descobre cursos universitários por universidade/matéria e só importa ao clicar", async () => {
    const app = createLibrary({ responses: {
      "soaa:import-playlist": { ok: true, payload: { playlist: { id: "PL221E2BBF13BECF6C", title: "MIT 18.06SC Linear Algebra, Fall 2011", channel: "MIT OpenCourseWare" }, videos: [{ id: "lecture-1", title: "Lecture 1", durationSeconds: 3600 }] } }
    } });
    await settle();

    assert.ok(el("university-catalog"), "Biblioteca oferece descoberta de cursos universitários");
    assert.equal(el("university-catalog").querySelectorAll("article").length, 4);
    assert.equal(app.calls.filter((call) => call.type !== "soaa:study:request").length, 0, "abrir a biblioteca não importa nem inicia vídeo automaticamente");

    el("university-search").value = "harvard";
    el("university-search").dispatchEvent(new app.window.Event("input"));
    await settle();
    assert.equal(el("university-catalog").querySelectorAll("article").length, 2);

    el("university-search").value = "álgebra linear";
    el("university-search").dispatchEvent(new app.window.Event("input"));
    await settle();
    let course = el("university-catalog").querySelector("article");
    assert.match(course.textContent, /18\.06SC · Álgebra Linear/);
    assert.equal(course.querySelector("a").rel, "noopener noreferrer");
    assert.equal(app.calls.filter((call) => call.type !== "soaa:study:request").length, 0, "pesquisar e abrir programa oficial não inicia importação");

    el("university-search").value = "";
    el("university-search").dispatchEvent(new app.window.Event("input"));
    el("university-subject").value = "Matemática";
    el("university-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("university-catalog-list").querySelectorAll("article").length, 1);
    el("university-subject").value = "Computação";
    el("university-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("university-catalog-list").querySelectorAll("article").length, 2);
    el("university-subject").value = "Eletrônica";
    el("university-subject").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("university-catalog-list").querySelectorAll("article").length, 1);
    assert.match(el("university-catalog-list").textContent, /6\.002 · Circuitos e Eletrônica/);
    el("university-subject").value = "";
    el("university-subject").dispatchEvent(new app.window.Event("change"));
    el("university-search").value = "álgebra linear";
    el("university-search").dispatchEvent(new app.window.Event("input"));
    await settle();
    course = el("university-catalog").querySelector("article");

    course.querySelector("button[data-action='import']").click();
    await settle();
    assert.deepEqual(app.calls.filter((call) => call.type !== "soaa:study:request").map((call) => [call.type, call.url]), [["soaa:import-playlist", "https://www.youtube.com/playlist?list=PL221E2BBF13BECF6C"]]);
    assert.equal(app.storage.playlists[0].title, "MIT 18.06SC Linear Algebra, Fall 2011");

    el("university-search").value = "curso que não existe";
    el("university-search").dispatchEvent(new app.window.Event("input"));
    await settle();
    assert.equal(el("university-catalog").querySelectorAll("article").length, 0);
    assert.equal(el("university-catalog-empty").hidden, false);

    assert.equal(app.window.SOAAUniversityCourseCatalog.mount(null, () => {}), false);
    assert.equal(app.window.SOAAUniversityCourseCatalog.mount(app.window.document.createElement("div"), () => {}), false);
    assert.equal(app.window.SOAAUniversityCourseCatalog.mount(el("university-catalog"), null), false);
    assert.equal(app.window.SOAAUniversityCourseCatalog.mount(el("university-catalog"), () => {}, null), false);
    assert.equal(app.window.SOAAUniversityCourseCatalog.mount(app.window.document.createElement("div"), () => {}, () => []), false);
  });

  it("abre busca adicional do YouTube somente quando há termo pesquisado", async () => {
    const app = createLibrary();
    await settle();

    el("university-search-web").click();
    assert.equal(app.window.__opened, undefined);
    assert.match(el("university-search-status").textContent, /Digite um curso ou matéria/);

    el("university-search").value = "mecatrônica embarcada";
    el("university-search-web").click();
    const opened = new URL(app.window.__opened.url);
    assert.equal(opened.origin, "https://www.youtube.com");
    assert.equal(opened.pathname, "/results");
    assert.equal(opened.searchParams.get("search_query"), "mecatrônica embarcada university lecture playlist");
    assert.equal(app.window.__opened.target, "_blank");
    assert.equal(app.window.__opened.features, "noopener,noreferrer");
    assert.match(el("university-search-status").textContent, /Pesquisa aberta no YouTube/);
    assert.deepEqual(app.calls.filter((call) => call.type !== "soaa:study:request"), [], "pesquisa externa não envia dados ao SOAA nem inicia importação");
  });

  it("pesquisa playlists por tema na API e importa somente após escolher um resultado", async () => {
    let apiResponse = { ok: true, playlists: [
      { id: "PL-eletronica", title: "Circuitos e Eletrônica", channel: "MIT OCW", description: "Aulas abertas", url: "https://www.youtube.com/playlist?list=PL-eletronica" },
      { id: "PL-fallback", url: "https://www.youtube.com/playlist?list=PL-fallback" }
    ] };
    const app = createLibrary({ responses: {
      "soaa:search-playlists": () => apiResponse,
      "soaa:import-playlist": { ok: true, payload: { playlist: { id: "PL-eletronica", title: "Circuitos e Eletrônica", channel: "MIT OCW" }, videos: [{ id: "aula-1", title: "Aula 1", durationSeconds: 900 }] } }
    } });
    await settle();

    assert.ok(el("university-search-api"), "a biblioteca oferece pesquisa pela API oficial");
    assert.equal(app.calls.filter((call) => call.type !== "soaa:study:request").length, 0, "abrir a página não consulta a API nem cria visualizações");
    el("university-search").value = "eletrônica MIT";
    el("university-search-api").click();
    await settle();

    const search = app.calls.find((call) => call.type === "soaa:search-playlists");
    assert.equal(search.query, "eletrônica MIT");
    assert.match(el("youtube-playlist-results").textContent, /Circuitos e Eletrônica.*MIT OCW.*Aulas abertas/);
    assert.match(el("youtube-playlist-results").textContent, /Playlist.*Canal não informado/);
    assert.equal(app.calls.filter((call) => call.type === "soaa:import-playlist").length, 0);

    el("youtube-playlist-results").querySelector("button[data-action='import-search-result']").click();
    await settle();
    assert.deepEqual(app.calls.filter((call) => call.type === "soaa:import-playlist").map((call) => call.url), ["https://www.youtube.com/playlist?list=PL-eletronica"]);
    assert.equal(app.storage.playlists[0].title, "Circuitos e Eletrônica");

    apiResponse = { ok: true, playlists: [] };
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /Nenhuma playlist pública encontrada/);

    apiResponse = { ok: true };
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /Nenhuma playlist pública encontrada/);

    apiResponse = { ok: false, error: "API key inválida" };
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /API key inválida/);

    apiResponse = { ok: false };
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /Falha ao pesquisar playlists/);

    apiResponse = false;
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /Falha ao pesquisar playlists/);

    apiResponse = new Error("rede indisponível");
    el("university-search-api").click();
    await settle();
    assert.match(el("university-search-status").textContent, /Falha ao pesquisar playlists/);

    const rejectingRoot = el("university-catalog").cloneNode(true);
    app.window.document.body.append(rejectingRoot);
    app.window.SOAAUniversityCourseCatalog.mount(rejectingRoot, () => {}, () => Promise.reject("falha literal"));
    rejectingRoot.querySelector("#university-search").value = "física";
    rejectingRoot.querySelector("#university-search-api").click();
    await settle();
    assert.match(rejectingRoot.querySelector("#university-search-status").textContent, /falha literal/);

    const nullRejectRoot = el("university-catalog").cloneNode(true);
    app.window.document.body.append(nullRejectRoot);
    app.window.SOAAUniversityCourseCatalog.mount(nullRejectRoot, () => {}, () => Promise.reject(null));
    nullRejectRoot.querySelector("#university-search").value = "física";
    nullRejectRoot.querySelector("#university-search-api").click();
    await settle();
    assert.match(nullRejectRoot.querySelector("#university-search-status").textContent, /Falha ao pesquisar playlists/);
  });

  it("valida termo vazio antes de enviar a pesquisa pela API", async () => {
    const app = createLibrary({ responses: { "soaa:search-playlists": { ok: true, playlists: [] } } });
    await settle();
    el("university-search-api").click();
    assert.match(el("university-search-status").textContent, /Digite uma matéria ou curso/);
    assert.deepEqual(app.calls.filter((call) => call.type !== "soaa:study:request"), []);
  });

  it("renderiza biblioteca, filtra por título/canal/silo e mostra estado vazio", async () => {
    const app = createLibrary({ state: { playlists: [record(), record({ id: "p2", title: "Física", channel: "Aero" })] } });
    await settle();
    assert.equal(dom.window.document.querySelectorAll("article.playlist").length, 2);
    assert.equal(el("empty").hidden, true);
    el("search").value = "aero";
    el("search").dispatchEvent(new app.window.Event("input"));
    await settle();
    assert.equal(dom.window.document.querySelectorAll("article.playlist").length, 1);
    assert.equal(dom.window.document.querySelector("article strong").textContent, "Física");
    el("search").value = "cálculo";
    el("search").dispatchEvent(new app.window.Event("input"));
    await settle();
    assert.equal(dom.window.document.querySelector("article strong").textContent, "Cálculo I");
    el("search").value = "inexistente";
    el("search").dispatchEvent(new app.window.Event("input"));
    await settle();
    assert.equal(el("empty").hidden, false);
  });

  it("importa URL por clique e Enter, salva localmente, apresenta erro e libera botões", async () => {
    const app = createLibrary({ responses: { "soaa:import-playlist": { ok: true, payload: { playlist: { id: "new", title: "Playlist nova", channel: "Aula" }, videos: [{ id: "v", title: "Vídeo", durationSeconds: 120 }] } } } });
    await settle();
    el("url").value = "https://youtube.com/playlist?list=PL1";
    el("import").click();
    await settle();
    assert.equal(app.storage.playlists[0].title, "Playlist nova");
    assert.match(el("status").textContent, /importada/);
    assert.equal(el("url").value, "");
    assert.equal(el("import").disabled, false);

    app.window.browser.runtime.sendMessage = async () => ({ ok: false, error: "URL inválida" });
    el("url").value = "https://youtube.com/playlist?list=bad";
    el("url").dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Enter" }));
    await settle();
    assert.match(el("status").textContent, /URL inválida/);
    assert.equal(el("import").disabled, false);
  });

  it("rejeita resposta vazia e falha do canal ao importar", async () => {
    const app = createLibrary({ responses: { "soaa:import-playlist": { ok: true, payload: {} } } });
    await settle();
    el("url").value = "https://youtube.com/playlist?list=none";
    el("import").click();
    await settle();
    assert.match(el("status").textContent, /nenhuma playlist/);
    app.window.browser.runtime.sendMessage = async () => { throw new Error("worker encerrado"); };
    el("import").click();
    await settle();
    assert.match(el("status").textContent, /worker encerrado/);
  });

  it("lista playlists Google, apresenta estado vazio/erro e importa item escolhido", async () => {
    const app = createLibrary({ responses: { "soaa:my-playlists": { ok: true, playlists: [{ title: "Privada", channel: null, videoCount: 3, url: "https://youtube.com/playlist?list=PL" }] }, "soaa:import-playlist": { ok: true, payload: { playlist: { id: "private", title: "Privada" }, videos: [] } } } });
    await settle();
    el("my-playlists").click();
    await settle();
    const option = el("results").querySelector("button");
    assert.match(option.textContent, /Privada — canal · 3 vídeos/);
    option.click();
    await settle();
    assert.match(el("status").textContent, /importada/);

    app.window.browser.runtime.sendMessage = async () => ({ ok: true, playlists: [] });
    el("my-playlists").click();
    await settle();
    assert.match(el("status").textContent, /Nenhuma playlist/);
    app.window.browser.runtime.sendMessage = async () => { throw new Error("OAuth offline"); };
    el("my-playlists").click();
    await settle();
    assert.match(el("status").textContent, /OAuth offline/);
  });

  it("importa histórico, reporta erro e restaura estado ocupado", async () => {
    const app = createLibrary({ responses: { "soaa:scan-history": { ok: true, history: { count: 8 } } } });
    await settle();
    el("scan-history").click();
    await settle();
    assert.match(el("status").textContent, /8 vídeos vistos/);
    assert.equal(el("scan-history").disabled, false);
    app.window.browser.runtime.sendMessage = async () => ({ ok: false, error: "Sem acesso" });
    el("scan-history").click();
    await settle();
    assert.match(el("status").textContent, /Sem acesso/);
    assert.equal(el("scan-history").disabled, false);
  });

  it("exporta seleção ou tudo, valida seleção vazia e traduz falhas", async () => {
    const app = createLibrary({ state: { playlists: [record(), record({ id: "p2", title: "Física" })] } });
    await settle();
    el("export-all").click();
    await settle();
    assert.match(el("status").textContent, /2 playlist/);
    assert.equal(app.downloads.length, 1);

    await app.window.exportSelected(false, []);
    await settle();
    assert.match(el("status").textContent, /Selecione ao menos uma playlist/);
    const exportButton = [...dom.window.document.querySelectorAll("article button")].find((button) => button.textContent === "Exportar");
    exportButton.click();
    await settle();
    assert.match(el("status").textContent, /1 playlist/);
    assert.equal(app.downloads.length, 2);
    const selected = dom.window.document.querySelector("article input[type=checkbox]");
    selected.click();
    await app.window.exportSelected(false);
    await settle();
    assert.match(el("status").textContent, /1 playlist/);
    assert.equal(app.downloads.length, 3);
    app.window.SOAA.download = async () => { throw new Error("download falhou"); };
    exportButton.click();
    await settle();
    assert.match(el("status").textContent, /download falhou/);
  });

  it("seleciona e remove com confirmação, cancela remoção e abre o player", async () => {
    const app = createLibrary({ state: { playlists: [record()] } });
    await settle();
    const check = dom.window.document.querySelector("article input[type=checkbox]");
    check.click();
    assert.equal(check.checked, true);
    check.click();
    assert.equal(check.checked, false);
    dom.window.document.querySelector("button").click();
    const buttons = [...dom.window.document.querySelectorAll("article button")];
    buttons.find((button) => button.textContent === "Player").click();
    assert.deepEqual({ ...app.window.__opened }, { url: "player.html?id=p1", target: "_blank" });
    app.window.confirm = () => false;
    buttons.find((button) => button.textContent === "Remover").click();
    await settle();
    assert.equal(app.storage.playlists.length, 1);
    app.window.confirm = () => true;
    [...dom.window.document.querySelectorAll("article button")].find((button) => button.textContent === "Remover").click();
    await settle();
    assert.equal(app.storage.playlists.length, 0);
    assert.match(el("status").textContent, /removida/);
  });

  it("carrega matérias/cursos do SOAA, vincula playlist, exibe último ponto salvo e remove só o vínculo", async () => {
    const subjects = [{ id: 1, name: "Eletrônica" }, { id: 2, name: "Matemática" }];
    const courses = [
      { id: 10, title: "Engenharia Mecatrônica", nodes: [{ id: 101, title: "Circuitos básicos" }, { id: 102, title: "Amplificadores" }] },
      { id: 20, title: "ENEM" }
    ];
    const app = createLibrary({
      state: {
        playlists: [{
          ...record({ id: "PL-e", title: "Circuitos MIT", channel: "MIT OCW" }),
          videos: [
            { id: "v1", title: "Aula 1", durationSeconds: 600, watchedSeconds: 120, watched: false },
            { id: "v2", title: "Aula 2", durationSeconds: 900, watchedSeconds: 0, watched: false }
          ]
        }],
        watch: {
          v1: { seconds: 90, updatedAt: "2026-12-26T10:00:00.000Z" },
          v2: { seconds: 245, updatedAt: "2026-12-26T12:00:00.000Z" }
        }
      },
      responses: {
        "soaa:study:request": (message) => {
          if (message.url.endsWith("/subjects")) return { ok: true, status: 200, data: subjects };
          if (message.url.endsWith("/courses")) return { ok: true, status: 200, data: courses };
          return { ok: false, status: 404, data: null };
        },
        "soaa:study:associate": { ok: true }
      }
    });
    await settle();

    assert.deepEqual(app.storage.cache_subjects, subjects);
    assert.deepEqual(app.storage.cache_courses, courses);
    assert.match(el("study-context-status").textContent, /conectado/i);

    const card = dom.window.document.querySelector("article.playlist");
    assert.match(card.textContent, /Sem vínculo com matéria\/curso/);
    assert.match(card.textContent, /Último vídeo: Aula 2 · 4:05/);

    const subjectSelect = card.querySelector("select[data-field='subject']");
    const courseSelect = card.querySelector("select[data-field='course']");
    const stepSelect = card.querySelector("select[data-field='step']");
    const saveLink = card.querySelector("button[data-action='save-link']");

    saveLink.click();
    await settle();
    assert.match(el("status").textContent, /Selecione uma matéria/);
    assert.equal(app.calls.filter((call) => call.type === "soaa:study:associate").length, 0);

    subjectSelect.value = "1";
    courseSelect.value = "10";
    courseSelect.dispatchEvent(new app.window.Event("change"));
    assert.equal(stepSelect.disabled, false);
    stepSelect.value = "102";
    saveLink.click();
    await settle();

    assert.deepEqual({ ...app.storage.assoc_by_playlist["PL-e"] }, { subjectId: 1, courseId: 10, stepId: 102 });
    assert.deepEqual({ ...app.calls.find((call) => call.type === "soaa:study:associate").payload }, {
      videoId: null, playlistId: "PL-e", subjectId: 1, courseId: 10, stepId: 102
    });
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Vínculo: Eletrônica · Engenharia Mecatrônica · Amplificadores/);

    const removeLink = dom.window.document.querySelector("article.playlist button[data-action='remove-link']");
    assert.ok(removeLink);
    removeLink.click();
    await settle();

    assert.equal(app.storage.assoc_by_playlist["PL-e"], undefined);
    assert.equal(app.storage.playlists.length, 1, "remover vínculo não apaga playlist nem progresso");
    assert.equal(app.storage.playlists[0].videos[0].watchedSeconds, 120);
    assert.match(el("status").textContent, /Vínculo removido localmente/);
  });

  it("usa cache local quando o SOAA está offline, enfileira vínculo e aplica vínculo padrão ao importar", async () => {
    const app = createLibrary({
      state: {
        cache_subjects: [{ id: 7, name: "Física" }],
        cache_courses: [{ id: 70, title: "ENEM", nodes: [{ id: 701, title: "Mecânica" }] }],
        assoc_by_playlist: { "PL-old": { subjectId: 99, courseId: 999, stepId: 9999 } },
        playlists: [record({ id: "PL-old", title: "Antiga", channel: "Canal" })]
      },
      responses: {
        "soaa:study:request": () => { throw new Error("SOAA offline"); },
        "soaa:study:associate": { ok: false, queued: true, error: "SOAA offline" },
        "soaa:import-playlist": { ok: true, payload: { playlist: { id: "PL-new", title: "Física Geral", channel: "MIT OCW" }, videos: [{ id: "vn1", title: "Aula 1", durationSeconds: 300 }] } }
      }
    });
    await settle();

    assert.match(el("study-context-status").textContent, /cache local/i);
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Vínculo: Matéria #99 · Curso #999 · Etapa #9999/);
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Último vídeo: nenhuma posição salva/);

    el("import-subject").value = "7";
    el("import-course").value = "70";
    el("import-course").dispatchEvent(new app.window.Event("change"));
    el("import-step").value = "701";

    el("url").value = "https://www.youtube.com/playlist?list=PL-new";
    el("import").click();
    await settle();

    assert.deepEqual({ ...app.storage.assoc_by_playlist["PL-new"] }, { subjectId: 7, courseId: 70, stepId: 701 });
    assert.match(el("status").textContent, /fila local|aguardando/i);
    const importedCard = [...dom.window.document.querySelectorAll("article.playlist")].find((item) => item.textContent.includes("Física Geral"));
    assert.match(importedCard.textContent, /Vínculo: Física · ENEM · Mecânica/);
  });

  it("isola modo demo na Biblioteca sem consultar nem gravar vínculos no SOAA", async () => {
    const app = createLibrary({
      state: {
        extensionDemoEnabled: true,
        cache_subjects: [{ id: 1, name: "Química" }],
        cache_courses: [{ id: 10, title: "ENEM", nodes: [] }],
        playlists: [record({ id: "PL-demo", title: "Demo Playlist", channel: "Demo" })]
      },
      responses: {
        "soaa:study:request": () => { throw new Error("não deve chamar backend"); },
        "soaa:study:associate": () => { throw new Error("não deve associar backend"); }
      }
    });
    await settle();

    assert.equal(app.calls.length, 0, "modo demo não consulta ponte local");
    assert.match(el("study-context-status").textContent, /demo/i);

    const card = dom.window.document.querySelector("article.playlist");
    card.querySelector("select[data-field='subject']").value = "1";
    card.querySelector("button[data-action='save-link']").click();
    await settle();

    assert.equal(app.calls.length, 0, "salvar vínculo em demo não envia IPC");
    assert.equal(app.storage.assoc_by_playlist, undefined, "salvar vínculo em demo não persiste vínculo real");
    assert.match(el("status").textContent, /demo/i);
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Vínculo: Química/);

    dom.window.document.querySelector("article.playlist button[data-action='remove-link']").click();
    await settle();
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Sem vínculo com matéria\/curso/);
  });

  it("prioriza vídeo com timestamp mais recente e tolera playlist legada sem vídeos", async () => {
    createLibrary({
      state: {
        playlists: [
          { ...record({ id: "PL-legada", title: "Legada" }), videos: undefined },
          {
            ...record({ id: "PL-ts", title: "Com timestamps" }),
            videos: [
              { id: "t1", title: "Antiga", durationSeconds: 300, watchedSeconds: 60 },
              { id: "t2", title: "Mais recente", durationSeconds: 300, watchedSeconds: 120 },
              { id: "t3", title: "Sem data posterior", durationSeconds: 300, watchedSeconds: 180 }
            ]
          }
        ],
        watch: {
          t2: { seconds: 150, updatedAt: "2026-12-26T15:00:00.000Z" }
        }
      }
    });
    await settle();

    const cards = [...dom.window.document.querySelectorAll("article.playlist")];
    assert.match(cards[0].textContent, /Último vídeo: nenhuma posição salva ainda/);
    assert.match(cards[1].textContent, /Último vídeo: Mais recente · 2:30/);
  });

  it("reporta falha real ao salvar vínculo e preserva o resumo da importação com vínculo padrão", async () => {
    let associateResponse = { ok: false, error: "Matéria inválida no SOAA" };
    const app = createLibrary({
      state: {
        cache_subjects: [{ id: 1, name: "Cálculo" }],
        cache_courses: [],
        playlists: [record({ id: "PL-err", title: "Cálculo II", channel: "USP" })]
      },
      responses: {
        "soaa:study:request": { ok: false, status: 503, data: null },
        "soaa:study:associate": () => {
          if (associateResponse instanceof Error) throw associateResponse;
          return associateResponse;
        },
        "soaa:import-playlist": { ok: true, payload: { playlist: { id: "PL-imp", title: "Álgebra", channel: "MIT" }, videos: [{ id: "va1", title: "Aula 1", durationSeconds: 600 }] } }
      }
    });
    await settle();

    const card = dom.window.document.querySelector("article.playlist");
    card.querySelector("select[data-field='subject']").value = "1";
    card.querySelector("button[data-action='save-link']").click();
    await settle();
    assert.equal(el("status").dataset.tone, "error");
    assert.match(el("status").textContent, /Matéria inválida no SOAA/);

    associateResponse = { ok: false };
    dom.window.document.querySelector("article.playlist button[data-action='save-link']").click();
    await settle();
    assert.equal(el("status").dataset.tone, "error");
    assert.match(el("status").textContent, /Falha ao enviar vínculo ao SOAA/);

    associateResponse = new Error("canal encerrado");
    dom.window.document.querySelector("article.playlist button[data-action='save-link']").click();
    await settle();
    assert.equal(el("status").dataset.tone, "error");
    assert.match(el("status").textContent, /canal encerrado/);

    associateResponse = { ok: true };
    el("import-subject").value = "1";
    el("url").value = "https://www.youtube.com/playlist?list=PL-imp";
    el("import").click();
    await settle();
    assert.match(el("status").textContent, /“Álgebra” importada/);
    assert.match(el("status").textContent, /Vínculo salvo no SOAA/);

    const failingSet = createLibrary({
      state: {
        cache_subjects: [{ id: 1, name: "Física" }],
        cache_courses: [],
        playlists: [record({ id: "PL-fs", title: "Física I", channel: "USP" })]
      },
      responses: { "soaa:study:request": { ok: false, status: 503, data: null } }
    });
    await settle();
    const originalSet = failingSet.window.browser.storage.local.set;
    failingSet.window.browser.storage.local.set = async (patch) => {
      if (patch.assoc_by_playlist) throw new Error("quota excedida");
      return originalSet(patch);
    };
    const fsCard = dom.window.document.querySelector("article.playlist");
    fsCard.querySelector("select[data-field='subject']").value = "1";
    fsCard.querySelector("button[data-action='save-link']").click();
    await settle();
    assert.equal(el("status").dataset.tone, "error");
    assert.match(el("status").textContent, /quota excedida/);
    assert.match(dom.window.document.querySelector("article.playlist").textContent, /Sem vínculo com matéria\/curso/);

    failingSet.window.browser.storage.local.set = async () => { throw "falha literal ao salvar"; };
    const retryCard = dom.window.document.querySelector("article.playlist");
    retryCard.querySelector("select[data-field='subject']").value = "1";
    retryCard.querySelector("button[data-action='save-link']").click();
    await settle();
    assert.equal(el("status").dataset.tone, "error");
    assert.match(el("status").textContent, /falha literal ao salvar/);
  });
});
