"use strict";

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
let dom;
let currentTime;
function createDemo({ state = {}, enabled = false } = {}) {
  const storage = structuredClone(state);
  storage.extensionDemoEnabled = enabled;
  const sent = [];
  const listeners = [];
  const intervals = new Map();
  let intervalId = 0;
  const browser = {
    storage: {
      local: {
        async get(key) { return { [key]: storage[key] }; },
        async set(patch) {
          for (const [key, newValue] of Object.entries(patch)) {
            const oldValue = storage[key];
            storage[key] = newValue;
            for (const fn of listeners) fn({ [key]: { oldValue, newValue } }, "local");
          }
        }
      },
      onChanged: { addListener(fn) { listeners.push(fn); } }
    },
    runtime: { async sendMessage(message) { sent.push(message); return { ok: true }; } }
  };
  dom = new JSDOM(fs.readFileSync(path.join(root, "popup.html"), "utf8"), { url: "moz-extension://soaa/popup.html", runScripts: "outside-only" });
  const { window } = dom;
  window.browser = browser;
  currentTime = Date.now();
  window.Date.now = () => currentTime;
  window.setInterval = (callback) => { const id = ++intervalId; intervals.set(id, callback); return id; };
  window.clearInterval = (id) => intervals.delete(id);
  window.setTimeout = (callback) => { callback(); return 1; };
  const demoPath = path.join(root, "demo.js");
  vm.runInContext(fs.readFileSync(demoPath, "utf8"), dom.getInternalVMContext(), { filename: demoPath });
  return { window, storage, sent, intervals, emit(changes, area = "local") { for (const fn of listeners) fn(changes, area); } };
}
async function settle() { for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve)); }
function el(id) { return dom.window.document.getElementById(id); }
afterEach(() => { dom?.window.close(); dom = undefined; });

