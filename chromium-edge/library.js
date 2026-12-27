"use strict";

/* global SOAA */

const STUDY_API = "http://127.0.0.1:3333/api/extension";

const els = {
  url: document.getElementById("url"),
  import: document.getElementById("import"),
  myPlaylists: document.getElementById("my-playlists"),
  scanHistory: document.getElementById("scan-history"),
  exportAll: document.getElementById("export-all"),
  search: document.getElementById("search"),
  status: document.getElementById("status"),
  results: document.getElementById("results"),
  playlists: document.getElementById("playlists"),
  empty: document.getElementById("empty"),
  universityCatalog: document.getElementById("university-catalog"),
  importSubject: document.getElementById("import-subject"),
  importCourse: document.getElementById("import-course"),
  importStep: document.getElementById("import-step"),
  studyContextStatus: document.getElementById("study-context-status")
};

let selected = new Set();
let query = "";
let studySubjects = [];
let studyCourses = [];
let associations = {};
let watchMap = {};
let demoEnabled = false;

function fillSelect(select, items, placeholder, labelKey, value) {
  select.replaceChildren(new Option(placeholder, ""));
  for (const item of items) select.add(new Option(item[labelKey], String(item.id)));
  select.value = value == null ? "" : String(value);
}

function fillStepSelect(courseSelect, stepSelect, selectedStepId) {
  const course = studyCourses.find((item) => String(item.id) === courseSelect.value);
  const nodes = course && Array.isArray(course.nodes) ? course.nodes : [];
  fillSelect(stepSelect, nodes, course ? "Sem etapa definida" : "Selecione um curso", "title", selectedStepId);
  stepSelect.disabled = !course;
}

function formatAssociationLabel(association) {
  if (!association || association.subjectId == null) return "Sem vínculo com matéria/curso.";
  const subject = studySubjects.find((item) => Number(item.id) === Number(association.subjectId));
  const parts = [subject ? subject.name : `Matéria #${association.subjectId}`];
  if (association.courseId != null) {
    const course = studyCourses.find((item) => Number(item.id) === Number(association.courseId));
    parts.push(course ? course.title : `Curso #${association.courseId}`);
    if (association.stepId != null) {
      const node = course && Array.isArray(course.nodes)
        ? course.nodes.find((item) => Number(item.id) === Number(association.stepId))
        : null;
      parts.push(node ? node.title : `Etapa #${association.stepId}`);
    }
  }
  return `Vínculo: ${parts.join(" · ")}`;
}

function findLastProgress(record) {
  let latest = null;
  for (const video of record.videos || []) {
    const watch = watchMap[video.id];
    const seconds = Math.max(Number(video.watchedSeconds) || 0, Number(watch && watch.seconds) || 0);
    if (!seconds) continue;
    const stamp = watch && watch.updatedAt ? String(watch.updatedAt) : "";
    if (!latest || (stamp && stamp >= latest.stamp) || (!stamp && !latest.stamp)) {
      latest = { title: video.title, seconds, stamp };
    }
  }
  return latest
    ? `Último vídeo: ${latest.title} · ${SOAA.formatDuration(latest.seconds)}`
    : "Último vídeo: nenhuma posição salva ainda";
}

async function fetchStudyList(resource, cacheKey) {
  try {
    const response = await browser.runtime.sendMessage({
      type: "soaa:study:request",
      url: `${STUDY_API}/${resource}`
    });
    if (response && response.ok && Array.isArray(response.data)) {
      await browser.storage.local.set({ [cacheKey]: response.data });
      return { items: response.data, live: true };
    }
  } catch { /* usa cache local quando a ponte do SOAA não responde */ }
  const cached = (await browser.storage.local.get(cacheKey))[cacheKey];
  return { items: Array.isArray(cached) ? cached : [], live: false };
}

