"use strict";
// Run via the SOAA integration test. Both the database and browser profiles are disposable.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

const port = Number(process.env.SOAA_TEST_PORT);
const token = process.env.SOAA_TEST_TOKEN;
const testDir = process.env.SOAA_TEST_DIR;
assert.ok(Number.isInteger(port) && port > 1024 && port <= 65535 && token && testDir);

const root = path.join(testDir, "extension");
fs.cpSync(path.resolve(__dirname, "../chromium-edge"), root, { recursive: true, errorOnExist: true, force: false });
for (const filename of ["manifest.json", "background.js", "pdf-recent.js"]) {
  const file = path.join(root, filename);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll(":3333", ":" + port));
}

function makePdf(pageCount) {
  const pages = Array.from({ length: pageCount }, (_, i) => (i + 3) + " 0 R");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " + pageCount + " /Kids [" + pages.join(" ") + "] >>"
  ];
  const contentId = 3 + pageCount;
  for (let i = 0; i < pageCount; i++) {
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> /Contents " + (contentId + i % 2) + " 0 R >>");
  }
  for (const color of ["1 0 0", "0 0 1"]) {
    const stream = color + " rg 0 0 595 842 re f";
    objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
  }
  let pdf = "%PDF-1.4\n";
  const count = objects.length + 1;
  let xref = "xref\n0 " + count + "\n0000000000 65535 f \n";
  objects.forEach((body, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += (i + 1) + " 0 obj\n" + body + "\nendobj\n";
  });
  return {
    name: "PROVA-E2E.PDF",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdf + xref + "trailer\n<< /Size " + count + " /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF")
  };
}

async function reader(channel, file) {
  const ctx = await chromium.launchPersistentContext("", {
    channel,
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--load-extension=" + root, "--disable-sync", "--no-first-run"]
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    let id;
    try { ({ id } = await cdp.send("Extensions.loadUnpacked", { path: root })); }
    catch {
      const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 10000 });
      id = new URL(worker.url()).host;
    }
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("chrome-extension://" + id + "/pdf-reader.html");
    await page.setInputFiles("#file", file);
    await page.waitForFunction(() => document.querySelector("#page").value === "1" && document.querySelector("#exam-toggle") && !document.querySelector("#exam-toggle").disabled);
    await page.evaluate(soaaToken => chrome.storage.local.set({ settings: { soaaToken } }), token);
    await page.click("#exam-toggle");
    await page.waitForSelector("#exam-panel:not([hidden])");
    await page.fill("#exam-name", "Simulado E2E");
    await page.fill("#exam-institution", "Universidade");
    await page.fill("#exam-subject", "Matemática");
    await page.fill("#exam-duration", "10");
    await page.click("#exam-start");
    await page.waitForFunction(() => document.querySelector("#exam-status").textContent === "Prova em andamento");
    await page.click("#exam-close");
    await page.waitForFunction(() => document.querySelector("#exam-panel").hidden);
    await page.click("#next");
    await page.waitForFunction(() => document.querySelector("#page").value === "2");
    await page.waitForFunction(() => /sincronizada com o SOAA/.test(document.querySelector("#status").textContent));
    await page.click("#exam-toggle");
    await page.waitForSelector("#exam-panel:not([hidden])");
    assert.match(await page.innerText("#exam-note-page"), /2/);
    await page.fill("#exam-note", "  Revisar fórmula  ");
    await page.click("#exam-save-note");
    await page.waitForFunction(() => document.querySelector("#exam-note-status").textContent === "Nota salva no SOAA.");
    const queued = await page.evaluate(async () => (await chrome.storage.local.get("studyRetryQueue")).studyRetryQueue || []);
    assert.equal(queued.length, 0, "a nota salva não deve permanecer na fila offline");
    const errorsDump = JSON.stringify(errors);
    assert.equal(errorsDump, "[]", "erros de página: " + errorsDump);
    console.log(channel + ": nota do Modo prova salva no SOAA real. " + await page.evaluate(() => navigator.userAgent));
  } finally {
    await ctx.close();
  }
}

(async () => {
  const file = makePdf(3);
  for (const channel of ["msedge", "chrome"]) await reader(channel, file);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
