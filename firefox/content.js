"use strict";

/**
 * Extensão YouTube Técnico → SOAA
 * Lê a playlist/vídeo aberto na aba do YouTube e devolve um JSON com
 * duração, status de assistido e percentual de progresso de cada vídeo.
 *
 * O app SOAA converte cada vídeo em uma etapa de trilha (unidade: minutos).
 */

const SOURCE = "youtube-tecnico-soaa";
const VERSION = 1;

/* ── Utilidades ─────────────────────────────────────────────────────────── */

function textOf(element) {
  return element ? (element.textContent || "").replace(/\s+/g, " ").trim() : "";
}

/** "1:02:03" | "12:34" → segundos. Retorna null para lives/estreias. */
function parseDuration(raw) {
  const value = (raw || "").trim();
  if (!value) return null;
  if (/ao vivo|premiere|estreia|live/i.test(value)) return null;
  const match = value.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  return Number(hours || 0) * 3600 + Number(minutes) * 60 + Number(seconds);
}

function videoIdFromHref(href) {
  if (!href) return null;
  try {
    const url = new URL(href, location.href);
    if (url.hostname.endsWith("youtu.be")) return url.pathname.slice(1) || null;
    return url.searchParams.get("v");
  } catch {
    return null;
  }
}

function playlistIdFromLocation() {
  return new URLSearchParams(location.search).get("list");
}

/**
 * Percentual assistido de um item de playlist.
 * O YouTube marca com uma barra vermelha de "retomar" e, em alguns layouts,
 * com o selo "Assistido". Se não houver marcação, retorna null.
 */
function watchedPercent(container) {
  const progress = container.querySelector(
    "ytd-thumbnail-overlay-resume-playback-renderer #progress, " +
      "#progress.ytd-thumbnail-overlay-resume-playback-renderer"
  );
  if (progress) {
    const width = (progress.style && progress.style.width) || "";
    const parsed = Number.parseFloat(width.replace("%", ""));
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(100, Math.round(parsed));
  }

  const watchedBadge = container.querySelector(
    '[aria-label*="Assistido" i], [aria-label*="Watched" i], [overlay-style="WATCHED"]'
  );
  if (watchedBadge) return 100;

  return null;
}

/* ── Coleta de itens ────────────────────────────────────────────────────── */

const RENDERER_SELECTORS = {
  playlist: "ytd-playlist-video-renderer",
  panel: "ytd-playlist-panel-video-renderer"
};

function collectVideos(kind) {
  const selector = RENDERER_SELECTORS[kind];

  const seen = new Set();
  const videos = [];

  for (const node of document.querySelectorAll(selector)) {
    const link = node.querySelector('a#video-title, a#wc-endpoint, a[href*="watch?v="]');
    if (!link) continue;

    const id = videoIdFromHref(link.href || link.getAttribute("href"));
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const title =
      textOf(node.querySelector("#video-title, #video-title-link, span#video-title")) ||
      (link.getAttribute("title") || "").trim() ||
      textOf(link);

    if (!title) continue;

    const durationEl = node.querySelector(
      "#time-status span, " +
        "#time-status, " +
        "ytd-thumbnail-overlay-time-status-renderer span, " +
        "ytd-thumbnail-overlay-time-status-renderer, " +
        "#length-text"
    );
    const durationSeconds = parseDuration(textOf(durationEl));
    const percent = watchedPercent(node);

    videos.push({
      id,
      title,
      durationSeconds,
      watched: percent !== null && percent >= 95,
      progressPercent: percent,
      position: videos.length,
      url: `https://www.youtube.com/watch?v=${id}`
    });
  }

  return videos;
}

function collectPlaylistMeta(videos) {
  const header =
    document.querySelector("ytd-playlist-header-renderer") ||
    document.querySelector("ytd-playlist-panel-renderer") ||
    document;

  const title =
    textOf(header.querySelector("h1, #title, ytd-playlist-header-renderer #title")) ||
    document.title.replace(/\s*-\s*YouTube\s*$/, "").trim();

  const channel =
    textOf(
      header.querySelector(
        "#channel-name a, #owner #channel-name a, ytd-playlist-header-renderer #channel-name a, a.yt-simple-endpoint[href*='/@']"
      )
    ) || null;

  const id = playlistIdFromLocation();
  return {
    id,
    title,
    channel,
    url: id ? `https://www.youtube.com/playlist?list=${id}` : location.href.split("&")[0],
    videoCount: videos.length
  };
}

