"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;

function createOptions({ state = {}, messages = {}, confirm = true, clipboardError = null } = {}) {
  const storage = structuredClone(state);
  const sent = [];
  const event = { listeners: [], addListener(fn) { this.listeners.push(fn); } };
  const browser = {
    storage: {
      local: {
        async get(keys) { return keys === null ? structuredClone(storage) : typeof keys === "string" ? { [keys]: storage[keys] } : Object.fromEntries(keys.map((key) => [key, storage[key]])); },
        async set(patch) { Object.assign(storage, patch); },
        async remove(keys) { for (const key of keys) delete storage[key]; }
      },
      onChanged: event
    },
    runtime: {
      async sendMessage(message) {
        sent.push(message);
        if (Object.prototype.hasOwnProperty.call(messages, message.type)) {
          const value = messages[message.type];
          if (value instanceof Error) throw value;
          return typeof value === "function" ? value(message) : value;
        }
        const value = messages[message.type];
        if (value instanceof Error) throw value;
        return typeof value === "function" ? value(message) : value ?? { ok: true, status: { connected: false }, history: { count: 0 } };
      }
    }
  };
  dom = new JSDOM(fs.readFileSync(path.join(root, "options.html"), "utf8"), { url: "moz-extension://soaa/options.html", runScripts: "outside-only" });
  const { window } = dom;
  window.browser = browser;
  window.confirm = () => confirm;
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { async writeText(text) { if (clipboardError) throw clipboardError; window.__copied = text; } } });
  const storePath = path.join(root, "lib/store.js");
  const optionsPath = path.join(root, "options.js");
  vm.runInContext(fs.readFileSync(storePath, "utf8"), dom.getInternalVMContext(), { filename: storePath });
  vm.runInContext(fs.readFileSync(optionsPath, "utf8"), dom.getInternalVMContext(), { filename: optionsPath });
  return { window, storage, sent };
}

async function settle() { for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve)); }
function el(id) { return dom.window.document.getElementById(id); }
afterEach(() => { dom?.window.close(); dom = undefined; });

