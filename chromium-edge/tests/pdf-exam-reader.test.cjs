const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };

test("o leitor carrega o Modo prova e sincroniza documento e página exibida", async t => {
  const html = read("pdf-reader.html");
  const examScript = html.indexOf('<script src="pdf-exam.js"></script>');
  const uiScript = html.indexOf('<script src="pdf-exam-ui.js"></script>');
  const readerScript = html.indexOf('<script type="module" src="pdf-reader.js"></script>');
  assert.ok(examScript >= 0, "pdf-reader.html deve carregar pdf-exam.js");
  assert.ok(uiScript > examScript, "pdf-exam-ui.js deve carregar depois de pdf-exam.js");
  assert.ok(readerScript > uiScript, "os módulos do Modo prova devem carregar antes do leitor");

  const css = read("pdf-reader.css");
  assert.match(css, /#exam-panel\{[^}]*position:fixed/);
  assert.match(css, /#exam-panel\{[^}]*z-index:20/);
  assert.match(css, /#exam-drag-handle\{[^}]*touch-action:none/);

  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(html, { url: "https://example.invalid/pdf-reader.html", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const w = dom.window;
  const el = id => w.document.getElementById(id);
  const storage = {};
  const sent = [];
  w.scrollTo = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
  });
  w.browser = {
    storage: {
      local: {
        get: async () => ({ ...storage }),
        set: async patch => Object.assign(storage, patch)
      }
    },
    runtime: {
      getURL: value => value,
      sendMessage: async message => { sent.push(message); return { queued: true }; }
    }
  };
  Object.defineProperty(w, "crypto", { value: require("node:crypto").webcrypto });
  w.GlobalWorkerOptions = {};
  w.getDocument = () => ({
    promise: Promise.resolve({
      numPages: 3,
      destroy() {},
      getPage: async () => ({
        getViewport: () => ({ width: 500, height: 700 }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup() {}
      })
    })
  });
  vm.runInContext(read("pdf-ink.js"), dom.getInternalVMContext(), { filename: path.join(root, "pdf-ink.js") });
  vm.runInContext(read("pdf-exam.js"), dom.getInternalVMContext(), { filename: path.join(root, "pdf-exam.js") });
  vm.runInContext(read("pdf-exam-ui.js"), dom.getInternalVMContext(), { filename: path.join(root, "pdf-exam-ui.js") });
  vm.runInContext(read("pdf-reader.js").replace(/^import .*$/gm, ""), dom.getInternalVMContext(), {
    filename: path.join(root, "pdf-reader.js")
  });

  assert.ok(el("exam-toggle"), "o leitor deve exibir o botão Modo prova");
  assert.equal(el("exam-toggle").disabled, true, "sem PDF aberto o Modo prova fica desabilitado");
  assert.equal(el("exam-panel").hidden, true);

  const open = () => el("file").onchange({
    target: { files: [{ name: "Livro.PDF", arrayBuffer: async () => new Uint8Array([5, 6]).buffer }] }
  });
  await open();
  await settle();
  assert.equal(el("exam-toggle").disabled, false);
  assert.match(el("exam-note-page").textContent, /1/);

  el("exam-toggle").click();
  await settle();
  assert.equal(el("exam-panel").hidden, false);
  assert.equal(el("exam-toggle").getAttribute("aria-expanded"), "true");
  assert.ok(Object.keys(storage).some(key => key.startsWith("pdf-exam:sha256:")), "interagir com o Modo prova associa o estado ao hash do documento");

  await el("next").onclick();
  await settle();
  assert.match(el("exam-note-page").textContent, /2/, "navegar no leitor deve atualizar a página da nota rápida");
  assert.equal(el("exam-panel").hidden, false, "navegar não fecha o painel do Modo prova");

  const examRecord = Object.entries(storage).find(([key]) => key.startsWith("pdf-exam:sha256:"));
  assert.equal(JSON.parse(examRecord[1]).panel.open, true);
  assert.equal(sent.some(message => message.type === "soaa:study:pdf-register"), true, "o registro de leitura continua pela ponte existente");
});
