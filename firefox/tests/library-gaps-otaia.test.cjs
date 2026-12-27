"use strict";

/**
 * Recorte exclusivo otaia — branches não exercitados de `library.js`
 * (medição anterior: 100% linhas, 85,07% branches, 100% funções).
 *
 * Os casos dirigem a página real (`library.html`) com cliques e digitação, e
 * cobrem os caminhos de resposta que os testes existentes nunca produzem: o
 * `sendMessage` que resolve para `undefined` (nenhum ouvinte ativo) e a
 * recusa que não chega como `Error`.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

/** Marca: o `sendMessage` resolve para `undefined`, como quando ninguém responde. */
const SEM_RESPOSTA = Symbol("sem resposta");

const PADROES = {
  "soaa:import-playlist": { ok: true, payload: { playlist: { id: "padrao", title: "Padrão" }, videos: [] } },
  "soaa:my-playlists": { ok: true, playlists: [] },
  "soaa:scan-history": { ok: true, history: { count: 0 } }
};

function createLibrary({ state = {}, responses = {}, confirm = true } = {}) {
  const storage = structuredClone(state);
  const calls = [];
  const downloads = [];
  const browser = {
    storage: {
      local: {
        async get(key) { return { [key]: storage[key] }; },
        async set(patch) { Object.assign(storage, patch); },
        async remove(keys) { for (const key of keys) delete storage[key]; }
      }
    },
    runtime: {
      async sendMessage(message) {
        calls.push(message);
        const value = Object.prototype.hasOwnProperty.call(responses, message.type)
          ? responses[message.type]
          : PADROES[message.type] ?? { ok: true };
        if (value === SEM_RESPOSTA) return undefined;
        if (value instanceof Error) throw value;
        return typeof value === "function" ? value(message) : value;
      }
    },
    downloads: {
      async download(input) { downloads.push(input); return 1; }
    }
  };

  dom = new JSDOM(fs.readFileSync(path.join(root, "library.html"), "utf8"), {
    url: "moz-extension://soaa/library.html",
    runScripts: "outside-only"
  });
  const { window } = dom;
  window.browser = browser;
  window.confirm = () => confirm;
  window.open = (url, target) => { window.__opened = { url, target }; };
  window.URL.createObjectURL = () => "blob:soaa-test";
  window.URL.revokeObjectURL = () => {};

  for (const file of ["lib/store.js", "course-catalog.js", "library.js"]) {
    const fullPath = path.join(root, file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), dom.getInternalVMContext(), { filename: fullPath });
  }
  return { window, storage, calls, downloads };
}

async function settle(rounds = 6) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const el = (id) => dom.window.document.getElementById(id);
const cards = () => [...dom.window.document.querySelectorAll("article.playlist")];
const statusText = () => el("status").textContent;

function record({ id = "p1", title = "Cálculo I", channel = "Canal", silo = "", source = "", videos = 1, watched = 0 }) {
  return {
    id,
    title,
    channel,
    silo,
    source,
    platform: "youtube",
    url: `https://youtube.com/playlist?list=${id}`,
    updatedAt: "2026-11-10T12:00:00.000Z",
    videos: Array.from({ length: videos }, (_unused, index) => ({
      id: `${id}-v${index}`,
      title: `Aula ${index + 1}`,
      durationSeconds: 600,
      watched: index < watched
    })),
    totals: { videos, watched, minutes: videos * 10, percent: videos ? Math.round((watched / videos) * 100) : 0 }
  };
}

afterEach(() => {
  dom?.window.close();
  dom = undefined;
});

