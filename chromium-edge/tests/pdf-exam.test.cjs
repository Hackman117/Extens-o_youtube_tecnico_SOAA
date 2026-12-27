const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const sourcePath = path.join(__dirname, "..", "pdf-exam.js");
require(sourcePath);
function api() { return globalThis.SoaaPdfExam; }

const docKey = "sha256:abc123";
const sourceUrl = "file:///SOAA/abc123/Livro.pdf";

function makeExam(exam, overrides = {}, now = 1_000) {
  const result = exam.createExam({
    documentKey: docKey,
    sourceUrl,
    pdfId: 7,
    name: "  Simulado  ",
    institution: "  Instituição X ",
    subject: " Matemática ",
    date: " 2027-01-10 ",
    durationMinutes: 10,
    ...overrides
  }, now);
  assert.equal(result.ok, true);
  return result.state;
}

test("valida duração configurável e recusa zero ou inválida", () => {
  const exam = api();
  for (const invalid of [0, -1, "", "   ", "abc", null, undefined, NaN, Infinity, -Infinity]) {
    assert.equal(exam.normalizeExamDuration(invalid), null);
  }
  assert.equal(exam.normalizeExamDuration(0.5), 30_000);
  assert.equal(exam.normalizeExamDuration("2"), 120_000);
  assert.equal(exam.normalizeExamDuration(1.5), 90_000);

  assert.deepEqual(JSON.parse(JSON.stringify(exam.createExam({ durationMinutes: 0, documentKey: docKey }))), {
    ok: false, error: "Informe uma duração maior que zero."
  });
  assert.equal(exam.createExam({ durationMinutes: 10 }).error, "Escolha um documento antes de iniciar a prova.");
  assert.equal(exam.createExam({ durationMinutes: 10, documentKey: "   " }).error, "Escolha um documento antes de iniciar a prova.");
  assert.equal(exam.createExam().ok, false);

  const state = makeExam(exam);
  assert.deepEqual(state, {
    version: 1,
    sessionId: "exam-1000",
    documentKey: docKey,
    sourceUrl,
    pdfId: 7,
    name: "Simulado",
    institution: "Instituição X",
    subject: "Matemática",
    date: "2027-01-10",
    durationMs: 600_000,
    status: "idle",
    elapsedMs: 0,
    runningSince: null,
    startedAt: null,
    finishedAt: null,
    expired: false,
    createdAt: 1_000
  });

  const minimal = makeExam(exam, { name: 42, institution: undefined, subject: null, date: [], sourceUrl: 42, pdfId: "9" });
  assert.equal(minimal.name, "");
  assert.equal(minimal.institution, "");
  assert.equal(minimal.subject, "");
  assert.equal(minimal.date, "");
  assert.equal(minimal.sourceUrl, "");
  assert.equal(minimal.pdfId, null);
});