async function loadStudyContext() {
  demoEnabled = Boolean((await browser.storage.local.get("extensionDemoEnabled")).extensionDemoEnabled);
  const storedAssociations = (await browser.storage.local.get("assoc_by_playlist")).assoc_by_playlist;
  associations = storedAssociations && typeof storedAssociations === "object" ? { ...storedAssociations } : {};
  const storedWatch = (await browser.storage.local.get("watch")).watch;
  watchMap = storedWatch && typeof storedWatch === "object" ? storedWatch : {};
  if (demoEnabled) {
    const cachedSubjects = (await browser.storage.local.get("cache_subjects")).cache_subjects;
    const cachedCourses = (await browser.storage.local.get("cache_courses")).cache_courses;
    studySubjects = Array.isArray(cachedSubjects) ? cachedSubjects : [];
    studyCourses = Array.isArray(cachedCourses) ? cachedCourses : [];
    els.studyContextStatus.textContent = "Modo demo: vínculos ficam somente nesta prévia.";
  } else {
    const [subjectsResult, coursesResult] = await Promise.all([
      fetchStudyList("subjects", "cache_subjects"),
      fetchStudyList("courses", "cache_courses")
    ]);
    studySubjects = subjectsResult.items;
    studyCourses = coursesResult.items;
    els.studyContextStatus.textContent = subjectsResult.live && coursesResult.live
      ? "SOAA conectado: matérias, cursos e etapas atualizados."
      : "SOAA offline: usando cache local de matérias e cursos.";
  }
  fillSelect(els.importSubject, studySubjects, "Sem matéria padrão", "name", els.importSubject.value);
  fillSelect(els.importCourse, studyCourses, "Sem curso padrão", "title", els.importCourse.value);
  fillStepSelect(els.importCourse, els.importStep, els.importStep.value);
}

async function savePlaylistAssociation(playlistId, subjectValue, courseValue, stepValue, prefixMessage = "") {
  if (!subjectValue) {
    setStatus("Selecione uma matéria para vincular a playlist.", "error");
    return;
  }
  const association = {
    subjectId: Number(subjectValue),
    courseId: courseValue ? Number(courseValue) : null,
    stepId: stepValue ? Number(stepValue) : null
  };
  const nextAssociations = { ...associations, [playlistId]: association };
  let message = "";
  let tone = "ok";
  try {
    if (demoEnabled) {
      associations = nextAssociations;
      message = "Modo demo: vínculo aplicado apenas nesta prévia.";
    } else {
      await browser.storage.local.set({ assoc_by_playlist: nextAssociations });
      associations = nextAssociations;
      const response = await browser.runtime.sendMessage({
        type: "soaa:study:associate",
        payload: { videoId: null, playlistId, ...association }
      });
      if (response && response.queued) {
        message = "Vínculo salvo neste navegador; aguardando fila local do SOAA.";
      } else if (response && response.ok === false) {
        message = response.error || "Falha ao enviar vínculo ao SOAA.";
        tone = "error";
      } else {
        message = "Vínculo salvo no SOAA.";
      }
    }
  } catch (error) {
    message = String((error && error.message) || error);
    tone = "error";
  }
  setStatus(prefixMessage ? `${prefixMessage} ${message}` : message, tone);
  await render();
}

async function removePlaylistAssociation(playlistId) {
  delete associations[playlistId];
  if (demoEnabled) {
    setStatus("Modo demo: vínculo removido apenas desta prévia.", "ok");
    await render();
    return;
  }
  await browser.storage.local.set({ assoc_by_playlist: { ...associations } });
  setStatus("Vínculo removido localmente. O progresso da playlist foi mantido.", "ok");
  await render();
}

function setStatus(message, tone) {
  SOAA.toast(els.status, message, tone);
}

function setBusy(busy) {
  for (const button of [els.import, els.myPlaylists, els.scanHistory, els.exportAll]) {
    button.disabled = busy;
  }
}

