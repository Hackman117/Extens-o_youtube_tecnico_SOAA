"use strict";

(() => {
  const api = "http://127.0.0.1:3333/api/extension";
  let host = null;
  let shadow = null;
  let opened = false;
  let polling = 0;
  let context = null;
  let statusText = "SOAA pronto para conectar";

  const isWatchPage = () => location.pathname === "/watch" || /^\/live\//.test(location.pathname);

  function videoMetadata() {
    const url = new URL(location.href);
    const videoId = url.searchParams.get("v") || "";
    const video = document.querySelector("#movie_player video.html5-main-video") || document.querySelector("ytd-player video");
    return {
      videoId,
      playlistId: url.searchParams.get("list") || "",
      index: Number(url.searchParams.get("index") ||
        document.querySelector("ytd-playlist-panel-renderer #index")?.textContent?.match(/(\d+)\s*\//)?.[1]) || null,
      url: videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}` : location.href,
      title: document.title.replace(/\s*-\s*YouTube$/, ""),
      currentTime: Math.floor(Number(video?.currentTime) || 0),
      duration: Number.isFinite(video?.duration) ? Math.floor(video.duration) : 0,
      playlistTitle: document.querySelector("ytd-playlist-panel-renderer #title")?.textContent?.trim() || ""
    };
  }

  function formatClock(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    const remaining = value % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}` : `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
  }

  const dockKey = "soaaYoutubeDock";
  let placement = {};
  let changed = false;

  function placeDock() {
    if (!shadow) return;
    const dock = shadow.querySelector(".dock");
    const panel = shadow.querySelector(".panel");
    dock.hidden = Boolean(placement.hidden || document.fullscreenElement);
    if (dock.hidden && opened) closePanel();
    const maxX = Math.max(8, window.innerWidth - dock.offsetWidth - 8);
    const maxY = Math.max(8, window.innerHeight - dock.offsetHeight - 8);
    const x = Math.max(8, Math.min(maxX, placement.x ?? maxX - 10));
    const y = Math.max(8, Math.min(maxY, placement.y ?? 68));
    dock.style.left = x + "px";
    dock.style.top = y + "px";
    const above = y > maxY / 2;
    panel.style.left = Math.max(8, Math.min(x, window.innerWidth - 348)) + "px";
    panel.style.right = "auto";
    panel.style.top = above ? "auto" : (y + dock.offsetHeight + 8) + "px";
    panel.style.bottom = above ? (window.innerHeight - y + 8) + "px" : "auto";
    panel.style.maxHeight = Math.max(0, Math.min(720, (above ? y : maxY - y) - 16)) + "px";
  }

  async function saveDock() {
    changed = true;
    placeDock();
    try { await browser.storage.local.set({ [dockKey]: placement }); }
    catch { /* A posição continua disponível nesta aba. */ }
  }

  function installDock(button, panel, style) {
    const dock = document.createElement("div");
    dock.className = "dock";
    dock.innerHTML = '<button type="button" data-move aria-label="Mover SOAA" title="Arraste ou use as setas para mover">⠿</button><button type="button" data-hide aria-label="Ocultar SOAA" title="Ocultar · reabra em Estudo no menu da extensão">×</button>';
    const hide = dock.querySelector("[data-hide]");
    dock.insertBefore(button, hide);
    shadow.append(style, dock, panel);
    hide.onclick = () => {
      placement = { ...placement, hidden: true };
      void saveDock();
    };
    const grip = dock.querySelector("[data-move]");
    let drag;
    grip.onpointerdown = e => {
      if (e.button !== 0) return;
      const rect = dock.getBoundingClientRect();
      drag = { id: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top };
      grip.setPointerCapture?.(e.pointerId);
    };
    grip.onpointermove = e => {
      if (!drag || e.pointerId !== drag.id) return;
      placement = { x: e.clientX - drag.dx, y: e.clientY - drag.dy };
      changed = true;
      placeDock();
    };
    grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      void saveDock();
    };
    grip.onkeydown = e => {
      const delta = {ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[e.key];
      if (!delta) return;
      e.preventDefault();
      placement = { x: parseFloat(dock.style.left) + delta[0], y: parseFloat(dock.style.top) + delta[1] };
      void saveDock();
    };
  }

  function showDock(message, _sender, reply) {
    if (message?.type !== "soaa:study:show-panel" || !shadow) return;
    if (document.fullscreenElement) {
      reply({ ok: false, error: "Saia da tela cheia e tente novamente." });
      return;
    }
    placement = { ...placement, hidden: false };
    void saveDock();
    if (!opened) openPanel();
    reply({ ok: true });
  }

  async function restoreDock() {
    try {
      const saved = (await browser.storage.local.get(dockKey))[dockKey];
      if (saved && !changed) {
        placement = saved;
        placeDock();
      }
    } catch { /* Sem armazenamento, usar a posição padrão. */ }
  }

  function addHost() {
    if (host || !document.body) return;
    host = document.createElement("div");
    host.id = "soaa-study-panel-root";
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;color:#edf3ff}
      *{box-sizing:border-box}
      .dock{position:fixed;display:flex;align-items:center;z-index:2147483646;background:linear-gradient(135deg,#5747ce,#3955be);border:1px solid #978afa;border-radius:20px;box-shadow:0 3px 14px #10142c44;user-select:none}
      .dock[hidden]{display:none}
      .dock button{background:none;border:0;color:white;cursor:pointer;font:700 12px system-ui;padding:0 4px;height:32px;border-radius:16px}
      .dock button:hover{background:#ffffff22}
      .dock [data-move],.dock [data-hide]{width:30px;font-size:18px}
      .dock [data-move]{cursor:grab;touch-action:none}
      .dock [data-move]:active{cursor:grabbing}
      .launcher:focus-visible,button:focus-visible,textarea:focus-visible{outline:2px solid #a8d4ff;outline-offset:2px}
      .panel{position:fixed;right:18px;bottom:145px;z-index:2147483646;width:min(340px,calc(100vw - 28px));max-height:min(76vh,720px);overflow:auto;border:1px solid #344865;border-radius:18px;background:linear-gradient(155deg,#111e30,#0b1422 82%);box-shadow:0 18px 64px #000a;padding:18px;display:grid;gap:14px;color:#eaf1fb;font-size:13px}
      .panel[hidden]{display:none}.head{display:flex;justify-content:space-between;align-items:center;gap:12px}.brand{display:grid;gap:3px}.eyebrow{margin:0;color:#91a5c1;font-size:9px;letter-spacing:.14em;font-weight:850;text-transform:uppercase}.title{margin:0;font-size:17px;letter-spacing:-.025em}.close{width:32px;height:32px;border-radius:9px;border:1px solid #2a3b53;background:#152238;color:#aebdd1;font-size:18px;cursor:pointer}
      .status{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid #2a3b53;border-radius:10px;background:#101d2d;color:#b5c4d8;font-size:11px}.dot{width:7px;height:7px;flex:none;border-radius:50%;background:#fbba5b;box-shadow:0 0 10px currentColor}.status.connected .dot{background:#4dd5a4}.status.error .dot{background:#ff768b}
      .context{display:grid;gap:5px;padding:12px;border:1px solid #273a52;border-radius:12px;background:#122137}.course{color:#b7a9ff;font-size:10px;font-weight:800}.subject{font-size:15px;font-weight:800}.lesson{color:#a1b3ca;font-size:11px;line-height:1.4}.progress{margin-top:4px;height:5px;border-radius:8px;background:#25354a;overflow:hidden}.progress i{display:block;height:100%;background:linear-gradient(90deg,#7d6af1,#49c7dc);border-radius:inherit}.row{display:flex;align-items:center;justify-content:space-between;gap:8px}.muted{color:#8397b0;font-size:10px}.section{display:grid;gap:7px}.section-label{display:flex;align-items:center;justify-content:space-between;color:#cbd7e7;font-size:11px;font-weight:800}.focus-state{color:#c3baff;font-variant-numeric:tabular-nums}.actions{display:flex;gap:7px;flex-wrap:wrap}.action{border:1px solid #3a4d68;border-radius:9px;background:#16263a;color:#e8effa;padding:8px 10px;font:inherit;font-size:10px;font-weight:750;cursor:pointer}.action.primary{border-color:#7869e9;background:#6759d5}.action:disabled{opacity:.5;cursor:not-allowed}.note{width:100%;min-height:66px;resize:vertical;border:1px solid #334862;border-radius:10px;background:#0d1827;color:#eaf1fb;padding:10px;font:inherit;font-size:11px}.note::placeholder{color:#71859f}.selectors{display:grid;gap:5px;margin-top:6px}.field{color:#cbd7e7;font-size:10px;font-weight:800}.selector{width:100%;border:1px solid #334862;border-radius:9px;background:#0d1827;color:#eaf1fb;padding:7px 8px;font:inherit;font-size:11px}.selector:disabled{opacity:.6;cursor:not-allowed}.selector:focus-visible{outline:2px solid #a8d4ff;outline-offset:2px}.commitment{padding:8px 10px;border-radius:9px;border:1px solid #41512e;background:#1d2a24;color:#d9eccb;font-size:10px}.foot{color:#70849e;font-size:9px;line-height:1.4}
      @media(max-width:480px){.launcher{right:12px;bottom:82px}.panel{right:10px;bottom:130px;width:calc(100vw - 20px);max-height:70vh}}
    `;
    const button = document.createElement("button");
    button.className = "launcher";
    button.type = "button";
    button.dataset.soaaLauncher = "true";
    button.textContent = "SOAA · estudar";
    button.setAttribute("aria-label", "Abrir painel de estudos SOAA");
    button.setAttribute("aria-expanded", "false");
    const panel = document.createElement("section");
    panel.className = "panel";
    panel.dataset.soaaPanel = "true";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Painel de estudo SOAA");
    panel.innerHTML = `<div class="head"><div class="brand"><p class="eyebrow">YouTube Técnico · SOAA</p><h2 class="title">Seu estudo, conectado</h2></div><button class="close" type="button" aria-label="Fechar painel">×</button></div>
      <div class="status" data-soaa-status role="status"><i class="dot"></i><span></span></div>
      <section class="context"><span class="course" data-soaa-course></span><strong class="subject" data-soaa-subject>Escolha uma matéria</strong><span class="lesson" data-soaa-context></span><div class="row"><span class="muted" data-soaa-progress>Vídeo atual</span><button class="action" type="button" data-soaa-resume hidden>Retomar</button></div><div class="progress"><i data-soaa-progress-bar></i></div><div class="selectors"><label class="field" data-scope-box>Vincular à matéria<select class="selector" data-scope><option value="video">Esta videoaula</option><option value="playlist">Playlist inteira</option><option value="both">Ambos</option></select></label><button class="action" type="button" data-save-scope>Salvar vínculo</button><label class="field" for="soaa-panel-course">Curso</label><select class="selector" id="soaa-panel-course" data-soaa-course-select></select><label class="field" for="soaa-panel-subject">Matéria</label><select class="selector" id="soaa-panel-subject" data-soaa-subject-select></select></div></section>
      <section class="section"><div class="section-label"><span>Foco compartilhado</span><span class="focus-state" data-soaa-focus-state>Sem sessão ativa</span></div><div class="actions"><button class="action primary" type="button" data-soaa-focus-start>Iniciar Pomodoro</button><button class="action" type="button" data-soaa-focus-deep>Iniciar Deep Focus</button><button class="action" type="button" data-soaa-focus-pause hidden>Pausar foco</button><button class="action" type="button" data-soaa-focus-resume hidden>Retomar foco</button></div></section>
      <section class="section"><label class="section-label" for="soaa-panel-note">Brain Dump da aula</label><textarea class="note" id="soaa-panel-note" data-soaa-note maxlength="4000" placeholder="Dúvida, ideia ou resumo da aula…"></textarea><div class="actions"><button class="action primary" type="button" data-soaa-save-note>Salvar nota vinculada</button></div></section>
      <section class="section"><label class="section-label" for="soaa-panel-stop-reason">Por que parei? (opcional)</label><input class="selector" id="soaa-panel-stop-reason" type="text" maxlength="240" data-soaa-stop-reason placeholder="Ex.: dúvida no exercício, fim do bloco, pausa." /><div class="actions"><button class="action" type="button" data-soaa-save-stop-reason>Salvar por que parei</button></div></section>
      <div class="commitment" data-soaa-commitment hidden></div><small class="foot">O SOAA acompanha o vídeo visível. Reprodução e interações do YouTube continuam sob seu controle.</small>`;
    installDock(button, panel, style);
    document.body.appendChild(host);
    window.addEventListener("resize", placeDock);
    document.addEventListener("fullscreenchange", placeDock);
    browser.runtime.onMessage?.addListener(showDock);
    placeDock();
    button.addEventListener("click", togglePanel);
    panel.querySelector(".close").addEventListener("click", closePanel);
    panel.querySelector("[data-soaa-resume]").addEventListener("click", resumeVideo);
    panel.querySelector("[data-soaa-save-note]").addEventListener("click", saveNote);
    panel.querySelector("[data-soaa-save-stop-reason]").addEventListener("click", saveStopReason);
    panel.querySelector("[data-save-scope]").addEventListener("click", associateStudy);
    panel.querySelector("[data-soaa-course-select]").addEventListener("change", associateStudy);
    panel.querySelector("[data-soaa-subject-select]").addEventListener("change", associateStudy);
    panel.querySelector("[data-soaa-focus-start]").addEventListener("click", () => sendFocus("start", "pomodoro"));
    panel.querySelector("[data-soaa-focus-deep]").addEventListener("click", () => sendFocus("start", "deep_work"));
    panel.querySelector("[data-soaa-focus-pause]").addEventListener("click", () => sendFocus("pause", context?.focus?.mode || "pomodoro"));
    panel.querySelector("[data-soaa-focus-resume]").addEventListener("click", () => sendFocus("resume", context?.focus?.mode || "pomodoro"));
    render();
  }

  function focusLabel(focus) {
    const mode = focus?.mode === "deep_work" ? "Deep Focus" : "Pomodoro";
    if (!focus || focus.status === "idle") return "Sem sessão ativa";
    if (focus.status === "paused") return `${mode} · Pausado`;
    if (focus.status === "running") return `${mode} · ${formatClock(focus.remainingSeconds)}`;
    return `${mode} · ${String(focus.status || "pronto")}`;
  }

  function selectionOptions(list, current) {
    const source = Array.isArray(list) ? list : [];
    const items = source.length ? source : current ? [current] : [];
    return items.filter((item) => item && item.id != null && item.name);
  }

  function renderSelect(select, items, selectedId) {
    const signature = items.map((item) => `${item.id}:${item.name}`).join("|");
    if (select.dataset.options !== signature) {
      select.dataset.options = signature;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Selecione";
      select.replaceChildren(placeholder, ...items.map((item) => {
        const option = document.createElement("option");
        option.value = String(item.id);
        option.textContent = item.name;
        return option;
      }));
    }
    const wanted = selectedId == null ? "" : String(selectedId);
    select.value = items.some((item) => String(item.id) === wanted) ? wanted : "";
    select.disabled = items.length === 0;
  }

  function renderSelectors() {
    renderSelect(shadow.querySelector("[data-soaa-course-select]"), selectionOptions(context?.courses, context?.course), context?.course?.id);
    renderSelect(shadow.querySelector("[data-soaa-subject-select]"), selectionOptions(context?.subjects, context?.subject), context?.subject?.id);
  }

  function render() {
    if (!shadow) return;
    const launcher = shadow.querySelector("[data-soaa-launcher]");
    const panel = shadow.querySelector("[data-soaa-panel]");
    launcher.setAttribute("aria-expanded", String(opened));
    panel.hidden = !opened;
    const target = videoMetadata();
    shadow.querySelector("[data-scope-box]").hidden = !(target.videoId && target.playlistId);
    const status = shadow.querySelector("[data-soaa-status]");
    status.className = `status ${statusText.includes("offline") ? "error" : context?.connected ? "connected" : ""}`;
    status.querySelector("span").textContent = context?.demo ? "Modo demo · dados isolados" : statusText;
    shadow.querySelector("[data-soaa-course]").textContent = context?.course?.name || "Curso não associado";
    shadow.querySelector("[data-soaa-subject]").textContent = context?.subject?.name || "Escolha uma matéria";
    const video = videoMetadata();
    shadow.querySelector("[data-soaa-context]").textContent = video.title || "Videoaula atual";
    const playlist = context?.playlist;
    const progressText = playlist?.total ? `Aula ${playlist.current || 1} de ${playlist.total}` : `Vídeo · ${formatClock(video.currentTime)}${video.duration ? ` / ${formatClock(video.duration)}` : ""}`;
    shadow.querySelector("[data-soaa-progress]").textContent = progressText;
    const percent = video.duration ? Math.max(0, Math.min(100, (video.currentTime / video.duration) * 100)) : 0;
    shadow.querySelector("[data-soaa-progress-bar]").style.width = `${percent}%`;
    const resume = shadow.querySelector("[data-soaa-resume]");
    resume.hidden = !(context?.resumeSeconds > 0);
    resume.textContent = context?.resumeSeconds > 0 ? `Retomar ${formatClock(context.resumeSeconds)}` : "Retomar";
    const focus = context?.focus;
    shadow.querySelector("[data-soaa-focus-state]").textContent = focusLabel(focus);
    shadow.querySelector("[data-soaa-focus-start]").hidden = focus?.status === "running" || focus?.status === "paused";
    shadow.querySelector("[data-soaa-focus-deep]").hidden = focus?.status === "running" || focus?.status === "paused";
    shadow.querySelector("[data-soaa-focus-pause]").hidden = focus?.status !== "running";
    shadow.querySelector("[data-soaa-focus-resume]").hidden = focus?.status !== "paused";
    const commitment = shadow.querySelector("[data-soaa-commitment]");
    commitment.textContent = context?.nextCommitment || "";
    commitment.hidden = !context?.nextCommitment;
    renderSelectors();
  }

  async function sendPanelMessage(message) {
    try {
      if (browser.runtime?.id) return await browser.runtime.sendMessage(message);
    } catch (error) {
      if (!/extension context invalidated/i.test(String(error?.message || error))) throw error;
    }
    stopPolling();
    throw new Error("Extensão atualizada. Recarregue a aba para retomar o acompanhamento.");
  }

  async function refresh() {
    if (!opened || !isWatchPage()) return;
    statusText = "Conectando ao SOAA…";
    render();
    try {
      const response = await sendPanelMessage({ type: "soaa:study:panel-state", video: videoMetadata() });
      if (!opened) return;
      if (!response?.ok) throw new Error(response?.error || "Não foi possível carregar o contexto.");
      context = response;
      statusText = response.connected ? "Conectado ao SOAA" : response.demo ? "Modo demo" : "SOAA desconectado";
    } catch (error) {
      context = null;
      statusText = /receiving end does not exist|extension context invalidated/i.test(String(error?.message || error))
        ? "A aba perdeu contato com a extensão. Atualize a aula com F5. Se persistir, confira a extensão em about:addons."
        : String(error?.message || error || "SOAA offline");
    }
    render();
  }

  function startPolling() {
    polling = window.setInterval(refresh, 3000);
  }

  function stopPolling() {
    if (polling) window.clearInterval(polling);
    polling = 0;
  }

  function openPanel() {
    opened = true;
    startPolling();
    render();
    void refresh();
  }

  function closePanel() {
    opened = false;
    stopPolling();
    render();
  }

  function togglePanel() {
    if (opened) closePanel();
    else openPanel();
  }

  function resumeVideo() {
    const video = document.querySelector("#movie_player video.html5-main-video") || document.querySelector("ytd-player video");
    if (!video || !(context?.resumeSeconds > 0)) return;
    video.currentTime = Math.max(0, Math.min(context.resumeSeconds, Number(video.duration) || context.resumeSeconds));
    statusText = `Retomado em ${formatClock(context.resumeSeconds)}`;
    render();
  }

  async function saveNote() {
    const input = shadow.querySelector("[data-soaa-note]");
    const content = input.value.trim();
    if (!content) {
      statusText = "Digite uma nota antes de salvar.";
      render();
      input.focus();
      return;
    }
    const video = videoMetadata();
    try {
      const result = await sendPanelMessage({ type: "soaa:study:note", payload: {
        kind: "note", title: video.title, url: video.url, content, videoId: video.videoId || null,
        playlistId: video.playlistId || null, timestampSeconds: video.currentTime,
        subjectId: context?.subject?.id ?? null, roadmapId: context?.course?.id ?? null
      } });
      if (!result?.ok) {
        statusText = result?.queued ? "Nota na fila offline" : result?.error || "Não foi possível salvar a nota.";
        render();
        return;
      }
      input.value = "";
      statusText = result.queued ? "Nota salva na fila offline" : "Nota salva no SOAA";
      render();
    } catch (error) {
      statusText = String(error?.message || error || "Falha ao salvar a nota.");
      render();
    }
  }

  async function saveStopReason() {
    const input = shadow.querySelector("[data-soaa-stop-reason]");
    const reason = input.value.trim();
    if (!reason) {
      statusText = "Digite por que parou antes de salvar.";
      render();
      input.focus();
      return;
    }
    const video = videoMetadata();
    const focus = context?.focus || {};
    const payload = {
      kind: "note",
      title: video.title,
      url: video.url,
      note: reason,
      content: reason,
      stopReason: reason,
      videoId: video.videoId || null,
      playlistId: video.playlistId || null,
      timestampSeconds: video.currentTime,
      subjectId: context?.subject?.id ?? null,
      roadmapId: context?.course?.id ?? null,
      focus: {
        mode: focus.mode ?? null,
        status: focus.status ?? null,
        remainingSeconds: focus.remainingSeconds ?? null
      }
    };
    try {
      const result = await sendPanelMessage({ type: "soaa:study:note", payload });
      if (!result?.ok) {
        statusText = result?.queued
          ? `SOAA offline · motivo salvo localmente (${result?.error || "ponte indisponível"})`
          : result?.error || "Não foi possível salvar por que parei.";
        render();
        return;
      }
      input.value = "";
      statusText = result.demo ? "Por que parei salvo no modo demo" : "Por que parei salvo no SOAA";
      render();
    } catch (error) {
      statusText = `SOAA offline · ${String(error?.message || error || "Falha ao salvar por que parei.")}`;
      render();
    }
  }

  function selectedOption(select) {
    const option = select.selectedOptions[0];
    return option.value ? { id: option.value, name: option.textContent } : null;
  }

  async function associateStudy() {
    const courseSelect = shadow.querySelector("[data-soaa-course-select]");
    const subjectSelect = shadow.querySelector("[data-soaa-subject-select]");
    if (!subjectSelect.value) {
      statusText = "Escolha uma matéria para associar o material.";
      render();
      return;
    }
    const video = videoMetadata();
    if (!video.videoId && !video.playlistId) {
      statusText = "Sem vídeo ou playlist para associar.";
      render();
      return;
    }
    const scope = video.videoId && video.playlistId ? shadow.querySelector("[data-scope]").value : "both";
    const subject = selectedOption(subjectSelect);
    const course = selectedOption(courseSelect);
    const payload = {
      videoId: scope === "playlist" ? null : video.videoId || null,
      playlistId: scope === "video" ? null : video.playlistId || null,
      subjectId: Number(subjectSelect.value),
      courseId: courseSelect.value ? Number(courseSelect.value) : null,
      stepId: null
    };
    statusText = "Salvando vínculo no SOAA…";
    render();
    try {
      const result = await sendPanelMessage({ type: "soaa:study:associate", payload });
      if (!result?.ok) {
        if (result?.queued) {
          context = { ...context, subject, course };
          statusText = "Vínculo salvo na fila offline do SOAA";
        } else {
          statusText = result?.error || "Não foi possível salvar o vínculo.";
        }
        render();
        return;
      }
      context = { ...context, subject, course };
      statusText = result.demo ? "Vínculo demo atualizado" : "Vínculo salvo no SOAA";
      render();
    } catch (error) {
      statusText = String(error?.message || error || "Falha ao salvar o vínculo.");
      render();
    }
  }

  async function sendFocus(action, mode) {
    if (action === "start" && !context?.subject?.id) {
      statusText = "Escolha uma matéria no SOAA antes de iniciar o foco.";
      render();
      return;
    }
    try {
      const result = await sendPanelMessage({
        type: "soaa:focus:command", action, mode,
        subjectId: context?.subject?.id,
        subjectName: context?.subject?.name,
        goal: videoMetadata().title,
        minutes: mode === "pomodoro" ? 25 : 30
      });
      if (!result?.ok) {
        statusText = result?.error || "O SOAA não confirmou o comando de foco.";
        render();
        return;
      }
      if (result.focus) context = { ...context, focus: result.focus };
      statusText = result.demo ? "Foco demo iniciado · sem gravar dados reais" : "Comando enviado ao SOAA";
      render();
    } catch (error) {
      statusText = String(error?.message || error || "Falha ao enviar comando de foco.");
      render();
    }
  }

  function syncRoute() {
    if (!isWatchPage()) {
      releaseHost();
      return;
    }
    addHost();
    if (opened) void refresh();
  }

  void restoreDock();
  document.addEventListener("yt-navigate-finish", syncRoute);
  function releaseHost() {
    if (!host) return;
    window.removeEventListener("resize", placeDock);
    document.removeEventListener("fullscreenchange", placeDock);
    try { browser.runtime.onMessage?.removeListener(showDock); } catch { /* extensão recarregada */ }
    closePanel();
    host?.remove();
    host = null;
    shadow = null;
    context = null;
  }
  window.addEventListener("pagehide", event => {
    if (!event.persisted) releaseHost();
  });
  syncRoute();
})();