function collectWatchMeta() {
  const video = document.querySelector("video.html5-main-video");
  const durationSeconds =
    video && Number.isFinite(video.duration) && video.duration > 0
      ? Math.round(video.duration)
      : null;
  const currentSeconds =
    video && Number.isFinite(video.currentTime) ? Math.round(video.currentTime) : null;
  const percent =
    durationSeconds && currentSeconds !== null
      ? Math.min(100, Math.round((currentSeconds / durationSeconds) * 100))
      : null;

  return {
    durationSeconds,
    currentSeconds,
    progressPercent: percent,
    watched: percent !== null && percent >= 95
  };
}

/* ── Rolagem automática da playlist ─────────────────────────────────────── */

async function loadWholePlaylist(maxMs = 15000) {
  const started = Date.now();
  let stableRounds = 0;
  let lastCount = -1;

  while (Date.now() - started < maxMs) {
    window.scrollBy(0, Math.round(window.innerHeight * 0.9));
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 420));

    const count = document.querySelectorAll(RENDERER_SELECTORS.playlist).length;
    const atBottom =
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8;

    if (count === lastCount && atBottom) {
      stableRounds += 1;
      if (stableRounds >= 2) break;
    } else {
      stableRounds = 0;
    }
    lastCount = count;
  }

  window.scrollTo(0, 0);
}

/* ── Montagem do payload ────────────────────────────────────────────────── */

async function scan(options) {
  const onPlaylist = location.pathname === "/playlist";
  const listId = playlistIdFromLocation();
  const panelItems = collectVideos("panel");
  const playlistItems = collectVideos("playlist");

  if (onPlaylist && options && options.loadAll) {
    await loadWholePlaylist();
  }

  let kind = "other";
  let videos = [];
  let playlist = null;

  if (onPlaylist) {
    kind = "playlist";
    videos = options && options.loadAll ? collectVideos("playlist") : playlistItems;
    playlist = collectPlaylistMeta(videos);
  } else if (location.pathname === "/watch" && listId) {
    kind = "watch-playlist";
    videos = panelItems;
    playlist = collectPlaylistMeta(videos);
  } else if (location.pathname === "/watch") {
    kind = "watch";
    const meta = collectWatchMeta();
    const id = new URLSearchParams(location.search).get("v");
    const title =
      textOf(document.querySelector("h1.ytd-watch-metadata #title, ytd-watch-metadata #title")) ||
      document.title.replace(/\s*-\s*YouTube\s*$/, "").trim();
    const channel =
      textOf(
        document.querySelector(
          "ytd-watch-metadata #owner #channel-name a, #owner #channel-name a, #channel-name a"
        )
      ) || null;

    playlist = { id: null, title, channel, url: location.href, videoCount: 1 };
    videos = id
      ? [
          {
            id,
            title,
            durationSeconds: meta.durationSeconds,
            watched: meta.watched,
            progressPercent: meta.progressPercent,
            position: 0,
            url: `https://www.youtube.com/watch?v=${id}`
          }
        ]
      : [];
  }

  if (!playlist || !playlist.title) {
    throw new Error("Não encontrei uma playlist ou vídeo nesta página do YouTube.");
  }

  return {
    source: SOURCE,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    page: { kind, url: location.href },
    playlist,
    videos
  };
}

/* ── Histórico de vídeos assistidos ─────────────────────────────────────── */

const HISTORY_SELECTORS =
  "ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-rich-item-renderer";