describe("opções da extensão Firefox", () => {
  it("carrega preferências, estado OAuth e contagens do armazenamento local", async () => {
    const app = createOptions({ state: {
      settings: { silo: "Mecatrônica", endpoint: "http://127.0.0.1:3333", apiKey: "k", clientId: "id", soaaToken: "token" },
      playlists: [{ id: "p" }], watch: { v1: {}, v2: {} }, history: { count: 4, updatedAt: "2026-11-12T12:00:00.000Z" }
    }, messages: { "soaa:oauth-status": { ok: true, status: { connected: false, redirectUri: "moz-extension://soaa/callback" } } } });
    await settle();
    assert.equal(el("silo").value, "Mecatrônica");
    assert.equal(el("endpoint").value, "http://127.0.0.1:3333");
    assert.equal(el("api-key").value, "k");
    assert.equal(el("count-playlists").textContent, "1");
    assert.equal(el("count-watch").textContent, "2");
    assert.equal(el("count-history").textContent, "4");
    assert.match(el("oauth-status").textContent, /Não conectado/);
  });

  it("salva alterações de configuração e apresenta conta conectada ou expirada", async () => {
    const connected = createOptions({ state: { settings: { silo: "Técnica" } }, messages: {
      "soaa:oauth-status": { ok: true, status: { connected: true, expired: false, expiresAt: Date.now() + 60_000, redirectUri: "moz-extension://soaa/callback" } }
    } });
    await settle();
    el("silo").value = "Engenharia";
    el("silo").dispatchEvent(new connected.window.Event("change"));
    await settle();
    assert.equal(connected.storage.settings.silo, "Engenharia");
    assert.match(el("status").textContent, /Configuração salva/);
    assert.equal(el("oauth-status").dataset.tone, "ok");

    connected.window.close();
    dom = undefined;
    createOptions({ messages: { "soaa:oauth-status": { ok: true, status: { connected: true, expired: true } } } });
    await settle();
    assert.match(el("oauth-status").textContent, /Token expirado/);
  });

  it("conecta e desconecta OAuth, persistindo primeiro as credenciais", async () => {
    const app = createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:oauth-connect": { ok: true },
      "soaa:oauth-disconnect": { ok: true }
    } });
    await settle();
    el("client-id").value = "client.apps.googleusercontent.com";
    el("oauth-connect").click();
    await settle();
    assert.equal(app.storage.settings.clientId, "client.apps.googleusercontent.com");
    assert.match(el("status").textContent, /Conta Google conectada/);
    assert.equal(el("oauth-connect").disabled, false);
    el("oauth-disconnect").click();
    await settle();
    assert.match(el("status").textContent, /Conta desconectada/);
    assert.deepEqual(app.sent.map((message) => message.type).filter((type) => type.startsWith("soaa:oauth")), ["soaa:oauth-status", "soaa:oauth-connect", "soaa:oauth-status", "soaa:oauth-disconnect", "soaa:oauth-status"]);
  });

  it("mostra erro de OAuth e mantém o controle habilitado após falha", async () => {
    const app = createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:oauth-connect": { ok: false, error: "OAuth indisponível" }
    } });
    await settle();
    el("oauth-connect").click();
    await settle();
    assert.match(el("status").textContent, /OAuth indisponível/);
    assert.equal(el("oauth-connect").disabled, false);
  });

  it("testa o pareamento do SOAA separadamente do login Google e mostra o resultado", async () => {
    const app = createOptions({
      state: { settings: { soaaToken: "token-local" } },
      messages: {
        "soaa:oauth-status": { ok: true, status: { connected: false } },
        "soaa:study:request": { ok: true, status: 200, data: { connected: true } }
      }
    });
    await settle();
    assert.equal(el("soaa-test-connection").textContent.trim(), "Conectar ao SOAA Desktop");
    assert.match(el("soaa-connection-status").textContent, /Este é o login local do SOAA/);

    el("soaa-test-connection").click();
    assert.equal(el("soaa-test-connection").disabled, true);
    await settle();

    assert.equal(app.sent.some((message) => message.type === "soaa:study:request" && message.url.endsWith("/api/extension/status")), true);
    assert.match(el("soaa-connection-status").textContent, /SOAA conectado/);
    assert.match(el("oauth-status").textContent, /Não conectado/);
  });

  it("explica pareamento recusado e app indisponível no teste da conexão SOAA", async () => {
    const unauthorized = createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:study:request": { ok: false, status: 401, data: { error: "Token inválido" } }
    } });
    await settle();
    el("soaa-test-connection").click();
    await settle();
    assert.equal(el("soaa-connection-status").textContent, "Token inválido");
    assert.equal(el("soaa-test-connection").disabled, false);

    unauthorized.window.close();
    dom = undefined;
    createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:study:request": { ok: false, error: "SOAA indisponível" }
    } });
    await settle();
    el("soaa-test-connection").click();
    await settle();
    assert.equal(el("soaa-connection-status").textContent, "SOAA indisponível");
    assert.equal(el("soaa-connection-status").dataset.tone, "error");
  });

  it("orienta a renovar o código quando a ponte responde 401 sem detalhe", async () => {
    createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:study:request": { ok: false, status: 401, data: {} }
    } });
    await settle();
    el("soaa-test-connection").click();
    await settle();
    assert.match(el("soaa-connection-status").textContent, /Copie o código atual no SOAA Desktop/);
  });

  it("exibe fallback de OAuth quando o backend responde sem mensagem de erro", async () => {
    createOptions({ messages: { "soaa:oauth-status": { ok: false } } });
    await settle();
    assert.equal(el("oauth-status").textContent, "Falha ao consultar o OAuth.");

    dom.window.close();
    dom = undefined;
    createOptions({ messages: { "soaa:oauth-status": { ok: false, error: "OAuth indisponível" } } });
    await settle();
    assert.equal(el("oauth-status").textContent, "OAuth indisponível");
  });

  it("exibe sessão conectada sem prazo de expiração e sem redirect URI", async () => {
    createOptions({ messages: { "soaa:oauth-status": { ok: true, status: { connected: true, expired: false } } } });
    await settle();
    assert.match(el("oauth-status").textContent, /Conectado até/);
    assert.equal(el("redirect-uri").value, "");
    assert.equal(el("oauth-status").dataset.tone, "ok");
  });

  it("atualiza histórico, apresenta falha e sempre reabilita o botão", async () => {
    const app = createOptions({ messages: {
      "soaa:oauth-status": { ok: true, status: { connected: false } },
      "soaa:scan-history": { ok: true, history: { count: 12 } }
    } });
    await settle();
    el("scan-history").click();
    await settle();
    assert.match(el("status").textContent, /12 vídeos/);
    assert.equal(el("scan-history").disabled, false);
    app.sent.length = 0;
    app.window.browser.runtime.sendMessage = async () => ({ ok: false, error: "Histórico bloqueado" });
    el("scan-history").click();
    await settle();
    assert.match(el("status").textContent, /Histórico bloqueado/);
    assert.match(el("history-status").textContent, /Falha/);
    assert.equal(el("scan-history").disabled, false);
  });

  it("respeita cancelamento e apaga apenas dados da extensão quando confirmado", async () => {
    const cancelled = createOptions({ state: { settings: { silo: "A" }, playlists: [], custom: "preservar" }, confirm: false });
    await settle();
    el("clear-data").click();
    await settle();
    assert.equal(cancelled.storage.playlists.length, 0);
    assert.equal(cancelled.storage.custom, "preservar");

    cancelled.window.close();
    dom = undefined;
    const accepted = createOptions({ state: { playlists: [{ id: "x" }], watch: { x: {} }, history: { count: 1 }, lastCapture: {}, "tmc-point:demo": { seconds: 10 } }, confirm: true });
    await settle();
    el("clear-data").click();
    await settle();
    assert.equal(accepted.storage.playlists, undefined);
    assert.equal(accepted.storage.watch, undefined);
    assert.equal(accepted.storage.history, undefined);
    assert.equal(accepted.storage.lastCapture, undefined);
    assert.match(el("status").textContent, /apagados/);
  });

  it("copia URI do redirect e oferece fallback manual se clipboard falhar", async () => {
    const copied = createOptions({ messages: { "soaa:oauth-status": { ok: true, status: { connected: false, redirectUri: "moz-extension://soaa/callback" } } } });
    await settle();
    el("copy-redirect").click();
    await settle();
    assert.equal(copied.window.__copied, "moz-extension://soaa/callback");
    assert.match(el("status").textContent, /copiada/);

    copied.window.close();
    dom = undefined;
    createOptions({ clipboardError: new Error("sem clipboard"), messages: { "soaa:oauth-status": { ok: true, status: { connected: false } } } });
    await settle();
    el("copy-redirect").click();
    await settle();
    assert.match(el("status").textContent, /copie manualmente/);
  });
});

it("indica a necessidade de atualizar a ponte legada",async()=>{
  createOptions({messages:{"soaa:oauth-status":{ok:true,status:{connected:false}},"soaa:study:request":{ok:false,status:404}}});
  await settle();
  el("soaa-test-connection").click();
  await settle();
  assert.match(el("soaa-connection-status").textContent,/Atualize o SOAA Desktop/);
});