test("cronômetro inicia, pausa, retoma, finaliza e não conta depois de finalizada", () => {
  const exam = api();
  const idle = makeExam(exam);
  assert.equal(exam.startExam(null, 1_500), null);
  assert.equal(exam.pauseExam(null, 1_500), null);
  assert.equal(exam.resumeExam(null, 1_500), null);
  assert.equal(exam.finishExam(null, 1_500), null);
  assert.equal(exam.pauseExam(idle, 1_500), idle);
  assert.equal(exam.finishExam(idle, 1_500), idle);

  const running = exam.startExam(idle, 2_000);
  assert.equal(running.status, "running");
  assert.equal(running.startedAt, 2_000);
  assert.equal(running.runningSince, 2_000);
  assert.equal(exam.startExam(running, 3_000), running);

  let clock = exam.readExamClock(running, 62_000);
  assert.deepEqual(clock, { elapsedMs: 60_000, remainingMs: 540_000, expired: false, status: "running" });
  assert.equal(exam.formatExamRemaining(clock.remainingMs), "09:00");

  const paused = exam.pauseExam(running, 122_000);
  assert.equal(paused.status, "paused");
  assert.equal(paused.elapsedMs, 120_000);
  assert.equal(paused.runningSince, null);
  assert.equal(exam.pauseExam(paused, 130_000), paused);
  assert.deepEqual(exam.readExamClock(paused, 990_000), {
    elapsedMs: 120_000, remainingMs: 480_000, expired: false, status: "paused"
  });

  const resumed = exam.resumeExam(paused, 500_000);
  assert.equal(resumed.status, "running");
  assert.equal(resumed.runningSince, 500_000);
  assert.equal(resumed.elapsedMs, 120_000);
  assert.equal(exam.resumeExam(resumed, 501_000), resumed);
  assert.deepEqual(exam.readExamClock(resumed, 560_000), {
    elapsedMs: 180_000, remainingMs: 420_000, expired: false, status: "running"
  });

  const finished = exam.finishExam(resumed, 600_000);
  assert.equal(finished.status, "finished");
  assert.equal(finished.elapsedMs, 220_000);
  assert.equal(finished.finishedAt, 600_000);
  assert.equal(finished.expired, false);
  assert.deepEqual(exam.readExamClock(finished, 9_999_999), {
    elapsedMs: 220_000, remainingMs: 380_000, expired: false, status: "finished"
  });
  assert.equal(exam.tickExam(finished, 9_999_999), finished);
  assert.equal(exam.startExam(finished, 9_999_999), finished);
  assert.equal(exam.pauseExam(finished, 9_999_999), finished);
  assert.equal(exam.resumeExam(finished, 9_999_999), finished);
  assert.equal(exam.finishExam(finished, 9_999_999), finished);

  const pausedAtStart = exam.pauseExam(exam.startExam(makeExam(exam), 0), 30_000);
  const finishedFromPause = exam.finishExam(pausedAtStart, 40_000);
  assert.equal(finishedFromPause.status, "finished");
  assert.equal(finishedFromPause.elapsedMs, 30_000);
  assert.equal(finishedFromPause.finishedAt, 40_000);

  assert.deepEqual(exam.readExamClock(null), { elapsedMs: 0, remainingMs: 0, expired: false, status: "idle" });
  assert.equal(exam.formatExamRemaining(0), "00:00");
  assert.equal(exam.formatExamRemaining(-50), "00:00");
  assert.equal(exam.formatExamRemaining(undefined), "00:00");
  assert.equal(exam.formatExamRemaining(1), "00:01");
  assert.equal(exam.formatExamRemaining(60_000), "01:00");
  assert.equal(exam.formatExamRemaining(5_400_000), "90:00");
});

test("expira ao atingir a duração e não reinicia a contagem", () => {
  const exam = api();
  const started = exam.startExam(makeExam(exam, { durationMinutes: 2 }), 1_000);
  assert.equal(exam.tickExam(started, 120_999), started);
  assert.equal(exam.formatExamRemaining(exam.readExamClock(started, 120_999).remainingMs), "00:01");
  assert.equal(exam.readExamClock(started, 120_999).expired, false);
  assert.equal(exam.readExamClock(started, 121_000).expired, true);

  const expired = exam.tickExam(started, 500_000);
  assert.equal(expired.status, "expired");
  assert.equal(expired.elapsedMs, 120_000);
  assert.equal(expired.runningSince, null);
  assert.equal(expired.finishedAt, 121_000);
  assert.equal(expired.expired, true);
  assert.deepEqual(exam.readExamClock(expired, 9_999_999), {
    elapsedMs: 120_000, remainingMs: 0, expired: true, status: "expired"
  });
  assert.equal(exam.tickExam(expired, 9_999_999), expired);
  assert.equal(exam.startExam(expired, 9_999_999), expired);
  assert.equal(exam.pauseExam(expired, 9_999_999), expired);
  assert.equal(exam.resumeExam(expired, 9_999_999), expired);
  assert.equal(exam.finishExam(expired, 9_999_999), expired);
  assert.equal(exam.tickExam(null, 1), null);

  const pausedLate = exam.pauseExam(exam.startExam(makeExam(exam, { durationMinutes: 1 }), 0), 70_000);
  assert.equal(pausedLate.status, "expired");
  assert.equal(pausedLate.finishedAt, 60_000);

  const finishLate = exam.finishExam(exam.startExam(makeExam(exam, { durationMinutes: 1 }), 0), 70_000);
  assert.equal(finishLate.status, "expired");
  assert.equal(finishLate.finishedAt, 60_000);

  const pausedAtEnd = {
    ...makeExam(exam, { durationMinutes: 1 }),
    status: "paused", elapsedMs: 60_000, runningSince: null
  };
  const expiredPaused = exam.finishExam(pausedAtEnd, 80_000);
  assert.equal(expiredPaused.status, "expired");
  assert.equal(expiredPaused.finishedAt, 80_000);
  const resumedAtEnd = exam.resumeExam(pausedAtEnd, 90_000);
  assert.equal(resumedAtEnd.status, "expired");
  assert.equal(resumedAtEnd.finishedAt, 90_000);
});

