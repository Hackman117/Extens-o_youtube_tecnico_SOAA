"use strict";

(() => {
  const el = id => document.getElementById(id);
  const rotationApi = globalThis.SoaaPdfRotation;
  const MAX_PAGES = 300;
  const MAX_WIDTH = 1400;
  const MAX_HEIGHT = 2000;
  const MAX_BYTES = 100 * 1024 * 1024;
  const JPEG_QUALITY = 0.86;
  let callbacks = {};
  let busy = false;

  const message = text => { el("export-pdf-state").textContent = text; };
  const failure = text => {
    const error = Error(text);
    error.exportMessage = text;
    return error;
  };

  function refresh(locked) {
    const book = callbacks.getBook?.();
    el("export-pdf").disabled = !!locked || busy || !book?.pagesReady;
  }

  function exportFilename(title) {
    const base = String(title || "").trim().replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim();
    return (base || "caderno") + "-anotado.pdf";
  }

  function paintPaper(ctx, width, height, paper) {
    if (paper !== "lines" && paper !== "grid") return;
    ctx.fillStyle = "#cad8eb";
    const step = Math.max(16, Math.round(width / 28));
    for (let y = step; y < height; y += step) ctx.fillRect(0, y, width, 1);
    if (paper === "grid") for (let x = step; x < width; x += step) ctx.fillRect(x, 0, 1, height);
  }

  function validCrop(value) {
    const x = value?.x, y = value?.y, w = value?.w, h = value?.h;
    return [x, y, w, h].every(Number.isFinite) &&
      [x >= 0, y >= 0, w > 0, h > 0, x + w <= 1 + 1e-9, y + h <= 1 + 1e-9].every(Boolean);
  }

  function normalizeCrop(value) {
    return validCrop(value)
      ? {x: value.x, y: value.y, w: value.w, h: value.h}
      : {x: 0, y: 0, w: 1, h: 1};
  }

  function cropSource(bitmap, crop) {
    return [crop.x * bitmap.width, crop.y * bitmap.height, crop.w * bitmap.width, crop.h * bitmap.height];
  }

  async function paintImages(ctx, width, height, media) {
    for (const item of media.items) {
      const bitmap = await createImageBitmap(item.blob);
      try {
        const itemX = item.x * width, itemY = item.y * height, itemW = item.w * width, itemH = item.h * height;
        const rotation = [0, 90, 180, 270].includes(item.rotation) ? item.rotation : 0;
        const crop = normalizeCrop(item.crop);
        const cropped = crop.x + crop.y + (1 - crop.w) + (1 - crop.h) > 1e-9;
        const source = cropSource(bitmap, crop);
        if (!rotation) {
          if (cropped) ctx.drawImage(bitmap, ...source, itemX, itemY, itemW, itemH);
          else ctx.drawImage(bitmap, itemX, itemY, itemW, itemH);
        } else {
          ctx.save();
          ctx.translate(itemX + itemW / 2, itemY + itemH / 2);
          ctx.rotate(rotation * Math.PI / 180);
          const swapped = rotation % 180 !== 0;
          const dw = swapped ? itemH : itemW, dh = swapped ? itemW : itemH;
          if (cropped) ctx.drawImage(bitmap, ...source, -dw / 2, -dh / 2, dw, dh);
          else ctx.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
          ctx.restore();
        }
      } finally {
        bitmap?.close?.();
      }
    }
  }

  async function toJpeg(canvas) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw failure("Não foi possível gerar a imagem desta página.");
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function renderPage(book, hash, row, excerpts, number) {
    const pdfPage = await book.doc.getPage(row.page || row.afterPage || 1);
    try {
      const base = pdfPage.getViewport({scale: 1});
      const scale = Math.min(2, MAX_WIDTH / base.width, MAX_HEIGHT / base.height);
      const viewport = pdfPage.getViewport({scale});
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const out = canvas.getContext("2d");
      if (row.id) {
        out.fillStyle = "#fff";
        out.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        await pdfPage.render({canvas, canvasContext: out, viewport}).promise;
        globalThis.SoaaPdfExcerpts.paintExcerpts(out, canvas.width, canvas.height, excerpts[number]);
      }
      const suffix = row.id || row.page;
      const media = await pdfShelf.read("media:" + book.key + ":" + suffix);
      if (row.id && media) paintPaper(out, canvas.width, canvas.height, media.paper);
      if (media) await paintImages(out, canvas.width, canvas.height, media);
      const text = await pdfShelf.read("text:" + book.key + ":" + suffix);
      if (text) globalThis.pdfText.paintItems(out, canvas.width, canvas.height, text.items);
      const inkKey = row.id ? "pdf-answer-ink:" + book.key + ":" + row.id :
        SoaaPdfInk.pdfInkStorageKey(hash, row.page);
      const ink = (await browser.storage.local.get(inkKey))[inkKey];
      if (ink && ink.length) {
        const scratch = document.createElement("canvas");
        scratch.width = canvas.width;
        scratch.height = canvas.height;
        SoaaPdfInk.drawPdfInk(scratch, ink);
        out.drawImage(scratch, 0, 0);
      }
      const rotation = row.id || !rotationApi ? 0 : rotationApi.pageRotation(book.rotations, row.page);
      let output = canvas;
      if (rotation) output = rotationApi.rotateCanvas(canvas, rotation);
      const swapped = rotation % 180 !== 0;
      const jpeg = await toJpeg(output);
      return {
        jpeg, width: output.width, height: output.height,
        pageWidth: swapped ? base.height : base.width,
        pageHeight: swapped ? base.width : base.height
      };
    } finally {
      pdfPage.cleanup();
    }
  }

  function buildPdf(pages, maxBytes = MAX_BYTES) {
    if (!Array.isArray(pages) || !pages.length) throw failure("Nenhuma página para exportar.");
    if (pages.length > MAX_PAGES)
      throw failure("PDF muito grande: o limite é de " + MAX_PAGES + " páginas no caderno.");
    let total = 0;
    for (const page of pages) total += page.jpeg.length;
    if (total > maxBytes)
      throw failure("PDF anotado muito grande: o limite é de " + Math.round(maxBytes / 1024 / 1024) + " MB.");

    const ascii = text => {
      const bytes = new Uint8Array(text.length);
      for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
      return bytes;
    };
    const chunks = [];
    const offsets = [];
    let length = 0;
    const push = chunk => {
      const bytes = typeof chunk === "string" ? ascii(chunk) : chunk;
      chunks.push(bytes);
      length += bytes.length;
    };
    const addObject = (id, parts) => {
      offsets[id] = length;
      push(id + " 0 obj\n");
      for (const part of parts) push(part);
      push("\nendobj\n");
    };

    push("%PDF-1.4\n");
    push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    const count = pages.length;
    const kids = pages.map((_, index) => (3 + index * 3) + " 0 R").join(" ");
    addObject(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
    addObject(2, ["<< /Type /Pages /Kids [" + kids + "] /Count " + count + " >>"]);
    pages.forEach((page, index) => {
      const pageId = 3 + index * 3;
      const imageId = pageId + 1;
      const contentId = pageId + 2;
      addObject(pageId, ["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        page.pageWidth + " " + page.pageHeight + "] /Resources << /XObject << /Im0 " +
        imageId + " 0 R >> >> /Contents " + contentId + " 0 R >>"]);
      addObject(imageId, ["<< /Type /XObject /Subtype /Image /Width " + page.width + " /Height " +
        page.height + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        page.jpeg.length + " >>\nstream\n", page.jpeg, "\nendstream"]);
      const content = "q\n" + page.pageWidth + " 0 0 " + page.pageHeight + " 0 0 cm\n/Im0 Do\nQ\n";
      addObject(contentId, ["<< /Length " + content.length + " >>\nstream\n" + content + "endstream"]);
    });
    const maxId = 2 + count * 3;
    const xrefStart = length;
    let xref = "xref\n0 " + (maxId + 1) + "\n0000000000 65535 f \n";
    for (let id = 1; id <= maxId; id++)
      xref += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
    push(xref + "trailer\n<< /Size " + (maxId + 1) + " /Root 1 0 R >>\nstartxref\n" +
      xrefStart + "\n%%EOF\n");
    const out = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function exportNotebook() {
    if (busy) return;
    const book = callbacks.getBook?.();
    if (!book?.pagesReady) {
      message("Abra um PDF para exportar o PDF anotado.");
      return;
    }
    busy = true;
    refresh(false);
    try {
      const mode = await browser.storage.local.get("extensionDemoEnabled");
      if (mode.extensionDemoEnabled) {
        message("Modo demo: exportação do PDF completo indisponível.");
        return;
      }
      if (callbacks.hasUnsavedInk?.()) {
        message("Salve a anotação da página atual antes de exportar o PDF.");
        return;
      }
      if (book.sequence.length > MAX_PAGES)
        throw failure("PDF muito grande: o limite é de " + MAX_PAGES + " páginas no caderno.");
      const hash = book.key.slice(9);
      const excerptKey = "pdf-excerpts:" + hash;
      const excerpts = globalThis.SoaaPdfExcerpts.normalizeExcerptsData(
        (await browser.storage.local.get(excerptKey))[excerptKey]);
      const pages = [];
      for (let index = 0; index < book.sequence.length; index++) {
        message("Gerando PDF anotado: " + (index + 1) + " de " + book.sequence.length + "…");
        pages.push(await renderPage(book, hash, book.sequence[index], excerpts, index + 1));
      }
      message("Montando PDF anotado…");
      const blob = new Blob([buildPdf(pages)], {type: "application/pdf"});
      const filename = exportFilename(book.meta.title);
      const result = await (callbacks.save?.(blob, filename) ?? Promise.resolve("download"));
      if (result === "folder") {
        message("PDF anotado salvo na pasta de destino: " + filename + ".");
      } else {
        download(blob, filename);
        message(result === "fallback"
          ? "Não foi possível salvar na pasta escolhida. PDF baixado para Downloads."
          : "PDF anotado enviado para o download do navegador.");
      }
    } catch (error) {
      message(error?.exportMessage || "Não foi possível exportar o PDF anotado. Verifique o armazenamento local.");
    } finally {
      busy = false;
      refresh(false);
    }
  }

  function connect(next) {
    callbacks = next || {};
    refresh(false);
  }

  el("export-pdf").onclick = () => { void exportNotebook(); };
  refresh(false);
  globalThis.SoaaPdfAnnotated = Object.freeze({ buildPdf, exportFilename, MAX_PAGES, MAX_BYTES });
  globalThis.pdfAnnotated = { connect, refresh, exportNotebook };
})();
