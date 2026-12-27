"use strict";

(() => {
  function normalizePdfInsertions(items, count) {
    if (!Array.isArray(items) || !Number.isSafeInteger(count) || count < 1) return [];
    const seen = new Set();
    const result = [];
    for (const entry of items) {
      if (!entry || typeof entry.id !== "string" || !entry.id.trim() || seen.has(entry.id.trim())) continue;
      const {afterPage} = entry;
      if (!Number.isInteger(afterPage) || afterPage < 0 || afterPage > count) continue;
      const id = entry.id.trim();
      seen.add(id);
      result.push({
        id, afterPage,
        title: String(entry.title ?? "").trim().slice(0, 150) || "Folha de resposta",
        text: String(entry.text ?? "").trim().slice(0, 20000),
        strokes: Array.isArray(entry.strokes) ? entry.strokes.slice(0, 100) : []
      });
      if (result.length === 100) break;
    }
    return result;
  }

  function buildPdfPageSequence(count, items) {
    if (!Number.isSafeInteger(count) || count < 1) return [];
    const inserts = normalizePdfInsertions(items, count).sort((a,b) => a.afterPage - b.afterPage);
    const result = [];
    let i = 0;
    for (let page = 0; page <= count; page++) {
      if (page) result.push({kind:"pdf", page});
      while (inserts[i]?.afterPage === page) result.push({kind:"answer", ...inserts[i++]});
    }
    return result;
  }

  function sequenceIndexForPdfPage(sequence, page) {
    // Posição exibida ao leitor (base 1). Zero indica página ausente.
    return 1 + sequence.findIndex(entry => entry.kind === "pdf" && entry.page === page);
  }

  function insertionStorageKey(hash) {
    return typeof hash === "string" && hash.trim() ? "pdf-pages:" + hash.trim() : "";
  }

  globalThis.SoaaPdfPages = Object.freeze({
    normalizePdfInsertions, buildPdfPageSequence, sequenceIndexForPdfPage, insertionStorageKey
  });
})();
