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

  function insertionsFromSequence(sequence) {
    let afterPage = 0;
    const result = [];
    for (const entry of sequence) {
      if (entry.kind === "pdf") {
        afterPage = entry.page;
        continue;
      }
      result.push({
        id: entry.id, afterPage, title: entry.title, text: entry.text, strokes: entry.strokes
      });
    }
    return result;
  }

  function movePdfInsertion(items, count, id, direction) {
    const key = typeof id === "string" ? id.trim() : "";
    if (!key || (direction !== 1 && direction !== -1)) return null;
    const sequence = buildPdfPageSequence(count, normalizePdfInsertions(items, count));
    const index = sequence.findIndex(entry => entry.id === key);
    if (index < 0) return null;
    const target = index + direction;
    if (target < 0 || target >= sequence.length) return null;
    [sequence[index], sequence[target]] = [sequence[target], sequence[index]];
    return insertionsFromSequence(sequence);
  }

  function renamePdfInsertion(items, count, id, title) {
    const key = typeof id === "string" ? id.trim() : "";
    if (!key) return null;
    const normalized = normalizePdfInsertions(items, count);
    if (!normalized.some(item => item.id === key)) return null;
    const nextTitle = String(title ?? "").trim().slice(0, 150) || "Folha de resposta";
    return normalized.map(item => item.id === key ? {...item, title: nextTitle} : item);
  }

  function removePdfInsertion(items, count, id) {
    const key = typeof id === "string" ? id.trim() : "";
    if (!key) return null;
    const normalized = normalizePdfInsertions(items, count);
    const sequence = buildPdfPageSequence(count, normalized);
    const index = sequence.findIndex(entry => entry.id === key);
    if (index < 0) return null;
    const row = sequence[index];
    return {
      items: normalized.filter(item => item.id !== key),
      removed: {
        index,
        row: {
          id: row.id, afterPage: row.afterPage, title: row.title, text: row.text, strokes: row.strokes
        }
      }
    };
  }

  function restorePdfInsertion(items, count, removed) {
    if (!removed || !Number.isInteger(removed.index)) return null;
    const normalized = normalizePdfInsertions(items, count);
    const restored = normalizePdfInsertions([removed.row], count)[0];
    if (!restored || normalized.some(item => item.id === restored.id)) return null;
    const sequence = buildPdfPageSequence(count, normalized);
    if (removed.index < 0 || removed.index > sequence.length) return null;
    sequence.splice(removed.index, 0, {kind: "answer", ...restored});
    return insertionsFromSequence(sequence);
  }

  globalThis.SoaaPdfPages = Object.freeze({
    normalizePdfInsertions, buildPdfPageSequence, sequenceIndexForPdfPage, insertionStorageKey,
    renamePdfInsertion, movePdfInsertion, removePdfInsertion, restorePdfInsertion
  });
})();
