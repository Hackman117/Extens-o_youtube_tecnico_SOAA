"use strict";

/** Endpoint local opcional (o receptor não faz parte desta extensão). */
const DEFAULT_ENDPOINT = "http://127.0.0.1:47831/import";

const DEFAULT_SETTINGS = {
  endpoint: DEFAULT_ENDPOINT,
  apiKey: "",
  clientId: "",
  soaaToken: "",
  silo: "conta Técnica"
};

const SOURCE = "youtube-tecnico-soaa";
const EXPORT_VERSION = 2;
const STUDY_API = "http://127.0.0.1:3333/api/extension";
const COMM_LOG_KEY = "soaaCommLog";
const COMM_STATUS_KEY = "soaaCommStatus";
const COMM_LOG_LIMIT = 20;

function commEndpoint(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return String(url).slice(0, 120);
  }
}
function commPath(url) {
  try {
    return new URL(url).pathname.replace("/api/extension/", "");
  } catch {
    return "SOAA";
  }
}
function cleanCommMessage(value) {
  return String(value).replace(/\s+/g, " ").trim().slice(0, 240);
}
async function recordCommError(operation, url, error, status = null) {
  const endpoint = commEndpoint(url);
  const message = cleanCommMessage(error?.message || error);
  const entry = { at: Date.now(), operation, endpoint, status, message, count: 1 };
  try {
    const { [COMM_LOG_KEY]: existing = [] } = await browser.storage.local.get(COMM_LOG_KEY);
    const list = Array.isArray(existing) ? existing : [];
    const key = `${operation}|${endpoint}|${status}|${message}`;
    const match = list.findIndex((item) => `${item.operation}|${item.endpoint}|${item.status}|${item.message}` === key);
    if (match >= 0) {
      entry.count = (Number(list[match].count) || 1) + 1;
      list.splice(match, 1);
    }
    await browser.storage.local.set({ [COMM_LOG_KEY]: [entry, ...list].slice(0, COMM_LOG_LIMIT) });
  } catch { /* diagnóstico não pode interromper a comunicação */ }
}
async function recordCommSuccess() {
  try {
    await browser.storage.local.set({ [COMM_STATUS_KEY]: { lastOkAt: Date.now() } });
  } catch { /* diagnóstico não pode interromper a comunicação */ }
}

// Alguns navegadores omitem Origin em GET de uma extensão. A ponte aceita
// POST sem corpo com este cabeçalho exclusivamente como consulta autenticada.
const soaaReads = new Set(["status", "focus-state", "recent-context", "subjects", "courses",
  "association", "material-subject", "doc-progress", "doc-bookmark", "resume-point",
  "video-progress", "pdf/recent", "pdf/material"].map(path => STUDY_API + "/" + path));

async function requestDesktop(url, options) {
  const response = await fetch(url, { ...options, redirect: "error" });
  if (response.status !== 403 || options.method !== "GET" || options.body ||
      !soaaReads.has(url.split("?")[0])) return response;
  return fetch(url, {
    method: "POST", redirect: "error",
    headers: { ...options.headers, "X-SOAA-Read": "1" }
  });
}