test("persiste e restaura prova e painel locais ao reabrir", () => {
  const exam = api();
  assert.equal(exam.examStorageKey(" sha256:abc "), "pdf-exam:sha256:abc");
  for (const invalid of ["", "   ", null, 42]) assert.equal(exam.examStorageKey(invalid), "");

  const started = exam.startExam(makeExam(exam), 1_000);
  const storage = {
    [exam.examStorageKey(docKey)]: exam.serializeExamRecord({
      exam: started,
      panel: { open: true, x: 120, y: 80 }
    })
  };
  const reopened = exam.restoreExamRecord(storage[exam.examStorageKey(docKey)], docKey, 61_000);
  assert.equal(reopened.panel.open, true);
  assert.equal(reopened.panel.x, 120);
  assert.equal(reopened.panel.y, 80);
  assert.equal(reopened.exam.sessionId, started.sessionId);
  assert.equal(reopened.exam.status, "running");
  assert.equal(reopened.exam.documentKey, docKey);
  assert.equal(reopened.exam.sourceUrl, sourceUrl);
  assert.equal(reopened.exam.pdfId, 7);
  assert.equal(reopened.exam.name, "Simulado");
  assert.equal(reopened.exam.institution, "Instituição X");
  assert.equal(reopened.exam.subject, "Matemática");
  assert.equal(reopened.exam.date, "2027-01-10");
  assert.deepEqual(exam.readExamClock(reopened.exam, 61_000), {
    elapsedMs: 60_000, remainingMs: 540_000, expired: false, status: "running"
  });
  const expiredAfterReopen = exam.restoreExamRecord(storage[exam.examStorageKey(docKey)], docKey, 700_000);
  assert.equal(expiredAfterReopen.exam.status, "expired");
  assert.equal(exam.readExamClock(expiredAfterReopen.exam, 700_000).remainingMs, 0);

  const pausedState = exam.pauseExam(started, 31_000);
  const pausedRestored = exam.restoreExamRecord(
    exam.serializeExamRecord({ exam: pausedState, panel: { open: true, x: 30, y: 40 } }), docKey, 999_999
  );
  assert.equal(pausedRestored.exam.status, "paused");
  assert.equal(pausedRestored.exam.elapsedMs, 30_000);
  assert.equal(pausedRestored.exam.runningSince, null);
  assert.equal(pausedRestored.exam.finishedAt, null);

  const finishedState = exam.finishExam(started, 61_000);
  const finishedRestored = exam.restoreExamRecord(
    exam.serializeExamRecord({ exam: finishedState, panel: { open: false, x: 0, y: 0 } }), docKey, 9_999_999
  );
  assert.equal(finishedRestored.exam.status, "finished");
  assert.equal(finishedRestored.exam.finishedAt, 61_000);
  assert.equal(finishedRestored.exam.elapsedMs, 60_000);
  assert.deepEqual(exam.readExamClock(finishedRestored.exam, 9_999_999), {
    elapsedMs: 60_000, remainingMs: 540_000, expired: false, status: "finished"
  });

  const defaultPanel = { open: false, x: 24, y: 24 };
  assert.deepEqual(JSON.parse(JSON.stringify(exam.defaultExamPanel())), defaultPanel);
  for (const [raw, key] of [[null, docKey], [42, docKey], ["{", docKey], ["null", docKey], ['"texto"', docKey], ["{}", docKey]]) {
    assert.deepEqual(JSON.parse(JSON.stringify(exam.restoreExamRecord(raw, key, 5_000))), { exam: null, panel: defaultPanel });
  }
  const key = docKey;
  const wrongKey = JSON.stringify({
    type: "soaa-pdf-exam", version: 1, exam: started, panel: null
  });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.restoreExamRecord(wrongKey, "outro", 5_000))), { exam: null, panel: defaultPanel });
  const wrongType = JSON.stringify({ type: "outro", version: 1, exam: started, panel: null });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.restoreExamRecord(wrongType, key, 5_000))), { exam: null, panel: defaultPanel });
  const wrongVersion = JSON.stringify({ type: "soaa-pdf-exam", version: 2, exam: started, panel: null });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.restoreExamRecord(wrongVersion, key, 5_000))), { exam: null, panel: defaultPanel });

  const withBadPanel = JSON.stringify({
    type: "soaa-pdf-exam", version: 1, panel: { open: "sim", x: "ruim", y: 10 },
    exam: { version: 1, documentKey: docKey, durationMs: 0, status: "idle", elapsedMs: 0 }
  });
  const restoredBadPanel = exam.restoreExamRecord(withBadPanel, key, 5_000);
  assert.equal(restoredBadPanel.exam, null);
  assert.deepEqual(JSON.parse(JSON.stringify(restoredBadPanel.panel)), { open: false, x: 24, y: 10 });
  const badPanelY = JSON.stringify({
    type: "soaa-pdf-exam", version: 1, panel: { open: true, x: 12, y: "ruim" }, exam: null
  });
  const restoredBadY = exam.restoreExamRecord(badPanelY, key, 5_000);
  assert.equal(restoredBadY.exam, null);
  assert.deepEqual(JSON.parse(JSON.stringify(restoredBadY.panel)), { open: true, x: 12, y: 24 });

  const minimal = JSON.stringify({
    type: "soaa-pdf-exam", version: 1, panel: null,
    exam: {
      version: 1, documentKey: docKey, durationMs: 60_000, status: "idle", elapsedMs: 10,
      sessionId: "  ", name: 3, institution: null, subject: "  Física ", date: 9,
      startedAt: "x", finishedAt: null, expired: "não", createdAt: "x", sourceUrl: 5, pdfId: -1
    }
  });
  const restoredMinimal = exam.restoreExamRecord(minimal, key, 7_000);
  assert.equal(restoredMinimal.exam.sessionId, "exam-7000");
  assert.equal(restoredMinimal.exam.name, "");
  assert.equal(restoredMinimal.exam.institution, "");
  assert.equal(restoredMinimal.exam.subject, "Física");
  assert.equal(restoredMinimal.exam.date, "");
  assert.equal(restoredMinimal.exam.sourceUrl, "");
  assert.equal(restoredMinimal.exam.pdfId, null);
  assert.equal(restoredMinimal.exam.startedAt, null);
  assert.equal(restoredMinimal.exam.finishedAt, null);
  assert.equal(restoredMinimal.exam.expired, false);
  assert.equal(restoredMinimal.exam.createdAt, 7_000);
  assert.equal(restoredMinimal.exam.elapsedMs, 10);
  assert.equal(restoredMinimal.exam.sessionId, "exam-7000");
  assert.deepEqual(JSON.parse(JSON.stringify(restoredMinimal.panel)), defaultPanel);

  const invalidExams = [
    null,
    "texto",
    { ...started, version: 2 },
    { ...started, documentKey: "outro" },
    { ...started, durationMs: "600000" },
    { ...started, durationMs: 0 },
    { ...started, status: "correndo" },
    { ...started, elapsedMs: -1 },
    { ...started, elapsedMs: "x" },
    { ...started, status: "running", runningSince: null },
    { ...started, status: "paused", elapsedMs: 600_000, runningSince: null }
  ];
  for (const badExam of invalidExams) {
    const raw = JSON.stringify({ type: "soaa-pdf-exam", version: 1, exam: badExam, panel: defaultPanel });
    const restored = exam.restoreExamRecord(raw, key, 5_000);
    assert.equal(restored.exam, null);
  }
  const noSession = JSON.stringify({
    type: "soaa-pdf-exam", version: 1, panel: null,
    exam: { version: 1, documentKey: docKey, durationMs: 60_000, status: "idle", elapsedMs: 0, sessionId: 42, pdfId: 1.5 }
  });
  const restoredNoSession = exam.restoreExamRecord(noSession, key, 8_000);
  assert.equal(restoredNoSession.exam.sessionId, "exam-8000");
  assert.equal(restoredNoSession.exam.pdfId, null);
  const noDoc = JSON.stringify({ type: "soaa-pdf-exam", version: 1, exam: null, panel: null });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.restoreExamRecord(noDoc, "", 1))), { exam: null, panel: defaultPanel });
  assert.equal(typeof exam.serializeExamRecord(null), "string");
});

