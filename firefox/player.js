"use strict";

/* global SOAA */

const els = {
  title: document.getElementById("playlist-title"),
  meta: document.getElementById("playlist-meta"),
  select: document.getElementById("playlist-select"),
  frame: document.getElementById("frame"),
  videoTitle: document.getElementById("video-title"),
  videoChannel: document.getElementById("video-channel"),
  prev: document.getElementById("prev"),
  play: document.getElementById("play"),
  next: document.getElementById("next"),
  mark: document.getElementById("mark"),
  open: document.getElementById("open"),
  time: document.getElementById("time"),
  bar: document.getElementById("bar"),
  status: document.getElementById("status"),
  queue: document.getElementById("queue"),
  queueMeta: document.getElementById("queue-meta")
};

const state = {
  playlist: null,
  index: 0,
  currentTime: null,
  duration: null,
  playerState: null,
  lastTime: null,
  accum: 0,
  played: false
};

function setStatus(message, tone) {
  SOAA.toast(els.status, message, tone);
}

function currentVideo() {
  return state.playlist ? state.playlist.videos[state.index] || null : null;
}

/* ── Ponte com o player do YouTube (postMessage, sem código remoto) ─────── */

const YOUTUBE_EMBED_ORIGIN = "https://www.youtube-nocookie.com";

function send(message) {
  if (!els.frame || !els.frame.contentWindow) return;
  els.frame.contentWindow.postMessage(JSON.stringify(message), YOUTUBE_EMBED_ORIGIN);
}

function handshake() {
  send({ event: "listening", id: 1, channel: "widget" });
  setTimeout(() => send({ event: "command", func: "playVideo", args: [] }), 600);
}

function isYouTubeOrigin(origin) {
  try {
    const host = new URL(origin).hostname;
    return host === "www.youtube.com" || host.endsWith(".youtube.com") || host.endsWith(".youtube-nocookie.com");
  } catch {
    return false;
  }
}

window.addEventListener("message", (event) => {
  if (!isYouTubeOrigin(event.origin)) return;

  let data = event.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return;
    }
  }
  if (!data || typeof data !== "object") return;

  if (data.event === "infoDelivery" && data.info) {
    applyInfo(data.info);
  } else if (data.event === "onStateChange") {
    applyInfo({ playerState: data.info });
  }
});

function applyInfo(info) {
  if (typeof info.currentTime === "number") state.currentTime = info.currentTime;
  if (typeof info.duration === "number" && info.duration > 0) state.duration = info.duration;
  if (typeof info.playerState === "number") {
    if (info.playerState === 1) state.played = true;
    if (info.playerState === 0 && state.played) {
      state.played = false;
      void finishCurrent();
    }
    state.playerState = info.playerState;
  }
  renderProgress();
}

/* ── Render ─────────────────────────────────────────────────────────────── */

function renderProgress() {
  const pct =
    state.duration && state.currentTime
      ? Math.min(100, Math.round((state.currentTime / state.duration) * 100))
      : 0;
  els.bar.style.width = `${pct}%`;
  els.time.textContent = `${SOAA.formatDuration(state.currentTime)} / ${SOAA.formatDuration(
    state.duration
  )}`;
}

function renderHeader() {
  const playlist = state.playlist;

  els.title.textContent = playlist.title;
  els.meta.textContent = [
    playlist.channel || "canal",
    playlist.silo ? `silo: ${playlist.silo}` : null,
    `${playlist.totals.watched}/${playlist.totals.videos} assistidos`,
    SOAA.formatMinutes(playlist.totals.minutes)
  ]
    .filter(Boolean)
    .join(" · ");

  els.queueMeta.textContent = `${playlist.totals.percent}% concluído · ${playlist.totals.videos} vídeos`;

  const video = currentVideo();
  els.videoTitle.textContent = video ? video.title : "Selecione um vídeo na fila.";
  els.videoChannel.textContent = video ? `${playlist.channel || ""} · vídeo ${state.index + 1} de ${playlist.videos.length}` : "";
  els.open.href = video && video.url ? video.url : "https://www.youtube.com";
}

function renderQueue() {
  const playlist = state.playlist;
  els.queue.textContent = "";

  playlist.videos.forEach((video, index) => {
    const item = document.createElement("li");
    if (index === state.index) item.className = "active";
    if (video.watched) item.classList.add("done");

    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = video.watched ? "✓" : String(index + 1).padStart(2, "0");

    const title = document.createElement("span");
    title.className = "title";
    title.textContent = video.title;
    title.title = video.title;
    title.style.overflow = "hidden";
    title.style.textOverflow = "ellipsis";
    title.style.whiteSpace = "nowrap";

    const duration = document.createElement("span");
    duration.className = "dur";
    duration.textContent = SOAA.formatDuration(video.durationSeconds);

    item.append(mark, title, duration);
    item.addEventListener("click", () => loadVideo(index));
    els.queue.append(item);
  });
}