async function studyRequest(url, options = {}) {
  let target;
  try {
    target = new URL(url);
    if (target.origin !== "http://127.0.0.1:3333" || !target.pathname.startsWith("/api/extension/")) throw new Error("Destino local SOAA não permitido.");
    const { settings = {} } = await browser.storage.local.get("settings");
    if (!settings.soaaToken) throw new Error("Conecte a extensão ao SOAA nas opções.");
    const response = await requestDesktop(target.href, {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.soaaToken}` },
      body: options.body || undefined
    });
    const raw = await response.text();
    let data = raw;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* mantém resposta textual para diagnóstico */ }
    if (!response.ok) {
      const detail = String(data?.error || "").replace(/\s+/g, " ").trim().slice(0, 160);
      await recordCommError(`Consulta ${commPath(target.href)}`, target.href, detail ? `SOAA HTTP ${response.status}: ${detail}` : `SOAA HTTP ${response.status}`, response.status);
      return { ok: false, status: response.status, data };
    }
    await recordCommSuccess();
    return { ok: true, status: response.status, data };
  } catch (error) {
    await recordCommError(target ? `Consulta ${commPath(target.href)}` : "Consulta SOAA", target ? target.href : url, error);
    throw error;
  }
}
async function saveLocalAssociation(payload) {
  if (!payload) return;
  const association = { subjectId: payload.subjectId ?? null, courseId: payload.courseId ?? null, stepId: payload.stepId ?? null };
  const { assoc_by_video: videos = {}, assoc_by_playlist: playlists = {} } = await browser.storage.local.get(["assoc_by_video", "assoc_by_playlist"]);
  const updates = { extensionStudyContext: { ...association, roadmapId: association.courseId, roadmapNodeId: association.stepId } };
  if (payload.videoId) updates.assoc_by_video = { ...videos, [payload.videoId]: association };
  if (payload.playlistId) updates.assoc_by_playlist = { ...playlists, [payload.playlistId]: association };
  await browser.storage.local.set(updates);
}
async function saveLocalStopReason(payload) {
  const reason = String(payload?.stopReason || "").trim();
  if (!reason) return;
  const { stopReasonHistory = [] } = await browser.storage.local.get("stopReasonHistory");
  const history = Array.isArray(stopReasonHistory) ? stopReasonHistory : [];
  await browser.storage.local.set({ stopReasonHistory: [{ ...payload, stopReason: reason, createdAt: Date.now() }, ...history].slice(0, 100) });
}
// O SOAA identifica o progresso por URL. A consulta e o envio usam a mesma chave.
function lessonUrl(url, video) {
  if (!video.videoId || !video.playlistId) return url;
  const base = "https://www.youtube.com/watch?v=" + encodeURIComponent(video.videoId);
  const index = Number(video.index);
  return base + "&list=" + encodeURIComponent(video.playlistId) +
    (Number.isInteger(index) && index > 0 ? "&index=" + index : "");
}

let dailyWrite = Promise.resolve();
async function rememberLesson(payload, at) {
  const { videoId, playlistId, subjectId, roadmapId, timestampCurrentSeconds: seconds } = payload;
  if (!subjectId || !videoId || !Number.isFinite(seconds) || seconds <= 0) return;
  const { dailyPoints = [] } = await browser.storage.local.get("dailyPoints");
  const index = Number(payload.index) || null;
  let occurrence;
  if (playlistId && index) {
    const { playlists = [] } = await browser.storage.local.get("playlists");
    const videos = playlists.find(list => list.id === playlistId)?.videos;
    if (videos?.[index - 1]?.id === videoId) {
      occurrence = videos.slice(0, index).filter(v => v.id === videoId).length;
    }
  }
  const same = p => p.videoId === videoId && p.playlistId === playlistId && (occurrence && p.occurrence ? p.occurrence === occurrence : p.index === index) &&
    p.subjectId === subjectId && p.roadmapId === roadmapId && p.containerName === payload.containerName &&
    new Date(p.at).toDateString() === new Date(at).toDateString();
  if (dailyPoints.some(p => same(p) && p.at > at)) return;
  const point = { videoId, playlistId, subjectId, roadmapId, seconds, index, occurrence, at,
    title: payload.title, playlistTitle: payload.playlistTitle, total: payload.total,
    durationSeconds: payload.durationSeconds, containerName: payload.containerName };
  await browser.storage.local.set({ dailyPoints: [point, ...dailyPoints.filter(p => !same(p))].slice(0, 2000) });
}

async function studySend(type, payload, sender) {
  const { extensionDemoEnabled = false } = await browser.storage.local.get("extensionDemoEnabled");
  const receivedAt = Date.now();
  if (extensionDemoEnabled) return { ok: true, demo: true };
  if (type === "soaa:study:associate") await saveLocalAssociation(payload);
  await saveLocalStopReason(payload);
  const queueKey = "studyRetryQueue";
  const { [queueKey]: queued = [] } = await browser.storage.local.get(queueKey);
  const endpoint = type === "soaa:study:associate" ? `${STUDY_API}/associate`
    : type === "soaa:study:progress" ? `${STUDY_API}/video-progress`
    : type === "soaa:study:bookmark" ? `${STUDY_API}/doc-bookmark`
      : type === "soaa:study:doc-progress" ? `${STUDY_API}/doc-progress`
        : type === "soaa:study:pdf-register" ? `${STUDY_API}/pdf/register`
          : type === "soaa:study:pdf-progress" ? `${STUDY_API}/pdf/progress`
            : type === "soaa:study:pdf-note" ? `${STUDY_API}/pdf/annotation` : `${STUDY_API}/quick-note`;
  let hasExplicitAssociation = type === "soaa:study:associate";
  if (type === "soaa:study:progress") {
    try {
      const identity = sender?.tab?.cookieStoreId && browser.contextualIdentities
        ? await browser.contextualIdentities.get(sender.tab.cookieStoreId) : null;
      payload = { ...payload, containerName: identity?.name || "Padrão" };
    } catch { payload = { ...payload, containerName: "Padrão" }; }
    const { assoc_by_video = {}, assoc_by_playlist = {} } = await browser.storage.local.get(["assoc_by_video", "assoc_by_playlist"]);
    const linked = (payload.videoId && assoc_by_video[payload.videoId]) || (payload.playlistId && assoc_by_playlist[payload.playlistId]) || null;
    if (linked) {
      hasExplicitAssociation = true;
      payload = { ...payload, subjectId: linked.subjectId ?? null,
        roadmapId: linked.courseId ?? linked.roadmapId ?? null,
        roadmapNodeId: linked.stepId ?? linked.roadmapNodeId ?? null };
    } else {
      payload = { ...payload, subjectId: payload.subjectId ?? null,
        roadmapId: payload.roadmapId ?? null,
        roadmapNodeId: payload.roadmapNodeId ?? null };
    }
  }
  if (!hasExplicitAssociation) {
    const { extensionStudyContext = {} } = await browser.storage.local.get("extensionStudyContext");
    payload = { ...payload, subjectId: payload.subjectId ?? extensionStudyContext.subjectId ?? null,
      roadmapId: payload.roadmapId ?? extensionStudyContext.roadmapId ?? null,
      roadmapNodeId: payload.roadmapNodeId ?? extensionStudyContext.roadmapNodeId ?? null };
  }
  // Uma posição antiga reenviada após o próximo sucesso faria a leitura retroceder.
  const reading = type === "soaa:study:pdf-register" || type === "soaa:study:doc-progress";
  const source = payload?.sourceUrl || payload?.url;
  const progress = type === "soaa:study:progress";
  if (progress) {
    payload = { ...payload, urlVideo: lessonUrl(payload.urlVideo, payload) };
    dailyWrite = dailyWrite.then(() => rememberLesson(payload, receivedAt)).catch(error => console.warn("Agenda SOAA", error));
    await dailyWrite;
  }
  const current = progress ? queued.filter(item => item.endpoint !== endpoint ||
    ["videoId", "playlistId", "index", "subjectId", "roadmapId", "containerName"].some(key =>
      (item.payload?.[key] ?? null) !== (payload[key] ?? null))) : reading && source ? queued.filter(item =>
    item.endpoint !== endpoint || (item.payload?.sourceUrl || item.payload?.url) !== source ||
    ["subjectId", "courseId", "roadmapId", "roadmapNodeId"].some(key =>
      (item.payload?.[key] ?? null) !== (payload[key] ?? null))
  ) : queued;
  let httpStatus = null;
  try {
    const { settings = {} } = await browser.storage.local.get("settings");
    if (!settings.soaaToken) throw new Error("Conecte a extensão ao SOAA nas opções usando o código temporário.");
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.soaaToken}` }, body: JSON.stringify(payload)
    });
    if (!response.ok) {
      httpStatus = response.status;
      throw new Error(`SOAA HTTP ${response.status}`);
    }
    const responseData = await response.json().catch(() => ({}));
    await recordCommSuccess();
    if (queued.length) await flushStudyQueue(current);
    return { ok: true, ...responseData };
  } catch (error) {
    await recordCommError(`Envio ${commPath(endpoint)}`, endpoint, error, httpStatus);
    const queue = [...current, { endpoint, payload, createdAt: Date.now() }].slice(-500);
    await browser.storage.local.set({ [queueKey]: queue });
    browser.alarms.create("soaa-study-retry", { when: Date.now() + 1_000 });
    return { ok: false, queued: true, error: String(error.message || error) };
  }
}

