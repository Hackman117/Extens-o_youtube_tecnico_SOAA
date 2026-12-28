"use strict";

/**
 * Utilidades compartilhadas pelas páginas da extensão (popup, opções,
 * biblioteca e player). Script clássico: expõe window.SOAA.
 */
(function () {
  const SOURCE = "youtube-tecnico-soaa";
  const VERSION = 2;

  const DEFAULT_SETTINGS = {
    endpoint: "http://127.0.0.1:47831/import",
    apiKey: "",
    clientId: "",
    soaaToken: "",
    silo: "Perfil Chrome/Edge"
  };

  function num(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
  }

  async function getSettings() {
    const stored = await browser.storage.local.get("settings");
    return { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  }

  async function saveSettings(patch) {
    const current = await getSettings();
    const next = { ...current, ...patch };
    await browser.storage.local.set({ settings: next });
    return next;
  }

  async function getPlaylists() {
    const stored = await browser.storage.local.get("playlists");
    return Array.isArray(stored.playlists) ? stored.playlists : [];
  }

  function toRecord(entry, fallbackSilo) {
    const videos = (Array.isArray(entry.videos) ? entry.videos : [])
      .filter((video) => video && video.title)
      .map((video, index) => ({
        id: video.id || null,
        title: String(video.title).trim(),
        durationSeconds: num(video.durationSeconds),
        watched: Boolean(video.watched),
        progressPercent: num(video.progressPercent),
        watchedSeconds: num(video.watchedSeconds),
        position: Number.isFinite(video.position) ? video.position : index,
        url: video.url || (video.id ? `https://www.youtube.com/watch?v=${video.id}` : ""),
        seenInHistory: Boolean(video.seenInHistory)
      }));

    const totalMinutes = videos.reduce(
      (sum, video) =>
        sum + (video.durationSeconds ? Math.max(1, Math.round(video.durationSeconds / 60)) : 0),
      0
    );
    const watchedCount = videos.filter((video) => video.watched).length;

    return {
      id: entry.id || `local-${slugify(entry.title)}`,
      title: entry.title || "Playlist do YouTube",
      channel: entry.channel || null,
      url: entry.url || "",
      silo: entry.silo || fallbackSilo || "",
      platform: "youtube",
      source: entry.source || "",
      updatedAt: new Date().toISOString(),
      videos,
      totals: {
        videos: videos.length,
        watched: watchedCount,
        minutes: totalMinutes,
        percent: videos.length ? Math.round((watchedCount / videos.length) * 100) : 0
      }
    };
  }

  /** Aceita {playlist, videos}, {playlists:[...]} ou uma lista direta. */
  function normalize(payload, fallbackSilo) {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload.map((entry) => toRecord(entry, fallbackSilo));
    if (Array.isArray(payload.playlists)) {
      return payload.playlists.map((entry) => toRecord(entry, fallbackSilo));
    }
    if (payload.playlist) {
      return [toRecord({ ...payload.playlist, source: payload.engine || "" }, fallbackSilo)];
    }
    return [];
  }

  async function savePlaylists(records) {
    const current = await getPlaylists();
    const map = new Map(current.map((record) => [record.id, record]));
    for (const record of records) {
      const previous = map.get(record.id);
      if (!previous?.videos || !record.videos || previous.silo !== record.silo) {
        map.set(record.id, record);
        continue;
      }
      // A enésima ocorrência de cada ID conserva o próprio histórico.
      const remaining = new Map();
      for (const old of [...previous.videos, ...(previous.archivedVideos || [])]) {
        if (!old.id) continue;
        if (!remaining.has(old.id)) remaining.set(old.id, []);
        remaining.get(old.id).push(old);
      }
      const videos = record.videos.map(video => {
        const old = remaining.get(video.id)?.shift();
        if (!old) return video;
        return { ...video, watched: video.watched || old.watched,
          watchedSeconds: Math.max(num(video.watchedSeconds), num(old.watchedSeconds)),
          progressPercent: Math.max(num(video.progressPercent), num(old.progressPercent)) };
      });
      const watched = videos.filter(video => video.watched).length;
      map.set(record.id, { ...record, videos, archivedVideos: [...remaining.values()].flat(),
        totals: { ...record.totals, watched } });
    }
    const next = [...map.values()].sort((a, b) => (a.title > b.title ? 1 : -1));
    await browser.storage.local.set({ playlists: next });
    return next;
  }

  async function deletePlaylist(id) {
    const next = (await getPlaylists()).filter((record) => record.id !== id);
    await browser.storage.local.set({ playlists: next });
    return next;
  }

  async function clearAll() {
    const keys = Object.keys(await browser.storage.local.get(null));
    const points = keys.filter(key => key.startsWith("tmc-point:"));
    await browser.storage.local.remove(["playlists", "watch", "history", "lastCapture", "dailyPoints", "dailyHidden", ...points]);
  }

  async function getHistory() {
    const stored = await browser.storage.local.get("history");
    return stored.history || { count: 0, ids: [] };
  }

  async function getWatch() {
    const stored = await browser.storage.local.get("watch");
    return stored.watch || {};
  }

  /** Atualiza o progresso de um vídeo salvo (usado pelo player embutido). */
  async function updateVideo(playlistId, videoId, patch) {
    const playlists = await getPlaylists();
    const playlist = playlists.find((record) => record.id === playlistId);
    if (!playlist) return null;

    const video = playlist.videos.find((item) => item.id === videoId);
    if (!video) return null;

    if (patch.seconds !== undefined) {
      const previous = Number(video.watchedSeconds) || 0;
      video.watchedSeconds = Math.max(previous, Math.round(patch.seconds));
    }
    if (patch.durationSeconds) video.durationSeconds = Math.round(patch.durationSeconds);

    if (video.durationSeconds && video.watchedSeconds) {
      video.progressPercent = Math.min(
        100,
        Math.round((video.watchedSeconds / video.durationSeconds) * 100)
      );
    }
    if (video.progressPercent !== null && video.progressPercent >= 95) video.watched = true;

    const watchedCount = playlist.videos.filter((item) => item.watched).length;
    playlist.totals = {
      ...playlist.totals,
      watched: watchedCount,
      percent: playlist.videos.length
        ? Math.round((watchedCount / playlist.videos.length) * 100)
        : 0
    };
    playlist.updatedAt = new Date().toISOString();

    await browser.storage.local.set({ playlists });
    return playlist;
  }

  async function buildExport(ids) {
    const settings = await getSettings();
    const selected = (await getPlaylists()).filter(
      (record) => !ids || !ids.length || ids.includes(record.id)
    );

    return {
      source: SOURCE,
      version: VERSION,
      exportedAt: new Date().toISOString(),
      silo: settings.silo,
      playlists: selected.map((record) => ({
        id: record.id,
        title: record.title,
        channel: record.channel,
        url: record.url,
        silo: record.silo,
        platform: "youtube",
        videoCount: record.totals.videos,
        watchedCount: record.totals.watched,
        totalMinutes: record.totals.minutes,
        videos: record.videos
      }))
    };
  }

  async function download(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    try {
      await browser.downloads.download({ url, filename, saveAs: true });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return "—";
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;
    if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
    return `${minutes}:${String(rest).padStart(2, "0")}`;
  }

  function formatMinutes(minutes) {
    const total = Math.max(0, Math.round(minutes || 0));
    if (total < 60) return `${total} min`;
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return rest ? `${hours}h ${rest}min` : `${hours}h`;
  }

  function toast(element, message, tone) {
    if (!element) return;
    element.textContent = message;
    element.dataset.tone = tone || "info";
    element.hidden = false;
    clearTimeout(element._soaaTimer);
    element._soaaTimer = setTimeout(() => {
      element.hidden = true;
    }, 6000);
  }

  function fileName(prefix, title) {
    const stamp = new Date().toISOString().slice(0, 10);
    return `${prefix}-${slugify(title) || "playlist"}-${stamp}.json`;
  }

  window.SOAA = {
    SOURCE,
    VERSION,
    DEFAULT_SETTINGS,
    getSettings,
    saveSettings,
    getPlaylists,
    savePlaylists,
    deletePlaylist,
    clearAll,
    getHistory,
    getWatch,
    updateVideo,
    buildExport,
    normalize,
    download,
    formatDuration,
    formatMinutes,
    fileName,
    slugify,
    toast
  };
})();