test("posição do painel é movível, limitada à janela e restaurável", () => {
  const exam = api();
  const viewport = { width: 1_000, height: 800 };
  const panel = { width: 320, height: 240 };
  assert.deepEqual(JSON.parse(JSON.stringify(exam.defaultExamPanel())), { open: false, x: 24, y: 24 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 100, y: 150 }, viewport, panel))), { x: 100, y: 150 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: -50, y: -10 }, viewport, panel))), { x: 0, y: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 900, y: 700 }, viewport, panel))), { x: 680, y: 560 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 100.4, y: 50.6 }, viewport, panel))), { x: 100, y: 51 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition(null, viewport, panel))), { x: 24, y: 24 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 10, y: 10 }, null, null))), { x: 0, y: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 10, y: 10 }, { width: "x", height: -4 }, { width: null, height: 0 }))), { x: 0, y: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 300, y: 300 }, { width: 200, height: 100 }, { width: 300, height: 200 }))), { x: 0, y: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.clampExamPanelPosition({ x: 100, y: 100 }, { width: "1000", height: "800" }, { width: "320", height: "240" }))), { x: 100, y: 100 });

  assert.deepEqual(JSON.parse(JSON.stringify(exam.moveExamPanel({ x: 100, y: 100 }, { x: 50, y: 30 }, viewport, panel))), { x: 150, y: 130 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.moveExamPanel({ x: 100, y: 100 }, { x: 2_000, y: 2_000 }, viewport, panel))), { x: 680, y: 560 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.moveExamPanel({ x: 100, y: 100 }, { x: -500, y: -500 }, viewport, panel))), { x: 0, y: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.moveExamPanel({ x: 100, y: 100 }, null, viewport, panel))), { x: 100, y: 100 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.moveExamPanel(null, { x: 10, y: "x" }, viewport, panel))), { x: 34, y: 24 });

  assert.deepEqual(JSON.parse(JSON.stringify(exam.resetExamPanelPosition(viewport, panel))), { x: 24, y: 24 });
  assert.deepEqual(JSON.parse(JSON.stringify(exam.resetExamPanelPosition({ width: 10, height: 10 }, panel))), { x: 0, y: 0 });
});