/* ── Progresso automático ───────────────────────────────────────────────── */

async function flush(forceSeconds) {
  const video = currentVideo();
  if (!video) return;

  const seconds =
    typeof forceSeconds === "number"
      ? forceSeconds
      : Math.round((video.watchedSeconds || 0) + state.accum);
  if (!seconds || seconds <= (video.watchedSeconds || 0)) return;

  state.accum = 0;
  const updated = await SOAA.updateVideo(state.playlist.id, video.id, {
    seconds,
    durationSeconds: state.duration || video.durationSeconds
  });
  if (updated) {
    state.playlist = updated;
    renderHeader();
    renderQueue();
  }
}

async function markWatched() {
  const video = currentVideo();
  if (!video) return;
  const duration = state.duration || video.durationSeconds || 0;
  if (!duration) {
    setStatus("Duração desconhecida para este vídeo.", "error");
    return;
  }
  await flush(duration);
  setStatus("Vídeo marcado como assistido e salvo na biblioteca.", "ok");
}

async function finishCurrent() {
  const video = currentVideo();
  if (video) {
    const duration = state.duration || video.durationSeconds || 0;
    if (duration) state.accum = Math.max(state.accum, duration - (video.watchedSeconds || 0));
    await flush();
  }
  next();
}

function loadVideo(index) {
  const video = state.playlist.videos[index];
  if (!video) return;

  // Salva o que já foi assistido no vídeo anterior antes de trocar.
  void flush();

  state.index = index;
  state.currentTime = null;
  state.duration = video.durationSeconds || null;
  state.lastTime = null;
  state.accum = 0;
  state.playerState = 1;
  state.played = false;

  const params = new URLSearchParams({
    enablejsapi: "1",
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    autoplay: "1"
  });
  els.frame.src = `https://www.youtube-nocookie.com/embed/${video.id}?${params.toString()}`;

  renderHeader();
  renderQueue();
  renderProgress();
}

function next() {
  if (!state.playlist) return;
  const target = state.index + 1;
  if (target >= state.playlist.videos.length) {
    setStatus("Fim da playlist.", "ok");
    return;
  }
  loadVideo(target);
}

function previous() {
  if (state.index === 0) return;
  loadVideo(state.index - 1);
}

/* ── Carregamento ───────────────────────────────────────────────────────── */

function fillSelector(playlists) {
  els.select.textContent = "";
  for (const playlist of playlists) {
    const option = document.createElement("option");
    option.value = playlist.id;
    option.textContent = playlist.title;
    els.select.append(option);
  }
}

async function init() {
  const playlists = await SOAA.getPlaylists();
  if (!playlists.length) {
    els.title.textContent = "Nenhuma playlist salva";
    els.meta.textContent = "Importe uma playlist na biblioteca para usar o player.";
    els.play.disabled = true;
    return;
  }

  fillSelector(playlists);
  const requested = new URLSearchParams(location.search).get("id");
  state.playlist = playlists.find((playlist) => playlist.id === requested) || playlists[0];
  els.select.value = state.playlist.id;

  els.select.addEventListener("change", () => {
    window.location.search = `?id=${encodeURIComponent(els.select.value)}`;
  });

  els.frame.addEventListener("load", handshake);
  els.prev.addEventListener("click", previous);
  els.next.addEventListener("click", next);
  els.play.addEventListener("click", () => send({ event: "command", func: "playVideo", args: [] }));
  els.mark.addEventListener("click", () => void markWatched());

  renderHeader();
  renderQueue();
  const firstPending = state.playlist.videos.findIndex((video) => !video.watched);
  loadVideo(firstPending === -1 ? 0 : firstPending);

  setInterval(() => {
    const video = currentVideo();
    if (!video) return;

    if (state.playerState === 1) {
      if (state.lastTime !== null && state.currentTime !== null && state.lastTime !== undefined) {
        const delta = state.currentTime - state.lastTime;
        if (delta > 0 && delta < 5) state.accum += delta;
      }
      state.lastTime = state.currentTime;

      const duration = state.duration || video.durationSeconds || 0;
      if (duration && state.currentTime / duration >= 0.95 && !video.watched) {
        void markWatched();
      }
      if (state.accum >= 10) void flush();
    } else {
      state.lastTime = state.currentTime;
      if (state.accum >= 1) void flush();
    }

    renderProgress();
  }, 1000);

  window.addEventListener("beforeunload", () => {
    void flush();
  });
}

void init();
