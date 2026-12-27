"use strict";

/**
 * Recorte exclusivo otaia — ramos nunca executados de `demo.js`
 * (medição anterior: 100% linhas, 93,44% branches, 100% funções).
 *
 * A lista de alvos veio do perfil V8 (`coverage-tmp/branches.mjs`), não de
 * suposição. Ramos virgens apontados:
 *   - linha 19: `COURSES.find(...) || COURSES[0]` dentro de `fillSubjects`;
 *   - linha 34: o mesmo fallback dentro de `render`;
 *   - linha 75: `state.focusSubject || state.subject` no texto do deep work;
 *   - linha 86: `if (timer)` do lado falso (bloco concluído sem relógio armado);
 *   - linha 127: fallback do `save-note` (verificado no último caso abaixo).
 *
 * Cada caso provoca o caminho real (estado lido do storage, evento `change` do
 * painel, tick do relógio, evento `storage.onChanged`) e afere o efeito
 * observável na tela, no estado persistido ou nas mensagens do runtime.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const demoPath = path.join(root, "demo.js");
const BASE = 1785000000000;

let dom;
let currentTime;

function createDemo({ state = {}, enabled = false, now = BASE } = {}) {
  dom?.window.close();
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
  dom = new JSDOM(fs.readFileSync(path.join(root, "popup.html"), "utf8"), {
    url: "moz-extension://soaa/popup.html",
    runScripts: "outside-only"
  });
  const { window } = dom;
  window.browser = browser;
  currentTime = now;
  window.Date.now = () => currentTime;
  window.setInterval = (callback) => { const id = ++intervalId; intervals.set(id, callback); return id; };
  window.clearInterval = (id) => intervals.delete(id);
  window.setTimeout = (callback) => { callback(); return 1; };
  vm.runInContext(fs.readFileSync(demoPath, "utf8"), dom.getInternalVMContext(), { filename: demoPath });
  return {
    window,
    storage,
    sent,
    intervals,
    emit(changes, area = "local") { for (const fn of listeners) fn(changes, area); },
    avançar(milissegundos) { currentTime = now + milissegundos; },
    relógio() { for (const callback of [...intervals.values()]) callback(); }
  };
}

async function settle() {
  for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setImmediate(resolve));
}

const el = (id) => dom.window.document.getElementById(id);

afterEach(() => {
  dom?.window.close();
  dom = undefined;
});

describe("demo.js da extensão Firefox — lacunas (otaia)", () => {

  it("usa a matéria exibida no painel quando o bloco salvo chegou sem matéria própria", async () => {
    const app = createDemo({
      state: { extensionDemoState: {
        courseId: "enem", subject: "Redação", title: "Aula antiga", playlist: "https://youtube.com/playlist?list=PL-ENEM",
        position: 0, duration: 1800, notes: [], focusDeadline: BASE + 300_000, focusSubject: null, focusCount: 3, focusDoneMessage: ""
      } }
    });
    const enabled = await app.window.SOAAExtensionDemo.init();
    await settle();

    assert.equal(enabled, false, "o painel não abre o modo demo sozinho");
    assert.equal(el("demo-focus-clock").textContent, "5:00", "o relógio do bloco salvo vem do prazo guardado");
    assert.equal(el("demo-focus-message").textContent, `Deep work · ${el("demo-subject").value}`,
      "sem matéria própria do foco o aviso assume a matéria que está na tela");
    assert.doesNotMatch(el("demo-focus-message").textContent, /null/, "a tela nunca mostra a palavra null");
    assert.equal(el("demo-alert").hidden, true, "faltando tempo para o fim não há alerta");
    assert.equal(app.storage.extensionDemoState.focusSubject, null, "a matéria ausente continua ausente no storage");
    assert.deepEqual(app.sent, [], "inicializar o painel demo não fala com o runtime");

    app.avançar(255_000);
    app.relógio();
    assert.equal(el("demo-focus-clock").textContent, "0:45", "o tick do relógio aproxima o fim do bloco");
    assert.equal(el("demo-alert").hidden, false);
    assert.equal(el("demo-alert").classList.contains("warning"), true);
    assert.equal(el("demo-alert").textContent, "Falta 0:45 para encerrar o foco de null. Prepare o fechamento e registre uma nota.",
      "o alerta de reta final continua usando a matéria do bloco, mesmo vazia");
    assert.equal(el("demo-focus-message").textContent, `Deep work · ${el("demo-subject").value}`);
  });

  it("mostra o bloco concluído quando o prazo chega vencido antes de qualquer relógio", async () => {
    const app = createDemo({
      state: { extensionDemoState: {
        courseId: "mechatronics", subject: "Cálculo diferencial", position: 600, duration: 1800, notes: [],
        focusDeadline: BASE - 1000, focusSubject: "Cálculo diferencial", focusCount: 1, focusDoneMessage: ""
      } }
    });
    await app.window.SOAAExtensionDemo.init();
    await settle();

    assert.equal(el("demo-focus-clock").textContent, "0:00", "prazo vencido congela o relógio em zero");
    assert.equal(el("demo-alert").hidden, false);
    assert.equal(el("demo-alert").classList.contains("warning"), false, "bloco concluído não é aviso de reta final");
    assert.equal(el("demo-alert").textContent, "Bloco concluído: Cálculo diferencial. Atualizando o demo…");
    assert.equal(el("demo-focus-message").textContent, "Foco concluído. Registre uma nota no Brain Dump.");
    assert.equal(el("demo-focus-start").textContent, "Reiniciar foco", "o botão oferece reiniciar o bloco encerrado");
    assert.equal(app.intervals.size, 1, "o relógio é rearmado porque o prazo continua salvo");

    app.relógio();
    assert.equal(app.intervals.size, 0, "o primeiro tick desarma o relógio que já concluiu o bloco");
    assert.equal(el("demo-alert").textContent, "Bloco concluído: Cálculo diferencial. Atualizando o demo…");
    assert.equal(app.storage.extensionDemoState.focusDeadline, BASE - 1000, "concluir o bloco não apaga o prazo do storage");
  });

  it("devolve o painel ao primeiro curso quando a seleção do seletor ficou obsoleta", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    await settle();

    el("demo-course").value = "curso removido";
    assert.equal(el("demo-course").value, "", "a seleção obsoleta não sobrevive no seletor");
    el("demo-course").dispatchEvent(new app.window.Event("change"));
    await settle();

    assert.equal(el("demo-course").value, "mechatronics", "o painel volta para o curso que existe");
    assert.equal(el("demo-subject").value, "Cálculo diferencial", "a matéria escolhida continua válida no curso recuperado");
    assert.equal(el("demo-subject-context").textContent, "Engenharia Mecatrônica · Cálculo diferencial");
    assert.equal(app.storage.extensionDemoState.courseId, "mechatronics", "a recuperação é gravada no storage");
    assert.deepEqual(app.sent, [], "nada é enviado ao runtime durante a recuperação");
  });

  it("desenha o painel quando o estado sincronizado traz um curso que saiu da lista", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    await settle();

    app.emit({ extensionDemoState: { newValue: {
      courseId: "curso removido", subject: "Astronomia", position: 900, duration: 1800, notes: [],
      focusDeadline: null, focusSubject: null, focusCount: 6, focusDoneMessage: "Bloco de outro painel concluído"
    } } });
    await settle();

    assert.equal(el("demo-course").value, "mechatronics", "o curso sincronizado inexistente cai no primeiro da lista");
    assert.equal(el("demo-subject-context").textContent, `Engenharia Mecatrônica · ${el("demo-subject").value}`);
    assert.equal(el("demo-course-progress").textContent, "Etapa: 50%", "o progresso veio do estado sincronizado");
    assert.equal(el("demo-progress-time").textContent, "15:00 / 30:00");
    assert.equal(el("demo-focus-count").textContent, "6", "a contagem de blocos sincronizada aparece na tela");
    assert.equal(el("demo-alert").hidden, false);
    assert.match(el("demo-alert").textContent, /Bloco de outro painel concluído/);
  });

  it("registra a nota no curso recuperado antes do caderno, deixando o fallback do caderno sem uso", async () => {
    const app = createDemo();
    await app.window.SOAAExtensionDemo.init();
    await settle();

    app.emit({ extensionDemoState: { newValue: {
      courseId: "curso removido", subject: "Astronomia", position: 0, duration: 1800, notes: [],
      focusDeadline: null, focusSubject: null, focusCount: 0, focusDoneMessage: ""
    } } });
    el("demo-note").value = "Revisar o curso que sumiu da lista.";
    el("demo-save-note").click();
    await settle();

    assert.equal(el("demo-notes-count").textContent, "1");
    assert.equal(el("demo-note").value, "", "o campo do caderno é limpo depois de salvar");
    assert.equal(app.storage.extensionDemoState.notes[0].course, "Engenharia Mecatrônica",
      "a nota entra no curso já normalizado pelo painel: o fallback interno do caderno nunca é alcançado por uso real");
    assert.equal(app.storage.extensionDemoState.notes[0].subject, el("demo-subject").value);
    assert.match(el("demo-notes-list").textContent, /Revisar o curso que sumiu da lista\./);
    assert.deepEqual(app.sent, [], "salvar nota demo não fala com o SOAA");
  });
});
