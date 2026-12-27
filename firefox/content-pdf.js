"use strict";

(() => {
  if (globalThis.__soaaPdfTrackerLoaded) return;
  const looksLikePdf = () => {
    const url = new URL(location.href);
    const embedded = [...document.querySelectorAll("embed,object,iframe")].some((item) =>
      /application\/pdf|\.pdf(?:$|[?#])/i.test(`${item.type || ""} ${item.data || ""} ${item.src || ""}`));
    return /\.pdf$/i.test(url.pathname) || /\.pdf(?:$|[?#])/i.test(url.searchParams.get("file") || "") || embedded;
  };
  // A janela do leitor nativo não expõe a página exibida no PDF local.
  if (location.protocol === "file:" && /\.pdf$/i.test(location.pathname)) return;
  if (!looksLikePdf()) return;
  globalThis.__soaaPdfTrackerLoaded = true;

  const getPage = () => {
    const pageFromViewer = [...document.querySelectorAll(".page[data-page-number], [data-page-number]")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight;
      })
      .sort((a, b) => Math.abs(a.getBoundingClientRect().top) - Math.abs(b.getBoundingClientRect().top))[0];
    const viewerPage = Number(pageFromViewer?.getAttribute("data-page-number"));
    if (viewerPage > 0) return viewerPage;
    const match = `${location.hash}&${location.search}`.match(/[?&#](?:page|pageNumber)=(\d+)/i);
    return Math.max(1, Number(match?.[1]) || 1);
  };
  const getTotal = () => {
    const pages = [...document.querySelectorAll(".page[data-page-number], [data-page-number]")]
      .map((element) => Number(element.getAttribute("data-page-number"))).filter(Number.isFinite);
    return Math.max(0, ...pages);
  };
  const metadata = () => {
    const url = new URL(location.href);
    const name = decodeURIComponent(url.pathname.split("/").pop() || "PDF");
    const title = document.title.replace(/\s*[-|]\s*(PDF\.js|PDF Viewer).*$/i, "").trim() || name;
    for (const key of [...url.searchParams.keys()]) if (/^(auth|token|access_token|session_id|key|api_key|signature|password)$/i.test(key)) url.searchParams.delete(key);
    url.hash = "";
    return { isPdf: true, url: url.href, sourceUrl: url.href, title, fileName: name, pageNumber: getPage(), currentPage: getPage(), totalPages: getTotal(), scrollPosition: Math.max(0, Math.round(scrollY)) };
  };

  let pdfId = null;
  let fileHashPromise;
  let disposed = false;
  const hashSource = (source) => {
    if (!fileHashPromise) fileHashPromise = crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)).then((buffer) => `sha256:${[...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`).catch(() => "");
    return fileHashPromise;
  };
  let lastSignature = "";
  let busy = false;
  const checkpoint = async (force = false) => {
    if (disposed || busy || document.visibilityState === "hidden") return;
    const data = metadata();
    const signature = `${data.pageNumber}:${data.totalPages}:${data.scrollPosition}`;
    if (!force && signature === lastSignature) return;
    lastSignature = signature;
    busy = true;
    try {
      const result = await browser.runtime.sendMessage({
        type: pdfId ? "soaa:study:pdf-progress" : "soaa:study:pdf-register",
        payload: { ...data, fileHash: await hashSource(data.sourceUrl), pdfId, subjectId: null, courseId: null }
      });
      if (result?.ok && result.material?.id) pdfId = result.material.id;
    } finally { busy = false; }
  };

  const onRuntimeMessage = (message, _sender, sendResponse) => {
    if (message?.type === "soaa:pdf:metadata") {
      sendResponse({ ...metadata(), pdfId });
      return false;
    }
    if (message?.type === "soaa:pdf:seek") {
      const page = Math.max(1, Number(message.pageNumber) || 1);
      const target = document.querySelector(`[data-page-number="${page}"]`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else {
        const url = new URL(location.href);
        url.hash = `page=${page}`;
        history.replaceState(null, "", url);
        window.scrollTo({ top: Math.max(0, page - 1) * innerHeight, behavior: "smooth" });
      }
      sendResponse({ ok: true });
      return false;
    }
    return undefined;
  };
  browser.runtime.onMessage.addListener(onRuntimeMessage);

  const installNoteDrawer = () => {
    if (document.getElementById("soaa-pdf-note-drawer")) return;
    const host = document.createElement("aside");
    host.id = "soaa-pdf-note-drawer";
    host.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:12px;top:35%;width:270px";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>section{font:13px system-ui;color:#eaf1ff;background:#101a2bee;border:1px solid #405779;border-radius:12px;padding:12px;box-shadow:0 8px 28px #0008}header{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}textarea{box-sizing:border-box;width:100%;min-height:90px;resize:vertical;color:#eff5ff;background:#0b1320;border:1px solid #344968;border-radius:8px;padding:8px;font:12px system-ui}button{color:#eff5ff;background:#24436b;border:1px solid #49668e;border-radius:7px;padding:7px 9px;cursor:pointer}.muted{background:transparent;border-color:transparent}</style><section><header><strong>SOAA · nota da página <span id="page"></span></strong><button class="muted" id="close" title="Fechar">×</button></header><textarea id="note" placeholder="Dúvida, ideia ou resumo desta página…"></textarea><div style="display:flex;justify-content:flex-end;gap:6px;margin-top:7px"><button id="save">Salvar Brain Dump</button></div><small id="status"></small></section>`;
    root.getElementById("close").addEventListener("click", () => host.remove());
    root.getElementById("save").addEventListener("click", async () => {
      const content = root.getElementById("note").value.trim();
      if (!content) return;
      const result = await browser.runtime.sendMessage({ type: "soaa:study:pdf-note", payload: { sourceUrl: metadata().sourceUrl, pageNumber: getPage(), content } }).catch(() => null);
      root.getElementById("status").textContent = result?.queued ? "Guardada na fila para sincronizar." : result?.ok ? "Nota salva no SOAA." : "Falha ao salvar; verifique a conexão.";
      if (result?.ok || result?.queued) root.getElementById("note").value = "";
    });
    (document.body || document.documentElement).append(host);
    root.getElementById("page").textContent = String(getPage());
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installNoteDrawer, { once: true }); else installNoteDrawer();

  const observer = new MutationObserver(() => { void checkpoint().catch(() => {}); });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-page-number"] });
  const onScroll = () => { void checkpoint().catch(() => {}); };
  const onHashChange = () => { void checkpoint(true).catch(() => {}); };
  const intervalId = setInterval(() => { void checkpoint().catch(() => {}); }, 5000);
  const onPageHide = () => {
    const finalCheckpoint = checkpoint(true);
    disposed = true;
    observer.disconnect?.();
    window.clearInterval?.(intervalId);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("hashchange", onHashChange);
    window.removeEventListener("pagehide", onPageHide);
    browser.runtime.onMessage.removeListener?.(onRuntimeMessage);
    void finalCheckpoint.catch(() => {});
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("hashchange", onHashChange);
  addEventListener("pagehide", onPageHide);
  void checkpoint(true).catch(() => {});
})();