describe("modo de demonstração da extensão", () => {
  it("inicializa dados demo e alterna modo sem chamar gravação do SOAA", async () => {
    const app = createDemo();
    const enabled = await app.window.SOAAExtensionDemo.init();
    assert.equal(enabled, false);
    assert.equal(el("demo-course").value, "mechatronics");
    assert.equal(el("demo-subject").value, "Cálculo diferencial");
    assert.equal(el("demo-progress-label").textContent, "0% da aula");
    el("toggle-demo").click();
    await settle();
    assert.equal(app.storage.extensionDemoEnabled, true);
    assert.equal(app.window.document.body.classList.contains("demo-mode"), true);
    assert.equal(el("toggle-demo").getAttribute("aria-pressed"), "true");
    el("toggle-demo").click();
    await settle();
    assert.equal(app.storage.extensionDemoEnabled, false);
    assert.equal(app.window.document.body.classList.contains("demo-mode"), false);
    assert.deepEqual(app.sent.map((message) => message.type), ["soaa:demo:focus-cancel"]);
  });

  it("troca curso e matéria, simula avanço limitado e reinicia a videoaula", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    el("demo-course").value = "aerospace";
    el("demo-course").dispatchEvent(new app.window.Event("change"));
    await settle();
    assert.equal(el("demo-subject").value, "Cálculo diferencial");
    assert.match(el("demo-subject-context").textContent, /Engenharia Aeroespacial/);
    el("demo-subject").value = "Propulsão";
    el("demo-subject").dispatchEvent(new app.window.Event("change"));
    el("demo-playlist").value = "https://youtube.com/playlist?list=PL-AERO";
    el("demo-playlist").dispatchEvent(new app.window.Event("change"));
    el("demo-video-title").value = "Motores de foguete";
    el("demo-video-title").dispatchEvent(new app.window.Event("change"));
    el("demo-add-progress").click();
    await settle();
    assert.equal(el("demo-progress-label").textContent, "17% da aula");
    assert.equal(el("demo-progress-time").textContent, "5:00 / 30:00");
    for (let index = 0; index < 6; index += 1) el("demo-add-progress").click();
    await settle();
    assert.equal(el("demo-progress-label").textContent, "100% da aula");
    el("demo-reset").click();
    await settle();
    assert.equal(el("demo-progress-label").textContent, "0% da aula");
    assert.equal(app.storage.extensionDemoState.courseId, "aerospace");
    assert.equal(app.storage.extensionDemoState.subject, "Propulsão");
    assert.equal(app.storage.extensionDemoState.playlist, "https://youtube.com/playlist?list=PL-AERO");
    assert.equal(app.storage.extensionDemoState.title, "Motores de foguete");
    assert.deepEqual(app.sent, []);
  });

  it("ignora nota vazia e salva Brain Dump relacionado ao curso e matéria selecionados", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    el("demo-save-note").click();
    el("demo-note").value = "  \n  ";
    el("demo-save-note").click();
    await settle();
    assert.equal(el("demo-notes-count").textContent, "0");
    el("demo-course").value = "excel";
    el("demo-course").dispatchEvent(new app.window.Event("change"));
    el("demo-subject").value = "Power Query";
    el("demo-subject").dispatchEvent(new app.window.Event("change"));
    el("demo-note").value = "Lembrar de normalizar as colunas antes de mesclar.";
    el("demo-save-note").click();
    await settle();
    assert.equal(el("demo-note").value, "");
    assert.equal(el("demo-notes-count").textContent, "1");
    assert.match(el("demo-notes-list").textContent, /Power Query/);
    assert.equal(app.storage.extensionDemoState.notes[0].course, "Excel e análise de dados");
    assert.equal(app.storage.extensionDemoState.notes[0].subject, "Power Query");
    assert.deepEqual(app.sent, []);
  });

  it("limita anotações recentes a 30 e o painel exibe as quatro mais novas", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    for (let index = 0; index < 31; index += 1) {
      el("demo-note").value = `Nota ${index}`;
      el("demo-save-note").click();
    }
    await settle();
    assert.equal(app.storage.extensionDemoState.notes.length, 30);
    assert.equal(el("demo-notes-list").children.length, 4);
    assert.match(el("demo-notes-list").textContent, /Nota 30/);
    assert.doesNotMatch(el("demo-notes-list").textContent, /Nota 0/);
  });

  it("inicia deep work com duração limitada, envia deadline demo e avisa ao se aproximar do fim", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    el("demo-focus-duration").value = "120";
    el("demo-focus-start").click();
    await settle();
    const deadline = app.storage.extensionDemoState.focusDeadline;
    assert.equal(deadline, currentTime + 90 * 60_000);
    assert.equal(app.sent[0].type, "soaa:demo:focus-start");
    assert.equal(app.sent[0].deadline, deadline);
    assert.match(el("demo-focus-message").textContent, /Cálculo diferencial/);
    currentTime = deadline - 30_000;
    for (const callback of app.intervals.values()) callback();
    assert.equal(el("demo-focus-clock").textContent, "0:30");
    assert.equal(el("demo-alert").hidden, false);
    assert.equal(el("demo-alert").classList.contains("warning"), true);
    assert.equal(app.intervals.size, 1);
    el("demo-focus-duration").value = "0";
    el("demo-focus-start").click();
    await settle();
    assert.equal(app.storage.extensionDemoState.focusDeadline, currentTime + 5 * 60_000);
    assert.equal(app.intervals.size, 1);
    assert.deepEqual(app.sent.map((message) => message.type), ["soaa:demo:focus-start", "soaa:demo:focus-start"]);
  });

  it("marca conclusão do foco, restaura estado sincronizado e ignora mudanças externas/incompletas", async () => {
    const deadline = Date.now() + 60_000;
    const app = createDemo({ state: { extensionDemoState: { courseId: "embedded", subject: "RTOS", focusSubject: "RTOS", focusDeadline: deadline, focusCount: 2 } }, enabled: true });
    const enabled = await app.window.SOAAExtensionDemo.init();
    assert.equal(enabled, true);
    assert.equal(app.window.document.body.classList.contains("demo-mode"), true);
    assert.match(el("demo-focus-message").textContent, /RTOS/);
    currentTime = deadline;
    for (const callback of app.intervals.values()) callback();
    assert.match(el("demo-alert").textContent, /Bloco concluído/);
    assert.equal(el("demo-focus-message").textContent, "Foco concluído. Registre uma nota no Brain Dump.");
    app.emit({ extensionDemoState: { newValue: { courseId: "enem", subject: "Redação", notes: [], focusCount: 4 } } }, "sync");
    assert.equal(el("demo-subject-context").textContent.includes("ENEM"), false);
    app.emit({ extensionDemoState: {} });
    assert.equal(el("demo-focus-count").textContent, "2");
    app.emit({ extensionDemoState: { newValue: { courseId: "enem", subject: "Matemática", notes: [], focusCount: 4 } } });
    assert.match(el("demo-subject-context").textContent, /ENEM · Matemática/);
    assert.equal(el("demo-focus-count").textContent, "4");
  });

  it("recupera curso/matéria inválidos e mostra mensagem de foco concluído sem timer ativo", async () => {
    const app = createDemo({ state: { extensionDemoState: {
      courseId: "curso removido", subject: "matéria removida", title: "Leitura local", playlist: "", position: 300, duration: 1800,
      notes: [], focusDeadline: null, focusSubject: null, focusCount: 1, focusDoneMessage: "Bloco anterior concluído"
    } } });
    await app.window.SOAAExtensionDemo.init();
    assert.equal(el("demo-course").value, "mechatronics");
    assert.equal(el("demo-subject").value, "Matemática aplicada");
    assert.equal(el("demo-subject-context").textContent, "Engenharia Mecatrônica · Matemática aplicada");
    assert.equal(el("demo-alert").hidden, false);
    assert.match(el("demo-alert").textContent, /Bloco anterior concluído/);
    assert.equal(el("demo-focus-message").textContent, "Bloco anterior concluído");
    assert.equal(app.intervals.size, 0);
  });
});
