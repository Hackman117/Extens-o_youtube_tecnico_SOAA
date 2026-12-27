"use strict";

(() => {
  const DEFAULT_PANEL_POSITION = Object.freeze({ x: 24, y: 24 });
  const EXAM_STATUSES = ["idle", "running", "paused", "finished", "expired"];
  const MAX_NOTE_LENGTH = 5000;
  const STORAGE_PREFIX = "pdf-exam:";

  function normalizeExamDuration(minutes) {
    if (typeof minutes === "string" && !minutes.trim()) return null;
    const value = Number(minutes);
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * 60_000);
  }

  function cleanText(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function isNumber(value) {
    return typeof value === "number";
  }

  function createExam(input = {}, now = Date.now()) {
    const durationMs = normalizeExamDuration(input.durationMinutes);
    if (!durationMs) return { ok: false, error: "Informe uma duração maior que zero." };
    const documentKey = cleanText(input.documentKey);
    if (!documentKey) return { ok: false, error: "Escolha um documento antes de iniciar a prova." };
    return {
      ok: true,
      state: {
        version: 1,
        sessionId: `exam-${now}`,
        documentKey,
        sourceUrl: cleanText(input.sourceUrl),
        pdfId: Number.isInteger(input.pdfId) && input.pdfId > 0 ? input.pdfId : null,
        name: cleanText(input.name),
        institution: cleanText(input.institution),
        subject: cleanText(input.subject),
        date: cleanText(input.date),
        durationMs,
        status: "idle",
        elapsedMs: 0,
        runningSince: null,
        startedAt: null,
        finishedAt: null,
        expired: false,
        createdAt: now
      }
    };
  }

  function elapsedAt(state, now) {
    if (state.status !== "running") return Math.min(state.durationMs, state.elapsedMs);
    return Math.min(state.durationMs, state.elapsedMs + Math.max(0, now - state.runningSince));
  }

  function expiryAt(state) {
    return state.runningSince + Math.max(0, state.durationMs - state.elapsedMs);
  }

  function expireState(state, at) {
    return {
      ...state,
      status: "expired",
      elapsedMs: state.durationMs,
      runningSince: null,
      finishedAt: at,
      expired: true
    };
  }

  function startExam(state, now = Date.now()) {
    if (state?.status !== "idle") return state;
    return {
      ...state,
      status: "running",
      startedAt: now,
      runningSince: now,
      elapsedMs: 0,
      finishedAt: null,
      expired: false
    };
  }

  function pauseExam(state, now = Date.now()) {
    if (state?.status !== "running") return state;
    const elapsedMs = elapsedAt(state, now);
    if (elapsedMs >= state.durationMs) return expireState(state, expiryAt(state));
    return { ...state, status: "paused", elapsedMs, runningSince: null };
  }

  function resumeExam(state, now = Date.now()) {
    if (state?.status !== "paused") return state;
    if (state.elapsedMs >= state.durationMs) return expireState(state, now);
    return { ...state, status: "running", runningSince: now };
  }

  function finishExam(state, now = Date.now()) {
    if (!state || (state.status !== "running" && state.status !== "paused")) return state;
    const elapsedMs = elapsedAt(state, now);
    if (elapsedMs >= state.durationMs)
      return expireState(state, state.status === "running" ? expiryAt(state) : now);
    return {
      ...state,
      status: "finished",
      elapsedMs,
      runningSince: null,
      finishedAt: now,
      expired: false
    };
  }

  function tickExam(state, now = Date.now()) {
    if (state?.status !== "running") return state;
    const elapsedMs = elapsedAt(state, now);
    if (elapsedMs < state.durationMs) return state;
    return expireState(state, expiryAt(state));
  }

  function readExamClock(state, now = Date.now()) {
    if (!state?.durationMs) return { elapsedMs: 0, remainingMs: 0, expired: false, status: "idle" };
    const elapsedMs = elapsedAt(state, now);
    const expired = state.status === "expired" || (state.status === "running" && elapsedMs >= state.durationMs);
    return {
      elapsedMs,
      remainingMs: Math.max(0, state.durationMs - elapsedMs),
      expired,
      status: expired ? "expired" : state.status
    };
  }

  function formatExamRemaining(ms) {
    const seconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const minutes = Math.floor(seconds / 60);
    return String(minutes).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  }

  function examStorageKey(documentKey) {
    if (typeof documentKey !== "string" || !documentKey.trim()) return "";
    return STORAGE_PREFIX + documentKey.trim();
  }

  function defaultExamPanel() {
    return { open: false, x: DEFAULT_PANEL_POSITION.x, y: DEFAULT_PANEL_POSITION.y };
  }

  function serializeExamRecord(record) {
    return JSON.stringify({
      type: "soaa-pdf-exam",
      version: 1,
      exam: record?.exam ?? null,
      panel: record?.panel ?? null
    });
  }

  function normalizeStoredPanel(panel) {
    if (!panel || typeof panel !== "object") return defaultExamPanel();
    return {
      open: panel.open === true,
      x: isNumber(panel.x) ? panel.x : DEFAULT_PANEL_POSITION.x,
      y: isNumber(panel.y) ? panel.y : DEFAULT_PANEL_POSITION.y
    };
  }

  function normalizeStoredExam(saved, documentKey, now) {
    if (!saved || typeof saved !== "object") return null;
    if (saved.version !== 1 || saved.documentKey !== documentKey) return null;
    if (!isNumber(saved.durationMs) || saved.durationMs <= 0) return null;
    if (!EXAM_STATUSES.includes(saved.status)) return null;
    if (!isNumber(saved.elapsedMs) || saved.elapsedMs < 0) return null;
    if (saved.status === "running" && !isNumber(saved.runningSince)) return null;
    if (saved.status === "paused" && saved.elapsedMs >= saved.durationMs) return null;
    const text = value => typeof value === "string" ? value.trim() : "";
    const state = {
      version: 1,
      sessionId: typeof saved.sessionId === "string" && saved.sessionId.trim() ? saved.sessionId.trim() : `exam-${now}`,
      documentKey,
      sourceUrl: text(saved.sourceUrl),
      pdfId: Number.isInteger(saved.pdfId) && saved.pdfId > 0 ? saved.pdfId : null,
      name: text(saved.name),
      institution: text(saved.institution),
      subject: text(saved.subject),
      date: text(saved.date),
      durationMs: saved.durationMs,
      status: saved.status,
      elapsedMs: Math.min(saved.durationMs, saved.elapsedMs),
      runningSince: saved.status === "running" ? saved.runningSince : null,
      startedAt: isNumber(saved.startedAt) ? saved.startedAt : null,
      finishedAt: isNumber(saved.finishedAt) ? saved.finishedAt : null,
      expired: saved.expired === true,
      createdAt: isNumber(saved.createdAt) ? saved.createdAt : now
    };
    return tickExam(state, now);
  }

  function restoreExamRecord(raw, documentKey, now = Date.now()) {
    const fallback = { exam: null, panel: defaultExamPanel() };
    if (typeof raw !== "string") return fallback;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return fallback;
    }
    if (!data || typeof data !== "object") return fallback;
    if (data.type !== "soaa-pdf-exam" || data.version !== 1) return fallback;
    const storageKey = examStorageKey(documentKey);
    if (!storageKey) return fallback;
    return {
      exam: normalizeStoredExam(data.exam, documentKey.trim(), now),
      panel: normalizeStoredPanel(data.panel)
    };
  }

  function nonNegative(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function clampExamPanelPosition(position, viewport, panel) {
    const maxX = Math.max(0, nonNegative(viewport?.width) - nonNegative(panel?.width));
    const maxY = Math.max(0, nonNegative(viewport?.height) - nonNegative(panel?.height));
    const x = Number(position?.x);
    const y = Number(position?.y);
    return {
      x: Math.round(Math.max(0, Math.min(maxX, Number.isFinite(x) ? x : DEFAULT_PANEL_POSITION.x))),
      y: Math.round(Math.max(0, Math.min(maxY, Number.isFinite(y) ? y : DEFAULT_PANEL_POSITION.y)))
    };
  }

  function moveExamPanel(position, delta, viewport, panel) {
    const base = clampExamPanelPosition(position, viewport, panel);
    return clampExamPanelPosition({
      x: base.x + (Number(delta?.x) || 0),
      y: base.y + (Number(delta?.y) || 0)
    }, viewport, panel);
  }

  function resetExamPanelPosition(viewport, panel) {
    return clampExamPanelPosition(DEFAULT_PANEL_POSITION, viewport, panel);
  }

  function createExamNotePayload(state, pageNumber, text) {
    if (!state || typeof state !== "object" || typeof state.sessionId !== "string" || !state.sessionId.trim())
      return { ok: false, error: "Sessão de prova inválida." };
    if (!Number.isInteger(pageNumber) || pageNumber < 1)
      return { ok: false, error: "Informe uma página válida." };
    const content = typeof text === "string" ? text.trim() : "";
    if (!content) return { ok: false, error: "Digite uma nota antes de salvar." };
    if (content.length > MAX_NOTE_LENGTH) return { ok: false, error: "Nota muito longa (máximo 5000 caracteres)." };
    const documentKey = typeof state.documentKey === "string" ? state.documentKey.trim() : "";
    if (!documentKey) return { ok: false, error: "Documento da prova inválido." };
    const sourceUrl = typeof state.sourceUrl === "string" ? state.sourceUrl.trim() : "";
    const pdfId = Number.isInteger(state.pdfId) && state.pdfId > 0 ? state.pdfId : null;
    if (!pdfId && !sourceUrl) return { ok: false, error: "Documento sem vínculo para salvar no SOAA." };
    return {
      ok: true,
      payload: {
        kind: "exam-quick-note",
        documentKey,
        sourceUrl,
        pdfId,
        pageNumber,
        content,
        examSessionId: state.sessionId,
        examName: typeof state.name === "string" ? state.name : "",
        examSubject: typeof state.subject === "string" ? state.subject : ""
      }
    };
  }

  async function saveExamNote(options = {}) {
    const { state, pageNumber, text, storage, send } = options;
    const prepared = createExamNotePayload(state, pageNumber, text);
    if (!prepared.ok) return prepared;
    const payload = prepared.payload;
    if (typeof storage?.get !== "function" || typeof send !== "function")
      return { ok: false, offline: true, error: "Ponte local indisponível.", payload };
    try {
      const data = await storage.get("extensionDemoEnabled");
      if (data?.extensionDemoEnabled) return { ok: true, demo: true, payload };
      const reply = await send({ type: "soaa:study:pdf-note", payload });
      if (reply?.demo) return { ok: true, demo: true, payload };
      if (reply?.ok) return { ok: true, demo: false, payload };
      if (reply?.queued)
        return { ok: false, queued: true, error: reply.error || "SOAA offline; nota salva na fila local.", payload };
      return { ok: false, error: reply?.error || "Não foi possível salvar a nota no SOAA.", payload };
    } catch (error) {
      return { ok: false, offline: true, error: String(error?.message || error || "SOAA offline."), payload };
    }
  }

  globalThis.SoaaPdfExam = Object.freeze({
    normalizeExamDuration,
    createExam,
    startExam,
    pauseExam,
    resumeExam,
    finishExam,
    tickExam,
    readExamClock,
    formatExamRemaining,
    examStorageKey,
    defaultExamPanel,
    serializeExamRecord,
    restoreExamRecord,
    clampExamPanelPosition,
    moveExamPanel,
    resetExamPanelPosition,
    createExamNotePayload,
    saveExamNote
  });
})();
