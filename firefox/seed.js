"use strict";
/* global SOAA, browser, selected, render */
(() => {
  const get = id => document.getElementById("seed-" + id);
  const saved = get("saved");
  const result = get("result");
  const status = get("status");
  const store = browser.storage.local;
  const validId = /^local-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  let trails = {};
  let editing = "";
  let draft;
  let generation = 0;

  function reset() {
    generation++;
    draft = null;
    result.hidden = true;
    status.textContent = "";
  }

  function busy(value) {
    for (const id of ["saved","preview","copy","export","cancel","title"]) get(id).disabled = value;
    get("open").disabled = value || !saved.value;
  }

  function populate(records, id) {
    trails = records;
    saved.replaceChildren(new Option("Nova trilha", ""));
    for (const [key, trail] of Object.entries(records)) {
      if (validId.test(key)) saved.add(new Option(trail.title + " · " + key.slice(-6), key));
    }
    saved.value = editing = id;
  }

  async function load() {
    busy(true);
    try {
      const {seedTrails = {}} = await store.get("seedTrails");
      populate(seedTrails, "");
    } catch (error) {
      status.textContent = "Falha ao carregar trilhas. Reabra a biblioteca. " + error.message;
    } finally {
      busy(false);
    }
  }

  function combine(lists, id) {
    const videos = new Map();
    let repeats = 0;
    for (const list of lists) {
      if (!Array.isArray(list?.videos) || !list.videos.length) throw Error("Selecione playlists disponíveis com vídeos.");
      if ([list.videoCount, list.totals?.videos].some(n => n != null && n !== list.videos.length)) {
        throw Error("Playlist incompleta. Atualize a origem antes de continuar.");
      }
      for (const video of list.videos) {
        if (typeof video?.id !== "string" || !/^[\w-]{1,64}$/.test(video.id) ||
            typeof video.title !== "string" || !video.title.trim()) {
          throw Error("Há aulas sem ID ou título válido. Atualize a playlist de origem.");
        }
        const found = videos.get(video.id);
        if (found) {
          repeats++;
          if (!found.sources.includes(list.id)) found.sources.push(list.id);
        } else {
          videos.set(video.id, {id:video.id, title:video.title, durationSeconds:video.durationSeconds,
            sources:[list.id]});
        }
      }
    }
    const [record] = SOAA.normalize([{id, title:lists.map(list => list.title).join(" → "), videos:[...videos.values()]}]);
    for (const video of record.videos) video.sourcePlaylistIds = videos.get(video.id).sources;
    return {record, repeats};
  }

  async function build(ids, id) {
    if (!Array.isArray(ids) || ids.length < 2) throw Error("Marque pelo menos duas playlists na ordem desejada.");
    if (new Set(ids).size !== ids.length || ids.some(key => typeof key !== "string" || !/^[\w-]{1,256}$/.test(key))) {
      throw Error("ID de origem inválido ou repetido.");
    }
    const all = new Map((await SOAA.getPlaylists()).map(list => [list.id,list]));
    return combine(ids.map(key => all.get(key)), id);
  }

  saved.onchange = () => {
    reset();
    editing = "";
    busy(false);
    if (saved.value) status.textContent = "Clique em Reabrir trilha para carregar a seleção salva.";
  };
  get("cancel").onclick = reset;
  document.getElementById("playlists").addEventListener("change", reset);

  async function preview(reopen) {
    reset();
    const token = generation;
    busy(true);
    try {
      if (saved.value && !reopen && saved.value !== editing) throw Error("Reabra a trilha ou escolha Nova trilha.");
      const ids = reopen ? trails[saved.value].ids : [...selected];
      const {record,repeats} = await build(ids, saved.value || "local-" + crypto.randomUUID());
      if (reopen) {
        selected.clear();
        for (const id of ids) selected.add(id);
        await render();
        editing = saved.value;
      }
      if (token !== generation) return;
      draft = {record, ids};
      get("order").textContent = record.title;
      get("title").value = editing ? trails[editing].title : record.title;
      get("videos").replaceChildren(...record.videos.map(video => {
        const item = document.createElement("li");
        item.textContent = video.title;
        return item;
      }));
      status.textContent = record.videos.length + " vídeos únicos · " + repeats +
        (repeats === 1 ? " repetição removida" : " repetições removidas");
      get("copy").hidden = !editing;
      get("export").textContent = editing ? "Atualizar e exportar JSON" : "Salvar e exportar JSON";
      get("action").textContent = editing
        ? "Atualizar mantém o identificador da trilha. Uma cópia recebe outro identificador."
        : "O nome e a ordem das playlists serão salvos neste navegador.";
      result.hidden = false;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy(false);
    }
  }

  async function save(copy) {
    if (!draft) return;
    const current = draft;
    const {record,ids} = current;
    const title = get("title").value.trim() || record.title;
    const id = copy ? "local-" + crypto.randomUUID() : record.id;
    busy(true);
    try {
      const check = await build(ids, id);
      const {seedTrails = {}} = await store.get("seedTrails");
      if (draft !== current || JSON.stringify(ids) !== JSON.stringify([...selected]) ||
          JSON.stringify(record.videos) !== JSON.stringify(check.record.videos)) {
        reset();
        throw Error("A seleção mudou. Gere outra prévia.");
      }
      // O Chromium pode devolver as chaves do objeto em outra ordem.
      const fields = ["title", "ids"];
      if (JSON.stringify(seedTrails[id], fields) !== JSON.stringify(trails[id], fields)) {
        throw Error("Outra aba alterou a trilha. Recarregue a biblioteca.");
      }
      seedTrails[id] = {title,ids};
      await store.set({seedTrails});
      populate(seedTrails, id);
      record.id = id;
      const playlist = {id, seedVersion:1, title, platform:"youtube", channel:null, url:"", silo:"",
        videoCount:record.videos.length, watchedCount:0, totalMinutes:record.totals.minutes, videos:record.videos};
      try {
        await SOAA.download({source:SOAA.SOURCE, version:SOAA.VERSION, exportedAt:new Date().toISOString(),
          silo:"", playlists:[playlist]}, SOAA.fileName("trilha", title.slice(0,80)));
        reset();
        status.textContent = "Trilha salva e download solicitado. As playlists originais foram preservadas.";
      } catch (error) {
        status.textContent = "Trilha salva. Falha na exportação: " + error.message;
      }
    } catch (error) {
      status.textContent = "Não foi possível salvar. " + error.message;
    } finally {
      busy(false);
    }
  }

  get("open").onclick = () => preview(true);
  get("preview").onclick = () => preview(false);
  get("export").onclick = () => save(false);
  get("copy").onclick = () => save(true);
  void load();
})();
