"use strict";

(() => {
  const STORAGE = "extensionDemoState";
  const COURSES = [
    { id: "mechatronics", title: "Engenharia Mecatrônica", subjects: ["Matemática aplicada", "Cálculo diferencial", "Física mecânica", "Eletrônica e circuitos", "Programação C/C++", "Sensores e atuadores"] },
    { id: "aerospace", title: "Engenharia Aeroespacial", subjects: ["Cálculo diferencial", "Álgebra linear", "Física", "Mecânica orbital", "Propulsão"] },
    { id: "embedded", title: "Programação Embarcada", subjects: ["C/C++", "Microcontroladores", "Sistemas digitais", "RTOS"] },
    { id: "enem", title: "ENEM", subjects: ["Matemática", "Física", "Química", "Biologia", "Redação"] },
    { id: "excel", title: "Excel e análise de dados", subjects: ["Fórmulas e funções", "Tabelas dinâmicas", "Power Query", "Visualização de dados"] }
  ];
  const defaults = { courseId: "mechatronics", subject: "Cálculo diferencial", title: "Aula demonstrativa: aplicação prática", playlist: "https://www.youtube.com/playlist?list=PL-SOAA-DEMO", position: 0, duration: 1800, notes: [], focusDeadline: null, focusSubject: null, focusCount: 0, focusDoneMessage: "" };
  let state = { ...defaults };
  let timer = null;
  const byId = (id) => document.getElementById(id);
  const save = () => browser.storage.local.set({ [STORAGE]: state });

  function courseById(id) {
    return COURSES.find((item) => item.id === id) || COURSES[0];
  }

  function fillSubjects() {
    const course = courseById(byId("demo-course").value);
    const select = byId("demo-subject");
    const previous = select.value || state.subject;
    select.replaceChildren(...course.subjects.map((name) => new Option(name, name)));
    select.value = course.subjects.includes(previous) ? previous : course.subjects[0];
    state.courseId = course.id;
    state.subject = select.value;
  }

  function fmt(seconds) {
    const value = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  }

  function render() {
    const course = courseById(state.courseId);
    const percent = Math.min(100, Math.round(state.position / state.duration * 100));
    byId("demo-course").value = course.id;
    fillSubjects();
    byId("demo-subject").value = state.subject;
    byId("demo-playlist").value = state.playlist;
    byId("demo-video-title").value = state.title;
    byId("demo-progress-label").textContent = `${percent}% da aula`;
    byId("demo-progress-time").textContent = `${fmt(state.position)} / ${fmt(state.duration)}`;
    byId("demo-progress-bar").style.width = `${percent}%`;
    byId("demo-course-progress").textContent = `Etapa: ${percent}%`;
    byId("demo-subject-context").textContent = `${course.title} · ${state.subject}`;
    byId("demo-notes-count").textContent = String(state.notes.length);
    byId("demo-focus-count").textContent = String(state.focusCount);
    byId("demo-focus-start").textContent = state.focusDeadline ? "Reiniciar foco" : "Iniciar foco demo";
    byId("demo-notes-list").replaceChildren(...state.notes.slice(0, 4).map((note) => {
      const li = document.createElement("li");
      const text = document.createElement("span");
      text.textContent = note.text;
      const context = document.createElement("small");
      context.textContent = `${note.course} · ${note.subject} · ${note.time}`;
      li.append(text, context);
      return li;
    }));
    tickFocus();
  }

  function tickFocus() {
    const clock = byId("demo-focus-clock");
    const message = byId("demo-focus-message");
    const alert = byId("demo-alert");
    if (!state.focusDeadline) {
      clock.textContent = "25:00";
      message.textContent = state.focusDoneMessage || "Bloco pronto para a matéria selecionada.";
      alert.hidden = !state.focusDoneMessage;
      alert.classList.remove("warning");
      if (state.focusDoneMessage) alert.textContent = state.focusDoneMessage;
      return;
    }
    const left = Math.max(0, Math.ceil((state.focusDeadline - Date.now()) / 1000));
    clock.textContent = fmt(left);
    message.textContent = `Deep work · ${state.focusSubject || state.subject}`;
    if (left <= 60 && left > 0) {
      alert.hidden = false;
      alert.textContent = `Falta ${fmt(left)} para encerrar o foco de ${state.focusSubject}. Prepare o fechamento e registre uma nota.`;
      alert.classList.add("warning");
    }
    if (left === 0) {
      alert.hidden = false;
      alert.classList.remove("warning");
      alert.textContent = `Bloco concluído: ${state.focusSubject}. Atualizando o demo…`;
      message.textContent = "Foco concluído. Registre uma nota no Brain Dump.";
      if (timer) window.clearInterval(timer);
      timer = null;
      return;
    }
  }

  function startFocusClock() {
    if (timer) window.clearInterval(timer);
    if (!state.focusDeadline) { timer = null; return; }
    timer = window.setInterval(() => { tickFocus(); }, 1000);
  }

  async function setEnabled(enabled) {
    await browser.storage.local.set({ extensionDemoEnabled: enabled });
    if (!enabled) void browser.runtime.sendMessage({ type: "soaa:demo:focus-cancel" });
    document.body.classList.toggle("demo-mode", enabled);
    byId("toggle-demo").setAttribute("aria-pressed", String(enabled));
    byId("toggle-demo").textContent = enabled ? "Sair do demo" : "Modo demo";
    window.dispatchEvent(new CustomEvent("soaa:extension-demo-mode", { detail: { enabled } }));
  }

  async function init() {
    const [stored, mode] = await Promise.all([
      browser.storage.local.get(STORAGE),
      browser.storage.local.get("extensionDemoEnabled")
    ]);
    state = { ...defaults, ...(stored[STORAGE] || {}) };
    byId("demo-course").replaceChildren(...COURSES.map((course) => new Option(course.title, course.id)));
    fillSubjects();
    render();
    byId("toggle-demo").addEventListener("click", () => void setEnabled(!document.body.classList.contains("demo-mode")));
    byId("demo-course").addEventListener("change", () => { state.courseId = byId("demo-course").value; fillSubjects(); void save(); render(); });
    byId("demo-subject").addEventListener("change", () => { state.subject = byId("demo-subject").value; void save(); render(); });
    byId("demo-playlist").addEventListener("change", () => { state.playlist = byId("demo-playlist").value; void save(); });
    byId("demo-video-title").addEventListener("change", () => { state.title = byId("demo-video-title").value; void save(); });
    byId("demo-add-progress").addEventListener("click", () => { state.position = Math.min(state.duration, state.position + 300); void save(); render(); });
    byId("demo-reset").addEventListener("click", () => { state.position = 0; void save(); render(); });
    byId("demo-save-note").addEventListener("click", () => {
      const input = byId("demo-note");
      const text = input.value.trim();
      if (!text) return;
      const course = courseById(state.courseId);
      state.notes.unshift({ text, course: course.title, subject: state.subject, time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) });
      state.notes = state.notes.slice(0, 30);
      input.value = "";
      void save();
      render();
    });
    byId("demo-focus-start").addEventListener("click", () => {
      const minutes = Math.max(1, Math.min(90, Number(byId("demo-focus-duration").value) || 5));
      state.focusSubject = state.subject;
      state.focusDeadline = Date.now() + minutes * 60_000;
      state.focusDoneMessage = "";
      void save().then(() => browser.runtime.sendMessage({ type: "soaa:demo:focus-start", deadline: state.focusDeadline }));
      render();
      startFocusClock();
    });
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[STORAGE]?.newValue) return;
      state = { ...defaults, ...changes[STORAGE].newValue };
      render();
    });
    if (mode.extensionDemoEnabled) await setEnabled(true);
    startFocusClock();
    return Boolean(mode.extensionDemoEnabled);
  }

  globalThis.SOAAExtensionDemo = { init };
})();
