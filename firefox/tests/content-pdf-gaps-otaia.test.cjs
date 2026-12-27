"use strict";

/**
 * Recorte exclusivo otaia — ramos nunca executados de `content-pdf.js`
 * (medição anterior do `node --test --experimental-test-coverage`:
 * 100% linhas, 100% funções e entre 96,34% e 97,56% de branches).
 *
 * Diferente da suíte vizinha, este arquivo monta a aba de PDF num jsdom real e
 * carrega o script com `vm.runInContext(..., dom.getInternalVMContext())`,
 * como o navegador faz: os gatilhos são eventos reais (`scroll`, `hashchange`,
 * `pagehide`, `DOMContentLoaded`), mutações reais do DOM (vistas pelo
 * `MutationObserver` do jsdom) e cliques reais nos botões dentro do shadow root
 * fechado. Nenhuma espera depende de contar microtasks: toda espera é por
 * condição, com limite e mensagem de falha.
 *
 * As asserções são sempre de efeito observável — payload entregue ao runtime,
 * texto do `<small id="status">`, campo limpo, `location.hash`, quantidade de
 * ouvintes registrados e quantidade de painéis no documento.
 */

const { afterEach, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const nodeCrypto = require("node:crypto").webcrypto;
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { TextEncoder } = require("node:util");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const scriptPath = path.join(root, "content-pdf.js");
const ID_DRAWER = "soaa-pdf-note-drawer";
const URL_PADRAO = "https://books.example/Curso%20de%20Calculo.pdf?token=segredo&edition=2#page=3";
const URL_LIMPA = "https://books.example/Curso%20de%20Calculo.pdf?edition=2";

/** Deixa a resposta do registro pendente, como uma porta de background lenta. */
const EM_TRANSITO = Symbol("resposta em transito");

const janelas = [];

const RESPOSTAS_PADRAO = {
  "soaa:study:pdf-register": { ok: true, material: { id: 7 } },
  "soaa:study:pdf-progress": { ok: true },
  "soaa:study:pdf-note": { ok: true }
};

/** Volta da fila de tarefas, às vezes com 1 ms de descanso para a thread pool. */
const voltar = (rodada) => new Promise((resolve) => (rodada % 4 === 3 ? setTimeout(resolve, 1) : setImmediate(resolve)));

/** Espera por condição até `rodadas` voltas; a `acao` é repetida a cada volta. */
const esperarAte = async (condicao, mensagem, acao = null, rodadas = 240) => {
  for (let rodada = 0; rodada < rodadas; rodada += 1) {
    if (condicao()) return;
    if (acao) acao();
    await voltar(rodada);
  }
  assert.equal(condicao(), true, mensagem);
};

/**
 * Espera por uma condição assíncrona (lê a resposta de uma mensagem do
 * content script) — usada para saber que o checkpoint anterior terminou.
 */
const esperarAteAsync = async (condicao, mensagem, rodadas = 240) => {
  for (let rodada = 0; rodada < rodadas; rodada += 1) {
    if (await condicao()) return;
    await voltar(rodada);
  }
  assert.fail(mensagem);
};

/** Drena a fila de tarefas; só usado em asserções negativas, após uma condição já aguardada. */
const drenar = async (rodadas = 12) => {
  for (let rodada = 0; rodada < rodadas; rodada += 1) {
    await voltar(rodada);
  }
};

const sha256 = async (texto) => {
  const buffer = await nodeCrypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return `sha256:${[...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

/**
 * Monta uma aba real de visualizador de PDF. `pages` descreve os elementos
 * `.page[data-page-number]` com o retângulo de cada um; mexer em
 * `layout[i].top` simula a rolagem do viewer e mexer em
 * `setAttribute("data-page-number", ...)` é a renumeração vista pelo
 * MutationObserver.
 */
function montarPagina({
  href = URL_PADRAO,
  title = "Curso de Calculo - PDF.js Viewer",
  embeds = "",
  pages = [],
  viewportHeight = 800,
  scrollY = 640.4,
  readyState = "complete",
  visibility = "visible",
  withoutBody = false,
  existingDrawer = false,
  digestFails = false,
  responses = {},
  loads = 1
} = {}) {
  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));

  const corpo = [
    existingDrawer ? `<aside id="${ID_DRAWER}" data-marca="original"></aside>` : "",
    embeds,
    ...pages.map((page, index) => `<div class="page" id="pg${index + 1}" data-page-number="${page.number}"></div>`)
  ].join("");
  const dom = new JSDOM(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title></head><body>${corpo}</body></html>`,
    { url: href, runScripts: "outside-only", virtualConsole }
  );
  janelas.push(dom);
  const { window } = dom;
  const document = window.document;

  let rolagem = scrollY;
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => viewportHeight });
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => rolagem });
  Object.defineProperty(window, "pageYOffset", { configurable: true, get: () => rolagem });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Object.defineProperty(document, "readyState", { configurable: true, get: () => readyState });
  Object.defineProperty(window, "crypto", {
    configurable: true,
    value: digestFails ? { subtle: { digest: () => Promise.reject(new Error("Web Crypto indisponível")) } } : nodeCrypto
  });
  Object.defineProperty(window, "TextEncoder", { configurable: true, value: TextEncoder });

  const scrollCalls = [];
  Object.defineProperty(window, "scrollTo", {
    configurable: true,
    writable: true,
    value: (options) => { scrollCalls.push(options); }
  });

  /** `scrollIntoView` não existe no jsdom: o spy devolve o alvo e a opção reais. */
  const scrolledIntoView = [];
  Object.defineProperty(window.HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value(options) { scrolledIntoView.push({ element: this, options }); }
  });

  /** O drawer usa shadow root fechado; este espião entrega a raiz ao teste. */
  const shadowRoots = [];
  const attachShadowOriginal = window.Element.prototype.attachShadow;
  Object.defineProperty(window.Element.prototype, "attachShadow", {
    configurable: true,
    writable: true,
    value(options) {
      const root = attachShadowOriginal.call(this, options);
      shadowRoots.push(root);
      return root;
    }
  });

  const intervals = [];
  const clearedIntervals = [];
  Object.defineProperty(window, "setInterval", {
    configurable: true,
    writable: true,
    value(callback, delay) {
      intervals.push({ callback, delay });
      return intervals.length;
    }
  });
  Object.defineProperty(window, "clearInterval", {
    configurable: true,
    writable: true,
    value(id) { clearedIntervals.push(id); }
  });

  const messages = [];
  const resolvers = [];
  const ouvintes = [];
  let listenerCount = 0;
  const browser = {
    runtime: {
      onMessage: {
        addListener(callback) {
          listenerCount += 1;
          ouvintes.push(callback);
        },
        removeListener(callback) {
          const index = ouvintes.indexOf(callback);
          if (index !== -1) {
            ouvintes.splice(index, 1);
            listenerCount -= 1;
          }
        }
      },
      sendMessage(message) {
        messages.push(message);
        const configurada = Object.prototype.hasOwnProperty.call(responses, message.type)
          ? responses[message.type]
          : RESPOSTAS_PADRAO[message.type] ?? { ok: true };
        const valor = typeof configurada === "function" ? configurada(message) : configurada;
        if (valor === EM_TRANSITO) return new Promise((resolve) => { resolvers.push(resolve); });
        if (valor instanceof Error) return Promise.reject(valor);
        return Promise.resolve(valor);
      }
    }
  };
  window.browser = browser;

  const contexto = dom.getInternalVMContext();
  const fonte = fs.readFileSync(scriptPath, "utf8");

  pages.forEach((page, index) => {
    const element = document.querySelectorAll(".page")[index];
    if (!element) return;
    Object.defineProperty(element, "getBoundingClientRect", {
      configurable: true,
      writable: true,
      value: () => {
        const bottom = page.bottom ?? page.top + 700;
        return { top: page.top, bottom, left: 0, right: 700, width: 700, height: bottom - page.top, x: 0, y: page.top };
      }
    });
  });

  const paginaElementos = () => [...document.querySelectorAll(".page")];
  if (withoutBody) {
    for (const no of [...document.body.childNodes]) document.documentElement.append(no);
    document.body.remove();
  }
  for (let carga = 0; carga < loads; carga += 1) {
    vm.runInContext(fonte, contexto, { filename: scriptPath });
  }

  const drawer = () => shadowRoots.at(-1) ?? null;
  const campo = (id) => drawer()?.getElementById(id) ?? null;

  const ctx = {
    dom,
    window,
    document,
    layout: pages,
    messages,
    resolvers,
    errors,
    intervals,
    clearedIntervals,
    scrollCalls,
    scrolledIntoView,
    shadowRoots,
    listenerCount: () => listenerCount,
    paginas: paginaElementos,
    asides: () => [...document.querySelectorAll(`#${ID_DRAWER}`)],
    tipos: () => messages.map((message) => message.type),
    ultimo: () => messages.at(-1)?.payload,
    drawer,
    campo,
    status: () => campo("status")?.textContent ?? "",
    nota: () => campo("note")?.value ?? "",
    fire: (type) => window.dispatchEvent(new window.Event(type)),
    fireOnDocument: (type) => document.dispatchEvent(new window.Event(type)),
    setVisibility: (value) => { visibility = value; },
    setScrollY: (value) => { rolagem = value; },
    metadata: async () => ctx.pedir({ type: "soaa:pdf:metadata" }),
    async pedir(message) {
      assert.ok(ouvintes.length > 0, "o content script instalou pelo menos um ouvinte de mensagens");
      const respostas = ouvintes.map((ouvinte) => {
        let resposta;
        const retorno = ouvinte(message, {}, (valor) => { resposta = valor; });
        assert.notEqual(typeof retorno?.then, "function", "ouvinte MV3 não deve depender de Promise retornada");
        return resposta;
      });
      return respostas[0];
    },
    /** Digita a nota, clica em Salvar e espera o ciclo de ida e volta. */
    async salvar(texto) {
      const antes = messages.length;
      campo("note").value = texto;
      campo("status").textContent = "";
      campo("save").click();
      await esperarAte(() => messages.length > antes, "a nota foi entregue ao runtime");
      await esperarAte(() => ctx.status() !== "", "o painel mostrou o resultado do salvamento");
    }
  };
  return ctx;
}