async function flushStudyQueue(queue) {
  const { settings = {} } = await browser.storage.local.get("settings");
  if (!settings.soaaToken) return;
  const now = Date.now();
  const remaining = [];
  let sentAny = false;
  for (const item of queue) {
    if ((item.nextAttempt || 0) > now) { remaining.push(item); continue; }
    let httpStatus = null;
    try {
      const response = await fetch(item.endpoint, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.soaaToken}` }, body: JSON.stringify(item.payload)
      });
      if (!response.ok) {
        httpStatus = response.status;
        throw new Error(`SOAA HTTP ${response.status}`);
      }
      sentAny = true;
    } catch (error) {
      await recordCommError(`Reenvio ${commPath(item.endpoint)}`, item.endpoint, error, httpStatus);
      const attempts = (item.attempts || 0) + 1;
      const backoffMs = [1_000, 5_000, 30_000, 120_000][Math.min(attempts - 1, 3)];
      remaining.push({ ...item, attempts, nextAttempt: Date.now() + backoffMs });
    }
  }
  await browser.storage.local.set({ studyRetryQueue: remaining });
  if (sentAny) await recordCommSuccess();
  if (remaining.length) {
    const nextAttempt = Math.min(...remaining.map((item) => item.nextAttempt));
    browser.alarms.create("soaa-study-retry", { when: Math.max(Date.now() + 1_000, nextAttempt) });
  }
}

async function heartbeatSoaa() {
  const { settings = {}, extensionDemoEnabled = false } = await browser.storage.local.get(["settings", "extensionDemoEnabled"]);
  if (extensionDemoEnabled || !settings.soaaToken) return { ok: false, reason: extensionDemoEnabled ? "demo" : "unpaired" };
  const result = await studyRequest(`${STUDY_API}/status`);
  if (!result.ok) return result;
  const { studyRetryQueue = [] } = await browser.storage.local.get("studyRetryQueue");
  if (Array.isArray(studyRetryQueue) && studyRetryQueue.length) await flushStudyQueue(studyRetryQueue);
  return result;
}

let connecting;
function reconnectDesktop() {
  if (!connecting) {
    connecting = heartbeatSoaa().then(result => {
      if (result.ok) return { ok: true };
      if (result.status === 404) return { ok: false, reason: "update" };
      return { ok: false, reason: result.reason || (result.status === 401 ? "invalid" : "offline") };
    }).catch(() => ({ ok: false, reason: "offline" })).finally(() => { connecting = null; });
  }
  return connecting;
}

async function initializeSoaaConnection() {
  browser.alarms.create("soaa-connection-heartbeat", { delayInMinutes: 1, periodInMinutes: 1 });
  await reconnectDesktop();
}

browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "soaa-connection-heartbeat") {
    await reconnectDesktop();
    return;
  }
  if (alarm.name === "soaa-demo-focus") {
    const { extensionDemoEnabled = false, extensionDemoState = {} } = await browser.storage.local.get(["extensionDemoEnabled", "extensionDemoState"]);
    if (!extensionDemoEnabled || !extensionDemoState.focusDeadline || extensionDemoState.focusDeadline > Date.now()) return;
    const next = {
      ...extensionDemoState,
      focusDeadline: null,
      focusCount: (extensionDemoState.focusCount || 0) + 1,
      focusDoneMessage: `Bloco concluído: ${extensionDemoState.focusSubject || extensionDemoState.subject}. Registre o que aprendeu no Brain Dump.`
    };
    await browser.storage.local.set({ extensionDemoState: next });
    if (browser.notifications?.create) await browser.notifications.create("soaa-demo-focus", {
      type: "basic", iconUrl: browser.runtime.getURL("icons/icon-48.png"),
      title: "SOAA · modo demonstração",
      message: `${next.focusDoneMessage} Nenhuma sessão foi gravada nos dados reais.`
    });
    return;
  }
  if (alarm.name !== "soaa-study-retry") return;
  const { studyRetryQueue = [], extensionDemoEnabled } = await browser.storage.local.get(["studyRetryQueue", "extensionDemoEnabled"]);
  if (!extensionDemoEnabled && studyRetryQueue.length) await flushStudyQueue(studyRetryQueue);
});

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ── Configurações e estado ─────────────────────────────────────────────── */

async function getSettings() {
  const { settings } = await browser.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function getWatchMap() {
  const { watch } = await browser.storage.local.get("watch");
  return watch && typeof watch === "object" ? watch : {};
}

/* ── YouTube Data API v3 ────────────────────────────────────────────────── */

function parseIsoDuration(value) {
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value || "");
  if (!match) return null;
  const [, days, hours, minutes, seconds] = match;
  return (
    Number(days || 0) * 86400 +
    Number(hours || 0) * 3600 +
    Number(minutes || 0) * 60 +
    Number(seconds || 0)
  );
}

function extractPlaylistId(rawUrl) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl, "https://www.youtube.com/");
    const fromQuery = url.searchParams.get("list");
    if (fromQuery) return fromQuery;
    if (url.pathname === "/playlist") return url.searchParams.get("list");
    return null;
  } catch {
    return null;
  }
}

async function authToken() {
  const { auth } = await browser.storage.session.get("auth");
  if (!auth || !auth.token) return null;
  if (auth.expiresAt && auth.expiresAt <= Date.now() + 30000) return null;
  return auth.token;
}

async function youtubeApi(path, params) {
  const token = await authToken();
  const settings = await getSettings();

  if (!token && !settings.apiKey) {
    throw new Error(
      "Sem credencial: informe uma API key do YouTube ou conecte sua conta Google nas opções da extensão."
    );
  }

  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  if (!token) url.searchParams.set("key", settings.apiKey);

  const response = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`YouTube API ${response.status}: ${detail.slice(0, 180)}`);
  }
  return response.json();
}

/* ── Montagem do payload ────────────────────────────────────────────────── */

function buildPayload({ playlist, videos, engine }) {
  const watchedCount = videos.filter((video) => video.watched).length;
  const totalSeconds = videos.reduce(
    (sum, video) => sum + (typeof video.durationSeconds === "number" ? video.durationSeconds : 0),
    0
  );

  return {
    source: SOURCE,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    engine,
    playlist: {
      ...playlist,
      platform: "youtube",
      videoCount: videos.length,
      watchedCount,
      totalMinutes: Math.round(totalSeconds / 60)
    },
    videos
  };
}

async function apiPlaylist(playlistId) {
  const settings = await getSettings();
  const watch = await getWatchMap();

  const meta = await youtubeApi("playlists", { part: "snippet", id: playlistId, maxResults: 1 });
  const info = meta.items && meta.items[0];
  if (!info) throw new Error("Playlist não encontrada, privada ou restrita.");

  const collected = [];
  let pageToken = "";

  do {
    const page = await youtubeApi("playlistItems", {
      part: "snippet,contentDetails",
      playlistId,
      maxResults: 50,
      pageToken
    });

    for (const item of page.items || []) {
      const id = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || null;
      if (!id) continue;
      collected.push({
        id,
        title: (item.snippet?.title || "").trim() || "Vídeo",
        position: typeof item.snippet?.position === "number" ? item.snippet.position : collected.length
      });
    }

    pageToken = page.nextPageToken || "";
  } while (pageToken);

  const durations = new Map();
  for (let index = 0; index < collected.length; index += 50) {
    const chunk = collected.slice(index, index + 50).map((video) => video.id);
    const data = await youtubeApi("videos", { part: "contentDetails", id: chunk.join(","), maxResults: 50 });
    for (const item of data.items || []) {
      durations.set(item.id, parseIsoDuration(item.contentDetails?.duration));
    }
  }

  const videos = collected.map((video, index) => {
    const durationSeconds = durations.get(video.id) ?? null;
    const tracked = watch[video.id];
    const trackedSeconds = tracked ? Number(tracked.seconds) || 0 : 0;
    const progressPercent =
      durationSeconds && trackedSeconds
        ? Math.min(100, Math.round((trackedSeconds / durationSeconds) * 100))
        : null;

    return {
      id: video.id,
      title: video.title,
      durationSeconds,
      watched: progressPercent !== null && progressPercent >= 95,
      progressPercent,
      watchedSeconds: trackedSeconds ? Math.round(trackedSeconds) : null,
      position: index,
      url: `https://www.youtube.com/watch?v=${video.id}`
    };
  });

  return buildPayload({
    playlist: {
      id: playlistId,
      title: info.snippet?.title || "Playlist do YouTube",
      channel: info.snippet?.channelTitle || null,
      url: `https://www.youtube.com/playlist?list=${playlistId}`,
      silo: settings.silo
    },
    videos,
    engine: "api"
  });
}

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = async () => {
      try {
        const tab = await browser.tabs.get(tabId);
        if (tab.status === "complete") return resolve(tab);
      } catch (error) {
        return reject(error);
      }
      if (Date.now() - started > timeoutMs) {
        return reject(new Error("Tempo esgotado ao carregar a página do YouTube."));
      }
      setTimeout(tick, 500);
    };
    tick();
  });
}

