"use strict";

(() => {
  const KEY = "export-folder";
  const el = id => document.getElementById(id);
  const pick = el("pick-folder");
  const reset = el("reset-folder");
  const state = el("folder-state");
  const supported = typeof window.showDirectoryPicker === "function";
  let handle = null;

  const message = text => { state.textContent = text; };
  const folderLabel = () => handle ? "Pasta de destino: " + handle.name : "Downloads do navegador";

  function controls() {
    pick.disabled = !supported;
    reset.disabled = !handle;
    if (!handle && !supported) return message("Downloads do navegador. Este navegador não permite escolher pasta.");
    message(folderLabel());
  }

  async function load() {
    controls();
    try {
      const saved = await pdfShelf.read(KEY);
      if (saved && saved.kind === "directory" && typeof saved.name === "string") {
        handle = saved;
        controls();
      }
    } catch {
      message("Não foi possível ler a pasta salva. Usando Downloads.");
    }
  }

  async function choose() {
    if (!supported) return;
    try {
      const selected = await window.showDirectoryPicker({id:"soaa-pdf-exports", mode:"readwrite"});
      if (!selected || selected.kind !== "directory" || typeof selected.name !== "string") throw Error("pasta inválida");
      handle = selected;
      controls();
      try {
        await pdfShelf.put(KEY, handle);
      } catch {
        message("Pasta selecionada só nesta sessão. Não foi possível memorizá-la.");
      }
    } catch (error) {
      message(error?.name === "AbortError" ? "Seleção de pasta cancelada." : "Não foi possível selecionar a pasta.");
    }
  }

  async function resetFolder() {
    if (!handle) return;
    const previous = handle;
    handle = null;
    controls();
    try {
      await pdfShelf.remove(KEY);
    } catch {
      handle = previous;
      controls();
      message("Não foi possível remover a pasta salva.");
    }
  }

  async function save(blob, filename) {
    if (!handle) return "download";
    const name = handle.name;
    try {
      const permission = await handle.queryPermission({mode:"readwrite"});
      if (permission !== "granted" && await handle.requestPermission({mode:"readwrite"}) !== "granted") {
        message("Permissão negada para a pasta " + name + ". O arquivo foi baixado para Downloads.");
        return "fallback";
      }
      const file = await handle.getFileHandle(filename, {create:true});
      const writable = await file.createWritable();
      await writable.write(blob);
      await writable.close();
      message(filename + " salvo em " + name + ".");
      return "folder";
    } catch {
      message("Falha ao salvar em " + name + ". O arquivo foi baixado para Downloads.");
      return "fallback";
    }
  }

  pick.onclick = () => { void choose(); };
  reset.onclick = () => { void resetFolder(); };
  globalThis.pdfExport = {save, folderName: () => handle ? handle.name : null};
  void load();
})();
