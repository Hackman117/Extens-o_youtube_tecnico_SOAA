"use strict";

/**
 * Recorte exclusivo otaia — branches não exercitados de `options.js`
 * (medição anterior: 100% linhas, 86,96% branches, 100% funções).
 *
 * Foca os caminhos de resposta que a página real pode encontrar e os testes
 * existentes nunca produzem: `sendMessage` resolvendo para `undefined`
 * (nenhum ouvinte ativo), resposta negativa sem texto de erro e recusa que não
 * é `Error`.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

const SEM_RESPOSTA = Symbol("sem resposta");

const PADROES = {
  "soaa:oauth-status": { ok: true, status: { connected: false } },
  "soaa:oauth-connect": { ok: true },
  "soaa:oauth-disconnect": { ok: true },
  "soaa:scan-history": { ok: true, history: { count: 0 } }
};

function createOptions({ state = {}, responses = {}, confirm = true } = {}) {
  const storage = structuredClone(state);
  const calls = [];
  const browser = {
    storage: {
      local: {
        async get(key) { return { [key]: storage[key] }; },
        async set(patch) { Object.assign(storage, patch); },
        async remove(keys) { for (const key of keys) delete storage[key]; }
      },
      onChanged: { listeners: [], addListener(fn) { this.listeners.push(fn); } }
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
    downloads: { async download() { return 1; } }
  };

  dom = new JSDOM(fs.readFileSync(path.join(root, "options.html"), "utf8"), {
    url: "moz-extension://soaa/options.html",
    runScripts: "outside-only"
  });
  const { window } = dom;
  window.browser = browser;
  window.confirm = () => confirm;

  for (const file of ["lib/store.js", "options.js"]) {
    const fullPath = path.join(root, file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), dom.getInternalVMContext(), { filename: fullPath });
  }
  return { window, storage, calls };
}

async function settle(rounds = 6) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const el = (id) => dom.window.document.getElementById(id);
const statusText = () => el("status").textContent;

afterEach(() => {
  dom?.window.close();
  dom = undefined;
});

describe("options.js da extensão Firefox — lacunas (otaia)", () => {

  it("mostra o aviso padrão do OAuth quando nenhum ouvinte responde", async () => {
    const app = createOptions({
      responses: { "soaa:oauth-status": SEM_RESPOSTA },
      state: { playlists: [], history: { count: 0 } }
    });
    await settle();

    assert.equal(el("oauth-status").textContent, "Falha ao consultar o OAuth.");
    assert.equal(el("oauth-connect").disabled, false, "a consulta muda o bloqueio dos botões");
    assert.equal(el("count-playlists").textContent, "0");
    assert.equal(el("count-watch").textContent, "0");
    assert.equal(el("count-history").textContent, "0");
    assert.equal(el("history-status").textContent, "Nenhuma leitura ainda.");
    assert.deepEqual(app.calls.map((message) => message.type), ["soaa:oauth-status"]);
  });

  it("cai no aviso padrão ao conectar quando a resposta vem vazia ou sem erro", async () => {
    const semResposta = createOptions({
      responses: { "soaa:oauth-connect": SEM_RESPOSTA },
      state: { settings: { silo: "Mecatrônica" } }
    });
    await settle();
    el("client-id").value = "cliente.apps.googleusercontent.com";
    el("oauth-connect").click();
    await settle();

    assert.equal(statusText(), "Falha no OAuth.");
    assert.equal(semResposta.storage.settings.clientId, "cliente.apps.googleusercontent.com", "salvou antes de conectar");
    assert.equal(el("oauth-connect").disabled, false);
    assert.deepEqual(semResposta.calls.map((message) => message.type), ["soaa:oauth-status", "soaa:oauth-connect"]);
    semResposta.window.close();
    dom = undefined;

    createOptions({ responses: { "soaa:oauth-connect": { ok: false } } });
    await settle();
    el("oauth-connect").click();
    await settle();
    assert.equal(statusText(), "Falha no OAuth.", "resposta negativa sem texto usa o aviso padrão");
    assert.equal(el("oauth-connect").disabled, false);
  });

  it("traduz recusas que não chegam como Error na conexão e no histórico", async () => {
    const app = createOptions({
      responses: {
        "soaa:oauth-connect": () => { throw "janela cancelada pelo usuário"; },
        "soaa:scan-history": () => { throw "histórico bloqueado pelo navegador"; }
      }
    });
    await settle();

    el("oauth-connect").click();
    await settle();
    assert.equal(statusText(), "janela cancelada pelo usuário");
    assert.match(el("oauth-status").textContent, /Abrindo autorização/, "a recusa deixa o aviso de abertura na tela");
    assert.doesNotMatch(el("oauth-status").textContent, /Conectado/, "a recusa não abre sessão falsa");
    assert.equal(el("oauth-status").dataset.tone, "info");
    assert.equal(el("oauth-connect").disabled, false);

    el("scan-history").click();
    await settle();
    assert.equal(statusText(), "histórico bloqueado pelo navegador");
    assert.equal(el("history-status").textContent, "Falha ao ler o histórico.");
    assert.equal(el("scan-history").disabled, false);
    assert.deepEqual(app.calls.map((message) => message.type).filter((type) => type !== "soaa:oauth-status"), [
      "soaa:oauth-connect",
      "soaa:scan-history"
    ]);
  });

  it("mostra o aviso padrão do histórico quando o runtime devolve vazio", async () => {
    const app = createOptions({
      responses: { "soaa:scan-history": SEM_RESPOSTA },
      state: { history: { count: 3, updatedAt: "2026-11-11T10:00:00.000Z" } }
    });
    await settle();

    assert.match(el("history-status").textContent, /Último histórico/);
    assert.equal(el("count-history").textContent, "3");

    el("scan-history").click();
    await settle();

    assert.equal(statusText(), "Falha ao ler o histórico.");
    assert.equal(el("history-status").textContent, "Falha ao ler o histórico.");
    assert.equal(el("count-history").textContent, "3", "a falha não zera a contagem já salva");
    assert.equal(el("scan-history").disabled, false);
    assert.deepEqual(app.calls.map((message) => message.type), ["soaa:oauth-status", "soaa:scan-history"]);
  });

  it("deixa os campos de silo e endpoint vazios quando o usuário limpou as preferências", async () => {
    const app = createOptions({
      state: { settings: { silo: "", endpoint: "", apiKey: "chave-api", soaaToken: "token-soaa" } }
    });
    await settle();

    assert.equal(el("silo").value, "", "preferência ausente não imprime undefined na tela");
    assert.equal(el("endpoint").value, "");
    assert.equal(el("api-key").value, "chave-api");
    assert.equal(el("soaa-token").value, "token-soaa");
    assert.equal(statusText(), "", "abrir a página sem mexer em nada não anuncia salvamento");

    el("endpoint").value = "  http://127.0.0.1:3333/api/import  ";
    el("endpoint").dispatchEvent(new dom.window.Event("change"));
    await settle();

    assert.equal(app.storage.settings.endpoint, "http://127.0.0.1:3333/api/import", "o espaço ao redor é cortado ao salvar");
    assert.equal(app.storage.settings.silo, "", "o campo vazio continua vazio depois de salvar outro");
    assert.equal(statusText(), "Configuração salva.");
  });

  it("desconecta mesmo quando o runtime não responde e reconsulta o estado", async () => {
    let consulta = 0;
    const app = createOptions({
      responses: {
        "soaa:oauth-disconnect": SEM_RESPOSTA,
        "soaa:oauth-status": () => (++consulta === 1
          ? { ok: true, status: { connected: true, expired: false, expiresAt: "2026-12-01T10:00:00.000Z", redirectUri: "moz-extension://soaa/callback" } }
          : { ok: true, status: { connected: false } })
      }
    });
    await settle();

    assert.match(el("oauth-status").textContent, /^Conectado até /);
    assert.equal(el("oauth-status").dataset.tone, "ok");
    assert.equal(el("redirect-uri").value, "moz-extension://soaa/callback");

    el("oauth-disconnect").click();
    await settle();

    assert.equal(statusText(), "Conta desconectada.");
    assert.equal(el("oauth-status").textContent, "Não conectado.");
    assert.equal(el("oauth-status").dataset.tone, "info");
    assert.deepEqual(app.calls.map((message) => message.type), ["soaa:oauth-status", "soaa:oauth-disconnect", "soaa:oauth-status"]);
  });
});