async function scrapePlaylist(url) {
  const settings = await getSettings();
  const tab = await browser.tabs.create({ url, active: false });

  try {
    await waitForTabComplete(tab.id, 45000);
    let payload = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await delay(attempt === 0 ? 1200 : 1500);
      try {
        const response = await browser.tabs.sendMessage(tab.id, {
          type: "soaa:scan",
          options: { loadAll: true }
        });
        if (response && response.ok && response.payload) {
          payload = response.payload;
          if (payload.videos && payload.videos.length) break;
        }
      } catch {
        // content script ainda não pronto; tenta de novo
      }
    }

    if (!payload || !payload.videos || !payload.videos.length) {
      throw new Error(
        "Não consegui ler a playlist pela página. Abra a playlist no YouTube e use o popup da extensão."
      );
    }

    return buildPayload({
      playlist: { ...payload.playlist, silo: settings.silo },
      videos: payload.videos,
      engine: "scrape"
    });
  } finally {
    browser.tabs.remove(tab.id).catch(() => undefined);
  }
}

const PRIVATE_PREFIXES = ["WL", "LL", "HL", "RD"];

async function importPlaylist(url, options) {
  const settings = await getSettings();
  const playlistId = extractPlaylistId(url);
  const forceScrape = Boolean(options && options.forceScrape);
  const looksPrivate = playlistId ? PRIVATE_PREFIXES.some((prefix) => playlistId.startsWith(prefix)) : true;
  const canUseApi = Boolean(settings.apiKey) && Boolean(playlistId) && !looksPrivate;

  if (canUseApi && !forceScrape) {
    try {
      return await apiPlaylist(playlistId);
    } catch {
      // Sem quota/permissão, cai para a leitura da página.
      return scrapePlaylist(url);
    }
  }

  if (!url) throw new Error("Informe a URL da playlist (…/playlist?list=PL…).");
  return scrapePlaylist(url);
}

