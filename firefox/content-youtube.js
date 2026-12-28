"use strict";

(() => {
  let video = null;
  let lastSentAt = 0;
  let intervalId = 0;
  let frameId = 0;
  let observedRoot = null;
  let contextInvalidated = false;
  const observer = new MutationObserver(() => {
    if (contextInvalidated || frameId) return;
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      attach();
    });
  });

  const isWatchPage = () => location.pathname === "/watch" || /^\/live\//.test(location.pathname);

  function stopTrackingAfterInvalidation() {
    if (contextInvalidated) return;
    contextInvalidated = true;
    observer.disconnect();
    observedRoot = null;
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    clearInterval(intervalId);
    intervalId = 0;
    detach();
    document.removeEventListener("yt-navigate-finish", syncPage);
    window.removeEventListener("pagehide", onPageHide);
    try { browser.runtime.onMessage.removeListener(onRuntimeMessage); } catch { /* o contexto já pode ter sido invalidado */ }
  }

  function handleMessageError(error) {
    if (/extension context invalidated/i.test(String(error?.message || error))) stopTrackingAfterInvalidation();
  }

  function sendRuntimeMessage(message) {
    try {
      if (!browser.runtime?.id) {
        stopTrackingAfterInvalidation();
        return false;
      }
      const result = browser.runtime.sendMessage(message);
      if (result && typeof result.catch === "function") result.catch(handleMessageError);
      return true;
    } catch (error) {
      handleMessageError(error);
      return false;
    }
  }

  function playlistCounter() {
    const panel = document.querySelector("ytd-playlist-panel-renderer");
    if (!panel || typeof panel.querySelectorAll !== "function") return null;
    for (const el of panel.querySelectorAll(".index-message, #playlist-count, #publisher-container #stats, #byline, #publisher-container")) {
      const match = String(el.textContent).trim().match(/^(\d+)\s*\/\s*([\d.,]+)$/);
      if (match) return { index: Number(match[1]), total: Number(match[2].replace(/[.,]/g, "")) };
    }
    return null;
  }

  function metadata() {
    const url = new URL(location.href);
    const counter = playlistCounter();
    const position = Number(url.searchParams.get("index") || counter?.index);
    const occurrence = url.searchParams.get("list") && (position || counter) ? {
      index: position > 0 ? position : null,
      total: counter?.total || null,
      playlistTitle: document.querySelector("ytd-playlist-panel-renderer #title")?.textContent?.trim()
    } : {};
    return {
      ...occurrence,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(url.searchParams.get("v") || "")}`,
      videoId: url.searchParams.get("v"),
      playlistId: url.searchParams.get("list"),
      title: document.title.replace(/\s*-\s*YouTube$/, ""),
      currentTime: Math.floor(video?.currentTime || 0),
      duration: Number.isFinite(video?.duration) ? Math.floor(video.duration) : 0
    };
  }

  function send(force = false) {
    if (contextInvalidated) return;
    if (!video || (!force && video.paused) || !isWatchPage()) return;
    const now = Date.now();
    if (!force && now - lastSentAt < 9_500) return;
    lastSentAt = now;
    const data = metadata();
    if (!data.videoId || (!data.currentTime && !data.duration) || document.querySelector("#movie_player")?.classList?.contains("ad-showing")) return;
    sendRuntimeMessage({ type: "soaa:study:progress", payload: {
      urlVideo: data.url, videoId: data.videoId, playlistId: data.playlistId,
      ...(data.index ? { index: data.index, total: data.total, playlistTitle: data.playlistTitle } : {}),
      title: data.title, timestampCurrentSeconds: data.currentTime,
      durationSeconds: data.duration, completed: data.duration > 0 && data.currentTime / data.duration >= 0.95
    } });
  }

  function detach() {
    if (!video) return;
    video.removeEventListener("pause", onPause);
    video.removeEventListener("play", onPlay);
    video = null;
  }

  function onPause() { send(true); }
  function onPlay() { lastSentAt = 0; }

  function attach() {
    if (contextInvalidated || !isWatchPage()) return;
    const next = document.querySelector("#movie_player video.html5-main-video") || document.querySelector("ytd-player video");
    if (!next || next === video) return;
    detach();
    video = next;
    video.addEventListener("pause", onPause);
    video.addEventListener("play", onPlay);
  }

  function syncPage() {
    if (contextInvalidated) return;
    if (!isWatchPage()) {
      observer.disconnect();
      observedRoot = null;
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      if (intervalId) clearInterval(intervalId);
      intervalId = 0;
      detach();
      return;
    }

    attach();
    const playerRoot = document.body;
    if (playerRoot && playerRoot !== observedRoot) {
      observer.disconnect();
      observer.observe(playerRoot, { childList: true, subtree: true });
      observedRoot = playerRoot;
    }
    if (!intervalId) intervalId = window.setInterval(() => { attach(); send(); }, 1_000);
  }

  function onRuntimeMessage(message, _sender, sendResponse) {
    if (contextInvalidated) return undefined;
    if (message?.type === "soaa:study:checkpoint" && video && isWatchPage()) {
      send(true);
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "soaa:study:seek" && video && Number.isFinite(message.seconds)) {
      video.currentTime = Math.max(0, Math.min(message.seconds, video.duration || message.seconds));
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "soaa:study:metadata" && isWatchPage()) {
      sendResponse(metadata());
      return false;
    }
    return undefined;
  }
  try {
    browser.runtime.onMessage.addListener(onRuntimeMessage);
  } catch (error) {
    handleMessageError(error);
    if (!contextInvalidated) throw error;
    return;
  }

  document.addEventListener("yt-navigate-finish", syncPage);
  function onPageHide() {
    if (contextInvalidated) return;
    if (!video || !isWatchPage() || document.querySelector("#movie_player")?.classList?.contains("ad-showing")) return;
    const data = metadata();
    if (!data.videoId || (!data.currentTime && !data.duration)) return;
    sendRuntimeMessage({ type: "soaa:study:progress", payload: {
      urlVideo: data.url, videoId: data.videoId, playlistId: data.playlistId, title: data.title,
      ...(data.index ? { index: data.index, total: data.total, playlistTitle: data.playlistTitle } : {}),
      timestampCurrentSeconds: data.currentTime, durationSeconds: data.duration, completed: false
    } });
    syncPage();
  }
  window.addEventListener("pagehide", onPageHide);

  syncPage();
})();