function collectHistoryVideos() {
  const seen = new Set();
  const videos = [];

  for (const node of document.querySelectorAll(HISTORY_SELECTORS)) {
    const link = node.querySelector('a#video-title, a#video-title-link, a[href*="watch?v="]');
    if (!link) continue;

    const id = videoIdFromHref(link.href || link.getAttribute("href"));
    if (!id || seen.has(id)) continue;

    const title =
      textOf(node.querySelector("#video-title, #video-title-link, h3")) ||
      (link.getAttribute("title") || "").trim();
    if (!title) continue;

    seen.add(id);
    videos.push({ id, title, url: `https://www.youtube.com/watch?v=${id}` });
  }

  return videos;
}

async function scanHistory(options) {
  const maxMs = (options && options.maxScrollMs) || 20000;
  const started = Date.now();
  let stableRounds = 0;
  let lastCount = -1;

  while (Date.now() - started < maxMs) {
    window.scrollBy(0, Math.round(window.innerHeight * 0.9));
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 450));

    const count = document.querySelectorAll(HISTORY_SELECTORS).length;
    const atBottom =
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8;

    if (count === lastCount && atBottom) {
      stableRounds += 1;
      if (stableRounds >= 2) break;
    } else {
      stableRounds = 0;
    }
    lastCount = count;
  }

  return { videos: collectHistoryVideos() };
}

/* ── Cronômetro de minutos assistidos ───────────────────────────────────── */

/**
 * Enquanto o vídeo toca, envia a posição máxima atingida para o background.
 * O background guarda o maior valor já visto e propaga para as playlists
 * salvas — assim os minutos não somam em dobro ao recarregar a página.
 */
const tracker = {
  id: null,
  title: null,
  position: 0,
  duration: null,
  lastSent: 0
};

function watchVideoId() {
  if (location.pathname !== "/watch") return null;
  return new URLSearchParams(location.search).get("v");
}

function watchTitle() {
  return (
    textOf(document.querySelector("h1.ytd-watch-metadata #title, ytd-watch-metadata #title")) ||
    document.title.replace(/\s*-\s*YouTube\s*$/, "").trim() ||
    null
  );
}

async function flushWatch(force) {
  if (!tracker.id || tracker.position < 5) return;
  if (!force && tracker.position - tracker.lastSent < 15) return;

  const video = {
    id: tracker.id,
    title: tracker.title,
    position: Math.round(tracker.position),
    durationSeconds: tracker.duration
  };
  tracker.lastSent = tracker.position;

  try {
    await browser.runtime.sendMessage({ type: "soaa:watch-tick", video });
  } catch {
    // background indisponível (extensão recarregada); tenta na próxima volta
  }
}

function resetTracker() {
  tracker.id = null;
  tracker.title = null;
  tracker.position = 0;
  tracker.duration = null;
  tracker.lastSent = 0;
}

function watchTick() {
  const id = watchVideoId();
  if (!id) {
    if (tracker.id) void flushWatch(true);
    resetTracker();
    return;
  }

  const element = document.querySelector("video.html5-main-video");
  if (!element) return;

  if (tracker.id !== id) {
    if (tracker.id) void flushWatch(true);
    resetTracker();
    tracker.id = id;
    tracker.title = watchTitle();
  }

  if (Number.isFinite(element.duration) && element.duration > 0) {
    tracker.duration = Math.round(element.duration);
  }
  if (Number.isFinite(element.currentTime)) {
    tracker.position = Math.max(tracker.position, element.currentTime);
  }

  const playing = !element.paused && !element.ended && element.readyState > 2;
  if (playing) void flushWatch(false);
  if (element.ended) void flushWatch(true);
}

window.setInterval(watchTick, 5000);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) void flushWatch(true);
});

window.addEventListener("pagehide", () => {
  void flushWatch(true);
});

/* ── Ponte com popup, biblioteca e background ───────────────────────────── */

browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return undefined;

  if (message.type === "soaa:scan") {
    scan(message.options || {})
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((error) => sendResponse({ ok: false, error: String((error && error.message) || error) }));

    // Mantém o canal aberto para a resposta assíncrona.
    return true;
  }

  if (message.type === "soaa:scan-history") {
    scanHistory(message.options || {})
      .then((result) => sendResponse({ ok: true, videos: result.videos }))
      .catch((error) => sendResponse({ ok: false, error: String((error && error.message) || error) }));

    return true;
  }

  return undefined;
});
