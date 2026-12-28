"use strict";

(() => {
  const root = document.getElementById("daily");
  const date = at => new Date(at).toLocaleDateString("pt-BR");
  const clock = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  let day = date(Date.now());
  let undo;
  const group = p => JSON.stringify([p.subjectId, p.roadmapId, p.containerName]);
  const key = p => JSON.stringify([day, group(p), p.videoId]);

  function add(parent, tag, label) {
    const element = document.createElement(tag);
    element.textContent = label;
    parent.append(element);
    return element;
  }

  function action(parent, label, run) {
    add(parent, "button", label).onclick = async () => {
      try { await run(); }
      catch { add(root, "p", "Não foi possível concluir a ação. Tente novamente.").role = "alert"; }
    };
  }

  function resume(parent, label, point) {
    if (!point || point.archived) return;
    action(parent, label, () => {
      const url = new URL("https://www.youtube.com/watch");
      url.searchParams.set("v", point.videoId);
      if (point.playlistId) {
        url.searchParams.set("list", point.playlistId);
        if (point.index) url.searchParams.set("index", point.index);
      }
      url.searchParams.set("t", point.seconds + "s");
      return browser.tabs.create({ url: url.href });
    });
  }

  async function render() {
    const { dailyPoints = [], dailyHidden = [], playlists = [], extensionDemoEnabled } =
      await browser.storage.local.get(["dailyPoints", "dailyHidden", "playlists", "extensionDemoEnabled"]);
    root.replaceChildren();
    add(root, "h2", "Aulas do dia");
    if (extensionDemoEnabled) {
      add(root, "p", "Agenda pessoal indisponível no modo demo.");
      return;
    }
    const points = [...dailyPoints].sort((a,b) => b.at - a.at);
    for (const p of points) {
      if (!p.occurrence) continue;
      const videos = playlists.find(list => list.id === p.playlistId)?.videos;
      if (!videos) continue;
      let count = 0;
      const index = videos.findIndex(v => v.id === p.videoId && ++count === p.occurrence);
      p.archived = index < 0;
      p.index = index + 1;
      p.total = videos.length;
    }
    const picker = add(root, "select", "");
    picker.setAttribute("aria-label", "Dia de estudo");
    for (const value of new Set([date(Date.now()), ...points.map(p => date(p.at))])) {
      add(picker, "option", value);
    }
    picker.value = day;
    picker.onchange = () => { day = picker.value; undo = null; refresh(); };
    const rows = new Map();
    for (const p of points) {
      if (date(p.at) === day && !rows.has(key(p))) rows.set(key(p), p);
    }
    const visible = [...rows.keys()].filter(k => !dailyHidden.includes(k));
    async function change(next) {
      await browser.storage.local.set({ dailyHidden: next.slice(-2000) });
      undo = dailyHidden;
      await render();
    }
    function remove(keys) {
      if (confirm("Remover da agenda de " + day + "? O progresso será preservado.")) {
        return change([...dailyHidden, ...keys]);
      }
    }
    if (visible.length) action(root, "Limpar lista do dia", () => remove(visible));
    else add(root, "p", "Nenhuma aula na agenda deste dia.");
    if (undo) action(root, "Desfazer", async () => {
      await browser.storage.local.set({ dailyHidden: undo });
      undo = null;
      await render();
    });
    for (const [id, p] of rows) {
      const card = add(root, "details", "");
      card.style.width = "100%";
      const summary = add(card, "summary", (p.title || p.videoId) + " · Matéria " + p.subjectId +
        (p.roadmapId ? " · Curso " + p.roadmapId : "") + " · " + clock(p.seconds) +
        (p.durationSeconds ? " / " + clock(p.durationSeconds) : "") + " · " + new Date(p.at).toLocaleTimeString("pt-BR"));
      if (dailyHidden.includes(id)) {
        summary.prepend("Removida · ");
        action(card, "Adicionar novamente", () => change(dailyHidden.filter(k => k !== id)));
        continue;
      }
      const related = points.filter(q => group(q) === group(p));
      const video = related.filter(q => q.videoId === p.videoId);
      if (p.archived) add(card, "p", "Aula arquivada · histórico preservado");
      resume(card, "Continuar aula", p);
      resume(card, "Continuar videoaula", video.find(q => !q.playlistId));
      for (const list of new Set(video.map(q => q.playlistId).filter(Boolean))) {
        const last = related.find(q => q.playlistId === list && !q.archived);
        if (!last) continue;
        add(card, "p", (last.playlistTitle || list) + (last.index ? " · Aula " + last.index : "") +
          (last.total ? " de " + last.total : "") + " · " + (last.title || last.videoId) + " · " + clock(last.seconds));
        resume(card, "Continuar playlist", last);
      }
      action(card, day === date(Date.now()) ? "Remover de hoje" : "Remover deste dia", () => remove([id]));
    }
  }
  function refresh() {
    render().catch(() => { root.textContent = "Não foi possível abrir a agenda."; });
  }
  refresh();
})();
