"use strict";

(() => {
  const exam = globalThis.SoaaPdfExam;
  const doc = document;
  const win = window;

  function node(tag, id = "", text = "") {
    const el = doc.createElement(tag);
    el.id = id;
    el.textContent = text;
    return el;
  }

  function labelledField(parent, labelText, id, type, extra = {}) {
    const label = doc.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    const input = node("input", id);
    input.type = type;
    for (const key of Object.keys(extra)) input.setAttribute(key, extra[key]);
    parent.append(label, input);
  }

  function button(id, text) {
    const el = node("button", id, text);
    el.type = "button";
    return el;
  }

  const nav = doc.querySelector("header .titlebar");
  const toggle = button("exam-toggle", "Modo prova");
  toggle.setAttribute("aria-controls", "exam-panel");
  toggle.setAttribute("aria-expanded", "false");
  toggle.disabled = true;
  nav.append(toggle);

  const panel = node("section", "exam-panel");
  panel.className = "exam-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Modo prova");
  panel.hidden = true;

  const head = doc.createElement("div");
  head.className = "exam-head";
  const handle = button("exam-drag-handle", "⋮⋮");
  handle.setAttribute("aria-label", "Arrastar painel do modo prova");
  handle.title = "Arraste para mover o painel";
  const title = node("strong", "", "Modo prova");
  const close = button("exam-close", "Fechar");
  close.setAttribute("aria-label", "Fechar modo prova");
  head.append(handle, title, close);

  const fields = doc.createElement("div");
  fields.className = "exam-fields";
  labelledField(fields, "Nome da prova", "exam-name", "text", { maxlength: "200" });
  labelledField(fields, "Instituição ou vestibular", "exam-institution", "text", { maxlength: "200" });
  labelledField(fields, "Matéria", "exam-subject", "text", { maxlength: "200" });
  labelledField(fields, "Data (opcional)", "exam-date", "date");
  labelledField(fields, "Duração (minutos)", "exam-duration", "number", { min: "1", step: "1", inputmode: "numeric" });

  const clockRow = doc.createElement("div");
  clockRow.className = "exam-clock";
  const clockLabel = node("span", "", "Tempo restante");
  const remaining = node("output", "exam-remaining", "00:00");
  remaining.setAttribute("role", "timer");
  remaining.setAttribute("aria-live", "polite");
  remaining.setAttribute("aria-label", "Tempo restante");
  clockRow.append(clockLabel, remaining);

  const examStatus = node("span", "exam-status", "Configure a prova e clique em Iniciar prova.");
  examStatus.setAttribute("role", "status");

  const actions = doc.createElement("div");
  actions.className = "exam-actions";
  const startBtn = button("exam-start", "Iniciar prova");
  const pauseBtn = button("exam-pause", "Pausar");
  const resumeBtn = button("exam-resume", "Retomar");
  const finishBtn = button("exam-finish", "Finalizar");
  const resetBtn = button("exam-reset-position", "Restaurar posição");
  actions.append(startBtn, pauseBtn, resumeBtn, finishBtn, resetBtn);

  const noteBox = doc.createElement("section");
  noteBox.className = "exam-note-box";
  noteBox.setAttribute("aria-label", "Nota rápida");
  const noteHeading = doc.createElement("div");
  noteHeading.className = "exam-note-heading";
  const noteLabel = doc.createElement("label");
  noteLabel.htmlFor = "exam-note";
  noteLabel.textContent = "Nota rápida da página";
  const notePage = node("span", "exam-note-page", "Página —");
  noteHeading.append(noteLabel, notePage);
  const noteInput = node("textarea", "exam-note");
  noteInput.maxLength = 5000;
  noteInput.placeholder = "Relacione a página atual à prova…";
  const noteActions = doc.createElement("div");
  noteActions.className = "exam-note-actions";
  const saveNoteBtn = button("exam-save-note", "Salvar nota rápida");
  const noteStatus = node("span", "exam-note-status", "");
  noteStatus.setAttribute("role", "status");
  noteActions.append(saveNoteBtn, noteStatus);
  noteBox.append(noteHeading, noteInput, noteActions);

  panel.append(head, fields, clockRow, examStatus, actions, noteBox);
  doc.body.append(panel);

  let book = null;
  let currentPage = 0;
  let docKey = "";
  let storageKey = "";
  let revision = 0;
  let demo = false;
  let examState = null;
  let panelState = exam.defaultExamPanel();
  let drag = null;
  let timerId = null;
  let noteBusy = false;
  const demoRecords = new Map();

  const viewport = () => ({ width: win.innerWidth, height: win.innerHeight });
  const panelSize = () => {
    const rect = panel.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  };

  function currentPhysicalPage() {
    const row = book.sequence[currentPage - 1];
    return row?.page || row?.afterPage || 0;
  }

  function updateNotePage() {
    const physical = currentPhysicalPage();
    notePage.textContent = "Página " + (physical || "—");
  }

  function applyPanelPosition() {
    const next = exam.clampExamPanelPosition(panelState, viewport(), panelSize());
    panelState.x = next.x;
    panelState.y = next.y;
    panel.style.left = next.x + "px";
    panel.style.top = next.y + "px";
  }

  function clearTimer() {
    if (timerId === null) return;
    win.clearInterval(timerId);
    timerId = null;
  }

  function statusMessage(status) {
    if (status === "running") return "Prova em andamento";
    if (status === "paused") return "Prova pausada";
    if (status === "finished") return "Prova finalizada";
    if (status === "expired") return "Tempo esgotado";
    return "Configure a prova e clique em Iniciar prova.";
  }

  function syncTimer() {
    const shouldRun = panelState.open && examState?.status === "running";
    if (!shouldRun) {
      clearTimer();
      return;
    }
    if (timerId !== null) return;
    timerId = win.setInterval(onTick, 1_000);
  }

  function render() {
    toggle.setAttribute("aria-expanded", String(panelState.open));
    panel.hidden = !panelState.open;
    if (panelState.open) applyPanelPosition();
    const status = examState?.status || "idle";
    const clock = exam.readExamClock(examState, Date.now());
    remaining.textContent = exam.formatExamRemaining(clock.remainingMs);
    const locked = !!examState;
    for (const input of [doc.getElementById("exam-name"), doc.getElementById("exam-institution"),
      doc.getElementById("exam-subject"), doc.getElementById("exam-date"), doc.getElementById("exam-duration")])
      input.disabled = locked;
    startBtn.disabled = locked;
    pauseBtn.disabled = status !== "running";
    resumeBtn.disabled = status !== "paused";
    finishBtn.disabled = status !== "running" && status !== "paused";
    examStatus.textContent = statusMessage(status);
    syncTimer();
  }

  function populateFields(state) {
    const name = doc.getElementById("exam-name");
    const institution = doc.getElementById("exam-institution");
    const subject = doc.getElementById("exam-subject");
    const date = doc.getElementById("exam-date");
    const duration = doc.getElementById("exam-duration");
    name.value = state?.name || "";
    institution.value = state?.institution || "";
    subject.value = state?.subject || "";
    date.value = state?.date || "";
    duration.value = state ? String(state.durationMs / 60_000) : "";
  }

  async function persist() {
    try {
      const data = await browser.storage.local.get("extensionDemoEnabled");
      if (!!data.extensionDemoEnabled !== demo) throw new Error("Modo alterado");
      const raw = exam.serializeExamRecord({ exam: examState, panel: panelState });
      if (demo) demoRecords.set(storageKey, raw);
      else await browser.storage.local.set({ [storageKey]: raw });
    } catch {
      examStatus.textContent = "Não foi possível salvar o estado da prova neste navegador.";
    }
  }

  function stopDrag() {
    if (!drag) return;
    drag = null;
    win.removeEventListener("pointermove", onDragMove);
    win.removeEventListener("pointerup", onDragEnd);
    win.removeEventListener("pointercancel", onDragEnd);
  }

  function onDragMove(event) {
    if (event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    const next = exam.moveExamPanel(panelState, { x: dx, y: dy }, viewport(), panelSize());
    panelState.x = next.x;
    panelState.y = next.y;
    panel.style.left = next.x + "px";
    panel.style.top = next.y + "px";
  }

  function onDragEnd(event) {
    if (event.pointerId !== drag.id) return;
    stopDrag();
    void persist();
  }

  function onTick() {
    const next = exam.tickExam(examState, Date.now());
    if (next !== examState) {
      examState = next;
      render();
      void persist();
      return;
    }
    render();
  }

  function onResize() {
    const next = exam.clampExamPanelPosition(panelState, viewport(), panelSize());
    panelState.x = next.x;
    panelState.y = next.y;
    panel.style.left = next.x + "px";
    panel.style.top = next.y + "px";
  }

  async function sync(nextBook, current) {
    book = nextBook || null;
    currentPage = current || 0;
    const key = exam.examStorageKey(book?.meta?.fileHash || "");
    if (!book || !key) {
      docKey = "";
      storageKey = "";
      demo = false;
      examState = null;
      panelState = exam.defaultExamPanel();
      stopDrag();
      clearTimer();
      toggle.disabled = true;
      render();
      return;
    }
    updateNotePage();
    if (key === storageKey) return;
    const token = ++revision;
    docKey = book.meta.fileHash;
    storageKey = key;
    toggle.disabled = true;
    clearTimer();
    stopDrag();
    try {
      const data = await browser.storage.local.get([key, "extensionDemoEnabled"]);
      if (token !== revision) return;
      demo = !!data.extensionDemoEnabled;
      const raw = demo ? demoRecords.get(key) : data[key];
      const record = exam.restoreExamRecord(raw, docKey, Date.now());
      examState = record.exam;
      panelState = record.panel;
      populateFields(examState);
      toggle.disabled = false;
      render();
    } catch {
      if (token !== revision) return;
      demo = false;
      examState = null;
      panelState = exam.defaultExamPanel();
      populateFields(null);
      toggle.disabled = false;
      render();
      examStatus.textContent = "Falha ao ler o estado da prova neste navegador.";
    }
  }

  toggle.addEventListener("click", () => {
    panelState.open = !panelState.open;
    render();
    void persist();
  });

  close.addEventListener("click", () => {
    panelState.open = false;
    stopDrag();
    render();
    void persist();
  });

  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    win.addEventListener("pointermove", onDragMove);
    win.addEventListener("pointerup", onDragEnd);
    win.addEventListener("pointercancel", onDragEnd);
  });

  resetBtn.addEventListener("click", () => {
    const next = exam.resetExamPanelPosition(viewport(), panelSize());
    panelState.x = next.x;
    panelState.y = next.y;
    render();
    void persist();
  });

  startBtn.addEventListener("click", () => {
    const result = exam.createExam({
      documentKey: docKey,
      sourceUrl: book.meta.sourceUrl,
      pdfId: book.meta.pdfId,
      name: doc.getElementById("exam-name").value,
      institution: doc.getElementById("exam-institution").value,
      subject: doc.getElementById("exam-subject").value,
      date: doc.getElementById("exam-date").value,
      durationMinutes: doc.getElementById("exam-duration").value
    }, Date.now());
    if (!result.ok) {
      examStatus.textContent = result.error;
      return;
    }
    examState = exam.startExam(result.state, Date.now());
    populateFields(examState);
    render();
    void persist();
  });

  pauseBtn.addEventListener("click", () => {
    examState = exam.pauseExam(examState, Date.now());
    render();
    void persist();
  });

  resumeBtn.addEventListener("click", () => {
    examState = exam.resumeExam(examState, Date.now());
    render();
    void persist();
  });

  finishBtn.addEventListener("click", () => {
    examState = exam.finishExam(examState, Date.now());
    render();
    void persist();
  });

  saveNoteBtn.addEventListener("click", async () => {
    if (noteBusy) return;
    if (!examState) {
      noteStatus.textContent = "Inicie a prova para salvar notas.";
      return;
    }
    noteBusy = true;
    noteStatus.textContent = "Salvando nota…";
    try {
      const result = await exam.saveExamNote({
        state: examState,
        pageNumber: currentPhysicalPage(),
        text: doc.getElementById("exam-note").value,
        storage: browser.storage.local,
        send: message => browser.runtime.sendMessage(message)
      });
      if (!result.ok) {
        noteStatus.textContent = result.queued ? `Nota na fila offline: ${result.error}`
          : result.offline ? `SOAA offline: ${result.error}` : result.error;
        return;
      }
      if (result.demo) {
        noteStatus.textContent = "Modo demo: nota não enviada ao SOAA.";
        return;
      }
      doc.getElementById("exam-note").value = "";
      noteStatus.textContent = "Nota salva no SOAA.";
    } finally {
      noteBusy = false;
    }
  });

  win.addEventListener("resize", onResize);
  win.addEventListener("pagehide", () => {
    clearTimer();
    stopDrag();
  });

  render();

  globalThis.pdfExamUi = Object.freeze({ sync });
})();
