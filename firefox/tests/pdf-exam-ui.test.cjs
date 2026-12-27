const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup(options = {}) {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(
    '<!doctype html><html><body><header><nav class="titlebar"><strong id="name">Leitor</strong></nav></header>' +
    '<div id="page-stage"><canvas id="sheet"></canvas></div></body></html>',
    { url: "https://example.invalid/pdf-reader.html", runScripts: "outside-only" }
  );
  const w = dom.window;
  const storage = options.storage || {};
  const sent = [];
  const intervals = new Map();
  let nextInterval = 1;
  let getCalls = 0;
  let setCalls = 0;
  let tick = options.now ?? 1_000;

  w.Date.now = () => tick;
  w.setInterval = (fn, ms) => {
    const id = nextInterval++;
    intervals.set(id, { fn, ms });
    return id;
  };
  w.clearInterval = id => { intervals.delete(id); };
  Object.defineProperty(w, "innerWidth", { value: options.width ?? 1_000, writable: true, configurable: true });
  Object.defineProperty(w, "innerHeight", { value: options.height ?? 800, writable: true, configurable: true });

  const storageGet = options.get || (async () => ({ ...storage }));
  const storageSet = options.set || (async patch => { Object.assign(storage, patch); });
  w.browser = {
    storage: {
      local: {
        get: async keys => { getCalls++; return storageGet(keys); },
        set: async patch => { setCalls++; return storageSet(patch); }
      }
    },
    runtime: {
      sendMessage: async message => {
        sent.push(message);
        return options.send ? options.send(message) : { ok: true };
      }
    }
  };

  vm.runInContext(read("pdf-exam.js"), dom.getInternalVMContext(), { filename: path.join(__dirname, "..", "pdf-exam.js") });
  vm.runInContext(read("pdf-exam-ui.js"), dom.getInternalVMContext(), { filename: path.join(__dirname, "..", "pdf-exam-ui.js") });

  const byId = id => w.document.getElementById(id);
  const click = id => byId(id).click();
  const setValue = (id, value) => { byId(id).value = value; };
  const pointer = (type, target, { x = 0, y = 0, id = 1, button = 0 } = {}) => {
    const event = new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button });
    Object.defineProperty(event, "pointerId", { value: id });
    target.dispatchEvent(event);
  };
  const fireInterval = () => {
    const next = intervals.values().next().value;
    if (next) next.fn();
  };
  return {
    dom, w, storage, sent, intervals,
    get getCalls() { return getCalls; },
    get setCalls() { return setCalls; },
    now(value) { tick = value; },
    byId, click, setValue, pointer, fireInterval,
    async sync(book, page = 1) {
      w.pdfExamUi.sync(book, page);
      await flush();
    },
    cleanup() { w.close(); }
  };
}

function makeBook(overrides = {}) {
  return {
    key: "pdf-page:abc",
    meta: {
      fileHash: "sha256:abc",
      sourceUrl: "file:///SOAA/abc/Livro.pdf",
      pdfId: 7,
      title: "Livro"
    },
    sequence: [
      { kind: "pdf", page: 1 },
      { kind: "pdf", page: 2 },
      { kind: "answer", id: "answer-1", afterPage: 2 },
      { kind: "pdf", page: 3 }
    ],
    ...overrides
  };
}

test("botão Modo prova e painel flutuante abrem, fecham e persistem o estado do painel", async t => {
  const app = setup();
  t.after(app.cleanup);
  const toggle = app.byId("exam-toggle");
  const panel = app.byId("exam-panel");
  assert.ok(toggle, "deve existir o botão Modo prova");
  assert.equal(toggle.textContent, "Modo prova");
  assert.equal(toggle.disabled, true);
  assert.equal(toggle.getAttribute("aria-controls"), "exam-panel");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(panel.hidden, true);
  assert.equal(panel.getAttribute("role"), "dialog");
  assert.equal(panel.getAttribute("aria-label"), "Modo prova");
  for (const id of ["exam-name", "exam-institution", "exam-subject", "exam-date", "exam-duration"]) {
    assert.ok(panel.querySelector(`label[for="${id}"]`), `o campo ${id} deve ter rótulo acessível`);
    assert.ok(app.byId(id));
  }
  assert.ok(panel.querySelector('label[for="exam-note"]'), "a nota rápida deve ter rótulo acessível");
  assert.equal(app.byId("exam-drag-handle").getAttribute("aria-label"), "Arrastar painel do modo prova");
  assert.equal(app.byId("exam-close").getAttribute("aria-label"), "Fechar modo prova");
  assert.equal(app.byId("exam-remaining").getAttribute("role"), "timer");

  app.w.pdfExamUi.sync(null, 0);
  await flush();
  assert.equal(toggle.disabled, true);
  assert.equal(panel.hidden, true);
  await app.sync({ meta: {} }, 1);
  assert.equal(toggle.disabled, true, "documento sem hash não ativa o modo prova");

  await app.sync(makeBook(), 1);
  assert.equal(toggle.disabled, false);
  assert.equal(panel.hidden, true);
  assert.match(app.byId("exam-note-page").textContent, /1/);
  assert.equal(app.byId("exam-remaining").textContent, "00:00");

  app.setValue("exam-name", "Rascunho digitado");
  await app.sync(makeBook(), 2);
  assert.equal(app.byId("exam-name").value, "Rascunho digitado", "trocar de página não recarrega nem apaga o formulário");
  assert.match(app.byId("exam-note-page").textContent, /2/);
  assert.equal(app.getCalls, 1, "a mesma prova não deve ser relida a cada troca de página");

  app.click("exam-toggle");
  await flush();
  assert.equal(panel.hidden, false);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(panel.style.left, "24px");
  assert.equal(panel.style.top, "24px");
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).panel.open, true);

  app.click("exam-close");
  await flush();
  assert.equal(panel.hidden, true);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).panel.open, false);
});

