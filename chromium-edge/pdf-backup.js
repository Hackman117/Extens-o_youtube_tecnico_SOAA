"use strict";
(() => {
  const BACKUP_TYPE = "soaa-pdf-notebook";
  const BACKUP_VERSION = 1;
  const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
  const ROTATIONS = [0, 90, 180, 270];
  const EXCERPT_STYLES = ["highlight", "underline", "strike"];
  const EXCERPT_COLORS = ["yellow", "green", "pink", "blue"];
  const normalizeRotation = value => ROTATIONS.includes(value) ? value : 0;
  const validCrop = value => {
    const x = value?.x, y = value?.y, w = value?.w, h = value?.h;
    return [x, y, w, h].every(Number.isFinite) &&
      [x >= 0, y >= 0, w > 0, h > 0, x + w <= 1 + 1e-9, y + h <= 1 + 1e-9].every(Boolean);
  };
  const normalizeCrop = value => validCrop(value)
    ? {x: value.x, y: value.y, w: value.w, h: value.h}
    : {x: 0, y: 0, w: 1, h: 1};
  const el = id => document.getElementById(id);
  let busy = false;
  let callbacks = {};

  const fail = message => {
    const error = Error(message);
    error.backupMessage = message;
    return error;
  };
  const bad = message => ({ ok: false, error: message });
  const ok = value => ({ ok: true, value });

  function formatBytes(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "—";
    if (number < 1024) return Math.round(number) + " B";
    const units = ["KB", "MB", "GB"];
    let size = number;
    let index = -1;
    do {
      size /= 1024;
      index++;
    } while (size >= 1024 && index < units.length - 1);
    return size.toFixed(1).replace(".", ",") + " " + units[index];
  }

  async function availableBytes() {
    try {
      if (typeof navigator.storage?.estimate !== "function") return null;
      const info = await navigator.storage.estimate();
      if (!Number.isFinite(info?.quota) || !Number.isFinite(info?.usage)) return null;
      const free = info.quota - info.usage;
      return free > 0 ? free : 0;
    } catch {
      return null;
    }
  }

  function localKeyKind(hash, key) {
    if (key === "pdf-page:" + hash) return "page";
    if (key === "pdf-pages:" + hash) return "pages";
    if (key === "pdf-notebook:" + hash) return "notebook";
    if (key === "pdf-tool-preferences:" + hash) return "prefs";
    if (key === "pdf-excerpts:" + hash) return "excerpts";
    if (key === "pdf-rotations:" + hash) return "rotations";
    const inkPrefix = "pdf-ink:" + hash + ":";
    if (key.startsWith(inkPrefix)) {
      const page = key.slice(inkPrefix.length);
      return /^[1-9]\d*$/.test(page) ? "ink" : "";
    }
    const answerPrefix = "pdf-answer-ink:pdf-page:" + hash + ":";
    if (key.startsWith(answerPrefix)) return key.length > answerPrefix.length ? "ink" : "";
    return "";
  }

  function shelfKeyFor(hash, key) {
    const base = "pdf-page:" + hash + ":";
    if (key.startsWith("media:" + base)) return key.length > ("media:" + base).length;
    if (key.startsWith("text:" + base)) return key.length > ("text:" + base).length;
    return false;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error("imagem"));
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(value) {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) throw Error("imagem");
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: "image/" + match[1] });
  }

  async function serializeShelfValue(key, value) {
    if (key.startsWith("text:")) {
      if (!value || typeof value !== "object" || !Array.isArray(value.items))
        throw fail("Caixa de texto inválida no caderno local.");
      return { items: value.items.map(item => ({ ...item })) };
    }
    if (!value || typeof value !== "object" || !Array.isArray(value.items))
      throw fail("Não foi possível ler as imagens do caderno.");
    const paper = value.paper === "lines" || value.paper === "grid" ? value.paper : "plain";
    const items = [];
    for (const item of value.items) {
      if (!item || typeof item !== "object" || !item.blob) throw fail("Imagem inválida no caderno local.");
      let image;
      try {
        image = await blobToDataUrl(item.blob);
      } catch {
        throw fail("Não foi possível ler uma imagem do caderno.");
      }
      items.push({ x: item.x, y: item.y, w: item.w, h: item.h, locked: item.locked === true, rotation: normalizeRotation(item.rotation), crop: normalizeCrop(item.crop), image });
    }
    return { paper, items };
  }

  async function collectBackup(book) {
    if (!book?.pagesReady || typeof book.meta?.fileHash !== "string") throw fail("Abra um PDF para exportar o backup.");
    const fileHash = book.meta.fileHash;
    const hash = fileHash.slice(7);
    const allLocal = await browser.storage.local.get(null);
    const local = {};
    for (const [key, value] of Object.entries(allLocal || {})) {
      if (localKeyKind(hash, key)) local[key] = value;
    }
    const shelf = {};
    for (const key of await pdfShelf.keys()) {
      if (!shelfKeyFor(hash, key)) continue;
      const value = await pdfShelf.read(key);
      shelf[key] = await serializeShelfValue(key, value);
    }
    return {
      type: BACKUP_TYPE,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      fileHash,
      title: typeof book.meta.title === "string" ? book.meta.title : "Documento",
      totalPages: book.doc.numPages,
      local,
      shelf
    };
  }

  function validateExcerptsData(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    return Object.entries(value).every(([page, list]) =>
      /^[1-9]\d*$/.test(page) && Array.isArray(list) && list.every(entry =>
        entry && typeof entry === "object" && !Array.isArray(entry) &&
        typeof entry.id === "string" && typeof entry.text === "string" && Array.isArray(entry.rects) &&
        (entry.style === undefined || EXCERPT_STYLES.includes(entry.style)) &&
        (entry.color === undefined || EXCERPT_COLORS.includes(entry.color)) &&
        entry.rects.every(rect => rect && typeof rect === "object" && !Array.isArray(rect) &&
          ["x", "y", "w", "h"].every(name => Number.isFinite(rect[name])))));
  }

  function validateLocalValue(kind, value) {
    if (kind === "page") return Number.isInteger(value) && value >= 1 ? ok(value) : bad("Página inválida no backup.");
    if (kind === "pages") return Array.isArray(value) ? ok(value) : bad("Folhas extras inválidas no backup.");
    if (kind === "notebook") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return bad("Notas inválidas no backup.");
      return ok(value);
    }
    if (kind === "prefs") {
      if (!value || typeof value !== "object" || Array.isArray(value))
        return bad("Preferências de ferramenta inválidas no backup.");
      return ok(value);
    }
    if (kind === "excerpts") {
      return validateExcerptsData(value) ? ok(value) : bad("Trechos destacados inválidos no backup.");
    }
    if (kind === "rotations") {
      if (!value || typeof value !== "object" || Array.isArray(value))
        return bad("Rotação inválida no backup.");
      const valid = Object.entries(value).every(([page, rotation]) =>
        /^[1-9]\d*$/.test(page) && (rotation === 90 || rotation === 180 || rotation === 270));
      return valid ? ok(value) : bad("Rotação inválida no backup.");
    }
    return Array.isArray(value) ? ok(value) : bad("Tinta inválida no backup.");
  }

  function validateShelfValue(key, value) {
    if (key.startsWith("text:")) {
      if (!value || typeof value !== "object" || !Array.isArray(value.items))
        return bad("Caixa de texto inválida no backup.");
      return ok({ items: value.items.map(item => ({ ...item })) });
    }
    if (!value || typeof value !== "object" || !Array.isArray(value.items) || value.items.length > 10)
      return bad("Imagem inválida no backup.");
    const paper = value.paper === "lines" || value.paper === "grid" ? value.paper : "plain";
    const items = [];
    for (const item of value.items) {
      if (!item || typeof item !== "object" || Array.isArray(item) ||
          typeof item.image !== "string" ||
          (item.locked !== undefined && typeof item.locked !== "boolean") ||
          (item.rotation !== undefined && !ROTATIONS.includes(item.rotation)) ||
          (item.crop !== undefined && !validCrop(item.crop)) ||
          !["x", "y", "w", "h"].every(name => Number.isFinite(item[name])))
        return bad("Imagem inválida no backup.");
      let blob;
      try {
        blob = dataUrlToBlob(item.image);
      } catch {
        return bad("Imagem corrompida no backup.");
      }
      items.push({ x: item.x, y: item.y, w: item.w, h: item.h, locked: item.locked === true, rotation: normalizeRotation(item.rotation), crop: normalizeCrop(item.crop), blob });
    }
    return ok({ paper, items });
  }

  function validateBackup(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad("Arquivo de backup inválido.");
    if (raw.type !== BACKUP_TYPE) return bad("Arquivo não é um backup de caderno do SOAA.");
    if (raw.version !== BACKUP_VERSION) return bad("Versão de backup não suportada.");
    if (typeof raw.fileHash !== "string" || !/^sha256:[0-9a-f]{64}$/.test(raw.fileHash))
      return bad("Identificador do PDF inválido no backup.");
    if (!raw.local || typeof raw.local !== "object" || Array.isArray(raw.local))
      return bad("Dados locais inválidos no backup.");
    if (!raw.shelf || typeof raw.shelf !== "object" || Array.isArray(raw.shelf))
      return bad("Imagens ou textos inválidos no backup.");
    const hash = raw.fileHash.slice(7);
    const local = {};
    for (const [key, value] of Object.entries(raw.local)) {
      const kind = localKeyKind(hash, key);
      if (!kind) return bad("O backup contém uma chave não permitida.");
      const checked = validateLocalValue(kind, value);
      if (!checked.ok) return checked;
      local[key] = checked.value;
    }
    const shelf = {};
    for (const [key, value] of Object.entries(raw.shelf)) {
      if (!shelfKeyFor(hash, key)) return bad("O backup contém uma imagem ou texto não permitido.");
      const checked = validateShelfValue(key, value);
      if (!checked.ok) return checked;
      shelf[key] = checked.value;
    }
    return { ok: true, backup: { fileHash: raw.fileHash, local }, shelf };
  }

  async function applyBackup(backup, shelfValues) {
    const hash = backup.fileHash.slice(7);
    const previousLocalAll = await browser.storage.local.get(null);
    const previousLocal = {};
    for (const [key, value] of Object.entries(previousLocalAll || {})) {
      if (localKeyKind(hash, key)) previousLocal[key] = value;
    }
    const previousShelfKeys = (await pdfShelf.keys()).filter(key => shelfKeyFor(hash, key));
    const previousShelf = {};
    for (const key of previousShelfKeys) previousShelf[key] = await pdfShelf.read(key);
    const removeLocal = Object.keys(previousLocal).filter(key => !(key in backup.local));
    const removeShelf = previousShelfKeys.filter(key => !(key in shelfValues));
    try {
      await browser.storage.local.remove(removeLocal);
      await browser.storage.local.set(backup.local);
      for (const key of removeShelf) await pdfShelf.remove(key);
      for (const [key, value] of Object.entries(shelfValues)) await pdfShelf.put(key, value);
    } catch {
      let restored = true;
      try {
        await browser.storage.local.remove(Object.keys(backup.local));
        await browser.storage.local.set(previousLocal);
        for (const key of Object.keys(shelfValues)) await pdfShelf.remove(key);
        for (const [key, value] of Object.entries(previousShelf)) await pdfShelf.put(key, value);
      } catch {
        restored = false;
      }
      throw fail(restored
        ? "Não foi possível restaurar o backup. As anotações anteriores foram mantidas."
        : "Não foi possível restaurar o backup nem reverter todas as alterações. Verifique o armazenamento.");
    }
  }

  function refreshControls() {
    const book = callbacks.getBook?.();
    el("export-backup").disabled = busy || !book?.pagesReady;
    el("import-backup").disabled = busy;
  }

  async function refreshSpace() {
    const available = await availableBytes();
    el("backup-space").textContent = available === null
      ? "Espaço disponível: não informado pelo navegador."
      : "Espaço disponível: " + formatBytes(available) + ".";
  }

  async function exportBackup() {
    if (busy) return;
    const book = callbacks.getBook?.();
    if (!book?.pagesReady) {
      el("backup-state").textContent = "Abra um PDF para exportar o backup.";
      return;
    }
    busy = true;
    refreshControls();
    el("backup-state").textContent = "Preparando backup…";
    try {
      const state = await browser.storage.local.get("extensionDemoEnabled");
      if (state.extensionDemoEnabled) {
        el("backup-state").textContent = "Modo demo: backup indisponível.";
        return;
      }
      const backup = await collectBackup(book);
      const content = JSON.stringify(backup);
      const blob = new Blob([content], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "backup-soaa-" + book.meta.fileHash.slice(7, 19) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      await refreshSpace();
      el("backup-state").textContent = "Backup pronto: " + formatBytes(blob.size) + ".";
    } catch (error) {
      el("backup-state").textContent = error?.backupMessage ||
        "Não foi possível exportar o backup. Verifique o armazenamento local.";
    } finally {
      busy = false;
      refreshControls();
    }
  }

  async function restoreBackup(file) {
    if (!file || busy) return;
    busy = true;
    refreshControls();
    el("backup-state").textContent = "Lendo backup…";
    const size = file.size;
    try {
      const state = await browser.storage.local.get("extensionDemoEnabled");
      if (state.extensionDemoEnabled) {
        el("backup-state").textContent = "Modo demo: backup indisponível.";
        return;
      }
      if (size > MAX_BACKUP_BYTES) {
        throw fail("Backup muito grande (" + formatBytes(size) + "). O limite é " +
          formatBytes(MAX_BACKUP_BYTES) + ".");
      }
      let text;
      try {
        text = await file.text();
      } catch {
        throw fail("Não foi possível ler o arquivo de backup.");
      }
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        throw fail("Arquivo de backup inválido: não é um JSON válido.");
      }
      const checked = validateBackup(raw);
      if (!checked.ok) throw fail(checked.error);
      const book = callbacks.getBook?.();
      if (book?.pagesReady && book.meta?.fileHash !== checked.backup.fileHash)
        throw fail("Este backup pertence a outro PDF. Abra o mesmo arquivo antes de restaurar.");
      if (!confirm("Restaurar este backup? As anotações locais deste PDF serão substituídas.")) {
        el("backup-state").textContent = "Restauração cancelada.";
        return;
      }
      const available = await availableBytes();
      if (available !== null && size > available) {
        throw fail("Espaço insuficiente: o backup precisa de " + formatBytes(size) +
          " e há " + formatBytes(available) + " disponíveis.");
      }
      await applyBackup(checked.backup, checked.shelf);
      const openBook = callbacks.getBook?.();
      if (openBook?.pagesReady && openBook.meta?.fileHash === checked.backup.fileHash) {
        try {
          await callbacks.reload?.();
        } catch {
          // Os dados já foram restaurados; a recarga visual é apenas uma conveniência.
        }
      }
      await refreshSpace();
      const suffix = openBook?.pagesReady ? "" : " Abra o mesmo PDF para ver o caderno.";
      el("backup-state").textContent = "Backup restaurado: " + formatBytes(size) + "." + suffix;
    } catch (error) {
      el("backup-state").textContent = error?.backupMessage ||
        "Não foi possível restaurar o backup. Verifique o armazenamento local.";
    } finally {
      busy = false;
      refreshControls();
    }
  }

  globalThis.pdfBackup = {
    connect(next) {
      callbacks = next || {};
      refreshControls();
    },
    refresh: refreshControls,
    exportBackup,
    restoreBackup,
    validateBackup,
    formatBytes,
    availableBytes,
    MAX_BACKUP_BYTES
  };

  el("export-backup").onclick = () => { void exportBackup(); };
  el("import-backup").onclick = () => {
    if (!busy) el("backup-file").click();
  };
  el("backup-file").onchange = event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) void restoreBackup(file);
  };
  refreshControls();
  void refreshSpace();
})();
