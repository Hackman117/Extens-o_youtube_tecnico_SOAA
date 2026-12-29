"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const isChromium = path.basename(root).includes("chromium");

describe(`contratos de manifesto, páginas e catálogo (${isChromium ? "Chromium" : "Firefox"})`, () => {
  it("manifesto tem permissões mínimas, assets existentes e docs alinhados", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, isChromium ? "2.3.0" : "2.3.1");

    // Nunca permitir acesso HTTP irrestrito a qualquer porta local.
    for (const permission of manifest.host_permissions) {
      assert.notEqual(permission, "http://127.0.0.1/*", "host_permission 127.0.0.1 deve restringir à porta 3333");
      assert.notEqual(permission, "http://localhost/*", "host_permission localhost deve restringir à porta 3333");
    }
    assert.ok(manifest.host_permissions.includes("http://localhost:3333/*"));

    const docHosts = manifest.host_permissions.filter(
      (host) => host.startsWith("https://") && !host.includes("googleapis.com")
    );
    const docsScript = manifest.content_scripts.find((entry) => entry.js.includes("content-docs.js"));
    assert.ok(docsScript, "content_scripts deve declarar content-docs.js");
    for (const host of docHosts) {
      assert.ok(docsScript.matches.includes(host), `content_scripts deve incluir ${host}`);
    }

    for (const iconPath of Object.values(manifest.icons)) {
      assert.ok(fs.existsSync(path.join(root, iconPath)), `ícone ausente: ${iconPath}`);
    }
    for (const script of manifest.content_scripts.flatMap((entry) => entry.js)) {
      assert.ok(fs.existsSync(path.join(root, script)), `content script ausente: ${script}`);
    }
    const bgFiles = isChromium ? [manifest.background.service_worker] : manifest.background.scripts;
    for (const file of bgFiles) {
      assert.ok(fs.existsSync(path.join(root, file)), `background ausente: ${file}`);
    }
  });

  it("botão da extensão fica fixo na barra principal no Firefox e não usa chave exclusiva no Chromium", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
    assert.ok(manifest.action, "manifesto deve declarar action");
    assert.equal(manifest.action.default_popup, "popup.html");
    if (isChromium) {
      assert.equal(manifest.action.default_area, undefined, "Chromium não suporta action.default_area");
    } else {
      assert.equal(manifest.action.default_area, "navbar", "Firefox deve fixar o botão na barra principal");
    }
  });

  it("HTMLs referenciam apenas scripts/CSS locais existentes e sem script inline", () => {
    for (const page of ["popup.html", "library.html", "options.html", "player.html", "pdf-reader.html"]) {
      const dom = new JSDOM(fs.readFileSync(path.join(root, page), "utf8"));
      const { document } = dom.window;
      const scripts = [...document.querySelectorAll("script")];
      assert.ok(scripts.length > 0, `${page} deve carregar scripts`);
      for (const script of scripts) {
        const src = script.getAttribute("src");
        assert.ok(src, `${page} não deve usar script inline (MV3 CSP)`);
        assert.ok(fs.existsSync(path.join(root, src)), `${page}: script ausente ${src}`);
      }
      if (isChromium) {
        assert.equal(scripts[0].getAttribute("src"), "compat.js", `${page} deve carregar compat.js primeiro no Chromium`);
      }
      for (const link of document.querySelectorAll("link[rel='stylesheet']")) {
        const href = link.getAttribute("href");
        assert.ok(fs.existsSync(path.join(root, href)), `${page}: stylesheet ausente ${href}`);
      }
      dom.window.close();
    }
  });

  it("leitor de PDF carrega scripts locais e pdf.js vendorizado sem código remoto", () => {
    const html = fs.readFileSync(path.join(root, "pdf-reader.html"), "utf8");
    const dom = new JSDOM(html);
    const scripts = [...dom.window.document.querySelectorAll("script")].map((script) => script.getAttribute("src"));
    for (const script of [
      "pdf-compat.js",
      "pdf-pages.js",
      "pdf-shelf.js",
      "pdf-recent.js",
      "pdf-media.js",
      "pdf-export.js",
      "pdf-text.js",
      "pdf-backup.js",
      "pdf-search.js",
      "pdf-excerpt.js",
      "pdf-annotated.js",
      "pdf-thumbnails.js",
      "pdf-notebook.js",
      "pdf-ink.js",
      "pdf-exam.js",
      "pdf-exam-ui.js",
      "pdf-reader.js"
    ]) {
      assert.ok(scripts.includes(script), `pdf-reader.html deve carregar ${script}`);
      assert.ok(fs.existsSync(path.join(root, script)), `script do leitor ausente: ${script}`);
    }
    for (const asset of [
      "pdf-reader.css",
      "vendor/pdfjs/pdf.min.mjs",
      "pdf-worker.js",
      "vendor/pdfjs/pdf.worker.min.mjs",
      "vendor/pdfjs/LICENSE"
    ]) {
      assert.ok(fs.existsSync(path.join(root, asset)), `asset do leitor ausente: ${asset}`);
    }
    if (isChromium) {
      assert.equal(scripts[0], "compat.js", "pdf-reader.html deve carregar compat.js primeiro no Chromium");
    } else {
      assert.equal(scripts.includes("compat.js"), false, "Firefox não deve carregar compat.js no leitor de PDF");
    }
    dom.window.close();
  });

  it("catálogo universitário possui URLs HTTPS válidas e playlistIds únicos", () => {
    const window = {};
    const fullPath = path.join(root, "course-catalog.js");
    vm.runInNewContext(fs.readFileSync(fullPath, "utf8"), { window, URL }, { filename: fullPath });
    const entries = window.SOAAUniversityCourseCatalog.entries;
    assert.ok(entries.length >= 4);
    const ids = new Set();
    for (const entry of entries) {
      for (const field of ["university", "title", "subject", "level", "language", "playlistId", "courseUrl"]) {
        assert.equal(typeof entry[field], "string", `campo ${field} deve ser string`);
        assert.ok(entry[field].trim().length > 0, `campo ${field} não pode ser vazio`);
      }
      assert.equal(ids.has(entry.playlistId), false, `playlistId duplicado: ${entry.playlistId}`);
      ids.add(entry.playlistId);
      const parsed = new URL(entry.courseUrl);
      assert.equal(parsed.protocol, "https:", `courseUrl deve ser HTTPS: ${entry.courseUrl}`);
    }
  });
});