test("cronômetro inicia, valida duração, pausa, retoma, finaliza e expira sem timer com painel fechado", async t => {
  const app = setup({ storage: { "pdf-exam:sha256:abc": "" } });
  t.after(app.cleanup);
  await app.sync(makeBook(), 1);
  app.click("exam-toggle");
  await flush();

  app.click("exam-start");
  assert.match(app.byId("exam-status").textContent, /duração maior que zero/);
  assert.equal(app.intervals.size, 0);
  assert.equal(app.byId("exam-start").disabled, false);

  app.setValue("exam-name", "  Simulado  ");
  app.setValue("exam-institution", "Instituição X");
  app.setValue("exam-subject", "Matemática");
  app.setValue("exam-date", "2027-01-10");
  app.setValue("exam-duration", "10");
  app.click("exam-start");
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Prova em andamento");
  assert.equal(app.byId("exam-remaining").textContent, "10:00");
  assert.equal(app.byId("exam-start").disabled, true);
  assert.equal(app.byId("exam-pause").disabled, false);
  assert.equal(app.byId("exam-resume").disabled, true);
  assert.equal(app.byId("exam-finish").disabled, false);
  assert.equal(app.byId("exam-name").disabled, true);
  assert.equal(app.intervals.size, 1);
  assert.equal(app.intervals.values().next().value.ms, 1_000);
  const saved = JSON.parse(app.storage["pdf-exam:sha256:abc"]);
  assert.equal(saved.exam.status, "running");
  assert.equal(saved.exam.name, "Simulado");

  app.now(61_000);
  app.fireInterval();
  assert.equal(app.byId("exam-remaining").textContent, "09:00");

  app.click("exam-pause");
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Prova pausada");
  assert.equal(app.byId("exam-remaining").textContent, "09:00");
  assert.equal(app.intervals.size, 0, "prova pausada não mantém timer");
  assert.equal(app.byId("exam-pause").disabled, true);
  assert.equal(app.byId("exam-resume").disabled, false);

  app.click("exam-toggle");
  await flush();
  assert.equal(app.byId("exam-panel").hidden, true);
  app.click("exam-toggle");
  await flush();
  assert.equal(app.byId("exam-panel").hidden, false);
  assert.equal(app.intervals.size, 0, "painel reaberto com prova pausada continua sem timer");

  app.now(90_000);
  app.click("exam-resume");
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Prova em andamento");
  assert.equal(app.byId("exam-remaining").textContent, "09:00");
  assert.equal(app.intervals.size, 1);

  app.click("exam-toggle");
  await flush();
  assert.equal(app.intervals.size, 0, "fechar o painel deve limpar o timer");
  app.click("exam-toggle");
  await flush();
  assert.equal(app.intervals.size, 1, "reabrir o painel retoma apenas a exibição do timer");

  app.now(91_000);
  app.fireInterval();
  assert.equal(app.byId("exam-remaining").textContent, "08:59");
  app.click("exam-finish");
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Prova finalizada");
  assert.equal(app.byId("exam-remaining").textContent, "08:59");
  assert.equal(app.intervals.size, 0);
  assert.equal(app.byId("exam-pause").disabled, true);
  assert.equal(app.byId("exam-resume").disabled, true);
  assert.equal(app.byId("exam-finish").disabled, true);
  app.now(900_000);
  assert.equal(app.byId("exam-remaining").textContent, "08:59", "o tempo não continua depois de finalizar");
});

