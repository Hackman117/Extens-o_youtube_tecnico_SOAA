"use strict";

(() => {
  const MAX_STROKES = 100;
  const MAX_POINTS = 500;
  const MAX_CONTENT_LENGTH = 9500;
  const DEFAULT_COLOR = "#d23b52";
  const DEFAULT_MODE = "pen";
  const DEFAULT_WIDTHS = { pen: 0.006, highlighter: 0.04 };
  const SHAPE_MODES = new Set(["line", "arrow", "rectangle", "ellipse"]);
  const ELLIPSE_STEPS = 40;
  const clampPoint = point => [
    Math.max(0, Math.min(1000, Math.round(point[0]))),
    Math.max(0, Math.min(1000, Math.round(point[1])))
  ];
  const isShapeMode = mode => SHAPE_MODES.has(mode);

  function shapePoints(mode, start, end, aspect = 1) {
    if (!isShapeMode(mode)) return [];
    const a = clampPoint(start), b = clampPoint(end);
    if (mode === "line") return [a, b];
    if (mode === "rectangle") return [a, [b[0], a[1]], b, [a[0], b[1]], a];
    if (mode === "ellipse") {
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      const rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2;
      return Array.from({ length: ELLIPSE_STEPS + 1 }, (_, index) => {
        const angle = index / ELLIPSE_STEPS * Math.PI * 2;
        return clampPoint([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
      });
    }
    const ratio = aspect > 0 ? aspect : 1;
    const dx = b[0] - a[0], dy = (b[1] - a[1]) * ratio;
    const length = Math.hypot(dx, dy);
    const head = Math.min(length * 0.35, 24);
    const back = Math.atan2(dy, dx) + Math.PI;
    const spread = Math.PI / 7;
    const wing = direction => clampPoint([
      b[0] + Math.cos(back + direction) * head,
      b[1] + Math.sin(back + direction) * head / ratio
    ]);
    return [a, b, wing(-spread), b, wing(spread)];
  }

  function pointInPolygon(point, polygon) {
    if (!Array.isArray(polygon) || polygon.length < 3 || !Array.isArray(point)) return false;
    const x = point[0], y = point[1];
    let inside = false;
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
      const ax = polygon[index][0], ay = polygon[index][1];
      const bx = polygon[previous][0], by = polygon[previous][1];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  function selectStrokes(strokes, polygon) {
    if (!Array.isArray(strokes) || !Array.isArray(polygon) || polygon.length < 3) return [];
    const selected = [];
    strokes.forEach((stroke, index) => {
      if (Array.isArray(stroke?.points) && stroke.points.some(point => pointInPolygon(point, polygon))) selected.push(index);
    });
    return selected;
  }

  function selectionBounds(strokes, indexes) {
    if (!Array.isArray(strokes) || !Array.isArray(indexes)) return null;
    let bounds = null;
    for (const index of indexes) {
      for (const point of strokes[index]?.points || []) {
        bounds = bounds ? [
          Math.min(bounds[0], point[0]), Math.min(bounds[1], point[1]),
          Math.max(bounds[2], point[0]), Math.max(bounds[3], point[1])
        ] : [point[0], point[1], point[0], point[1]];
      }
    }
    return bounds;
  }

  function translateStrokes(strokes, indexes, dx, dy) {
    if (!Array.isArray(strokes) || !Array.isArray(indexes)) return strokes;
    const x = Number(dx), y = Number(dy);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return strokes;
    const moveX = Math.round(x), moveY = Math.round(y);
    if (!moveX && !moveY) return strokes;
    const selected = new Set(indexes);
    if (!selected.size) return strokes;
    let changed = false;
    const result = strokes.map((stroke, index) => {
      if (!selected.has(index)) return stroke;
      const points = stroke.points.map(point => {
        const px = Math.max(0, Math.min(1000, point[0] + moveX));
        const py = Math.max(0, Math.min(1000, point[1] + moveY));
        if (px === point[0] && py === point[1]) return point;
        changed = true;
        return [px, py, ...point.slice(2)];
      });
      return { ...stroke, points };
    });
    return changed ? result : strokes;
  }

  function drawSelection(canvas, strokes, indexes, polygon) {
    const context = canvas?.getContext?.("2d");
    if (!context) return false;
    const bounds = selectionBounds(strokes, indexes);
    if (bounds) {
      const pad = 8;
      const x1 = Math.max(0, bounds[0] - pad) * canvas.width / 1000;
      const y1 = Math.max(0, bounds[1] - pad) * canvas.height / 1000;
      const x2 = Math.min(1000, bounds[2] + pad) * canvas.width / 1000;
      const y2 = Math.min(1000, bounds[3] + pad) * canvas.height / 1000;
      context.strokeStyle = "#2563eb";
      context.lineWidth = Math.max(1, canvas.width * 0.002);
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y1);
      context.lineTo(x2, y2);
      context.lineTo(x1, y2);
      context.lineTo(x1, y1);
      context.stroke();
    }
    if (Array.isArray(polygon) && polygon.length > 1) {
      const firstX = polygon[0][0] * canvas.width / 1000;
      const firstY = polygon[0][1] * canvas.height / 1000;
      context.strokeStyle = "#2563eb";
      context.lineWidth = Math.max(1, canvas.width * 0.002);
      context.beginPath();
      context.moveTo(firstX, firstY);
      for (let index = 1; index < polygon.length; index++)
        context.lineTo(polygon[index][0] * canvas.width / 1000, polygon[index][1] * canvas.height / 1000);
      if (polygon.length > 2) context.lineTo(firstX, firstY);
      context.stroke();
    }
    context.globalAlpha = 1;
    return true;
  }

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

  const ERASER_EPSILON = 1e-9;
  const clonePoint = point => point.slice();
  function interpolatePoint(a, b, t) {
    const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (Number.isFinite(a[2]) && Number.isFinite(b[2])) point.push(a[2] + (b[2] - a[2]) * t);
    return point;
  }
  // Intervalos do segmento fora do círculo, em coordenadas corrigidas pela proporção da página.
  function outsideIntervals(a, b, cx, cy, aspect, radius) {
    const dx = b[0] - a[0], dy = (b[1] - a[1]) * aspect;
    const ax = a[0] - cx, ay = (a[1] - cy) * aspect;
    const length = dx * dx + dy * dy;
    const distance = ax * ax + ay * ay - radius * radius;
    if (length === 0) return distance > 0 ? [[0, 1]] : [];
    const cross = 2 * (ax * dx + ay * dy);
    const discriminant = cross * cross - 4 * length * distance;
    if (discriminant <= 0) return [[0, 1]];
    const halfSpan = Math.sqrt(discriminant) / (2 * length);
    const center = -cross / (2 * length);
    const enter = Math.max(0, center - halfSpan);
    const exit = Math.min(1, center + halfSpan);
    if (exit - enter <= ERASER_EPSILON) return [[0, 1]];
    const intervals = [];
    if (enter > ERASER_EPSILON) intervals.push([0, enter]);
    if (exit < 1 - ERASER_EPSILON) intervals.push([exit, 1]);
    return intervals;
  }
  function eraseStroke(stroke, cx, cy, aspect, radius) {
    const points = stroke.points;
    if (points.length === 1) {
      const dx = points[0][0] - cx, dy = (points[0][1] - cy) * aspect;
      return dx * dx + dy * dy <= radius * radius ? [] : null;
    }
    const runs = [];
    let current = null;
    let changed = false;
    for (let index = 0; index < points.length - 1; index++) {
      const a = points[index], b = points[index + 1];
      const intervals = outsideIntervals(a, b, cx, cy, aspect, radius);
      if (intervals.length === 1 && intervals[0][0] === 0 && intervals[0][1] === 1) {
        if (!current) current = [clonePoint(a)];
        current.push(clonePoint(b));
        continue;
      }
      changed = true;
      for (const [start, end] of intervals) {
        const from = start === 0 ? clonePoint(a) : interpolatePoint(a, b, start);
        const to = end === 1 ? clonePoint(b) : interpolatePoint(a, b, end);
        if (start === 0 && current) current.push(to);
        else current = [from, to];
        if (end < 1) {
          runs.push(current);
          current = null;
        }
      }
      if (!intervals.length) current = null;
    }
    if (!changed) return null;
    if (current) runs.push(current);
    return runs.map(points => ({ ...stroke, points }));
  }
  // Recorta os traços tocados pelo círculo da borracha na largura proporcional da página.
  function eraseAt(strokes, [x, y], aspect, radius) {
    let changed = false;
    const result = [];
    for (const stroke of strokes) {
      const pieces = eraseStroke(stroke, x, y, aspect, radius + stroke.width * 500);
      if (pieces === null) result.push(stroke);
      else {
        changed = true;
        result.push(...pieces);
      }
    }
    return changed ? result : strokes;
  }

  globalThis.SoaaPdfInk = Object.freeze({ drawPdfInk, drawSelection, eraseAt, isShapeMode, normalizePdfInkStrokes, pdfInkStorageKey, pointInPolygon, selectStrokes, selectionBounds, serializePdfInk, shapePoints, translateStrokes });
})();
