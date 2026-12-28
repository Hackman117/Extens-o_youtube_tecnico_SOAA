"use strict";

(() => {
  const PAGE_HEIGHT = 72;
  const MAX_WIDTH = 120;
  const EXTRA_WIDTH = 51;
  const EXTRA_HEIGHT = 72;
  let observer = null;
  let queue = [];
  let running = false;

  function clear() {
    queue = [];
    if (observer) observer.disconnect();
    observer = null;
  }

  async function readShelf(key) {
    try {
      return (await globalThis.pdfShelf.read(key)) ?? null;
    } catch {
      return null;
    }
  }

  function paintPaper(ctx, width, height, paper) {
    if (paper !== "lines" && paper !== "grid") return;
    ctx.fillStyle = "#cad8eb";
    const step = Math.max(6, Math.round(width / 12));
    for (let y = step; y < height; y += step) ctx.fillRect(0, y, width, 1);
    if (paper === "grid") for (let x = step; x < width; x += step) ctx.fillRect(x, 0, 1, height);
  }

  async function paintImages(ctx, width, height, media) {
    for (const item of media.items) {
      let bitmap;
      try {
        bitmap = await createImageBitmap(item.blob);
        ctx.drawImage(bitmap, item.x * width, item.y * height, item.w * width, item.h * height);
      } catch {
        // Uma imagem inválida não impede a miniatura das demais.
      } finally {
        if (bitmap) bitmap.close();
      }
    }
  }

  async function renderPdf(book, row, canvas) {
    let pdfPage;
    try {
      pdfPage = await book.doc.getPage(row.page);
      const base = pdfPage.getViewport({scale: 1});
      const scale = Math.min(PAGE_HEIGHT / base.height, MAX_WIDTH / base.width);
      const viewport = pdfPage.getViewport({scale});
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await pdfPage.render({canvas, canvasContext: canvas.getContext("2d"), viewport}).promise;
    } finally {
      if (pdfPage) pdfPage.cleanup();
    }
  }

  async function renderExtra(book, row, canvas) {
    canvas.width = EXTRA_WIDTH;
    canvas.height = EXTRA_HEIGHT;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, EXTRA_WIDTH, EXTRA_HEIGHT);
    const media = await readShelf("media:" + book.key + ":" + row.id);
    if (media) {
      paintPaper(ctx, EXTRA_WIDTH, EXTRA_HEIGHT, media.paper);
      await paintImages(ctx, EXTRA_WIDTH, EXTRA_HEIGHT, media);
    }
    const text = await readShelf("text:" + book.key + ":" + row.id);
    if (text) globalThis.pdfText.paintItems(ctx, EXTRA_WIDTH, EXTRA_HEIGHT, text.items);
    const inkKey = "pdf-answer-ink:" + book.key + ":" + row.id;
    let ink;
    try {
      const stored = await browser.storage.local.get(inkKey);
      ink = stored[inkKey];
    } catch {
      ink = null;
    }
    if (Array.isArray(ink) && ink.length) {
      const scratch = document.createElement("canvas");
      scratch.width = EXTRA_WIDTH;
      scratch.height = EXTRA_HEIGHT;
      SoaaPdfInk.drawPdfInk(scratch, ink);
      ctx.drawImage(scratch, 0, 0);
    }
  }

  async function renderJob(job) {
    try {
      if (job.row.id) await renderExtra(job.book, job.row, job.canvas);
      else await renderPdf(job.book, job.row, job.canvas);
      job.canvas.dataset.thumbState = "ready";
    } catch {
      job.canvas.dataset.thumbState = "error";
    }
  }

  async function drain() {
    if (running) return;
    running = true;
    try {
      while (queue.length) await renderJob(queue.shift());
    } finally {
      running = false;
    }
  }

  function enqueue(job) {
    queue.push(job);
    void drain();
  }

  function sync(book, list) {
    clear();
    if (!book || !list) return;
    const jobs = new Map();
    for (const button of list.querySelectorAll("[data-page]")) {
      const number = Number(button.dataset.page);
      const row = book.sequence[number - 1];
      if (!row) continue;
      for (const old of button.querySelectorAll(".page-thumb")) old.remove();
      const canvas = document.createElement("canvas");
      canvas.width = EXTRA_WIDTH;
      canvas.height = EXTRA_HEIGHT;
      canvas.className = "page-thumb";
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.thumbState = "pending";
      button.prepend(canvas);
      jobs.set(button, {book, row, canvas});
    }
    if (!jobs.size) return;
    if (typeof IntersectionObserver === "function") {
      const watcher = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const job = jobs.get(entry.target);
          if (!job) continue;
          watcher.unobserve(entry.target);
          enqueue(job);
        }
      }, {root: list, rootMargin: "120px"});
      observer = watcher;
      for (const button of jobs.keys()) watcher.observe(button);
    } else {
      for (const job of jobs.values()) enqueue(job);
    }
  }

  globalThis.pdfThumbnails = Object.freeze({sync, PAGE_HEIGHT, MAX_WIDTH, EXTRA_WIDTH, EXTRA_HEIGHT});
})();
