"use strict";

(() => {
  if (globalThis.__soaaDocsToolsLoaded) return;
  if (/^(www\.|m\.)?youtube\.com$/i.test(location.hostname)) return;
  globalThis.__soaaDocsToolsLoaded = true;
  const canonicalUrl = () => { const raw = document.querySelector('link[rel="canonical"]')?.href || location.href; try { const url = new URL(raw); for (const key of [...url.searchParams.keys()]) if (/^(auth|token|access_token|session_id|key|api_key|signature|password)$/i.test(key)) url.searchParams.delete(key); url.hash = ""; return url.href; } catch { return location.origin + location.pathname; } };
  const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const heading = () => {
    const top = 140;
    return [...document.querySelectorAll("h1,h2,h3,h4")].filter((item) => item.getBoundingClientRect().top <= top).at(-1)?.innerText?.trim().slice(0, 180) || "";
  };
  const metadata = () => ({ url: canonicalUrl(), title: document.title, scrollY: Math.round(window.scrollY), maxScrollY: maxScroll(), heading: heading() });
  const capturePosition = async () => {
    const data = metadata();
    await browser.runtime.sendMessage({ type: "soaa:study:doc-progress", payload: { ...data, scrollPosition: data.scrollY } });
    return data;
  };
  let progressBar;
  const updateProgress = () => {
    if (!progressBar) return;
    progressBar.style.width = `${maxScroll() ? Math.min(100, window.scrollY / maxScroll() * 100) : 0}%`;
  };
  const installTools = () => {
    const host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:18px;bottom:18px;width:185px";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `<style>:host{all:initial}section{font:12px/1.3 system-ui,sans-serif;color:#eaf1ff;background:#101a2beF;border:1px solid #344968;border-radius:12px;padding:9px;box-shadow:0 8px 28px #0007;backdrop-filter:blur(10px)}.track{height:4px;background:#263650;border-radius:9px;overflow:hidden;margin-bottom:8px}i{display:block;height:100%;width:0;background:linear-gradient(90deg,#5b8cff,#a17bff)}.row{display:flex;gap:6px}button{font:600 11px system-ui;color:#eaf1ff;background:#192842;border:1px solid #344968;border-radius:7px;padding:6px 8px;cursor:pointer}button:hover{background:#263b5c}.hint{font-size:10px;color:#a7b7ce;margin-top:6px}</style><section><div class="track"><i></i></div><div class="row"><button id="mark">Marcar leitura</button><button id="top">↑ Topo</button></div><div class="hint">Ctrl + Shift + S salva trecho selecionado</div></section>`;
    progressBar = shadow.querySelector("i");
    shadow.getElementById("mark").addEventListener("click", () => { void capturePosition(); });
    shadow.getElementById("top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    (document.body || document.documentElement).append(host);
    updateProgress();
  };
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("resize", updateProgress, { passive: true });
  let lastSent = Math.round(window.scrollY), ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = Math.round(window.scrollY);
      if (Math.abs(y - lastSent) > 200) { lastSent = y; void capturePosition(); }
      ticking = false;
    });
  }, { passive: true });
  window.addEventListener("pagehide", () => { void capturePosition(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installTools, { once: true }); else installTools();

  document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey && event.shiftKey && event.code === "KeyS")) return;
    const text = window.getSelection()?.toString().trim();
    if (!text) return;
    browser.runtime.sendMessage({ type: "soaa:study:bookmark", payload: { ...metadata(), text: text.slice(0, 10_000) } }).catch(() => {});
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "soaa:docs:metadata") {
      sendResponse(metadata());
      return false;
    }
    if (message?.type === "soaa:docs:scroll-to") {
      window.scrollTo({ top: Math.max(0, Number(message.scrollY) || 0), behavior: "smooth" });
      sendResponse({ ok: true });
      return false;
    }
    return undefined;
  });

  browser.runtime.sendMessage({ type: "soaa:docs:get-bookmark", url: canonicalUrl() }).then((saved) => {
    const scrollY = Math.max(0, Number(saved?.scrollY) || 0);
    if (!scrollY || Math.abs(window.scrollY - scrollY) < 120) return;
    const banner = document.createElement("div");
    banner.style.cssText = "all:initial;position:fixed;z-index:2147483647;left:18px;bottom:18px";
    const shadow = banner.attachShadow({ mode: "closed" });
    shadow.innerHTML = `<style>section{font:13px system-ui;color:#edf4ff;background:#101a2b;border:1px solid #405779;border-radius:12px;padding:12px 14px;box-shadow:0 8px 28px #0008;display:flex;gap:10px;align-items:center}button{font:600 12px system-ui;color:#edf4ff;background:#223858;border:1px solid #49668e;border-radius:8px;padding:7px 10px;cursor:pointer}.close{background:transparent;border-color:transparent;color:#9db0ca}</style><section><span>Continuar de onde parou?</span><button id="continue">Retomar leitura</button><button id="dismiss" class="close" aria-label="Fechar">×</button></section>`;
    shadow.getElementById("continue").addEventListener("click", () => { window.scrollTo({ top: scrollY, behavior: "smooth" }); banner.remove(); });
    shadow.getElementById("dismiss").addEventListener("click", () => banner.remove());
    (document.body || document.documentElement).append(banner);
  }).catch(() => {});
})();