test("notas rápidas vinculam documento, página e sessão de prova", () => {
  const exam = api();
  const state = makeExam(exam);

  assert.equal(exam.createExamNotePayload(null, 1, "texto").ok, false);
  assert.equal(exam.createExamNotePayload("texto", 1, "texto").ok, false);
  assert.equal(exam.createExamNotePayload({ ...state, sessionId: 42 }, 1, "texto").ok, false);
  assert.equal(exam.createExamNotePayload({ ...state, sessionId: "" }, 1, "texto").ok, false);
  assert.equal(exam.createExamNotePayload(state, 0, "texto").ok, false);
  assert.equal(exam.createExamNotePayload(state, 1.5, "texto").ok, false);
  assert.equal(exam.createExamNotePayload(state, "2", "texto").ok, false);
  assert.equal(exam.createExamNotePayload(state, 2, "   ").error, "Digite uma nota antes de salvar.");
  assert.equal(exam.createExamNotePayload(state, 2, null).error, "Digite uma nota antes de salvar.");
  assert.equal(exam.createExamNotePayload(state, 2, "a".repeat(5_001)).error, "Nota muito longa (máximo 5000 caracteres).");
  assert.equal(exam.createExamNotePayload({ ...state, documentKey: " " }, 2, "texto").ok, false);
  assert.equal(exam.createExamNotePayload({ ...state, documentKey: 42 }, 2, "texto").error, "Documento da prova inválido.");
  assert.equal(exam.createExamNotePayload({ ...state, sourceUrl: "", pdfId: 0 }, 2, "texto").ok, false);
  assert.equal(exam.createExamNotePayload({ ...state, sourceUrl: 42, pdfId: null }, 2, "texto").ok, false);
  const fallbackMeta = exam.createExamNotePayload({ ...state, name: null, subject: 9, pdfId: "7" }, 2, "ok").payload;
  assert.equal(fallbackMeta.examName, "");
  assert.equal(fallbackMeta.examSubject, "");
  assert.equal(fallbackMeta.pdfId, null);

  const payload = exam.createExamNotePayload(state, 3, "  Revisar a fórmula  ").payload;
  assert.deepEqual(payload, {
    kind: "exam-quick-note",
    documentKey: docKey,
    sourceUrl,
    pdfId: 7,
    pageNumber: 3,
    content: "Revisar a fórmula",
    examSessionId: state.sessionId,
    examName: "Simulado",
    examSubject: "Matemática"
  });
  const onlyUrl = { ...state, pdfId: null };
  assert.equal(exam.createExamNotePayload(onlyUrl, 2, "x".repeat(5_000)).ok, true);
  const onlyId = { ...state, sourceUrl: "" };
  const idPayload = exam.createExamNotePayload(onlyId, 1, "ok").payload;
  assert.equal(idPayload.sourceUrl, "");
  assert.equal(idPayload.pdfId, 7);
});

