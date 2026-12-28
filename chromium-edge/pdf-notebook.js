"use strict";
(() => {
  const el = id => document.getElementById(id);
  const small = matchMedia("(max-width:850px)");
  const toggle = el("sidebar-toggle");
  const bookmark = el("bookmark");
  const note = el("page-note");
  const save = el("save-note");
  const state = el("note-state");
  const memory = new Map();
  let page, sequence, total, key, demo, jump, filtered = false, busy = false, currentBook = null;
  let entries = {}, revision = 0;
  const ref = n => sequence?.[n-1]?.id || sequence?.[n-1]?.page;
  const dirty = () => note.value !== (entries[ref(page)]?.note || "");
  function collapse(value) {
    document.body.classList.toggle("collapsed", value);
    toggle.setAttribute("aria-expanded", String(!value));
  }
  const tools = el("tools-toggle");
  function hideTools(value) {
    document.body.classList.toggle("tools-hidden", value);
    tools.setAttribute("aria-expanded", String(!value));
  }
  function resetLayout() { collapse(small.matches); hideTools(small.matches); }
  resetLayout();
  small.onchange = resetLayout;
  toggle.onclick = () => {
    if (small.matches) hideTools(true);
    collapse(!document.body.classList.contains("collapsed"));
  };
  tools.onclick = () => {
    if (small.matches) collapse(true);
    hideTools(!document.body.classList.contains("tools-hidden"));
  };
  el("fit").onclick = () => {
    const wide = document.body.classList.toggle("wide");
    el("fit").title = wide ? "Ver toda a página sem rolar" : "Ocupar 100% da largura livre entre as laterais";
    el("fit").textContent = wide ? "Página inteira" : "Preencher largura";
    window.scrollTo(0,0);
  };
  el("open-start").onclick = () => el("choose").click();

  function render() {
    bookmark.textContent = entries[ref(page)]?.star ? "★" : "☆";
    bookmark.setAttribute("aria-pressed", String(!!entries[ref(page)]?.star));
    el("note-title").textContent = "Nota da página " + page;
    el("notebook-position").textContent = "Posição no caderno: " + page + " de " + total;
    el("all-pages").setAttribute("aria-pressed", String(!filtered));
    el("saved-only").setAttribute("aria-pressed", String(filtered));
    const list = el("page-list");
    list.replaceChildren();
    const counters = new Map();
    const names = sequence.map(row => {
      if (!row.id) return "Página " + row.page;
      const n = (counters.get(row.afterPage) || 0) + 1;
      counters.set(row.afterPage,n);
      const label = row.title && row.title !== "Resolução" && row.title !== "Folha de resposta" ? row.title : "Extra " + n;
      return (row.afterPage === 0 ? "Início" : row.afterPage) + " · " + label;
    });
    const origin = el("origin-page");
    origin.classList.toggle("extra",!!sequence[page-1].id);
    if (sequence[page-1].id) origin.textContent = names[page-1] + " · adicionada";
    const pages = Array.from({length:total}, (_,i) => i+1).filter(n => !filtered || entries[ref(n)]?.star);
    if (!pages.length) list.textContent = "Use a estrela para favoritar uma página.";
    const fragment = document.createDocumentFragment();
    for (const n of pages) {
      const row = document.createElement("button");
      row.dataset.page = n;
      const number = document.createElement("b");
      number.textContent = n;
      const label = document.createElement("span");
      const source = sequence[n-1];
      const title = names[n-1];
      row.classList.toggle("extra",!!source.id);
      label.textContent = (entries[ref(n)]?.star ? "★ " : "") + title;
      if (entries[ref(n)]?.note) {
        const preview = document.createElement("small");
        preview.textContent = entries[ref(n)].note;
        label.append(preview);
      }
      row.title = "Caderno " + n + " · " + title;
      row.append(number, label);
      if (page === n) row.setAttribute("aria-current","page");
      fragment.append(row);
    }
    list.append(fragment);
    globalThis.pdfThumbnails?.sync?.(currentBook, list);
    const selected = list.querySelector("[aria-current]");
    if (selected) list.scrollTop = selected.offsetTop - list.offsetTop - list.clientHeight / 2;
  }
  el("page-list").onclick = event => {
    const row = event.target.closest("[data-page]");
    if (!row || busy) return;
    if (small.matches) collapse(true);
    if (+row.dataset.page !== page) jump(+row.dataset.page);
  };
  for (const id of ["all-pages","saved-only"]) el(id).onclick = () => {
    if (!page) return;
    filtered = id === "saved-only";
    render();
  };
  function lock(value) {
    busy = value;
    bookmark.disabled = note.disabled = value;
    save.disabled = value || !dirty();
  }
  note.oninput = () => {
    state.textContent = dirty() ? "Não salva" : "Sem alterações";
    save.disabled = !dirty();
  };
  async function persist(star) {
    if (busy) return;
    const next = {...entries};
    const item = {...entries[ref(page)]};
    if (star) item.star = !item.star;
    else item.note = note.value;
    if (item.star || item.note) next[ref(page)] = item;
    else delete next[ref(page)];
    lock(true);
    try {
      if (demo) memory.set(key,next);
      else {
        const {extensionDemoEnabled} = await browser.storage.local.get("extensionDemoEnabled");
        if (extensionDemoEnabled) throw Error("Modo alterado");
        await browser.storage.local.set({[key]:next});
      }
      entries = next;
      render();
      state.textContent = demo ? "Só nesta sessão" : dirty() ? "Nota não salva" :
        star ? "Favoritos salvos" : item.note ? "Nota salva" : "Nota removida";
    } catch {
      state.textContent = "Não foi possível salvar a nota. O texto continua aqui; tente novamente.";
    } finally { lock(false); }
  }
  bookmark.onclick = () => persist(true);
  save.onclick = () => persist(false);
  window.addEventListener("beforeunload", event => {
    if (dirty() || busy && page) { event.preventDefault(); event.returnValue = true; }
  });
  function refresh(book) {
    if (!page || !book) return;
    currentBook = book;
    sequence = book.sequence;
    total = sequence.length;
    render();
  }
  globalThis.pdfNotebook = {
    leave: () => !busy && pdfMedia.canLeave() && (globalThis.pdfText?.canLeave?.() ?? true) && (!dirty() || confirm("Descartar nota não salva?")),
    refresh,
    async open(book, number, navigate) {
      const token = ++revision;
      lock(true);
      note.value = "";
      await pdfMedia.open(book,number);
      await globalThis.pdfText?.open?.(book,number);
      await pdfRecent.track(book, number);
      const id = "pdf-notebook:" + book.key.slice(9);
      try {
        const data = await browser.storage.local.get([id,"extensionDemoEnabled"]);
        if (token !== revision) return;
        if (key !== id || book.sequence[number-1]?.id && !entries[book.sequence[number-1].id]?.star) filtered = false;
        key = id;
        demo = !!data.extensionDemoEnabled;
        page = number;
        jump = navigate;
        currentBook = book;
        sequence = book.sequence;
        total = sequence.length;
        entries = (demo ? memory.get(key) : data[key]) || {};
        note.value = entries[ref(page)]?.note || "";
        state.textContent = demo ? "Só nesta sessão" : "Neste navegador";
        render();
        lock(false);
      } catch {
        currentBook = null;
        page = null;
        busy = false;
        entries = {};
        note.value = "";
        el("page-list").textContent = "Caderno indisponível.";
        state.textContent = "Falha de leitura";
      }
    }
  };
})();