afterEach(() => {
  for (const janela of janelas) {
    try {
      janela.window.close();
    } catch {
      /* janela já fechada */
    }
  }
  janelas.length = 0;
});

describe("content-pdf.js — recarga e reconhecimento do PDF (otaia)", () => {
  it("carrega uma única vez no mesmo contexto sem duplicar ouvinte nem painel", async () => {
    const page = montarPagina({ loads: 2 });
    assert.equal(page.window.__soaaPdfTrackerLoaded, true, "a marca de carregamento fica ativa no contexto");
    await esperarAte(() => page.messages.length === 1, "o primeiro carregamento registrou o PDF");

    assert.equal(page.listenerCount(), 1, "a segunda carga não pode registrar outro ouvinte de mensagens");
    assert.equal(page.asides().length, 1, "a segunda carga não pode abrir um segundo painel");
    assert.equal(page.shadowRoots.length, 1, "existe um único shadow root no documento");
    assert.equal(page.drawer().querySelectorAll("button").length, 2, "o painel real tem fechar e salvar");
    assert.equal(page.ultimo().sourceUrl, URL_LIMPA);

    await drenar();
    assert.equal(page.messages.length, 1, "recarregar o script não reenvia o registro");
    assert.equal((await page.metadata()).fileName, "Curso de Calculo.pdf", "o único ouvinte instalado continua respondendo");
  });

  it("reconhece o PDF embutido mesmo quando a própria página não é um .pdf", async () => {
    const page = montarPagina({
      href: "https://viewer.example/leitor?edition=2",
      title: "Leitor da editora",
      embeds: '<embed type="application/pdf"><object data="arquivos/livro.pdf"></object><iframe src="capitulos/cap1.pdf?page=2"></iframe><iframe src="/video/aula-01"></iframe>'
    });
    await esperarAte(() => page.messages.length === 1, "o script reconheceu o PDF embutido");
    assert.equal(page.ultimo().isPdf, true);
    assert.equal(page.ultimo().sourceUrl, "https://viewer.example/leitor?edition=2");
    assert.equal(page.asides().length, 1, "o painel de nota foi instalado");
    assert.equal(page.intervals.length, 1, "o tique periódico foi programado");
    assert.equal(page.intervals[0].delay, 5000, "o checkpoint acontece a cada 5 segundos");
  });

  it("não instala nada numa página que não tem PDF reconhecível", () => {
    const page = montarPagina({
      href: "https://viewer.example/artigo?file=resumo",
      title: "Artigo",
      embeds: '<iframe src="/video/aula-01"></iframe><embed type="text/html" src="/rodape.html"><object data="dados.csv"></object>'
    });
    assert.equal(page.messages.length, 0, "página comum não gera registro de estudo");
    assert.equal(page.listenerCount(), 0, "página comum não registra ouvinte de mensagens");
    assert.equal(page.asides().length, 0, "página comum não ganha painel de nota");
    assert.equal(page.intervals.length, 0, "página comum não programa tique");
    assert.equal(page.window.__soaaPdfTrackerLoaded, undefined, "sem PDF a marca de carregamento fica livre");
    assert.equal(page.errors.length, 0, "a saída antecipada não gera erro na página");
  });
});

