"use strict";

/* global SOAA */

async function soaaFetch(url, options = {}) {
  const response = await browser.runtime.sendMessage({ type: "soaa:study:request", url, options });
  if (!response || response.error) throw new Error(response?.error || "Falha de comunicação com o SOAA.");
  return { ok: response.ok, status: response.status, json: async () => response.data };
}
function sanitizeStudyUrl(value) {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) if (/^(auth|token|access_token|session_id|key|api_key|signature|password)$/i.test(key)) url.searchParams.delete(key);
    url.hash = "";
    return url.href;
  } catch { return ""; }
}
const els = {
  pageKind: document.getElementById("page-kind"),
  title: document.getElementById("playlist-title"),
  meta: document.getElementById("playlist-meta"),
  total: document.getElementById("stat-total"),
  watched: document.getElementById("stat-watched"),
  minutes: document.getElementById("stat-minutes"),
  bar: document.getElementById("progress-bar"),
  list: document.getElementById("video-list"),
  loadAll: document.getElementById("load-all"),
  rescan: document.getElementById("rescan"),
  save: document.getElementById("save"),
  download: document.getElementById("download"),
  send: document.getElementById("send"),
  endpoint: document.getElementById("endpoint"),
  status: document.getElementById("status"),
  openLibrary: document.getElementById("open-library"),
  openPlayer: document.getElementById("open-player"),
  openOptions: document.getElementById("open-options")
};

function fillSubjectSelect(select, subjects, placeholder, selectedId) {
  select.replaceChildren(new Option(placeholder, ""));
  for (const subject of subjects) select.add(new Option(subject.name, String(subject.id)));
  select.value = selectedId == null ? "" : String(selectedId);
}