/* ── Histórico assistido ────────────────────────────────────────────────── */

/** Propaga o histórico lido para as playlists já salvas na extensão. */
async function mergeHistoryIntoPlaylists(ids) {
  const wanted = new Set(ids);
  const { playlists } = await browser.storage.local.get("playlists");
  if (!Array.isArray(playlists) || !playlists.length) return 0;

  let touched = 0;

  for (const playlist of playlists) {
    let changed = false;

    for (const video of playlist.videos || []) {
      if (!wanted.has(video.id)) continue;
      if (!video.seenInHistory) {
        video.seenInHistory = true;
        changed = true;
      }
      if (!video.watched) {
        video.watched = true;
        video.progressPercent = 100;
        changed = true;
      }
    }

    if (!changed) continue;
    touched += 1;

    const watchedCount = playlist.videos.filter((video) => video.watched).length;
    playlist.totals = {
      ...playlist.totals,
      videos: playlist.videos.length,
      watched: watchedCount,
      percent: Math.round((watchedCount / playlist.videos.length) * 100)
    };
    playlist.updatedAt = new Date().toISOString();
  }

  if (touched) await browser.storage.local.set({ playlists });
  return touched;
}

async function scanHistory() {
  const tab = await browser.tabs.create({ url: "https://www.youtube.com/feed/history", active: false });

  try {
    await waitForTabComplete(tab.id, 45000);
    await delay(1500);

    let response = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        response = await browser.tabs.sendMessage(tab.id, {
          type: "soaa:scan-history",
          options: { maxScrollMs: 22000 }
        });
      } catch {
        response = null;
      }
      if (response && response.ok) break;
      await delay(1200);
    }

    if (!response || !response.ok) {
      throw new Error((response && response.error) || "Não consegui ler o histórico do YouTube.");
    }

    const ids = response.videos.map((video) => video.id);
    const history = {
      updatedAt: new Date().toISOString(),
      count: ids.length,
      ids,
      titles: response.videos.map((video) => video.title)
    };
    await browser.storage.local.set({ history });
    await mergeHistoryIntoPlaylists(ids);
    return history;
  } finally {
    browser.tabs.remove(tab.id).catch(() => undefined);
  }
}

/* ── Cronômetro de minutos ──────────────────────────────────────────────── */

/**
 * Recebe a posição máxima atingida no vídeo aberto (e não segundos somados),
 * guarda o maior valor e atualiza as playlists salvas. Reassistir um trecho
 * não infla os minutos — o que importa é o quanto do vídeo foi coberto.
 */
