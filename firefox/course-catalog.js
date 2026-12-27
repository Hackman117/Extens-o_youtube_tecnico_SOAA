"use strict";

(function exposeUniversityCourseCatalog(global) {
  const courses = [
    {
      university: "MIT OpenCourseWare",
      title: "6.002 · Circuitos e Eletrônica (Spring 2007)",
      subject: "Eletrônica",
      level: "Graduação",
      language: "Inglês",
      playlistId: "PL9F74AFA03AA06A11",
      courseUrl: "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/"
    },
    {
      university: "MIT OpenCourseWare",
      title: "18.06SC · Álgebra Linear (Fall 2011)",
      subject: "Matemática",
      level: "Graduação",
      language: "Inglês",
      playlistId: "PL221E2BBF13BECF6C",
      courseUrl: "https://ocw.mit.edu/courses/18-06sc-linear-algebra-fall-2011/"
    },
    {
      university: "Harvard · CS50",
      title: "CS50 · Introdução à Ciência da Computação (2021)",
      subject: "Computação",
      level: "Introdução",
      language: "Inglês",
      playlistId: "PLhQjrBD2T383f9scHRNYJkior2VvYjpSL",
      courseUrl: "https://cs50.harvard.edu/x/"
    },
    {
      university: "Harvard · CS50",
      title: "CS50P · Programação com Python",
      subject: "Computação",
      level: "Introdução",
      language: "Inglês",
      playlistId: "PLhQjrBD2T3817j24-GogXmWqO5Q5vYy0V",
      courseUrl: "https://cs50.harvard.edu/python/"
    }
  ];

  function normalizeSearch(value) {
    return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function createLink(label, url) {
    const link = document.createElement("a");
    link.className = "ghost";
    link.textContent = label;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function mount(root, onImport, onSearch) {
    if (!root || typeof onImport !== "function" || typeof onSearch !== "function") return false;
    const search = root.querySelector("#university-search");
    const subject = root.querySelector("#university-subject");
    const searchApi = root.querySelector("#university-search-api");
    const searchWeb = root.querySelector("#university-search-web");
    const status = root.querySelector("#university-search-status");
    const apiResults = root.querySelector("#youtube-playlist-results");
    const list = root.querySelector("#university-catalog-list");
    const empty = root.querySelector("#university-catalog-empty");
    if ([search, subject, searchApi, searchWeb, status, apiResults, list, empty].some((control) => !control)) return false;

    for (const value of [...new Set(courses.map((course) => course.subject))].sort()) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      subject.append(option);
    }

    function render() {
      const needle = normalizeSearch(search.value);
      const selectedSubject = subject.value;
      const visible = courses.filter((course) => {
        const courseText = normalizeSearch(`${course.university} ${course.title} ${course.subject} ${course.level} ${course.language}`);
        const matchesText = !needle || courseText.includes(needle);
        const matchesSubject = !selectedSubject || course.subject === selectedSubject;
        return matchesText && matchesSubject;
      });
      list.replaceChildren();
      empty.hidden = visible.length > 0;

      for (const course of visible) {
        const card = document.createElement("article");
        card.className = "university-course";
        const title = document.createElement("h3");
        title.textContent = course.title;
        const details = document.createElement("p");
        details.className = "muted small";
        details.textContent = `${course.university} · ${course.subject} · ${course.level} · ${course.language}`;
        const actions = document.createElement("div");
        actions.className = "university-course-actions";
        const playlistUrl = `https://www.youtube.com/playlist?list=${course.playlistId}`;
        const playlist = createLink("Abrir playlist", playlistUrl);
        const official = createLink("Programa oficial", course.courseUrl);
        const add = document.createElement("button");
        add.className = "primary";
        add.type = "button";
        add.dataset.action = "import";
        add.textContent = "Acompanhar na extensão";
        add.addEventListener("click", () => onImport(playlistUrl));
        actions.append(playlist, official, add);
        card.append(title, details, actions);
        list.append(card);
      }
    }

    search.addEventListener("input", render);
    subject.addEventListener("change", render);
    searchApi.addEventListener("click", async () => {
      const query = search.value.trim();
      apiResults.replaceChildren();
      if (!query) {
        status.textContent = "Digite uma matéria ou curso para pesquisar playlists.";
        status.hidden = false;
        search.focus();
        return;
      }
      searchApi.disabled = true;
      status.textContent = "Pesquisando playlists públicas…";
      status.hidden = false;
      try {
        const response = await onSearch(query);
        if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao pesquisar playlists.");
        const matches = Array.isArray(response.playlists) ? response.playlists : [];
        if (matches.length === 0) {
          status.textContent = "Nenhuma playlist pública encontrada para essa pesquisa.";
          return;
        }
        for (const item of matches) {
          const result = document.createElement("article");
          result.className = "youtube-search-result";
          const details = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = item.title || "Playlist";
          const channel = document.createElement("span");
          channel.className = "muted small";
          channel.textContent = `${item.channel || "Canal não informado"}${item.description ? ` · ${item.description}` : ""}`;
          const add = document.createElement("button");
          add.className = "primary";
          add.type = "button";
          add.dataset.action = "import-search-result";
          add.textContent = "Acompanhar playlist";
          add.addEventListener("click", () => onImport(item.url));
          details.append(title, channel);
          result.append(details, add);
          apiResults.append(result);
        }
        status.textContent = `${matches.length} playlist(s) encontrada(s). Escolha uma para importar e acompanhar.`;
      } catch (error) {
        status.textContent = String((error && error.message) || error || "Falha ao pesquisar playlists.");
      } finally {
        searchApi.disabled = false;
        status.hidden = false;
      }
    });
    searchWeb.addEventListener("click", () => {
      const query = search.value.trim();
      if (!query) {
        status.textContent = "Digite um curso ou matéria para pesquisar no YouTube.";
        status.hidden = false;
        search.focus();
        return;
      }
      const url = new URL("https://www.youtube.com/results");
      url.searchParams.set("search_query", `${query} university lecture playlist`);
      global.open(url.href, "_blank", "noopener,noreferrer");
      status.textContent = `Pesquisa aberta no YouTube: ${query}`;
      status.hidden = false;
    });
    render();
    return true;
  }

  global.SOAAUniversityCourseCatalog = { mount, entries: courses.map((course) => ({ ...course })) };
})(window);