describe("content-pdf.js — página atual, total e metadados (otaia)", () => {
  it("usa a página visível mais próxima do topo e descarta quem está fora da viewport", async () => {
    const page = montarPagina({
      href: "https://books.example/livro.pdf#page=3",
      title: "livro.pdf",
      pages: [
        { number: "capa", top: -20 },
        { number: 7, top: 120 },
        { number: 3, top: 400 },
        { number: 12, top: -900, bottom: -200 },
        { number: 99, top: 3000, bottom: 3700 }
      ]
    });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    assert.equal(page.ultimo().pageNumber, 3, "capa sem número legível cai no fragmento #page");
    assert.equal(page.ultimo().currentPage, 3, "currentPage e pageNumber vêm da mesma leitura");
    assert.equal(page.ultimo().totalPages, 99, "o total usa todas as páginas numeradas e ignora o rótulo ilegível");
    assert.equal(page.ultimo().scrollPosition, 640, "a rolagem vai arredondada");

    page.layout[0].top = -1500;
    page.layout[0].bottom = -800;
    page.fire("scroll");
    await esperarAte(() => page.messages.length === 2, "mudar a página visível reenvia o checkpoint");
    assert.equal(page.ultimo().pageNumber, 7, "a página mais próxima do topo vence a ordenação");
    assert.equal(page.tipos()[1], "soaa:study:pdf-progress", "conhecido o material, o envio passa a ser de progresso");
  });

  it("recorre ao fragmento page, ao parâmetro pageNumber e por fim à página 1", async () => {
    const peloFragmento = montarPagina({ href: "https://books.example/livro.pdf#pageNumber=9", title: "livro.pdf" });
    await esperarAte(() => peloFragmento.messages.length === 1, "o registro da variante por fragmento saiu");
    assert.equal(peloFragmento.ultimo().pageNumber, 9, "pageNumber do fragmento é lido");
    assert.equal(peloFragmento.ultimo().totalPages, 0, "sem páginas marcadas o total é zero");

    const pelaConsulta = montarPagina({ href: "https://books.example/livro.pdf?page=5", title: "livro.pdf" });
    await esperarAte(() => pelaConsulta.messages.length === 1, "o registro da variante por consulta saiu");
    assert.equal(pelaConsulta.ultimo().pageNumber, 5, "o page da consulta é lido quando não há fragmento");

    const semMarca = montarPagina({ href: "https://books.example/livro.pdf?file=anexo", title: "livro.pdf" });
    await esperarAte(() => semMarca.messages.length === 1, "o registro sem marca de página saiu");
    assert.equal(semMarca.ultimo().pageNumber, 1, "sem nenhuma indicação o PDF abre na página 1");
    assert.equal(semMarca.ultimo().sourceUrl, "https://books.example/livro.pdf?file=anexo", "parâmetro comum é preservado");
  });

  it("limpa credenciais e âncora e usa PDF quando o caminho termina em barra", async () => {
    const page = montarPagina({
      href: "https://viewer.example/?token=abc&api_key=zz&signature=qq&password=12&session_id=77&access_token=88&key=kk&auth=aa&edition=2#capa",
      title: "",
      embeds: '<iframe src="docs/livro.pdf"></iframe>',
      scrollY: -300
    });
    await esperarAte(() => page.messages.length === 1, "o registro do PDF embutido saiu");
    const payload = page.ultimo();
    assert.equal(payload.sourceUrl, "https://viewer.example/?edition=2", "os parâmetros sensíveis somem e o resto continua");
    assert.equal(payload.fileName, "PDF", "caminho terminando em barra não tem nome de arquivo");
    assert.equal(payload.title, "PDF", "título vazio herda o nome do arquivo");
    assert.equal(payload.scrollPosition, 0, "rolagem negativa nunca fica abaixo de zero");
    assert.equal(payload.url, payload.sourceUrl, "url e sourceUrl são a mesma URL limpa");
    assert.equal(payload.fileHash, await sha256("https://viewer.example/?edition=2"), "o hash é do SHA-256 da URL limpa");
  });

  it("remove o sufixo do visualizador e mantém um título informativo", async () => {
    const page = montarPagina({
      href: "https://books.example/Introdu%C3%A7%C3%A3o%20%C3%A0%20Estat%C3%ADstica.pdf",
      title: "Introdução à Estatística - PDF.js Viewer"
    });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    assert.equal((await page.metadata()).title, "Introdução à Estatística", "sufixo - PDF.js é removido");

    page.document.title = "Física | PDF Viewer";
    assert.equal((await page.metadata()).title, "Física", "sufixo | PDF Viewer é removido");

    page.document.title = "  ";
    assert.equal((await page.metadata()).title, "Introdução à Estatística.pdf", "título que sobra vazio volta para o nome do arquivo");

    page.document.title = "Química Orgânica";
    const metadata = await page.metadata();
    assert.equal(metadata.title, "Química Orgânica", "título sem sufixo do visualizador é preservado");
    assert.equal(metadata.fileName, "Introdução à Estatística.pdf", "o nome vem do caminho decodificado");
    assert.equal(metadata.isPdf, true);
    assert.equal(metadata.pdfId, 7, "o identificador do material chega até a extensão");
  });

  it("registra com hash vazio quando a Web Crypto não responde", async () => {
    const page = montarPagina({ digestFails: true });
    await esperarAte(() => page.messages.length === 1, "o registro sai mesmo sem hash");
    assert.equal(page.ultimo().fileHash, "", "falha do Web Crypto resulta em hash vazio, não em erro");
    page.fire("hashchange");
    await esperarAte(() => page.messages.length === 2, "o checkpoint seguinte também sai");
    assert.equal(page.ultimo().fileHash, "", "a promessa quebrada é reaproveitada sem novo cálculo");
  });
});