async function importPlaylist(url) {
  setBusy(true);
  setStatus("Importando playlist… isso pode levar alguns segundos.");
  try {
    const response = await browser.runtime.sendMessage({
      type: "soaa:import-playlist",
      url,
      options: {}
    });
    if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao importar.");
    const settings = await SOAA.getSettings();
    const records = SOAA.normalize(response.payload, settings.silo);
    if (!records.length) throw new Error("A resposta não trouxe nenhuma playlist.");
    await SOAA.savePlaylists(records);
    const record = records[0];
    const summary = `“${record.title}” importada: ${record.totals.videos} vídeos, ${SOAA.formatMinutes(
      record.totals.minutes
    )}, ${record.totals.watched} assistidos.`;
    els.url.value = "";
    if (els.importSubject.value) {
      await savePlaylistAssociation(
        record.id,
        els.importSubject.value,
        els.importCourse.value,
        els.importStep.value,
        summary
      );
      return;
    }
    setStatus(summary, "ok");
    await render();
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function listMine() {
  setBusy(true);
  setStatus("Consultando suas playlists no Google…");
  els.results.textContent = "";
  try {
    const response = await browser.runtime.sendMessage({ type: "soaa:my-playlists" });
    if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao consultar.");

    if (!response.playlists.length) {
      setStatus("Nenhuma playlist encontrada na conta conectada.", "error");
      return;
    }

    for (const item of response.playlists) {
      const button = document.createElement("button");
      button.className = "ghost";
      button.textContent = `${item.title} — ${item.channel || "canal"}${item.videoCount ? ` · ${item.videoCount} vídeos` : ""}`;
      button.addEventListener("click", () => void importPlaylist(item.url));
      els.results.append(button);
    }
    setStatus(`${response.playlists.length} playlists encontradas. Clique para importar.`, "ok");
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function importHistory() {
  setBusy(true);
  setStatus("Lendo o histórico do YouTube (pode levar ~20s)…");
  try {
    const response = await browser.runtime.sendMessage({ type: "soaa:scan-history" });
    if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao ler o histórico.");
    setStatus(`Histórico atualizado: ${response.history.count} vídeos vistos.`, "ok");
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function exportSelected(all, explicitIds) {
  const ids = all ? [] : explicitIds ?? [...selected];
  if (!all && !ids.length) {
    setStatus("Selecione ao menos uma playlist (ou use Exportar tudo).", "error");
    return;
  }

  setBusy(true);
  try {
    const payload = await SOAA.buildExport(ids);
    const title = all ? "tudo" : payload.playlists[0].title;
    await SOAA.download(payload, SOAA.fileName("soaa", title));
    setStatus(`JSON gerado com ${payload.playlists.length} playlist(s).`, "ok");
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function removePlaylist(id, title) {
  if (!window.confirm(`Remover “${title}” da biblioteca da extensão?`)) return;
  await SOAA.deletePlaylist(id);
  selected.delete(id);
  setStatus("Playlist removida.", "ok");
  await render();
}

function playlistCard(record) {
  const card = document.createElement("article");
  card.className = "playlist";

  const head = document.createElement("div");
  head.className = "playlist-head";

  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = selected.has(record.id);
  check.title = "Selecionar para exportar";
  check.addEventListener("change", () => {
    if (check.checked) selected.add(record.id);
    else selected.delete(record.id);
  });

  const info = document.createElement("div");
  info.className = "playlist-title";

  const title = document.createElement("strong");
  title.textContent = record.title;
  title.title = record.title;

  const meta = document.createElement("span");
  meta.className = "muted small";
  meta.textContent = [
    record.channel || "canal",
    record.silo ? `silo: ${record.silo}` : null,
    record.source ? `fonte: ${record.source}` : null
  ]
    .filter(Boolean)
    .join(" · ");

  info.append(title, meta);

  const actions = document.createElement("div");
  actions.className = "playlist-actions";

  const player = document.createElement("button");
  player.className = "ghost";
  player.textContent = "Player";
  player.addEventListener("click", () => {
    window.open(`player.html?id=${encodeURIComponent(record.id)}`, "_blank");
  });

  const exportOne = document.createElement("button");
  exportOne.className = "ghost";
  exportOne.textContent = "Exportar";
  exportOne.addEventListener("click", () => {
    void exportSelected(false, [record.id]);
  });

  const remove = document.createElement("button");
  remove.className = "ghost";
  remove.textContent = "Remover";
  remove.addEventListener("click", () => void removePlaylist(record.id, record.title));

  actions.append(player, exportOne, remove);
  if (record.lastWatchedVideoId && record.videos.some(v => v.id === record.lastWatchedVideoId)) {
    const resume = document.createElement("a");
    resume.href = TrackCourse.watchUrl(record.lastWatchedVideoId, record.id);
    resume.textContent = "Continuar no YouTube";
    resume.target = "_blank";
    resume.rel = "noopener noreferrer";
    actions.append(resume);
  }
  head.append(check, info, actions);

  const stats = document.createElement("div");
  stats.className = "stats";
  const build = (value, label) => {
    const box = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = String(value);
    const span = document.createElement("span");
    span.textContent = label;
    box.append(strong, span);
    return box;
  };
  stats.append(
    build(record.totals.videos, "vídeos"),
    build(record.totals.watched, "assistidos"),
    build(SOAA.formatMinutes(record.totals.minutes), "duração")
  );

  const progress = document.createElement("div");
  progress.className = "progress";
  const fill = document.createElement("i");
  fill.style.width = `${record.totals.percent}%`;
  progress.append(fill);

  const footer = document.createElement("span");
  footer.className = "muted small";
  footer.textContent = `${record.totals.percent}% concluído · atualizado em ${new Date(
    record.updatedAt
  ).toLocaleString("pt-BR")}`;

  const lastVideo = document.createElement("p");
  lastVideo.className = "muted small";
  lastVideo.textContent = findLastProgress(record);

  const association = associations[record.id] || null;
  const linkInfo = document.createElement("p");
  linkInfo.className = "muted small";
  linkInfo.textContent = formatAssociationLabel(association);

  const linkControls = document.createElement("div");
  linkControls.className = "playlist-link";

  const subjectSelect = document.createElement("select");
  subjectSelect.dataset.field = "subject";
  subjectSelect.setAttribute("aria-label", `Matéria de ${record.title}`);
  fillSelect(subjectSelect, studySubjects, "Sem matéria", "name", association ? association.subjectId : "");

  const courseSelect = document.createElement("select");
  courseSelect.dataset.field = "course";
  courseSelect.setAttribute("aria-label", `Curso de ${record.title}`);
  fillSelect(courseSelect, studyCourses, "Sem curso", "title", association ? association.courseId : "");

  const stepSelect = document.createElement("select");
  stepSelect.dataset.field = "step";
  stepSelect.setAttribute("aria-label", `Etapa de ${record.title}`);
  fillStepSelect(courseSelect, stepSelect, association ? association.stepId : "");
  courseSelect.addEventListener("change", () => fillStepSelect(courseSelect, stepSelect, ""));

  const saveLink = document.createElement("button");
  saveLink.className = "ghost";
  saveLink.type = "button";
  saveLink.dataset.action = "save-link";
  saveLink.textContent = "Salvar vínculo";
  saveLink.addEventListener("click", () => {
    void savePlaylistAssociation(record.id, subjectSelect.value, courseSelect.value, stepSelect.value);
  });

  linkControls.append(subjectSelect, courseSelect, stepSelect, saveLink);
  if (association) {
    const removeLink = document.createElement("button");
    removeLink.className = "ghost";
    removeLink.type = "button";
    removeLink.dataset.action = "remove-link";
    removeLink.textContent = "Remover vínculo";
    removeLink.addEventListener("click", () => void removePlaylistAssociation(record.id));
    linkControls.append(removeLink);
  }

  card.append(head, stats, progress, lastVideo, linkInfo, linkControls, footer);
  return card;
}

async function render() {
  const playlists = await SOAA.getPlaylists();
  const needle = query.trim().toLowerCase();
  const visible = playlists.filter(
    (record) =>
      !needle ||
      `${record.title} ${record.channel || ""} ${record.silo || ""}`.toLowerCase().includes(needle)
  );

  els.playlists.textContent = "";
  els.empty.hidden = visible.length > 0;

  for (const record of visible) {
    els.playlists.append(playlistCard(record));
  }
}

async function init() {
  SOAAUniversityCourseCatalog.mount(els.universityCatalog, importPlaylist, (query) =>
    browser.runtime.sendMessage({ type: "soaa:search-playlists", query })
  );
  els.import.addEventListener("click", () => void importPlaylist(els.url.value.trim()));
  els.url.addEventListener("keydown", (event) => {
    if (event.key === "Enter") void importPlaylist(els.url.value.trim());
  });
  els.myPlaylists.addEventListener("click", () => void listMine());
  els.scanHistory.addEventListener("click", () => void importHistory());
  els.exportAll.addEventListener("click", () => void exportSelected(true));
  els.search.addEventListener("input", () => {
    query = els.search.value;
    void render();
  });
  els.importCourse.addEventListener("change", () => fillStepSelect(els.importCourse, els.importStep, ""));
  await loadStudyContext();
  await render();
}

void init();
