"use strict";

(() => {
  const MAX_STROKES = 100;
  const MAX_POINTS = 500;
  const MAX_CONTENT_LENGTH = 9500;
  const DEFAULT_COLOR = "#d23b52";
  const DEFAULT_MODE = "pen";
  const DEFAULT_WIDTHS = { pen: 0.006, highlighter: 0.04 };

  function normalizePdfInkStrokes(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(-MAX_STROKES).flatMap(stroke => {
      if (!stroke || typeof stroke !== "object" || !Array.isArray(stroke.points)) return [];
      const points = stroke.points.slice(0, MAX_POINTS).flatMap(point => {
        if (!Array.isArray(point) || point.length < 2) return [];
        const x = Number(point[0]);
        const y = Number(point[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
        const result = [Math.max(0, Math.min(1000, Math.round(x))), Math.max(0, Math.min(1000, Math.round(y)))];
        if (stroke.mode === "pen" && Number.isFinite(point[2]) && point[2] >= 0 && point[2] <= 1)
          result.push(Math.round(point[2] * 100) / 100);
        return [result];
      });
      if (!points.length) return [];
      const mode = stroke.mode === "highlighter" ? "highlighter" : DEFAULT_MODE;
      const color = typeof stroke.color === "string" && /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : DEFAULT_COLOR;
      const width = Number(stroke.width);
      const maxWidth = mode === "highlighter" ? 0.1 : 0.02;
      return [{ mode, color, width: Number.isFinite(width) ? Math.max(0.002, Math.min(maxWidth, width)) : DEFAULT_WIDTHS[mode], points }];
    });
  }

  function pdfInkStorageKey(fileHash, pageNumber) {
    const page = pageNumber;
    if (typeof pageNumber !== "number") return "";
    if (typeof fileHash !== "string" || !fileHash.trim() || !Number.isInteger(page) || page < 1) return "";
    return `pdf-ink:${fileHash.trim()}:${page}`;
  }

  function serializePdfInk(strokes) {
    const content = JSON.stringify({ type: "soaa-pdf-ink", version: 1, strokes: normalizePdfInkStrokes(strokes) });
    return content.length <= MAX_CONTENT_LENGTH ? content : null;
  }

  function drawPdfInk(canvas, strokes) {
    const context = canvas?.getContext?.("2d");
    if (!context) return false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of normalizePdfInkStrokes(strokes)) {
      const [first, ...rest] = stroke.points;
      context.beginPath();
      context.strokeStyle = stroke.color;
      context.lineWidth = Math.max(2, canvas.width * stroke.width);
      context.globalAlpha = stroke.mode === "highlighter" ? 0.28 : 1;
      context.lineCap = "round";
      context.lineJoin = "round";
      if (first.length === 3) {
        let previous = first;
        for (const point of rest.length ? rest : [first]) {
          context.beginPath();
          context.lineWidth = Math.max(1, canvas.width * stroke.width * (0.25 + 1.5 * (point[2] ?? 0.5)));
          context.moveTo(previous[0] * canvas.width / 1000, previous[1] * canvas.height / 1000);
          context.lineTo(point[0] * canvas.width / 1000, point[1] * canvas.height / 1000);
          context.stroke();
          previous = point;
        }
        continue;
      }
      if (!rest.length) rest.push(first);
      context.moveTo(first[0] / 1000 * canvas.width, first[1] / 1000 * canvas.height);
      for (const point of rest) context.lineTo(point[0] / 1000 * canvas.width, point[1] / 1000 * canvas.height);
      context.stroke();
    }
    context.globalAlpha = 1;
    return true;
  }

  // Distância ao segmento em coordenadas proporcionais à largura da página.
  function eraseAt(strokes, [x, y], aspect, radius) {
    const hit = strokes.findLastIndex(stroke => stroke.points.some(([bx, by], i, points) => {
      const [ax, ay] = points[Math.max(0, i - 1)];
      const dx = bx - ax, dy = (by - ay) * aspect;
      const px = x - ax, py = (y - ay) * aspect;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(px - t * dx, py - t * dy) <= radius + stroke.width * 500;
    }));
    return hit < 0 ? strokes : strokes.filter((_, i) => i !== hit);
  }

  globalThis.SoaaPdfInk = Object.freeze({ eraseAt, normalizePdfInkStrokes, pdfInkStorageKey, serializePdfInk, drawPdfInk });
})();