test("expiração atualiza status, persiste e encerra o timer", async t => {
  const app = setup();
  t.after(app.cleanup);
  await app.sync(makeBook(), 1);
  app.click("exam-toggle");
  app.setValue("exam-duration", "1");
  app.now(5_000);
  app.click("exam-start");
  await flush();
  assert.equal(app.byId("exam-remaining").textContent, "01:00");
  app.now(66_000);
  app.fireInterval();
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Tempo esgotado");
  assert.equal(app.byId("exam-remaining").textContent, "00:00");
  assert.equal(app.intervals.size, 0);
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).exam.status, "expired");
});

test("reabre prova persistida com campos, posição do painel e modo demo isolado", async t => {
  const storage = {};
  const first = setup({ storage });
  await first.sync(makeBook(), 1);
  first.click("exam-toggle");
  first.setValue("exam-name", "  Vestibular  ");
  first.setValue("exam-institution", "Universidade");
  first.setValue("exam-subject", "Física");
  first.setValue("exam-date", "2027-02-01");
  first.setValue("exam-duration", "5");
  first.now(10_000);
  first.click("exam-start");
  await flush();
  first.now(40_000);
  first.click("exam-pause");
  await flush();
  const saved = JSON.parse(storage["pdf-exam:sha256:abc"]);
  assert.equal(saved.exam.name, "Vestibular");
  assert.equal(saved.exam.subject, "Física");
  assert.equal(saved.exam.date, "2027-02-01");
  assert.equal(saved.exam.status, "paused");
  assert.equal(saved.exam.elapsedMs, 30_000);
  assert.equal(saved.panel.open, true);
  first.cleanup();

  const second = setup({ storage });
  t.after(second.cleanup);
  await second.sync(makeBook(), 2);
  assert.equal(second.byId("exam-toggle").disabled, false);
  assert.equal(second.byId("exam-panel").hidden, false, "painel aberto deve ser restaurado");
  assert.equal(second.byId("exam-name").value, "Vestibular");
  assert.equal(second.byId("exam-institution").value, "Universidade");
  assert.equal(second.byId("exam-subject").value, "Física");
  assert.equal(second.byId("exam-date").value, "2027-02-01");
  assert.equal(second.byId("exam-duration").value, "5");
  assert.equal(second.byId("exam-status").textContent, "Prova pausada");
  assert.equal(second.byId("exam-remaining").textContent, "04:30");
  assert.equal(second.byId("exam-name").disabled, true);
  assert.equal(second.byId("exam-pause").disabled, true);
  assert.equal(second.byId("exam-resume").disabled, false);
  assert.match(second.byId("exam-note-page").textContent, /2/);
});

test("modo demo mantém prova apenas na sessão e nota não é enviada ao SOAA", async t => {
  const storage = { extensionDemoEnabled: true };
  const app = setup({ storage });
  t.after(app.cleanup);
  await app.sync(makeBook(), 1);
  app.click("exam-toggle");
  app.setValue("exam-duration", "5");
  app.click("exam-start");
  await flush();
  assert.equal(app.byId("exam-status").textContent, "Prova em andamento");
  assert.equal(storage["pdf-exam:sha256:abc"], undefined, "modo demo não grava a prova no armazenamento real");
  app.setValue("exam-note", "  Anotação demo  ");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.sent.length, 0);
  assert.equal(app.byId("exam-note-status").textContent, "Modo demo: nota não enviada ao SOAA.");
  assert.equal(app.byId("exam-note").value, "  Anotação demo  ");

  const reopenedDemo = setup({ storage });
  t.after(reopenedDemo.cleanup);
  await reopenedDemo.sync(makeBook(), 1);
  assert.equal(reopenedDemo.byId("exam-panel").hidden, true, "sessão demo recomeça sem registro persistido");
  assert.equal(reopenedDemo.byId("exam-status").textContent, "Configure a prova e clique em Iniciar prova.");
});