describe("library.js da extensão Firefox — lacunas (otaia)", () => {

  it("mostra o aviso padrão de cada botão quando nenhum ouvinte responde", async () => {
    const app = createLibrary({
      responses: {
        "soaa:import-playlist": SEM_RESPOSTA,
        "soaa:my-playlists": SEM_RESPOSTA,
        "soaa:scan-history": SEM_RESPOSTA
      }
    });
    await settle();

    el("url").value = "https://youtube.com/playlist?list=PL9";
    el("import").click();
    await settle();
    assert.equal(statusText(), "Falha ao importar.");
    assert.equal(el("import").disabled, false);

    el("my-playlists").click();
    await settle();
    assert.equal(statusText(), "Falha ao consultar.");
    assert.equal(el("results").querySelectorAll("button").length, 0, "sem resposta não inventa botão");
    assert.equal(el("my-playlists").disabled, false);

    el("scan-history").click();
    await settle();
    assert.equal(statusText(), "Falha ao ler o histórico.");
    assert.equal(el("scan-history").disabled, false);

    assert.deepEqual(app.calls.filter((message) => message.type !== "soaa:study:request").map((message) => message.type), [
      "soaa:import-playlist",
      "soaa:my-playlists",
      "soaa:scan-history"
    ]);
  });

  it("monta o rótulo das playlists do Google com canal e sem contagem de vídeos", async () => {
    const app = createLibrary({
      responses: {
        "soaa:my-playlists": {
          ok: true,
          playlists: [
            { title: "Robótica", channel: "Prof. Beto", url: "https://youtube.com/playlist?list=PLb" },
            { title: "Sem canal", channel: null, videoCount: 0, url: "https://youtube.com/playlist?list=PLs" }
          ]
        },
        "soaa:import-playlist": {
          ok: true,
          payload: { playlist: {
            id: "importada",
            title: "Robótica",
            channel: "Prof. Beto",
            videos: [{ id: "v1", title: "Aula 1", durationSeconds: 90 }]
          } }
        }
      }
    });
    await settle();

    el("my-playlists").click();
    await settle();
    const opcoes = [...el("results").querySelectorAll("button")];
    assert.deepEqual(opcoes.map((botao) => botao.textContent), ["Robótica — Prof. Beto", "Sem canal — canal"]);
    assert.match(statusText(), /2 playlists encontradas/);

    opcoes[0].click();
    await settle();
    assert.match(statusText(), /“Robótica” importada: 1 vídeos, 2 min, 0 assistidos/);
    assert.equal(app.storage.playlists.length, 1);
    assert.equal(cards().length, 1);
    assert.match(cards()[0].textContent, /Robótica/);
  });

  it("exibe silo e fonte no cartão e deixa filtrar por cada um deles", async () => {
    createLibrary({
      state: { playlists: [
        record({ id: "p1", title: "Manutenção", channel: "Canal X", silo: "Mecatrônica", source: "extensao" }),
        record({ id: "p2", title: "Sem extra", channel: "Canal Y" })
      ] }
    });
    await settle();

    assert.equal(cards().length, 2);
    const metadados = cards().map((card) => card.querySelector(".playlist-title span").textContent);
    assert.equal(metadados[0], "Canal X · silo: Mecatrônica · fonte: extensao");
    assert.equal(metadados[1], "Canal Y", "sem silo nem fonte o cartão mostra só o canal");

    el("search").value = "mecatrônica";
    el("search").dispatchEvent(new dom.window.Event("input"));
    await settle();
    assert.deepEqual(cards().map((card) => card.querySelector("strong").textContent), ["Manutenção"]);

    el("search").value = "canal y";
    el("search").dispatchEvent(new dom.window.Event("input"));
    await settle();
    assert.deepEqual(cards().map((card) => card.querySelector("strong").textContent), ["Sem extra"]);

    el("search").value = "extensao";
    el("search").dispatchEvent(new dom.window.Event("input"));
    await settle();
    assert.equal(cards().length, 0, "a fonte não entra no texto buscado");
    assert.equal(el("empty").hidden, false);
  });

  it("traduz recusas que não chegam como Error nos três botões", async () => {
    createLibrary({
      responses: {
        "soaa:import-playlist": () => { throw "canal sem resposta"; },
        "soaa:my-playlists": () => { throw "consulta recusada"; },
        "soaa:scan-history": () => { throw "histórico travado"; }
      }
    });
    await settle();

    el("url").value = "https://youtube.com/playlist?list=PL9";
    el("import").click();
    await settle();
    assert.equal(statusText(), "canal sem resposta");
    assert.equal(el("import").disabled, false);

    el("my-playlists").click();
    await settle();
    assert.equal(statusText(), "consulta recusada");

    el("scan-history").click();
    await settle();
    assert.equal(statusText(), "histórico travado");
    assert.equal(el("scan-history").disabled, false);
  });

  it("mostra o aviso de falha e mantém a biblioteca quando o download recusa sem mensagem", async () => {
    const app = createLibrary({
      state: { playlists: [record({ id: "p1", title: "Termodinâmica", videos: 2, watched: 1 })] }
    });
    await settle();
    app.window.SOAA.download = async () => { throw "sem pasta de destino"; };

    el("export-all").click();
    await settle();

    assert.equal(statusText(), "sem pasta de destino");
    assert.equal(app.downloads.length, 0);
    assert.equal(el("export-all").disabled, false, "a recusa não deixa a página ocupada");
    assert.equal(cards().length, 1, "a exportação falha não apaga a biblioteca");
  });

  it("importa tudo que a resposta traz e aproveita o silo preferido do usuário", async () => {
    const app = createLibrary({
      state: { settings: { silo: "Elétrica" } },
      responses: {
        "soaa:import-playlist": {
          ok: true,
          payload: { playlists: [
            { id: "pl1", title: "Circuitos", channel: null, videos: [{ id: "v1", title: "Aula 1", durationSeconds: 60 }, { id: "v2", title: "Aula 2", durationSeconds: 60, watched: true }] }
          ] }
        }
      }
    });
    await settle();

    el("url").value = "https://youtube.com/playlist?list=PLx";
    el("import").click();
    await settle();

    assert.equal(app.storage.playlists.length, 1);
    assert.equal(app.storage.playlists[0].silo, "Elétrica", "o silo das preferências entra na playlist importada");
    assert.equal(app.storage.playlists[0].source, "");
    assert.match(statusText(), /“Circuitos” importada: 2 vídeos, 2 min, 1 assistidos/);
    assert.match(cards()[0].querySelector(".playlist-title span").textContent, /canal · silo: Elétrica/);
    assert.deepEqual(el("url").value, "", "o campo é limpo depois da importação");
  });

  it("usa a mensagem de erro que o Google devolve em vez do aviso genérico", async () => {
    const app = createLibrary({
      responses: { "soaa:my-playlists": { ok: false, error: "a conta não tem permissão de leitura" } }
    });
    await settle();

    el("my-playlists").click();
    await settle();

    assert.equal(statusText(), "a conta não tem permissão de leitura");
    assert.equal(el("my-playlists").disabled, false);
    assert.equal(el("results").children.length, 0, "consulta recusada não desenha botão");
    assert.deepEqual(app.calls.filter((message) => message.type !== "soaa:study:request").map((message) => message.type), ["soaa:my-playlists"]);
  });

  it("filtra por título quando a playlist importada não tem canal", async () => {
    createLibrary({
      state: { playlists: [{ ...record({ id: "p9", title: "Resistência dos Materiais", silo: "Mecatrônica" }), channel: undefined }] }
    });
    await settle();

    assert.equal(cards().length, 1);
    assert.match(cards()[0].querySelector(".playlist-title span").textContent, /canal · silo: Mecatrônica/);

    el("search").value = "resistência";
    el("search").dispatchEvent(new dom.window.Event("input"));
    await settle();
    assert.deepEqual(cards().map((card) => card.querySelector("strong").textContent), ["Resistência dos Materiais"]);

    el("search").value = "undefined";
    el("search").dispatchEvent(new dom.window.Event("input"));
    await settle();
    assert.equal(cards().length, 0, "canal ausente vira texto vazio, nunca a palavra undefined");
    assert.equal(el("empty").hidden, false);
  });

  it("não importa nada quando a tecla digitada no campo não é Enter", async () => {
    const app = createLibrary();
    await settle();

    el("url").value = "https://youtube.com/playlist?list=PL9";
    for (const key of ["a", "Backspace", "Escape"]) {
      el("url").dispatchEvent(new app.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    await settle();

    assert.deepEqual(app.calls.filter((message) => message.type !== "soaa:study:request"), [], "nenhuma tecla comum dispara a leitura do canal");
    assert.equal(el("url").value, "https://youtube.com/playlist?list=PL9", "o endereço continua digitado");

    el("url").dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle();
    assert.deepEqual(app.calls.filter((message) => message.type !== "soaa:study:request").map((message) => message.type), ["soaa:import-playlist"], "Enter, e só Enter, importa");
  });
});