async function recordWatch(video) {
  if (!video || !video.id) return { updated: false };

  const watch = await getWatchMap();
  const previous = watch[video.id] || {};
  const position = Math.max(
    Number(previous.position) || 0,
    Math.round(Number(video.position) || 0)
  );
  const durationSeconds =
    Number(video.durationSeconds) || Number(previous.durationSeconds) || null;
  const percent = durationSeconds
    ? Math.min(100, Math.round((position / durationSeconds) * 100))
    : previous.percent ?? null;

  const entry = {
    title: video.title || previous.title || null,
    position,
    seconds: position,
    durationSeconds,
    percent,
    watched: percent !== null && percent >= 95,
    updatedAt: new Date().toISOString()
  };
  watch[video.id] = entry;
  await browser.storage.local.set({ watch });

  const { playlists } = await browser.storage.local.get("playlists");
  if (!Array.isArray(playlists) || !playlists.length) {
    return { updated: true, percent: entry.percent, watched: entry.watched };
  }

  let touched = false;

  for (const playlist of playlists) {
    let changed = false;

    for (const item of playlist.videos || []) {
      if (item.id !== video.id) continue;

      if (position > (Number(item.watchedSeconds) || 0)) {
        item.watchedSeconds = position;
        changed = true;
      }
      if (durationSeconds && item.durationSeconds !== durationSeconds) {
        item.durationSeconds = durationSeconds;
        changed = true;
      }
      const nextPercent = durationSeconds
        ? Math.min(100, Math.round((position / durationSeconds) * 100))
        : item.progressPercent;
      if (nextPercent !== null && nextPercent > (Number(item.progressPercent) || 0)) {
        item.progressPercent = nextPercent;
        changed = true;
      }
      if (nextPercent !== null && nextPercent >= 95 && !item.watched) {
        item.watched = true;
        changed = true;
      }
    }

    if (!changed) continue;
    touched = true;

    const watchedCount = playlist.videos.filter((item) => item.watched).length;
    playlist.totals = {
      ...playlist.totals,
      videos: playlist.videos.length,
      watched: watchedCount,
      percent: Math.round((watchedCount / playlist.videos.length) * 100)
    };
    playlist.updatedAt = new Date().toISOString();
  }

  if (touched) await browser.storage.local.set({ playlists });

  return { updated: true, percent: entry.percent, watched: entry.watched };
}

/* ── OAuth do Google ────────────────────────────────────────────────────── */

async function oauthConnect() {
  const settings = await getSettings();
  if (!settings.clientId) {
    throw new Error("Informe o Client ID OAuth (Google Cloud) nas opções da extensão.");
  }

  const redirectUri = browser.identity.getRedirectURL();
  const authUrl =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: settings.clientId,
      response_type: "token",
      redirect_uri: redirectUri,
      scope: "https://www.googleapis.com/auth/youtube.readonly",
      prompt: "select_account",
      include_granted_scopes: "true"
    }).toString();

  const resultUrl = await browser.identity.launchWebAuthFlow({ url: authUrl, interactive: true });
  if (!resultUrl) throw new Error("Autorização cancelada.");

  const fragment = new URL(resultUrl).hash.replace(/^#/, "");
  const params = new URLSearchParams(fragment);
  const token = params.get("access_token");
  if (!token) {
    const error = params.get("error") || "sem token";
    throw new Error(`Google não autorizou (${error}). Confira o redirect URI cadastrado.`);
  }

  const expiresIn = Number(params.get("expires_in") || 3600);
  const auth = { token, expiresAt: Date.now() + expiresIn * 1000 };
  await browser.storage.session.set({ auth });
  return { connected: true, expiresAt: auth.expiresAt };
}

async function oauthStatus() {
  const { auth } = await browser.storage.session.get("auth");
  if (!auth || !auth.token) return { connected: false };
  return {
    connected: true,
    expired: Boolean(auth.expiresAt && auth.expiresAt <= Date.now()),
    expiresAt: auth.expiresAt || null,
    redirectUri: browser.identity.getRedirectURL()
  };
}

async function myPlaylists() {
  const token = await authToken();
  if (!token) throw new Error("Conecte sua conta Google (OAuth) nas opções da extensão.");

  const data = await youtubeApi("playlists", {
    part: "snippet,contentDetails",
    mine: true,
    maxResults: 50
  });

  return (data.items || []).map((item) => ({
    id: item.id,
    title: item.snippet?.title || "Playlist",
    channel: item.snippet?.channelTitle || null,
    url: `https://www.youtube.com/playlist?list=${item.id}`,
    videoCount: item.contentDetails?.itemCount ?? null
  }));
}

async function searchPlaylists(query) {
  const term = typeof query === "string" ? query.trim() : "";
  if (!term) throw new Error("Digite um tema ou nome de curso para pesquisar playlists.");
  const data = await youtubeApi("search", { part: "snippet", type: "playlist", q: term, maxResults: 10 });
  return (data.items || []).flatMap((item) => {
    const id = item.id?.playlistId;
    if (!id) return [];
    const snippet = item.snippet || {};
    return [{
      id,
      title: snippet.title || "Playlist",
      channel: snippet.channelTitle || "Canal não informado",
      description: snippet.description || "",
      url: `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`
    }];
  });
}