function buildBookSearchUrl(titleValue, authorValue = "") {
  const clean = (value) => String(value || "").trim().replace(/["\r\n]+/g, " ").replace(/\s+/g, " ");
  const title = clean(titleValue);
  const author = clean(authorValue);
  if (!title) throw new Error("Informe o título do livro.");
  if (title.length > 200) throw new Error("O título deve ter no máximo 200 caracteres.");
  if (author.length > 200) throw new Error("O autor deve ter no máximo 200 caracteres.");
  const query = `intitle:"${title}"${author ? ` "${author}"` : ""} (book OR textbook OR edition OR publisher OR library OR catalog)`;
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", query);
  return url.href;
}

function extractGoogleResultHosts() {
  const hosts = new Set();
  for (const anchor of document.querySelectorAll("a[href]")) {
    try {
      let url = new URL(anchor.href);
      if (url.hostname === "www.google.com" && url.pathname === "/url") {
        const destination = url.searchParams.get("q") || url.searchParams.get("url");
        if (destination) url = new URL(destination);
      }
      if (!["http:", "https:"].includes(url.protocol)) continue;
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      if (host === "google.com" || (host.endsWith(".google.com") && host !== "books.google.com") || host === "google.com.br" || host.endsWith(".google.com.br") || host === "gstatic.com" || host.endsWith(".gstatic.com")) continue;
      hosts.add(host);
    } catch { /* ignora links de interface ou redirecionamentos inválidos do Google */ }
  }
  return [...hosts].sort().slice(0, 100);
}

const RECOGNIZED_BOOK_SOURCE_DOMAINS = [
  "books.google.com", "worldcat.org", "openlibrary.org", "openstax.org", "doabooks.org", "gutenberg.org",
  "wiley.com", "pearson.com", "mheducation.com", "cambridge.org", "oup.com", "springer.com", "nasa.gov"
];

function isRecognizedBookSource(host) {
  return RECOGNIZED_BOOK_SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

async function analyzeGoogleResultSites({ buttonId, statusId, listId }) {
  const button = document.getElementById(buttonId);
  const status = document.getElementById(statusId);
  const list = document.getElementById(listId);
  button.disabled = true;
  status.classList.remove("error");
  list.replaceChildren();
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Não encontrei uma aba ativa para verificar.");
    const pageUrl = new URL(tab.url);
    if (pageUrl.protocol !== "https:" || !/^www\.google\.(?:com|[a-z]{2,3}(?:\.[a-z]{2})?)$/.test(pageUrl.hostname) || pageUrl.pathname !== "/search") {
      throw new Error("Abra uma pesquisa do Google nesta aba primeiro.");
    }
    if (!browser.scripting || typeof browser.scripting.executeScript !== "function") throw new Error("A leitura dos resultados não está disponível neste navegador.");
    const injected = await browser.scripting.executeScript({ target: { tabId: tab.id }, func: extractGoogleResultHosts });
    const resultHosts = Array.isArray(injected?.[0]?.result) ? injected[0].result : [];
    const hosts = [...new Set(resultHosts.map((value) => String(value || "").trim().toLowerCase().replace(/^www\./, "")).filter((host) => {
      try { return new URL(`https://${host}`).hostname === host && host.includes("."); } catch { return false; }
    }))].slice(0, 100);
    if (!hosts.length) {
      status.textContent = "Nenhum domínio externo encontrado nos resultados visíveis.";
      return;
    }
    for (const host of hosts) {
      const recognized = isRecognizedBookSource(host);
      const item = document.createElement("li");
      item.className = recognized ? "recognized" : "unverified";
      const domain = document.createElement("strong");
      domain.textContent = host;
      const label = document.createElement("span");
      label.textContent = recognized ? "Fonte reconhecida — confirme a licença do título" : "Não verificado — confira a autorização antes de baixar";
      item.append(domain, label);
      list.append(item);
    }
    status.textContent = `${hosts.length} domínios analisados nos resultados visíveis.`;
  } catch (error) {
    const message = error?.message || "erro desconhecido";
    status.textContent = message === "Abra uma pesquisa do Google nesta aba primeiro." || message === "Não encontrei uma aba ativa para verificar." || message === "A leitura dos resultados não está disponível neste navegador."
      ? message
      : `Não foi possível analisar os resultados: ${message}`;
    status.classList.add("error");
  } finally { button.disabled = false; }
}

async function searchBookInWeb({ titleId, authorId, buttonId, statusId }) {
  const button = document.getElementById(buttonId);
  const status = document.getElementById(statusId);
  status.classList.remove("error");
  let url;
  try {
    url = buildBookSearchUrl(
      document.getElementById(titleId).value,
      document.getElementById(authorId).value
    );
  } catch (error) {
    status.textContent = error?.message || "Não foi possível preparar a pesquisa.";
    status.classList.add("error");
    return;
  }
  button.disabled = true;
  try {
    if (!browser?.tabs || typeof browser.tabs.create !== "function") throw new Error("API de abas do navegador indisponível.");
    await browser.tabs.create({ url, active: true });
    status.textContent = "Pesquisa aberta em uma nova aba do navegador.";
  } catch (error) {
    status.textContent = `Não foi possível abrir a pesquisa: ${error?.message || "erro do navegador"}`;
    status.classList.add("error");
  } finally {
    button.disabled = false;
  }
}

async function loadRecentContext() {
  const host = document.getElementById("recent-context");
  if (!host) return;
  try {
    const response = await soaaFetch("http://127.0.0.1:3333/api/extension/recent-context");
    if (!response.ok) return;
    const context = await response.json();
    const labels = { video: "Videoaula", pdf: "Livro / PDF", documentation: "Documentação", library: "Biblioteca", note: "Brain Dump", bookmark: "Marcador" };
    const items = Array.isArray(context.materials)
      ? context.materials.map((item) => ({ kind: labels[item.kind] || "Material", title: item.content ? `${item.title || "Anotação"} · ${String(item.content).slice(0, 90)}` : item.position ? `${item.title || "Material"} · ${item.position}` : item.title || "Material", url: item.openUrl })).filter((item) => item.url)
      : [];
    if (!items.length) {
      if (context.video) items.push({ kind: "Videoaula", title: context.video.title || "YouTube", url: `https://www.youtube.com/watch?v=${encodeURIComponent(context.video.videoId || "")}&t=${Math.max(0, Number(context.video.timestampCurrentSeconds) || 0)}s` });
      if (context.pdf) items.push({ kind: "Livro / PDF", title: `${context.pdf.title} · página ${context.pdf.currentPage}${context.pdf.totalPages ? `/${context.pdf.totalPages}` : ""}`, url: `${context.pdf.url}#page=${context.pdf.currentPage}` });
      if (context.documentation) items.push({ kind: "Documentação", title: `${context.documentation.title || new URL(context.documentation.url).hostname} · ${Number(context.documentation.scrollPosition).toLocaleString("pt-BR")} px`, url: context.documentation.url });
    }
    items.splice(12);
    host.replaceChildren();
    for (const item of items) {
      const card = document.createElement("article");
      const label = document.createElement("span");
      label.className = "context-title";
      const kind = document.createElement("span");
      kind.className = "context-kind";
      kind.textContent = item.kind;
      label.append(kind, document.createTextNode(item.title));
      const button = document.createElement("button");
      button.className = "ghost";
      button.textContent = "Retomar";
      button.addEventListener("click", async () => {
        const url = /^file:/i.test(item.url) ? "pdf-reader.html#recent" : item.url;
        try { await browser.tabs.create({url}); }
        catch { setStatus("Não foi possível abrir o material. Reabra a extensão.", "error"); }
      });
      card.append(label, button);
      host.append(card);
    }
  } catch { /* A conexão local pode cair enquanto o popup está aberto. */ }
}

async function loadSubjectLinks(metadata, tab) {
  if (!metadata || !tab?.id) return;
  const panel = document.getElementById("study-subject-links");
  const videoSelect = document.getElementById("study-video-subject");
  const playlistWrap = document.getElementById("study-playlist-subject-wrap");
  const playlistSelect = document.getElementById("study-playlist-subject");
  const status = document.getElementById("study-subject-status");
  panel.hidden = false;
  playlistWrap.hidden = !metadata.playlistId;
  try {
    let subjects;
    try {
      const subjectResponse = await soaaFetch("http://127.0.0.1:3333/api/extension/subjects");
      if (!subjectResponse.ok) throw new Error("SOAA indisponível");
      subjects = await subjectResponse.json();
      await browser.storage.local.set({ cache_subjects: subjects });
    } catch { ({ cache_subjects: subjects = [] } = await browser.storage.local.get("cache_subjects")); }
    let courses;
    try {
      const courseResponse = await soaaFetch("http://127.0.0.1:3333/api/extension/courses");
      if (!courseResponse.ok) throw new Error("SOAA indisponível");
      courses = await courseResponse.json();
      await browser.storage.local.set({ cache_courses: courses });
    } catch { ({ cache_courses: courses = [] } = await browser.storage.local.get("cache_courses")); }
    const courseSelect = document.getElementById("study-course");
    const nodeSelect = document.getElementById("study-course-node");
    courseSelect.replaceChildren(new Option("Sem curso selecionado", ""));
    for (const course of courses) courseSelect.add(new Option(course.title, String(course.id)));
    const { extensionStudyContext = {} } = await browser.storage.local.get("extensionStudyContext");
    const fillCourseNodes = () => {
      const course = courses.find((item) => String(item.id) === courseSelect.value);
      nodeSelect.replaceChildren(new Option(course ? "Escolha uma etapa" : "Selecione um curso", ""));
      for (const node of course?.nodes || []) nodeSelect.add(new Option(node.title, String(node.id)));
      nodeSelect.disabled = !course;
      if (course && extensionStudyContext.roadmapId === course.id) nodeSelect.value = String(extensionStudyContext.roadmapNodeId || "");
    };
    courseSelect.value = courses.some((course) => course.id === extensionStudyContext.roadmapId) ? String(extensionStudyContext.roadmapId) : "";
    fillCourseNodes();
    courseSelect.addEventListener("change", fillCourseNodes);
    const saveContext = () => void browser.storage.local.set({ extensionStudyContext: {
      roadmapId: courseSelect.value ? Number(courseSelect.value) : null,
      roadmapNodeId: nodeSelect.value ? Number(nodeSelect.value) : null,
      subjectId: videoSelect.value ? Number(videoSelect.value) : null
    } });
    courseSelect.addEventListener("change", saveContext);
    nodeSelect.addEventListener("change", saveContext);
    videoSelect.addEventListener("change", saveContext);
    const getLink = async (type, key) => {
      if (!key) return null;
      const query = new URLSearchParams({ materialType: type, materialKey: key });
      try {
        const response = await soaaFetch(`http://127.0.0.1:3333/api/extension/material-subject?${query}`);
        if (!response.ok) return null;
        return (await response.json()).subjectId ?? null;
      } catch { return null; }
    };
    let serverAssociation = null;
    try {
      const query = new URLSearchParams({ videoId: metadata.videoId || "", playlistId: metadata.playlistId || "" });
      const response = await soaaFetch(`http://127.0.0.1:3333/api/extension/association?${query}`);
      if (response.ok) serverAssociation = (await response.json()).association;
    } catch { /* usa o vínculo local em cache */ }
    const { assoc_by_video = {}, assoc_by_playlist = {} } = await browser.storage.local.get(["assoc_by_video", "assoc_by_playlist"]);
    const videoAssociation = metadata.videoId ? assoc_by_video[metadata.videoId] : null;
    const playlistAssociation = metadata.playlistId ? assoc_by_playlist[metadata.playlistId] : null;
    const effectiveAssociation = videoAssociation || serverAssociation || playlistAssociation || null;
    const videoSubjectId = metadata.videoId ? (videoAssociation?.subjectId ?? serverAssociation?.subjectId ?? await getLink("video", metadata.url)) : null;
    const playlistSubjectId = metadata.playlistId ? (playlistAssociation?.subjectId ?? serverAssociation?.subjectId ?? await getLink("playlist", metadata.playlistId)) : null;
    fillSubjectSelect(videoSelect, subjects, "Sem matéria vinculada", videoSubjectId);
    const { extensionStudyContext: savedStudyContext = {} } = await browser.storage.local.get("extensionStudyContext");
    if (videoSubjectId == null && savedStudyContext.subjectId != null) videoSelect.value = String(savedStudyContext.subjectId);
    if (metadata.playlistId) fillSubjectSelect(playlistSelect, subjects, "Sem matéria vinculada", playlistSubjectId);
    courseSelect.value = courses.some((course) => Number(course.id) === Number(effectiveAssociation?.courseId ?? extensionStudyContext.roadmapId)) ? String(effectiveAssociation?.courseId ?? extensionStudyContext.roadmapId) : "";
    fillCourseNodes();
    if (effectiveAssociation?.stepId) nodeSelect.value = String(effectiveAssociation.stepId);

    const save = async (materialType, materialKey, subjectId, select) => {
      select.disabled = true;
      try {
        const association = { subjectId: Number(subjectId), courseId: courseSelect.value ? Number(courseSelect.value) : null, stepId: nodeSelect.value ? Number(nodeSelect.value) : null };
        const videoKey = materialType === "video" ? metadata.videoId : null;
        const playlistKey = materialType === "playlist" ? metadata.playlistId : metadata.playlistId;
        if (videoKey) await browser.storage.local.set({ assoc_by_video: { ...assoc_by_video, [videoKey]: association } });
        if (materialType === "playlist" && playlistKey) await browser.storage.local.set({ assoc_by_playlist: { ...assoc_by_playlist, [playlistKey]: association } });
        await browser.storage.local.set({ extensionStudyContext: { ...association, roadmapId: association.courseId, roadmapNodeId: association.stepId } });
        const result = await browser.runtime.sendMessage({ type: "soaa:study:associate", payload: { videoId: videoKey, playlistId: materialType === "playlist" ? playlistKey : null, ...association } });
        status.classList.toggle("error", Boolean(result?.queued));
        status.textContent = result?.queued ? "Vínculo guardado neste navegador; aguardando conexão com o SOAA." : `Vínculo ativo: ${subjects.find((subject) => String(subject.id) === subjectId)?.name || "matéria"}${association.courseId ? " · curso/etapa incluídos" : ""}.`;
        if (metadata.videoId) await browser.tabs.sendMessage(tab.id, { type: "soaa:study:checkpoint" }).catch(() => undefined);
      } catch (error) {
        status.textContent = String(error);
        status.classList.add("error");
      } finally { select.disabled = false; }
    };
    videoSelect.addEventListener("change", () => {
      if (metadata.videoId) void save("video", metadata.url, videoSelect.value, videoSelect);
    });
    courseSelect.addEventListener("change", () => { if (metadata.videoId || metadata.playlistId) { if (videoSelect.value) void save(metadata.videoId ? "video" : "playlist", metadata.url, videoSelect.value, videoSelect); } else status.textContent = "Contexto de estudo atualizado para este material."; });
    nodeSelect.addEventListener("change", () => { if (metadata.videoId || metadata.playlistId) { if (videoSelect.value) void save(metadata.videoId ? "video" : "playlist", metadata.url, videoSelect.value, videoSelect); } else status.textContent = "Contexto de estudo atualizado para este material."; });
    if (metadata.playlistId) playlistSelect.addEventListener("change", () => void save("playlist", metadata.playlistId, playlistSelect.value, playlistSelect));
    status.textContent = metadata.playlistId
      ? "Escolha a matéria do vídeo e, se quiser, uma matéria padrão para a playlist."
      : "Escolha a matéria para vincular este vídeo.";
  } catch (error) {
    status.textContent = `${String(error)} Abra o SOAA Desktop para carregar as matérias.`;
    status.classList.add("error");
  }
}

async function setupStudyPanel() {
  const connection = document.getElementById("study-connection");
  const container = document.getElementById("study-container");
  const resume = document.getElementById("resume-video");
  const note = document.getElementById("quick-note");
  const page = document.getElementById("study-page");
  const stopReason = document.getElementById("stop-reason");
  const saveNote = document.getElementById("save-note");
  const subjectSelect = document.getElementById("study-video-subject");
  const courseSelect = document.getElementById("study-course");
  const nodeSelect = document.getElementById("study-course-node");
  const readingTools = document.getElementById("reading-tools");
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const showPanel = document.getElementById("show-youtube-panel");
  if (/^https:\/\/(?:[\w-]+\.)*youtube\.com\/(?:watch(?:\?|$)|live\/)/.test(tab?.url)) {
    showPanel.hidden = false;
    showPanel.onclick = async () => {
      try {
        const result = await browser.tabs.sendMessage(tab.id, { type: "soaa:study:show-panel" });
        showPanel.textContent = result?.ok ? "Painel aberto na página" : result?.error || "Recarregue a aba do YouTube";
      } catch { showPanel.textContent = "Recarregue a aba do YouTube"; }
    };
  }
  if (tab?.cookieStoreId && browser.contextualIdentities) {
    try {
      const identity = await browser.contextualIdentities.get(tab.cookieStoreId);
      container.textContent = `Contêiner: ${identity.name}`;
    } catch { container.textContent = "Contêiner padrão do Firefox"; }
  }
  let metadata = null;

  if (tab?.id) {
    const localPdf = /^file:.*\.pdf(?:$|[?#])/i.test(tab.url || "");
    if (localPdf) {
      document.getElementById("enable-current-site").textContent = "Acompanhar PDF no leitor SOAA";
      document.getElementById("page-kind").textContent = "PDF local · o leitor do navegador não informa a página.";
    }
    let pdfMetadata = localPdf ? null : await browser.tabs.sendMessage(tab.id, { type: "soaa:pdf:metadata" }).catch(() => null);
    if (!localPdf && !pdfMetadata?.isPdf && /\.pdf(?:$|[?#])/i.test(tab.url || "")) {
      try {
        await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-pdf.js"] });
        pdfMetadata = await browser.tabs.sendMessage(tab.id, { type: "soaa:pdf:metadata" }).catch(() => null);
      } catch { /* o visualizador pode bloquear scripts */ }
      if (!pdfMetadata?.isPdf) {

        const source = new URL(tab.url);
        const sourceUrl = { href: sanitizeStudyUrl(source.href) };
        const pageMatch = `${source.hash}&${source.search}`.match(/[?&#](?:page|pageNumber)=(\d+)/i);
        pdfMetadata = { isPdf: true, unsupportedPdf: true, url: sourceUrl.href, sourceUrl: sourceUrl.href, title: tab.title || decodeURIComponent(source.pathname.split("/").pop() || "PDF"), fileName: decodeURIComponent(source.pathname.split("/").pop() || "PDF"), pageNumber: Math.max(1, Number(pageMatch?.[1]) || 1), currentPage: Math.max(1, Number(pageMatch?.[1]) || 1), totalPages: 0, scrollPosition: 0 };
      }
    }
    if (pdfMetadata?.isPdf) metadata = pdfMetadata;
  }
  if (!metadata && tab?.url?.startsWith("https://www.youtube.com/watch")) {
    metadata = await browser.tabs.sendMessage(tab.id, { type: "soaa:study:metadata" }).catch(() => null);
  } else if (!metadata && tab?.url?.startsWith("https://www.youtube.com/playlist")) {
    const pageUrl = new URL(tab.url);
    metadata = { url: tab.url, title: tab.title || "Playlist do YouTube", playlistId: pageUrl.searchParams.get("list"), scrollY: 0, maxScrollY: 0, heading: "" };
  } else if (!metadata && tab?.url?.startsWith("https://") && !tab.url.includes("youtube.com/") && tab.id) {
    try { metadata = await browser.tabs.sendMessage(tab.id, { type: "soaa:docs:metadata" }); }
    catch {
      try {
        await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-docs.js"] });
        metadata = await browser.tabs.sendMessage(tab.id, { type: "soaa:docs:metadata" });
      } catch { metadata = null; }
    }
  }
  if (!metadata && tab?.url?.startsWith("https://")) metadata = { url: sanitizeStudyUrl(tab.url), title: tab.title || "Página web", scrollY: 0, maxScrollY: 0, heading: "", docsUnsupported: true };
  if (metadata && !metadata.videoId && tab?.id) {
    readingTools.hidden = Boolean(metadata.docsUnsupported);
    const position = Math.max(0, Number(metadata.scrollY) || 0);
    const maxScroll = Math.max(0, Number(metadata.maxScrollY) || 0);
    const percent = maxScroll ? Math.min(100, Math.round(position / maxScroll * 100)) : 0;
    document.getElementById("reading-progress-bar").style.width = `${percent}%`;
    document.getElementById("reading-position").textContent = `${percent}% da página · ${position.toLocaleString("pt-BR")} px${metadata.heading ? ` · ${metadata.heading}` : ""}`;
    document.getElementById("resume-reading").addEventListener("click", async () => {
      try {
        if (metadata.isPdf) {
          await browser.tabs.sendMessage(tab.id, { type: "soaa:pdf:seek", pageNumber: Number(metadata.currentPage || metadata.pageNumber) || 1 });
          window.close();
          return;
        }
        const result = await browser.runtime.sendMessage({ type: "soaa:docs:get-bookmark", url: metadata.url });
        if (result?.scrollY > 0) await browser.tabs.sendMessage(tab.id, { type: "soaa:docs:scroll-to", scrollY: result.scrollY });
        else setStatus("Ainda não há posição salva para esta página.", "error");
      } catch {
        setStatus("Serviço indisponível. Reabra a extensão e tente novamente.", "error");
      }
    });
    document.getElementById("save-reading").addEventListener("click", async () => {
      try {
        const result = await browser.runtime.sendMessage({ type: "soaa:study:bookmark", payload: {
          url: metadata.url, title: metadata.title || tab.title || "", text: "", scrollY: position,
          heading: metadata.heading || "", subjectId: subjectSelect.value ? Number(subjectSelect.value) : null
        } });
        setStatus(result?.queued ? "Posição guardada localmente para sincronizar." : "Posição de leitura salva no SOAA.", "ok");
      } catch {
        setStatus("Serviço indisponível. Reabra a extensão e tente novamente.", "error");
      }
    });
  }
  try {
    const { studyRetryQueue = [] } = await browser.storage.local.get("studyRetryQueue");
    const health = await soaaFetch("http://127.0.0.1:3333/api/extension/status");
    if (health.status === 404) throw new Error("ATUALIZAR_SOAA");
    if (health.status === 401) throw new Error("TOKEN_INVÁLIDO");
    if (!health.ok) throw new Error("offline");
    await loadSubjectLinks(metadata, tab);
    await loadRecentContext();
    if (metadata?.isPdf) {
      const pdfResponse = await soaaFetch("http://127.0.0.1:3333/api/extension/pdf/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...metadata, currentPage: metadata.pageNumber, subjectId: subjectSelect?.value ? Number(subjectSelect.value) : null, courseId: courseSelect?.value ? Number(courseSelect.value) : null })
      });
      if (!pdfResponse.ok) throw new Error("Não consegui registrar este PDF no SOAA.");
      const pdf = (await pdfResponse.json()).material;
      metadata.pdfId = pdf?.id ?? null;
      metadata.currentPage = pdf?.currentPage ?? metadata.pageNumber;
      metadata.totalPages = pdf?.totalPages ?? metadata.totalPages;
      page.value = String(metadata.currentPage || 1);
      readingTools.hidden = false;
      document.getElementById("reading-progress-bar").style.width = `${metadata.totalPages ? Math.min(100, Math.round(metadata.currentPage / metadata.totalPages * 100)) : 0}%`;
      document.getElementById("reading-position").textContent = `PDF · página ${metadata.currentPage}${metadata.totalPages ? ` de ${metadata.totalPages}` : ""} · ${metadata.title}`;
      document.getElementById("resume-reading").textContent = "Retomar página salva";
    }
    const response = metadata?.videoId
      ? await soaaFetch(`http://127.0.0.1:3333/api/extension/resume-point?url=${encodeURIComponent(metadata.url)}`)
      : null;
    const saved = response?.ok ? await response.json() : null;
    connection.textContent = `Conectado ao SOAA${studyRetryQueue.length ? ` · ${studyRetryQueue.length} envio(s) pendente(s)` : ""}`;
    if (metadata?.unsupportedPdf) connection.textContent += " · visualizador bloqueado: página aproximada e sem captura interna";
    if (saved && metadata) {
      resume.hidden = false;
      resume.textContent = `Continuar de ${Math.floor(saved.timestampCurrentSeconds / 60)}:${String(saved.timestampCurrentSeconds % 60).padStart(2, "0")}`;
      resume.addEventListener("click", async () => {
        await browser.tabs.sendMessage(tab.id, { type: "soaa:study:seek", seconds: saved.timestampCurrentSeconds });
        window.close();
      });
    }
  } catch (error) {
    connection.textContent = String(error).includes("ATUALIZAR_SOAA") ? "Atualize o SOAA Desktop para conectar."
      : String(error).includes("TOKEN_INVÁLIDO") ? "Token inválido · reconecte em Opções"
      : connectionFailure(error) === "unpaired" ? "Faça o primeiro pareamento em Opções."
      : "SOAA offline · os próximos registros ficam na fila local";
  }
  saveNote.addEventListener("click", async () => {
    const text = note.value.trim();
    if (!text) return;
    const target = metadata?.url || tab?.url;
    if (!target) { setStatus("Abra primeiro um material para vincular a anotação.", "error"); return; }
    const isPdf = Boolean(metadata?.isPdf);
    let result;
    try {
      result = await browser.runtime.sendMessage({ type: isPdf ? "soaa:study:pdf-note" : "soaa:study:note", payload: {
      url: target, title: metadata?.title || tab.title || "", note: text,
      pdfId: metadata?.pdfId ?? null, sourceUrl: metadata?.sourceUrl ?? null, pageNumber: page.value ? Number(page.value) : metadata?.pageNumber ?? null, stopReason: stopReason.value.trim(),
      scrollY: metadata?.scrollY ?? 0, subjectId: subjectSelect?.value ? Number(subjectSelect.value) : null,
      heading: metadata?.heading || "", roadmapId: courseSelect?.value ? Number(courseSelect.value) : null,
      roadmapNodeId: nodeSelect?.value ? Number(nodeSelect.value) : null,
      videoId: metadata?.videoId || null, playlistId: metadata?.playlistId || null
    } });
    } catch {
      return setStatus("Serviço indisponível. Sua nota continua no campo. Tente salvar novamente.", "error");
    }
    note.value = "";
    page.value = "";
    stopReason.value = "";
    setStatus(result?.queued ? "SOAA offline: anotação salva na fila local." : "Anotação salva no SOAA.", "ok");
  });
}

let payload = null;
let studyPanelStarted = false;
let popupInitialized = false;
let connectionMonitor = null;
const COMM_LOG_KEY = "soaaCommLog";
const COMM_STATUS_KEY = "soaaCommStatus";

function connectionFailure(error) {
  return String(error).includes("Conecte a extensão ao SOAA") ? "unpaired" : "offline";
}

function setConnectionIndicator(state, pending = 0) {
  const indicator = document.getElementById("connection-indicator");
  if (!indicator) return;
  const labels = {
    checking: "Verificando conexão com SOAA",
    unpaired: "Pareamento manual necessário",
    update: "Atualize o SOAA Desktop",
    connected: `SOAA conectado${pending ? ` · ${pending} pendência${pending === 1 ? "" : "s"}` : ""}`,
    offline: `SOAA offline${pending ? ` · ${pending} pendência${pending === 1 ? "" : "s"} na fila` : ""}`,
    invalid: `Token inválido · reconecte em Opções${pending ? ` · ${pending} pendências na fila` : ""}`,
    demo: "Demonstração · conexão real pausada"
  };
  indicator.dataset.state = state;
  indicator.querySelector("span").textContent = labels[state] || labels.checking;
}

async function refreshConnectionIndicator() {
  if (document.body.classList.contains("demo-mode")) {
    setConnectionIndicator("demo");
    return;
  }
  let pending = 0;
  try {
    const { studyRetryQueue = [] } = await browser.storage.local.get("studyRetryQueue");
    pending = Array.isArray(studyRetryQueue) ? studyRetryQueue.length : 0;
    const health = await soaaFetch("http://127.0.0.1:3333/api/extension/status");
    if (health.status === 404) { setConnectionIndicator("update", pending); return; }
    if (health.status === 401) { setConnectionIndicator("invalid", pending); return; }
    if (!health.ok) { setConnectionIndicator("offline", pending); return; }
    setConnectionIndicator("connected", pending);
  } catch (error) {
    setConnectionIndicator(connectionFailure(error), pending);
  }
}

function startConnectionMonitor() {
  if (connectionMonitor !== null || document.body.classList.contains("demo-mode")) return;
  void refreshConnectionIndicator();
  void refreshConnectionDiagnostics();
  connectionMonitor = window.setInterval(() => {
    void refreshConnectionIndicator();
    void refreshConnectionDiagnostics();
  }, 5000);
}

function stopConnectionMonitor() {
  if (connectionMonitor === null) return;
  window.clearInterval(connectionMonitor);
  connectionMonitor = null;
}

function buildConnectionLogItem(entry) {
  const item = document.createElement("li");
  const head = document.createElement("div");
  head.className = "connection-log-head";
  const operation = document.createElement("strong");
  operation.textContent = String(entry.operation || "").trim() || "Comunicação com SOAA";
  const time = document.createElement("span");
  time.className = "muted small";
  const at = Number(entry.at) || 0;
  const count = Number(entry.count);
  time.textContent = `${new Date(at).toLocaleTimeString("pt-BR")}${count > 1 ? ` · ${count}x` : ""}`;
  head.append(operation, time);
  const message = document.createElement("p");
  message.textContent = String(entry.message || "").trim() || "Falha sem detalhes.";
  item.append(head, message);
  const endpoint = String(entry.endpoint || "").trim();
  if (endpoint) {
    const code = document.createElement("code");
    code.textContent = endpoint;
    item.append(code);
  }
  return item;
}

async function refreshConnectionDiagnostics() {
  const panel = document.getElementById("connection-diagnostics");
  if (!panel || panel.hidden) return;
  const message = document.getElementById("connection-diagnostics-message");
  message.textContent = "";
  try {
    const data = await browser.storage.local.get(["settings", "studyRetryQueue", COMM_LOG_KEY, COMM_STATUS_KEY]);
    const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
    const status = data[COMM_STATUS_KEY] && typeof data[COMM_STATUS_KEY] === "object" ? data[COMM_STATUS_KEY] : {};
    const entries = (Array.isArray(data[COMM_LOG_KEY]) ? data[COMM_LOG_KEY] : []).filter((entry) => entry && typeof entry === "object");
    document.getElementById("connection-token-state").textContent = settings.soaaToken ? "Token configurado" : "Sem token · conecte nas Opções";
    const lastOkAt = Number(status.lastOkAt) || 0;
    document.getElementById("connection-last-ok").textContent = lastOkAt > 0 ? new Date(lastOkAt).toLocaleString("pt-BR") : "Nenhum contato registrado";
    const queue = data.studyRetryQueue;
    document.getElementById("connection-queue").textContent = `${Array.isArray(queue) ? queue.length : 0} envio(s) na fila`;
    document.getElementById("connection-log-list").replaceChildren(...entries.map(buildConnectionLogItem));
    document.getElementById("connection-log-empty").hidden = entries.length > 0;
  } catch {
    message.textContent = "Não foi possível ler o histórico local de erros.";
  }
}

function toggleConnectionDiagnostics() {
  if (document.body.classList.contains("demo-mode")) return;
  const indicator = document.getElementById("connection-indicator");
  const panel = document.getElementById("connection-diagnostics");
  const open = panel.hidden;
  panel.hidden = !open;
  indicator.setAttribute("aria-expanded", String(open));
  if (open) void refreshConnectionDiagnostics();
}

async function testConnectionDiagnostics() {
  await refreshConnectionIndicator();
  await refreshConnectionDiagnostics();
}

async function clearConnectionDiagnostics() {
  try {
    await browser.storage.local.remove(COMM_LOG_KEY);
    await refreshConnectionDiagnostics();
  } catch {
    document.getElementById("connection-diagnostics-message").textContent = "Não foi possível limpar o histórico local.";
  }
}

async function reconnectFromPopup() {
  const button = document.getElementById("soaa-reconnect");
  const output = document.getElementById("connection-result");
  button.disabled = true;
  output.textContent = "Conectando ao SOAA…";
  try {
    const result = await browser.runtime.sendMessage({type: "soaa:study:reconnect"});
    const reasons = {
      unpaired: "Use Pareamento manual para conectar este navegador pela primeira vez.",
      update: "Atualize o SOAA Desktop para usar a conexão automática neste navegador.",
      invalid: "Código recusado. Use Pareamento manual para atualizar o vínculo.",
      demo: "Modo demo ativo. Desative a demonstração para reconectar.",
      offline: "Abra o SOAA Desktop. A extensão tentará novamente em até um minuto."
    };
    output.textContent = result.ok ? "SOAA conectado." : reasons[result.reason];
    const {studyRetryQueue = []} = await browser.storage.local.get("studyRetryQueue");
    setConnectionIndicator(result.ok ? "connected" : result.reason, studyRetryQueue.length);
    await refreshConnectionDiagnostics();
  } catch {
    output.textContent = "Reabra a extensão para tentar novamente.";
  } finally {
    button.disabled = false;
  }
}

function setupConnectionDiagnostics() {
  const indicator = document.getElementById("connection-indicator");
  const panel = document.getElementById("connection-diagnostics");
  if (!indicator || !panel) return;
  indicator.setAttribute("aria-expanded", "false");
  indicator.addEventListener("click", toggleConnectionDiagnostics);
  document.getElementById("soaa-reconnect").addEventListener("click", reconnectFromPopup);
  document.getElementById("soaa-manual").addEventListener("click", () => void openPage("options.html"));
  document.getElementById("connection-log-refresh").addEventListener("click", () => void testConnectionDiagnostics());
  document.getElementById("connection-log-clear").addEventListener("click", () => void clearConnectionDiagnostics());
}

function setupPopupTabs() {
  const tabs = ["study", "youtube", "search"].map((name) => document.getElementById(`popup-tab-${name}`));
  const activate = (index, focus = false) => {
    tabs.forEach((tab, tabIndex) => {
      const selected = tabIndex === index;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    });
    if (focus) tabs[index].focus();
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(index));
    tab.addEventListener("keydown", (event) => {
      const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      activate(next, true);
    });
  });
}

function startStudyPanel() {
  if (studyPanelStarted) return;
  studyPanelStarted = true;
  setupStudyPanel().catch(() => {
    studyPanelStarted = false;
    setStatus("Painel indisponível. Reabra a extensão para tentar novamente.", "error");
  });
}
window.addEventListener("soaa:extension-demo-mode", (event) => {
  document.querySelector("main").classList.toggle("demo-active", event.detail.enabled);
  if (event.detail.enabled) { stopConnectionMonitor(); setConnectionIndicator("demo"); }
  else { startStudyPanel(); void init().catch(() => setStatus("Não foi possível iniciar o painel. Reabra a extensão.", "error")); startConnectionMonitor(); }
});

function setStatus(message, tone) {
  SOAA.toast(els.status, message, tone);
}

function setBusy(busy) {
  for (const button of [els.rescan, els.save, els.download, els.send]) {
    button.disabled = busy;
  }
}

async function activeTab() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isYoutube(url) {
  return /^https:\/\/(www\.|m\.)?youtube\.com\//.test(url || "");
}

async function scan(loadAll) {
  setBusy(true);
  setStatus("Lendo a página…");
  try {
    const tab = await activeTab();
    if (/^file:.*\.pdf(?:$|[?#])/i.test(tab?.url || "")) {
      els.pageKind.textContent = "PDF local · abra no leitor SOAA";
      return setStatus("Use Escolher PDF ou PDFs recentes no leitor SOAA.");
    }
    if (!tab || !tab.id || !isYoutube(tab.url)) {
      els.pageKind.textContent = "Abra uma playlist ou um vídeo do YouTube.";
      setStatus("Esta aba não é do YouTube.", "error");
      return;
    }

    let response;
    try {
      response = await browser.tabs.sendMessage(tab.id, {
        type: "soaa:scan",
        options: { loadAll }
      });
    } catch {
      setStatus("Recarregue a página do YouTube (F5) para ativar o leitor.", "error");
      return;
    }

    if (!response || !response.ok) {
      setStatus((response && response.error) || "Falha ao ler a página.", "error");
      return;
    }

    payload = response.payload;
    render(payload);
    setStatus("Página lida. Salve na biblioteca ou baixe o JSON.", "ok");
  } finally {
    setBusy(false);
  }
}

function render(data) {
  const playlist = data.playlist || {};
  const videos = data.videos || [];
  const watched = videos.filter((video) => video.watched).length;
  const minutes = Math.round(
    videos.reduce((sum, video) => sum + (video.durationSeconds || 0), 0) / 60
  );
  const percent = videos.length ? Math.round((watched / videos.length) * 100) : 0;

  const kinds = {
    playlist: "Playlist aberta",
    "watch-playlist": "Vídeo dentro de playlist",
    watch: "Vídeo avulso",
    other: "Página do YouTube"
  };

  els.pageKind.textContent = kinds[data.page && data.page.kind] || "Página do YouTube";
  els.title.textContent = playlist.title || "—";
  els.meta.textContent = [
    playlist.channel || "canal desconhecido",
    `${videos.length} vídeos lidos`,
    playlist.id ? `ID ${playlist.id}` : null
  ]
    .filter(Boolean)
    .join(" · ");

  els.total.textContent = String(videos.length);
  els.watched.textContent = String(watched);
  els.minutes.textContent = String(minutes);
  els.bar.style.width = `${percent}%`;

  els.list.textContent = "";
  for (const video of videos.slice(0, 40)) {
    const item = document.createElement("li");
    if (video.watched) item.className = "watched";

    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = video.watched ? "✓" : "•";

    const title = document.createElement("span");
    title.className = "title";
    title.textContent = video.title;
    title.title = video.title;

    const duration = document.createElement("span");
    duration.className = "dur";
    duration.textContent = SOAA.formatDuration(video.durationSeconds);

    item.append(mark, title, duration);
    els.list.append(item);
  }

  if (videos.length > 40) {
    const rest = document.createElement("li");
    rest.className = "muted";
    rest.textContent = `+ ${videos.length - 40} vídeos (exporte para ver todos)`;
    els.list.append(rest);
  }
}

async function toExportPayload() {
  const settings = await SOAA.getSettings();
  const records = SOAA.normalize(payload, settings.silo);
  if (!records.length) throw new Error("Nada para exportar.");
  await SOAA.savePlaylists(records);
  return { exportPayload: await SOAA.buildExport([records[0].id]), record: records[0] };
}

async function saveToLibrary() {
  if (!payload) return;
  setBusy(true);
  try {
    const { record } = await toExportPayload();
    setStatus(`“${record.title}” salva na biblioteca (${record.totals.videos} vídeos).`, "ok");
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function downloadJson() {
  if (!payload) return;
  setBusy(true);
  try {
    const { exportPayload, record } = await toExportPayload();
    await SOAA.download(exportPayload, SOAA.fileName("soaa", record.title));
    setStatus("JSON baixado. Importe na tela Trilhas do SOAA.", "ok");
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    setBusy(false);
  }
}

async function sendToApp() {
  if (!payload) return;
  const endpoint = els.endpoint.value.trim();
  if (!endpoint) {
    setStatus("Informe o endpoint local ou use Baixar JSON.", "error");
    return;
  }
  setBusy(true);
  try {
    const { exportPayload } = await toExportPayload();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(exportPayload)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setStatus("Enviado para o app.", "ok");
  } catch {
    setStatus("Sem receptor local. Use “Baixar JSON” e importe na tela Trilhas.", "error");
  } finally {
    setBusy(false);
  }
}

async function openPage(page) {
  try { await browser.runtime.sendMessage({ type: "soaa:open-page", page }); }
  catch {
    try { await browser.tabs.create({url:page}); }
    catch { return setStatus("Não foi possível abrir a página da extensão.", "error"); }
  }
  window.close();
}

async function init() {
  const { extensionDemoEnabled } = await browser.storage.local.get("extensionDemoEnabled");
  if (extensionDemoEnabled) return;
  if (popupInitialized) { await scan(false); return; }
  popupInitialized = true;
  const settings = await SOAA.getSettings();
  els.endpoint.value = settings.endpoint || "";
  els.endpoint.addEventListener("change", () => {
    void SOAA.saveSettings({ endpoint: els.endpoint.value.trim() });
  });

  els.loadAll.addEventListener("change", () => void scan(els.loadAll.checked));
  els.rescan.addEventListener("click", () => void scan(els.loadAll.checked));
  els.save.addEventListener("click", () => void saveToLibrary());
  els.download.addEventListener("click", () => void downloadJson());
  els.send.addEventListener("click", () => void sendToApp());
  els.openLibrary.addEventListener("click", () => void openPage("library.html"));
  els.openPlayer.addEventListener("click", () => void openPage("player.html"));
  document.getElementById("open-pdf-reader").addEventListener("click", () => browser.tabs.create({url:"pdf-reader.html"}).catch(() => setStatus("Reabra a extensão para abrir o leitor.", "error")));
  els.openOptions.addEventListener("click", () => void openPage("options.html"));
  document.getElementById("login-soaa").addEventListener("click", () => void openPage("options.html"));
  document.getElementById("enable-current-site")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const url = new URL(tab.url);
      if (!["http:", "https:", "file:"].includes(url.protocol)) throw new Error("O navegador protege esta página e não permite injeção.");
      if (url.protocol === "file:" && /\.pdf$/i.test(url.pathname)) {
        await browser.tabs.create({ url: "pdf-reader.html#tab=" + tab.id });
        window.close();
        return;
      }
      const origin = url.protocol === "file:" ? "file:///*" : `${url.origin}/*`;
      const granted = await browser.permissions.request({ origins: [origin] });
      if (!granted) throw new Error("A permissão do site não foi concedida.");
      await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-docs.js", "content-pdf.js"] });
      button.textContent = "Acompanhamento ativado neste site";
    } catch (error) {
      button.textContent = String(error?.message || "Não foi possível ativar neste site.");
    } finally { button.disabled = false; }
  });

  await scan(false);
}

document.getElementById("book-search").addEventListener("click", () => void searchBookInWeb({ titleId: "book-search-title", authorId: "book-search-author", buttonId: "book-search", statusId: "book-search-status" }));
document.getElementById("demo-book-search").addEventListener("click", () => void searchBookInWeb({ titleId: "demo-book-search-title", authorId: "demo-book-search-author", buttonId: "demo-book-search", statusId: "demo-book-search-status" }));
document.getElementById("book-sites-check").addEventListener("click", () => void analyzeGoogleResultSites({ buttonId: "book-sites-check", statusId: "book-sites-status", listId: "book-sites-results" }));
document.getElementById("demo-book-sites-check").addEventListener("click", () => void analyzeGoogleResultSites({ buttonId: "demo-book-sites-check", statusId: "demo-book-sites-status", listId: "demo-book-sites-results" }));

setupPopupTabs();
setupConnectionDiagnostics();
void SOAAExtensionDemo.init().then((demoEnabled) => {
  document.querySelector("main").classList.toggle("demo-active", demoEnabled);
  if (demoEnabled) setConnectionIndicator("demo");
  else { startStudyPanel(); void init().catch(() => setStatus("Não foi possível iniciar o painel. Reabra a extensão.", "error")); startConnectionMonitor(); }
}).catch(() => setStatus("Falha ao iniciar a extensão. Recarregue a extensão e tente novamente.", "error"));