describe("content-pdf.js — mensagens soaa:pdf:seek e mensagens fora do contrato (otaia)", () => {
  it("rola até a página marcada no documento sem reescrever a URL", async () => {
    const page = montarPagina({
      href: "https://books.example/livro.pdf?edition=2",
      title: "livro.pdf",
      pages: [{ number: 4, top: 10 }, { number: 12, top: 250 }]
    });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");

    const resposta = await page.pedir({ type: "soaa:pdf:seek", pageNumber: 12 });
    assert.deepEqual({ ...resposta }, { ok: true }, "o viewer confirma o pedido de página");
    assert.equal(page.scrolledIntoView.length, 1, "o alvo visível foi rolado");
    assert.deepEqual({ ...page.scrolledIntoView[0].options }, { behavior: "smooth", block: "start" });
    assert.equal(page.scrolledIntoView[0].element.id, "pg2", "o alvo é o elemento com data-page-number 12");
    assert.equal(page.scrollCalls.length, 0, "achando o alvo não se rola a janela");
    assert.equal(page.window.location.hash, "", "achando o alvo a âncora não é reescrita");
  });

  it("reescreve a âncora e rola pela viewport quando a página não está no documento", async () => {
    const page = montarPagina({ href: "https://books.example/livro.pdf?edition=2#pagina=1", title: "livro.pdf", viewportHeight: 600 });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");

    await page.pedir({ type: "soaa:pdf:seek", pageNumber: 4 });
    assert.equal(page.window.location.hash, "#page=4", "a busca sem alvo grava a página na URL");
    assert.equal(page.window.location.search, "?edition=2", "os parâmetros legítimos continuam na URL");
    assert.deepEqual({ ...page.scrollCalls.at(-1) }, { top: 1800, behavior: "smooth" }, "3 páginas acima em uma viewport de 600px");
    assert.equal(page.scrolledIntoView.length, 0, "sem alvo não há o que rolar no documento");
  });

  it("assume a página 1 quando o número vem ausente, zerado ou inválido", async () => {
    const page = montarPagina({ href: "https://books.example/livro.pdf#page=9", title: "livro.pdf", viewportHeight: 500 });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");

    await page.pedir({ type: "soaa:pdf:seek" });
    assert.equal(page.window.location.hash, "#page=1", "mensagem sem pageNumber vai para a primeira página");
    assert.deepEqual({ ...page.scrollCalls.at(-1) }, { top: 0, behavior: "smooth" });

    await page.pedir({ type: "soaa:pdf:seek", pageNumber: 0 });
    assert.equal(page.window.location.hash, "#page=1", "pageNumber 0 não existe em um PDF");

    await page.pedir({ type: "soaa:pdf:seek", pageNumber: "dez" });
    assert.equal(page.window.location.hash, "#page=1", "pageNumber não numérico não quebra o viewer");

    await page.pedir({ type: "soaa:pdf:seek", pageNumber: -7 });
    assert.equal(page.window.location.hash, "#page=1", "pageNumber negativo é limitado à página 1");
    assert.equal(page.scrollCalls.length, 4, "cada busca sem alvo rola a janela uma vez");
  });

  it("devolve undefined para mensagens que não fazem parte do contrato PDF", async () => {
    const page = montarPagina({});
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    const antes = page.messages.length;

    assert.equal(await page.pedir({ type: "soaa:video:progresso", payload: {} }), undefined, "tipo fora do contrato não é respondido");
    assert.equal(await page.pedir({}), undefined, "mensagem sem tipo não é respondida");
    assert.equal(await page.pedir(undefined), undefined, "mensagem ausente não quebra o ouvinte");

    await drenar();
    assert.equal(page.messages.length, antes, "nenhum envio de estudo foi feito por engano");
    assert.equal(page.errors.length, 0, "responder undefined não gera erro na página");
  });
});