test("arrasta pela alça, limita à janela, restaura posição padrão e limpa durante drag", async t => {
  const app = setup({ width: 1_000, height: 800 });
  t.after(app.cleanup);
  await app.sync(makeBook(), 1);
  app.click("exam-toggle");
  await flush();
  const panel = app.byId("exam-panel");
  panel.getBoundingClientRect = () => ({ width: 320, height: 260 });
  const handle = app.byId("exam-drag-handle");
  assert.equal(panel.style.left, "24px");

  app.pointer("pointerdown", handle, { button: 2, x: 100, y: 100 });
  app.pointer("pointermove", app.w, { x: 200, y: 200, id: 1 });
  assert.equal(panel.style.left, "24px", "botão secundário não inicia arraste");

  app.pointer("pointerdown", handle, { x: 100, y: 100, id: 1 });
  app.pointer("pointermove", app.w, { x: 250, y: 180, id: 1 });
  assert.equal(panel.style.left, "174px");
  assert.equal(panel.style.top, "104px");
  app.pointer("pointermove", app.w, { x: 999, y: 999, id: 2 });
  assert.equal(panel.style.left, "174px", "outro ponteiro não move o painel");
  app.pointer("pointermove", app.w, { x: 5_000, y: 5_000, id: 1 });
  assert.equal(panel.style.left, "680px");
  assert.equal(panel.style.top, "540px");
  app.pointer("pointerup", app.w, { x: 100, y: 100, id: 2 });
  app.pointer("pointermove", app.w, { x: 4_950, y: 4_950, id: 1 });
  assert.equal(panel.style.left, "630px", "outro ponteiro solto não encerra o arraste");
  app.pointer("pointermove", app.w, { x: 5_000, y: 5_000, id: 1 });
  app.pointer("pointerup", app.w, { x: 5_000, y: 5_000, id: 1 });
  await flush();
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).panel.x, 680);
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).panel.y, 540);
  app.pointer("pointermove", app.w, { x: 100, y: 100, id: 1 });
  assert.equal(panel.style.left, "680px", "soltar remove o listener de movimento");

  app.w.innerWidth = 400;
  app.w.innerHeight = 300;
  app.w.dispatchEvent(new app.w.Event("resize"));
  assert.equal(panel.style.left, "80px");
  assert.equal(panel.style.top, "40px");

  app.click("exam-reset-position");
  await flush();
  assert.equal(panel.style.left, "24px");
  assert.equal(panel.style.top, "24px");
  assert.equal(JSON.parse(app.storage["pdf-exam:sha256:abc"]).panel.x, 24);

  app.pointer("pointerdown", handle, { x: 50, y: 50, id: 3 });
  app.pointer("pointermove", app.w, { x: 70, y: 80, id: 3 });
  assert.equal(panel.style.left, "44px");
  app.w.dispatchEvent(new app.w.Event("pagehide"));
  app.pointer("pointermove", app.w, { x: 120, y: 150, id: 3 });
  assert.equal(panel.style.left, "44px", "pagehide deve interromper o arraste");
});

test("notas rápidas usam página física e sessão, com sucesso, fila e falha de conexão", async t => {
  const storage = {};
  let reply = { ok: true };
  let rejectSend = null;
  const app = setup({
    storage,
    send: () => rejectSend ? rejectSend() : reply
  });
  t.after(app.cleanup);
  await app.sync(makeBook(), 2);
  app.click("exam-toggle");
  await flush();
  app.setValue("exam-note", "Antes de iniciar");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "Inicie a prova para salvar notas.");
  assert.equal(app.sent.length, 0);

  app.setValue("exam-duration", "10");
  app.click("exam-start");
  await flush();
  app.setValue("exam-note", "  Revisar fórmula  ");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.sent.length, 1);
  assert.equal(app.sent[0].type, "soaa:study:pdf-note");
  assert.equal(app.sent[0].payload.pageNumber, 2);
  assert.equal(app.sent[0].payload.content, "Revisar fórmula");
  assert.equal(app.sent[0].payload.documentKey, "sha256:abc");
  assert.equal(app.sent[0].payload.examSessionId, "exam-1000");
  assert.equal(app.byId("exam-note-status").textContent, "Nota salva no SOAA.");
  assert.equal(app.byId("exam-note").value, "");

  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "Digite uma nota antes de salvar.");
  assert.equal(app.sent.length, 1);

  reply = { ok: false, queued: true, error: "SOAA HTTP 503" };
  app.setValue("exam-note", "guardar");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "Nota na fila offline: SOAA HTTP 503");
  assert.equal(app.byId("exam-note").value, "guardar");

  reply = { ok: false, error: "PDF ainda não sincronizado" };
  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "PDF ainda não sincronizado");

  rejectSend = () => { throw new Error("Falha de rede"); };
  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "SOAA offline: Falha de rede");
  rejectSend = null;

  await app.sync(makeBook(), 3);
  assert.match(app.byId("exam-note-page").textContent, /2/, "folha de resolução aponta para a página física anterior");
  reply = { ok: true };
  app.setValue("exam-note", "na folha");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.sent.at(-1).payload.pageNumber, 2);

  await app.sync(makeBook(), 99);
  assert.match(app.byId("exam-note-page").textContent, /—/);
  app.setValue("exam-note", "fora");
  app.click("exam-save-note");
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "Informe uma página válida.");
});

