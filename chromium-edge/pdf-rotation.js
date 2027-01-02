"use strict";

(() => {
  const normalize = value => {
    const number = Number(value);
    if (!Number.isFinite(number) || number % 90 !== 0) return 0;
    return ((number % 360) + 360) % 360;
  };

  const next = value => normalize(normalize(value) + 90);

  const storageKey = hash =>
    typeof hash === "string" && hash.trim() ? "pdf-rotations:" + hash.trim() : "";

  function normalizeRotations(raw) {
    const result = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
    for (const [page, value] of Object.entries(raw)) {
      if (!/^[1-9]\d*$/.test(page)) continue;
      const rotation = normalize(value);
      if (rotation) result[page] = rotation;
    }
    return result;
  }

  function pageRotation(rotations, page) {
    if (!rotations || typeof rotations !== "object" || Array.isArray(rotations)) return 0;
    if (!Number.isInteger(page) || page < 1) return 0;
    return normalize(rotations[String(page)]);
  }

  function currentRotation() {
    const stage = document.getElementById("page-stage");
    return normalize(stage?.dataset?.rotation);
  }

  function clientToLocal(box, value, clientX, clientY) {
    const rotation = normalize(value);
    if (!box || !(box.width > 0) || !(box.height > 0)) return {x: 0, y: 0};
    const dx = clientX - box.left - box.width / 2;
    const dy = clientY - box.top - box.height / 2;
    let lx = dx;
    let ly = dy;
    if (rotation === 90) {
      lx = dy;
      ly = -dx;
    } else if (rotation === 180) {
      lx = -dx;
      ly = -dy;
    } else if (rotation === 270) {
      lx = -dy;
      ly = dx;
    }
    const width = rotation % 180 ? box.height : box.width;
    const height = rotation % 180 ? box.width : box.height;
    return {x: 0.5 + lx / width, y: 0.5 + ly / height};
  }

  function clientRectToLocal(box, value, rect) {
    const rotation = normalize(value);
    if (!box || !(box.width > 0) || !(box.height > 0) || !rect) return {x: 0, y: 0, w: 0, h: 0};
    const center = clientToLocal(box, rotation, rect.left + rect.width / 2, rect.top + rect.height / 2);
    const swapped = rotation % 180 !== 0;
    const w = swapped ? rect.height / box.height : rect.width / box.width;
    const h = swapped ? rect.width / box.width : rect.height / box.height;
    return {x: center.x - w / 2, y: center.y - h / 2, w, h};
  }

  function rotateCanvas(source, value) {
    const rotation = normalize(value);
    if (!rotation) return source;
    const canvas = document.createElement("canvas");
    const swapped = rotation % 180 !== 0;
    canvas.width = swapped ? source.height : source.width;
    canvas.height = swapped ? source.width : source.height;
    const context = canvas.getContext("2d");
    context.save();
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(source, -source.width / 2, -source.height / 2);
    context.restore();
    return canvas;
  }

  globalThis.SoaaPdfRotation = Object.freeze({
    normalize,
    next,
    storageKey,
    normalizeRotations,
    pageRotation,
    currentRotation,
    clientToLocal,
    clientRectToLocal,
    rotateCanvas
  });
})();