describe("content-pdf.js — painel de Brain Dump (otaia)", () => {
  it("não envia texto vazio e mostra o resultado de cada tentativa de salvar", async () => {
    const page = montarPagina({ pages: [{ number: 5, top: 40 }] });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    assert.equal(page.campo("page").textContent, "5", "o painel mostra a página visível");

    const antes = page.messages.length;
    page.campo("save").click();
    await drenar();
    assert.equal(page.messages.length, antes, "texto em branco não gera envio");
    assert.equal(page.status(), "", "texto em branco não muda o aviso do painel");

    await page.salvar("  Integração por partes  ");
    const nota = page.messages.at(-1);
    assert.equal(nota.type, "soaa:study:pdf-note");
    assert.equal(nota.payload.content, "Integração por partes", "o texto vai sem a sobra de espaços");
    assert.equal(nota.payload.pageNumber, 5, "a nota gruda na página atual do viewer");
    assert.equal(nota.payload.sourceUrl, URL_LIMPA, "a nota usa a URL já limpa de credenciais");
    assert.equal(page.status(), "Nota salva no SOAA.");
    assert.equal(page.nota(), "", "o campo é limpo depois de salvar");
  });

  it("confirma nota enfileirada e mantém o texto quando o salvamento falha", async () => {
    let resposta = { queued: true };
    const page = montarPagina({ responses: { "soaa:study:pdf-note": () => resposta }, pages: [{ number: 5, top: 40 }] });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");

    await page.salvar("Pendente de sincronizar");
    assert.equal(page.status(), "Guardada na fila para sincronizar.", "nota fora do ar entra na fila offline");
    assert.equal(page.nota(), "", "nota enfileirada também limpa o campo");

    resposta = { ok: false };
    await page.salvar("não apagar");
    assert.equal(page.status(), "Falha ao salvar; verifique a conexão.");
    assert.equal(page.nota(), "não apagar", "falha mantém o texto digitado");

    resposta = undefined;
    await page.salvar("segunda tentativa");
    assert.equal(page.status(), "Falha ao salvar; verifique a conexão.", "resposta vazia é tratada como falha");
    assert.equal(page.nota(), "segunda tentativa");

    resposta = new Error("porta do background fechada");
    await page.salvar("sem conexão");
    assert.equal(page.status(), "Falha ao salvar; verifique a conexão.", "rejeição do runtime não estoura na página");
    assert.equal(page.nota(), "sem conexão");
    assert.equal(page.errors.length, 0, "a rejeição foi capturada pelo painel");
  });

  it("fecha o painel e não cria um segundo quando já existe um no documento", async () => {
    const page = montarPagina({ pages: [{ number: 2, top: 30 }] });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    page.campo("close").click();
    assert.equal(page.asides().length, 0, "o botão fechar tira o painel do documento");
    assert.equal(page.document.getElementById(ID_DRAWER), null, "nenhum elemento do SOAA sobra na página");

    const jaAberto = montarPagina({ existingDrawer: true });
    await esperarAte(() => jaAberto.messages.length === 1, "o registro da página com painel antigo saiu");
    assert.equal(jaAberto.asides().length, 1, "o script não empilha dois painéis");
    assert.equal(jaAberto.shadowRoots.length, 0, "o painel que já existia não recebe conteúdo novo");
    assert.equal(jaAberto.asides()[0].getAttribute("data-marca"), "original", "a marca do painel anterior é preservada");
  });

  it("espera o documento carregar e usa o elemento raiz quando não há body", async () => {
    const page = montarPagina({ readyState: "loading", withoutBody: true, pages: [{ number: 6, top: 90 }] });
    assert.equal(page.asides().length, 0, "com o documento carregando o painel ainda não existe");

    page.fireOnDocument("DOMContentLoaded");
    await esperarAte(() => page.asides().length === 1, "o painel apareceu depois do DOMContentLoaded");
    assert.equal(page.document.body, null, "a página continua sem body");
    assert.equal(page.document.documentElement.lastElementChild?.id, ID_DRAWER, "sem body o painel vai para o elemento raiz");
    assert.equal(page.campo("page").textContent, "6", "o painel mostra a página atual");

    page.fireOnDocument("DOMContentLoaded");
    await drenar();
    assert.equal(page.asides().length, 1, "o painel não é instalado duas vezes");
  });
});