async function panelState(video = {}) {
  const { extensionDemoEnabled = false, extensionDemoState = {} } = await browser.storage.local.get(["extensionDemoEnabled", "extensionDemoState"]);
  if (extensionDemoEnabled) {
    const demoSubject = extensionDemoState.subjectId ? { id: extensionDemoState.subjectId, name: extensionDemoState.subject || "Cálculo" } : { id: -1, name: extensionDemoState.subject || "Cálculo" };
    const demoCourse = extensionDemoState.courseId ? { id: extensionDemoState.courseId, name: extensionDemoState.course || "Engenharia Mecatrônica" } : null;
    return {
      ok: true,
      demo: true,
      connected: false,
      subject: demoSubject,
      course: demoCourse,
      subjects: [demoSubject],
      courses: demoCourse ? [demoCourse] : [],
      playlist: video.playlistId ? { title: video.playlistTitle || "Playlist atual" } : null,
      resumeSeconds: Number(extensionDemoState.resumeSeconds) || 0,
      focus: { mode: extensionDemoState.focusMode || "pomodoro", status: extensionDemoState.focusPaused ? "paused" : extensionDemoState.focusDeadline ? "running" : "idle", remainingSeconds: extensionDemoState.focusPaused ? Number(extensionDemoState.focusRemainingSeconds) || 0 : Math.max(0, Math.ceil(((extensionDemoState.focusDeadline || 0) - Date.now()) / 1000)) },
      nextCommitment: extensionDemoState.nextCommitment || ""
    };
  }
  const query = new URLSearchParams({ videoId: video.videoId || "", playlistId: video.playlistId || "" });
  const resume = new URLSearchParams({ url: lessonUrl(video.url || "", video) });
  if (video.playlistId && video.videoId) resume.set("context", "playlist");
  const [status, subjectsResult, coursesResult, associationResult, resumeResult, focusResult] = await Promise.all([
    studyRequest(`${STUDY_API}/status`),
    studyRequest(`${STUDY_API}/subjects`),
    studyRequest(`${STUDY_API}/courses`),
    studyRequest(`${STUDY_API}/association?${query}`),
    studyRequest(`${STUDY_API}/resume-point?${resume}`),
    studyRequest(`${STUDY_API}/focus-state`)
  ]);
  const failed = [status, subjectsResult, coursesResult, associationResult, resumeResult, focusResult].find((result) => !result.ok);
  if (failed) throw new Error(failed.data?.error || `SOAA HTTP ${failed.status}`);
  const association = associationResult.data?.association || null;
  const subjects = subjectsResult.data || [];
  const courses = coursesResult.data || [];
  const subject = subjects.find((item) => item.id === association?.subjectId) || null;
  const course = courses.find((item) => item.id === association?.courseId) || null;
  return {
    ok: true,
    connected: true,
    subject,
    course: course ? { id: course.id, name: course.title } : null,
    subjects,
    courses: courses.map((item) => ({ id: item.id, name: item.title })),
    playlist: video.playlistId ? { title: video.playlistTitle || "Playlist atual" } : null,
    resumeSeconds: Number(resumeResult.data?.timestampCurrentSeconds) || 0,
    focus: focusResult.data || { mode: "pomodoro", status: "idle", remainingSeconds: 0 },
    nextCommitment: focusResult.data?.nextCommitment || ""
  };
}

async function focusCommand(message) {
  const allowedActions = ["start", "pause", "resume"];
  const allowedModes = ["pomodoro", "deep_work"];
  if (!allowedActions.includes(message.action) || !allowedModes.includes(message.mode)) return { ok: false, error: "Comando de foco inválido." };
  if (message.action === "start" && (!Number.isInteger(message.subjectId) || message.subjectId <= 0)) return { ok: false, error: "Selecione uma matéria antes de iniciar o foco." };
  const { extensionDemoEnabled = false, extensionDemoState = {} } = await browser.storage.local.get(["extensionDemoEnabled", "extensionDemoState"]);
  if (extensionDemoEnabled) {
    const now = Date.now();
    const remaining = extensionDemoState.focusPaused ? Number(extensionDemoState.focusRemainingSeconds) || 0 : Math.max(0, Math.ceil(((extensionDemoState.focusDeadline || 0) - now) / 1000));
    const minutes = Math.max(1, Math.min(180, Number(message.minutes) || (message.mode === "pomodoro" ? 25 : 30)));
    const remainingAfterCommand = message.action === "start" ? minutes * 60 : remaining;
    const deadline = message.action === "start" || message.action === "resume" ? now + remainingAfterCommand * 1000 : 0;
    const next = { ...extensionDemoState, focusMode: message.mode, focusDeadline: deadline,
      focusPaused: message.action === "pause", focusRemainingSeconds: message.action === "pause" ? remaining : 0,
      focusSubject: message.subjectName || extensionDemoState.subject || "Cálculo" };
    await browser.storage.local.set({ extensionDemoState: next });
    return { ok: true, demo: true, focus: { mode: message.mode, status: message.action === "pause" ? "paused" : deadline ? "running" : "idle", remainingSeconds: message.action === "pause" ? remaining : remainingAfterCommand } };
  }
  const result = await studyRequest(`${STUDY_API}/focus-command`, { method: "POST", body: JSON.stringify({ action: message.action, mode: message.mode, subjectId: message.subjectId, subjectName: message.subjectName, goal: message.goal, minutes: message.minutes }) });
  if (!result.ok) return { ok: false, error: result.data?.error || `SOAA HTTP ${result.status}` };
  return { ok: true, accepted: true, focus: result.data?.focus };
}

/* ── Roteamento de mensagens ────────────────────────────────────────────── */