test("nota aguarda envio sem duplicar clique", async t => {
  let resolveSend;
  const app = setup({
    send: () => new Promise(resolve => { resolveSend = resolve; })
  });
  t.after(app.cleanup);
  await app.sync(makeBook(), 1);
  app.click("exam-toggle");
  app.setValue("exam-duration", "5");
  app.click("exam-start");
  await flush();
  app.setValue("exam-note", "uma vez");
  app.click("exam-save-note");
  app.click("exam-save-note");
  assert.equal(app.byId("exam-note-status").textContent, "Salvando nota…");
  await flush();
  assert.equal(app.sent.length, 1);
  assert.equal(app.byId("exam-note-status").textContent, "Salvando nota…");
  resolveSend({ ok: true });
  await flush();
  assert.equal(app.byId("exam-note-status").textContent, "Nota salva no SOAA.");
});

test("falha de leitura, escrita e troca de modo mostra erro e recupera o painel", async t => {
  const writeFailure = setup({
    set: async () => { throw new Error("armazenamento bloqueado"); }
  });
  t.after(writeFailure.cleanup);
  await writeFailure.sync(makeBook(), 1);
  writeFailure.click("exam-toggle");
  await flush();
  assert.match(writeFailure.byId("exam-status").textContent, /Não foi possível salvar o estado da prova/);

  const readFailure = setup({
    get: async () => { throw new Error("leitura bloqueada"); }
  });
  t.after(readFailure.cleanup);
  await readFailure.sync(makeBook(), 1);
  assert.equal(readFailure.byId("exam-toggle").disabled, false);
  assert.equal(readFailure.byId("exam-panel").hidden, true);
  assert.equal(readFailure.byId("exam-status").textContent, "Falha ao ler o estado da prova neste navegador.");

  const storage = {};
  const modeChange = setup({ storage });
  t.after(modeChange.cleanup);
  await modeChange.sync(makeBook(), 1);
  modeChange.click("exam-toggle");
  await flush();
  storage.extensionDemoEnabled = true;
  modeChange.setValue("exam-duration", "5");
  modeChange.click("exam-start");
  await flush();
  assert.match(modeChange.byId("exam-status").textContent, /Não foi possível salvar o estado da prova/);
  await modeChange.sync(makeBook(), 1);
});

test("respostas antigas de leitura são ignoradas e pagehide limpa o timer", async t => {
  const pending = [];
  const app = setup({
    get: () => new Promise((resolve, reject) => { pending.push({ resolve, reject }); })
  });
  t.after(app.cleanup);
  const book = suffix => makeBook({ meta: { ...makeBook().meta, fileHash: `sha256:${suffix}` } });
  const record = (suffix, x, y) => app.w.SoaaPdfExam.serializeExamRecord({
    exam: app.w.SoaaPdfExam.createExam({ documentKey: `sha256:${suffix}`, durationMinutes: 5, name: suffix }, 1_000).state,
    panel: { open: true, x, y }
  });
  app.w.pdfExamUi.sync(book("aaa"), 1);
  app.w.pdfExamUi.sync(book("bbb"), 1);
  app.w.pdfExamUi.sync(book("ccc"), 1);
  pending[2].resolve({ "pdf-exam:sha256:ccc": app.w.SoaaPdfExam.serializeExamRecord({ exam: null, panel: { open: true, x: 30, y: 40 } }) });
  await flush();
  assert.equal(app.byId("exam-panel").hidden, false);
  assert.equal(app.byId("exam-panel").style.left, "30px");
  assert.equal(app.byId("exam-toggle").disabled, false);

  pending[0].resolve({ "pdf-exam:sha256:aaa": record("aaa", 50, 60) });
  await flush();
  assert.equal(app.byId("exam-panel").style.left, "30px", "resposta atrasada de outro PDF não pode sobrescrever a tela");
  assert.equal(app.byId("exam-name").value, "");

  pending[1].reject(new Error("leitura antiga falhou"));
  await flush();
  assert.equal(app.byId("exam-panel").style.left, "30px", "rejeição atrasada não pode virar erro na prova atual");
  assert.equal(app.byId("exam-status").textContent, "Configure a prova e clique em Iniciar prova.");

  app.setValue("exam-duration", "5");
  app.click("exam-start");
  await flush();
  assert.equal(app.intervals.size, 1);
  app.w.dispatchEvent(new app.w.Event("pagehide"));
  assert.equal(app.intervals.size, 0);
});
