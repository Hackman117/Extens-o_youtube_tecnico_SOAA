"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.env.SOAA_EXTENSION_ROOT || path.join(__dirname, "..");
const compatPath = path.join(root, "pdf-compat.js");

function runCompat(context) {
  vm.runInContext(fs.readFileSync(compatPath, "utf8"), context, { filename: compatPath });
}

test("pdf-compat define getOrInsertComputed em Map e WeakMap sem sobrescrever o nativo", () => {
  const context = vm.createContext({});
  vm.runInContext(`
    Map.prototype.getOrInsertComputed = function nativeMap() { return "native-map"; };
    WeakMap.prototype.getOrInsertComputed = function nativeWeakMap() { return "native-weak"; };
  `, context);
  runCompat(context);
  const result = vm.runInContext(`({
    map: new Map().getOrInsertComputed("x", () => 1),
    weak: new WeakMap().getOrInsertComputed({}, () => 2),
    mapName: Map.prototype.getOrInsertComputed.name,
    weakName: WeakMap.prototype.getOrInsertComputed.name
  })`, context);
  assert.equal(result.map, "native-map");
  assert.equal(result.weak, "native-weak");
  assert.equal(result.mapName, "nativeMap");
  assert.equal(result.weakName, "nativeWeakMap");
});

test("pdf-compat calcula e guarda o valor uma vez, preserva existentes e valida callback", () => {
  const context = vm.createContext({});
  vm.runInContext("delete Map.prototype.getOrInsertComputed; delete WeakMap.prototype.getOrInsertComputed;", context);
  runCompat(context);
  const result = vm.runInContext(`(() => {
    const map = new Map([["existente", 1]]);
    let calls = 0;
    const inserted = map.getOrInsertComputed("novo", key => {
      calls++;
      return key + "!";
    });
    const existing = map.getOrInsertComputed("existente", () => {
      calls++;
      return 99;
    });
    const empty = map.getOrInsertComputed("vazio", () => undefined);
    const again = map.getOrInsertComputed("vazio", () => {
      calls++;
      return 7;
    });
    let mapError = "";
    try {
      map.getOrInsertComputed("existente", 42);
    } catch (error) {
      mapError = error.name;
    }
    const weak = new WeakMap();
    const key = {};
    const weakInserted = weak.getOrInsertComputed(key, received => received === key ? 5 : 0);
    const weakExisting = weak.getOrInsertComputed(key, () => {
      calls++;
      return 6;
    });
    let weakError = "";
    try {
      weak.getOrInsertComputed({}, null);
    } catch (error) {
      weakError = error.name;
    }
    return {
      inserted, existing, empty, again, calls, hasEmpty: map.has("vazio"), mapError,
      weakInserted, weakExisting, weakError,
      mapType: typeof Map.prototype.getOrInsertComputed,
      weakType: typeof WeakMap.prototype.getOrInsertComputed
    };
  })()`, context);
  assert.equal(result.inserted, "novo!");
  assert.equal(result.existing, 1);
  assert.equal(result.empty, undefined);
  assert.equal(result.again, undefined);
  assert.equal(result.calls, 1);
  assert.equal(result.hasEmpty, true);
  assert.equal(result.mapError, "TypeError");
  assert.equal(result.weakInserted, 5);
  assert.equal(result.weakExisting, 5);
  assert.equal(result.weakError, "TypeError");
  assert.equal(result.mapType, "function");
  assert.equal(result.weakType, "function");
});

test("leitor e worker carregam o polyfill antes do PDF.js", () => {
  const html = fs.readFileSync(path.join(root, "pdf-reader.html"), "utf8");
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]);
  assert.ok(scripts.includes("pdf-compat.js"), "pdf-reader.html deve carregar pdf-compat.js");
  assert.ok(scripts.indexOf("pdf-compat.js") < scripts.indexOf("pdf-reader.js"), "pdf-compat.js deve vir antes de pdf-reader.js");
  if (path.basename(root).includes("chromium")) {
    assert.equal(scripts[0], "compat.js", "Chromium deve carregar compat.js primeiro");
    assert.ok(scripts.indexOf("compat.js") < scripts.indexOf("pdf-compat.js"));
  } else {
    assert.equal(scripts.includes("compat.js"), false, "Firefox não deve carregar compat.js");
  }
  const reader = fs.readFileSync(path.join(root, "pdf-reader.js"), "utf8");
  assert.match(reader, /browser\.runtime\.getURL\("pdf-worker\.js"\)/, "o leitor deve apontar o worker para pdf-worker.js");
  const workerPath = path.join(root, "pdf-worker.js");
  assert.ok(fs.existsSync(workerPath), "pdf-worker.js deve existir");
  const worker = fs.readFileSync(workerPath, "utf8");
  const compatIndex = worker.indexOf('import "./pdf-compat.js";');
  const vendorIndex = worker.indexOf('import "./vendor/pdfjs/pdf.worker.min.mjs";');
  assert.ok(compatIndex >= 0, "pdf-worker.js deve importar pdf-compat.js");
  assert.ok(vendorIndex > compatIndex, "pdf-worker.js deve importar o polyfill antes do worker do PDF.js");
});