test("salva nota pela ponte local e trata demo, fila e falha de conexão", async () => {
  const exam = api();
  const state = makeExam(exam);
  const calls = [];
  const storage = demo => ({ get: async key => { calls.push(["storage", key]); return demo === undefined ? undefined : { extensionDemoEnabled: demo }; } });
  const send = reply => async message => { calls.push(["send", message]); return typeof reply === "function" ? reply(message) : reply; };

  const invalid = await exam.saveExamNote({ state, pageNumber: 0, text: "nota", storage: storage(false), send: send({ ok: true }) });
  assert.equal(invalid.ok, false);
  assert.equal(calls.length, 0);
  assert.equal((await exam.saveExamNote()).ok, false);

  const noBridge = await exam.saveExamNote({ state, pageNumber: 1, text: "nota" });
  assert.deepEqual(noBridge.ok, false);
  assert.equal(noBridge.offline, true);
  const noStorageGet = await exam.saveExamNote({ state, pageNumber: 1, text: "nota", storage: {}, send: send({ ok: true }) });
  assert.equal(noStorageGet.ok, false);
  const noSend = await exam.saveExamNote({ state, pageNumber: 1, text: "nota", storage: storage(false) });
  assert.equal(noSend.ok, false);

  calls.length = 0;
  const demoStorage = await exam.saveExamNote({ state, pageNumber: 2, text: "nota demo", storage: storage(true), send: send({ ok: true }) });
  assert.equal(demoStorage.ok, true);
  assert.equal(demoStorage.demo, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["storage", "extensionDemoEnabled"]);

  calls.length = 0;
  const saved = await exam.saveExamNote({ state, pageNumber: 2, text: "  resposta  ", storage: storage(false), send: send({ ok: true }) });
  assert.equal(saved.ok, true);
  assert.equal(saved.demo, false);
  assert.equal(saved.payload.pageNumber, 2);
  assert.equal(saved.payload.content, "resposta");
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], "send");
  assert.equal(calls[1][1].type, "soaa:study:pdf-note");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1][1].payload)), JSON.parse(JSON.stringify(saved.payload)));

  const demoReply = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: send({ ok: true, demo: true }) });
  assert.equal(demoReply.ok, true);
  assert.equal(demoReply.demo, true);

  const queued = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: send({ ok: false, queued: true, error: "SOAA HTTP 503" }) });
  assert.equal(queued.ok, false);
  assert.equal(queued.queued, true);
  assert.equal(queued.error, "SOAA HTTP 503");
  const queuedNoMessage = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: send({ queued: true }) });
  assert.equal(queuedNoMessage.queued, true);
  assert.match(queuedNoMessage.error, /fila local/i);

  const refused = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: send({ ok: false, error: "PDF ainda não sincronizado" }) });
  assert.equal(refused.ok, false);
  assert.equal(refused.error, "PDF ainda não sincronizado");
  const noReply = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: send(undefined) });
  assert.equal(noReply.ok, false);
  assert.match(noReply.error, /salvar a nota/i);

  const networkError = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: async () => { throw new Error("Falha de rede"); } });
  assert.equal(networkError.ok, false);
  assert.equal(networkError.offline, true);
  assert.equal(networkError.error, "Falha de rede");
  assert.equal(networkError.payload.content, "nota");
  const stringError = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: async () => { throw "sem rede"; } });
  assert.equal(stringError.error, "sem rede");
  const emptyError = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(false), send: async () => { throw undefined; } });
  assert.match(emptyError.error, /SOAA|ponte/i);
  const storageFailure = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: { get: async () => { throw new Error("storage bloqueado"); } }, send: send({ ok: true }) });
  assert.equal(storageFailure.ok, false);
  assert.equal(storageFailure.offline, true);

  const undefinedStorage = await exam.saveExamNote({ state, pageNumber: 2, text: "nota", storage: storage(undefined), send: send({ ok: true }) });
  assert.equal(undefinedStorage.ok, true);
});