async function handleMessage(message) {
  switch (message.type) {
    case "soaa:study:panel-state":
      return panelState(message.video);

    case "soaa:focus:command":
      return focusCommand(message);

    case "soaa:import-playlist":
      return { ok: true, payload: await importPlaylist(message.url, message.options) };

    case "soaa:scan-history":
      return { ok: true, history: await scanHistory() };

    case "soaa:watch-tick":
      if ((await browser.storage.local.get("extensionDemoEnabled")).extensionDemoEnabled) return { ok: true, demo: true };
      return { ok: true, watch: await recordWatch(message.video) };

    case "soaa:oauth-connect":
      return { ok: true, auth: await oauthConnect() };

    case "soaa:oauth-status":
      return { ok: true, status: await oauthStatus() };

    case "soaa:oauth-disconnect":
      await browser.storage.session.remove("auth");
      return { ok: true };

    case "soaa:my-playlists":
      return { ok: true, playlists: await myPlaylists() };

    case "soaa:search-playlists":
      return { ok: true, playlists: await searchPlaylists(message.query) };

    case "soaa:capture-active": {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("Nenhuma aba ativa.");
      const response = await browser.tabs.sendMessage(tab.id, {
        type: "soaa:scan",
        options: { loadAll: Boolean(message.options && message.options.loadAll) }
      });
      if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao ler a página.");
      return { ok: true, payload: response.payload };
    }

    case "soaa:open-page":
      await browser.tabs.create({ url: browser.runtime.getURL(message.page) });
      return { ok: true };

    default:
      return { ok: false, error: `Mensagem desconhecida: ${message.type}` };
  }
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "soaa:demo:focus-start") {
    return browser.storage.local.get("extensionDemoEnabled").then(({ extensionDemoEnabled = false }) => {
      if (!extensionDemoEnabled || !Number.isFinite(message.deadline)) return { ok: false };
      browser.alarms.create("soaa-demo-focus", { when: message.deadline });
      return { ok: true };
    });
  }
  if (message?.type === "soaa:demo:focus-cancel") {
    void browser.alarms.clear("soaa-demo-focus");
    return Promise.resolve({ ok: true });
  }
  if (message?.type === "soaa:docs:get-bookmark") {
    const query = new URLSearchParams({ url: message.url || "" });
    return browser.storage.local.get("settings").then(({ settings = {} }) => {
      if (!settings.soaaToken) throw new Error("SOAA desconectado");
      return requestDesktop(`${STUDY_API}/doc-progress?${query}`, { method: "GET", headers: { Authorization: `Bearer ${settings.soaaToken}` } });
    }).then(async (response) => {
      if (!response.ok) throw new Error(`SOAA HTTP ${response.status}`);
      const saved = await response.json();
      await recordCommSuccess();
      return { ...saved, scrollY: saved.scrollPosition || 0 };
    }).catch(async (error) => {
      await recordCommError("Retomada de documento", `${STUDY_API}/doc-progress`, error);
      return { scrollY: 0, scrollPosition: 0 };
    });
  }
  if (message?.type === "soaa:study:reconnect") return reconnectDesktop();
  if (message?.type === "soaa:study:request") return studyRequest(message.url, message.options);
  if (message?.type === "soaa:study:associate" || message?.type === "soaa:study:progress" || message?.type === "soaa:study:note" || message?.type === "soaa:study:bookmark" || message?.type === "soaa:study:doc-progress" || message?.type === "soaa:study:pdf-register" || message?.type === "soaa:study:pdf-progress" || message?.type === "soaa:study:pdf-note") {
    return studySend(message.type, message.payload, sender);
  }
  if (!message || typeof message.type !== "string" || !message.type.startsWith("soaa:")) {
    return undefined;
  }
  return handleMessage(message).catch((error) => ({
    ok: false,
    error: String((error && error.message) || error)
  }));
});

/* ── Menu de contexto, atalho e instalação ──────────────────────────────── */

browser.runtime.onInstalled.addListener(async () => {
  const { settings } = await browser.storage.local.get("settings");
  if (!settings) await browser.storage.local.set({ settings: DEFAULT_SETTINGS });

  try {
    await browser.menus.create({
      id: "soaa-capture",
      title: "Capturar playlist para o SOAA",
      contexts: ["page"],
      documentUrlPatterns: ["*://*.youtube.com/*"]
    });
  } catch {
    // menu já existe
  }
  // Instalação/atualização pode ocorrer com o navegador já aberto. Fazer o
  // primeiro heartbeat aqui evita esperar um novo evento onStartup.
  await initializeSoaaConnection();
});

browser.runtime.onStartup.addListener(initializeSoaaConnection);
browser.storage.onChanged?.addListener((changes, area) => {
  if (area !== "local") return;
  const settings = changes.settings;
  const token = settings?.newValue?.soaaToken;
  if ((token && token !== settings.oldValue?.soaaToken) || changes.extensionDemoEnabled?.newValue === false) {
    return reconnectDesktop();
  }
});

browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "soaa-capture" || !tab || !tab.id) return;
  try {
    const response = await browser.tabs.sendMessage(tab.id, {
      type: "soaa:scan",
      options: { loadAll: false }
    });
    if (response && response.ok) {
      await browser.storage.local.set({ lastCapture: response.payload });
      await browser.action.setBadgeBackgroundColor({ color: "#5b8cff" });
      await browser.action.setBadgeText({ text: "OK" });
      setTimeout(() => browser.action.setBadgeText({ text: "" }), 4000);
    }
  } catch {
    // página sem content script
  }
});

browser.commands.onCommand.addListener(async (command) => {
  if (command !== "capture-playlist") return;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  try {
    const response = await browser.tabs.sendMessage(tab.id, {
      type: "soaa:scan",
      options: { loadAll: false }
    });
    if (response && response.ok) {
      await browser.storage.local.set({ lastCapture: response.payload });
      await browser.action.setBadgeText({ text: "OK" });
      setTimeout(() => browser.action.setBadgeText({ text: "" }), 4000);
    }
  } catch {
    // aba fora do YouTube
  }
});