describe("content-pdf.js — ciclos de checkpoint (otaia)", () => {
  it("não envia nada com o documento oculto e volta a enviar quando ele aparece", async () => {
    const page = montarPagina({ visibility: "hidden", pages: [{ number: 2, top: 20 }] });
    await drenar(20);
    assert.equal(page.messages.length, 0, "documento oculto não registra estudo");
    assert.equal(page.asides().length, 1, "o painel continua instalado, só o envio fica pausado");

    page.setVisibility("visible");
    page.fire("scroll");
    await esperarAte(() => page.messages.length === 1, "voltar a mostrar a página dispara o registro");
    assert.equal(page.tipos()[0], "soaa:study:pdf-register");
    assert.equal(page.ultimo().pageNumber, 2);
  });

  it("bloqueia novos envios enquanto o registro anterior está em trânsito", async () => {
    const page = montarPagina({
      responses: { "soaa:study:pdf-register": EM_TRANSITO },
      pages: [{ number: 3, top: 100 }]
    });
    await esperarAte(() => page.messages.length === 1, "o primeiro registro foi entregue ao runtime");

    page.layout[0].top = 400;
    page.fire("scroll");
    page.paginas()[0].setAttribute("data-page-number", "6");
    page.intervals[0].callback();
    await drenar(20);
    assert.equal(page.messages.length, 1, "nada é enviado enquanto a resposta anterior não chegou");

    page.resolvers[0]({ ok: true, material: { id: 88 } });
    await esperarAte(
      () => page.messages.length === 2,
      "o checkpoint forçado saiu depois de liberar o registro pendente",
      () => page.fire("hashchange")
    );
    assert.equal(page.tipos()[1], "soaa:study:pdf-progress", "com o material conhecido o envio vira progresso");
    assert.equal(page.ultimo().pdfId, 88, "o identificador vem da primeira resposta do registro");
    assert.equal(page.ultimo().pageNumber, 6, "a página renumerada foi a enviada");
    assert.equal(page.ultimo().fileHash, await sha256(URL_LIMPA), "o hash da URL é reaproveitado do primeiro cálculo");
  });

  it("não repete assinatura e registra âncora, tique, mutação e checkpoint final", async () => {
    const page = montarPagina({ pages: [{ number: 4, top: 50 }, { number: 9, top: 400 }] });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");

    page.fire("scroll");
    page.fire("scroll");
    await drenar();
    assert.equal(page.messages.length, 1, "a mesma página e rolagem não reenvia nada");

    page.fire("hashchange");
    await esperarAte(() => page.messages.length === 2, "a mudança de âncora força o envio");
    assert.equal(page.tipos()[1], "soaa:study:pdf-progress");
    page.intervals[0].callback();
    await drenar();
    assert.equal(page.messages.length, 2, "sem mudança de assinatura o tique periódico não reenvia");

    page.layout[0].number = 8;
    page.paginas()[0].setAttribute("data-page-number", "8");
    page.layout[0].top = -30;
    page.layout[1].top = 500;
    await esperarAte(() => page.messages.length === 3, "o MutationObserver real viu a renumeração do viewer");
    assert.equal(page.ultimo().pageNumber, 8, "a página renumerada passa a ser a página atual");
    assert.equal(page.ultimo().totalPages, 9, "o total acompanha a nova numeração");

    page.setScrollY(1234.6);
    page.fire("scroll");
    await esperarAte(() => page.messages.length === 4, "mudar a rolagem cria uma assinatura nova");
    assert.equal(page.ultimo().scrollPosition, 1235, "a rolagem é arredondada antes do envio");

    page.fire("pagehide");
    await esperarAte(() => page.messages.length === 5, "pagehide força o checkpoint final");
    assert.equal(page.tipos()[4], "soaa:study:pdf-progress");
  });

  it("encerra observer, listeners e intervalo ao sair da página depois do checkpoint final", async () => {
    const page = montarPagina({ pages: [{ number: 2, top: 20 }] });
    await esperarAte(() => page.messages.length === 1, "o registro inicial saiu");
    await esperarAteAsync(async () => (await page.metadata()).pdfId === 7, "o registro inicial terminou");

    page.fire("pagehide");
    await esperarAte(() => page.messages.length === 2, "o checkpoint final saiu ao fechar a página");
    assert.deepEqual(page.clearedIntervals, [1], "o checkpoint periódico é removido no pagehide");
    assert.equal(page.listenerCount(), 0, "o ouvinte do runtime é removido no pagehide");

    page.fire("scroll");
    page.layout[0].number = 3;
    page.paginas()[0].setAttribute("data-page-number", "3");
    await drenar();
    assert.equal(page.messages.length, 2, "a página fechada não agenda novos checkpoints");
  });

  it("continua registrando como PDF novo quando a resposta não traz o material", async () => {
    const semMaterial = montarPagina({ responses: { "soaa:study:pdf-register": { ok: true } } });
    await esperarAte(() => semMaterial.messages.length === 1, "o registro sem material saiu");
    assert.equal((await semMaterial.metadata()).pdfId, null, "sem material a extensão não inventa identificador");
    semMaterial.fire("hashchange");
    await esperarAte(() => semMaterial.messages.length === 2, "o checkpoint seguinte saiu");
    assert.equal(semMaterial.tipos()[1], "soaa:study:pdf-register", "sem identificador o envio continua sendo de registro");

    const semResposta = montarPagina({ responses: { "soaa:study:pdf-register": undefined } });
    await esperarAte(() => semResposta.messages.length === 1, "o registro sem resposta do runtime saiu");
    semResposta.fire("pagehide");
    await esperarAte(() => semResposta.messages.length === 2, "a página segue tentando mesmo sem resposta");
    assert.equal(semResposta.tipos()[1], "soaa:study:pdf-register");
    assert.equal(semResposta.errors.length, 0, "nenhum erro não tratado chegou até a página");
  });

  it("funciona com o documento em carregamento e responde metadata sem identificador", async () => {
    const page = montarPagina({
      readyState: "loading",
      responses: { "soaa:study:pdf-register": EM_TRANSITO },
      pages: [{ number: 11, top: 20 }]
    });
    assert.equal(page.asides().length, 0, "com o documento carregando o painel ainda não existe");
    await esperarAte(() => page.messages.length === 1, "o registro acontece mesmo com o documento carregando");
    assert.equal(page.ultimo().pageNumber, 11);

    const metadata = await page.metadata();
    assert.equal(metadata.pdfId, null, "enquanto o registro não responde não há identificador de material");
    assert.equal(metadata.currentPage, 11);
    assert.equal(metadata.totalPages, 11);

    page.fireOnDocument("DOMContentLoaded");
    await esperarAte(() => page.asides().length === 1, "o painel chega com o documento pronto");
    assert.equal(page.campo("page").textContent, "11", "o painel nasce já com a página atual");

    page.resolvers[0]({ ok: true, material: { id: 120 } });
    await esperarAteAsync(async () => (await page.metadata()).pdfId === 120, "a resposta do registro chega ao metadata");
  });
});
