"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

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

for (const channel of ["msedge", "chrome"]) test(channel + " · Modo prova no leitor PDF", async t => {
  const root = path.resolve(__dirname, "../chromium-edge");
  const ctx = await chromium.launchPersistentContext("", {
    channel, headless: true, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--load-extension=" + root, "--disable-sync", "--no-first-run"]
  });
  t.after(() => ctx.close());
  const cdp = await ctx.browser().newBrowserCDPSession();
  let id;
  try { ({ id } = await cdp.send("Extensions.loadUnpacked", { path: root })); }
  catch {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 8000 });
    id = new URL(worker.url()).host;
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const file = makePdf(3);
  const openFile = async (expectedPage = 1) => {
    await page.setInputFiles("#file", file);
    await page.waitForFunction(pageNumber => document.querySelector("#page").value === pageNumber, String(expectedPage));
    await page.waitForFunction(() => document.querySelector("#exam-toggle") && !document.querySelector("#exam-toggle").disabled);
  };
  const examRecord = () => page.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    const key = Object.keys(all).find(name => name.startsWith("pdf-exam:"));
    return key ? JSON.parse(all[key]) : null;
  });
  const waitSavedExam = (field, expected) => page.waitForFunction(async ([field, expected]) => {
    const all = await chrome.storage.local.get(null);
    const key = Object.keys(all).find(name => name.startsWith("pdf-exam:"));
    if (!key) return false;
    const record = JSON.parse(all[key]);
    return field.split(".").reduce((value, part) => value?.[part], record) === expected;
  }, [field, expected]);

  await page.goto("chrome-extension://" + id + "/pdf-reader.html");
  await openFile();
  assert.equal(await page.isVisible("#exam-panel"), false);
  await page.click("#exam-toggle");
  await page.waitForSelector("#exam-panel:not([hidden])");

  await page.click("#exam-start");
  assert.match(await page.innerText("#exam-status"), /duração maior que zero/);
  await page.fill("#exam-name", "Simulado E2E");
  await page.fill("#exam-institution", "Universidade");
  await page.fill("#exam-subject", "Matemática");
  await page.fill("#exam-date", "2027-06-01");
  await page.fill("#exam-duration", "10");
  await page.click("#exam-start");
  await page.waitForFunction(() => document.querySelector("#exam-status").textContent === "Prova em andamento");
  assert.equal(await page.innerText("#exam-remaining"), "10:00");
  await waitSavedExam("exam.name", "Simulado E2E");
  let saved = await examRecord();
  assert.equal(saved.exam.name, "Simulado E2E");
  assert.equal(saved.exam.subject, "Matemática");
  assert.equal(saved.exam.date, "2027-06-01");
  assert.equal(saved.exam.status, "running");
  assert.equal(saved.panel.open, true);

  await page.click("#exam-pause");
  await page.waitForFunction(() => document.querySelector("#exam-status").textContent === "Prova pausada");
  await waitSavedExam("exam.status", "paused");
  assert.equal((await examRecord()).exam.status, "paused");
  await page.click("#exam-resume");
  await page.waitForFunction(() => document.querySelector("#exam-status").textContent === "Prova em andamento");
  await waitSavedExam("exam.status", "running");

  const handle = await page.locator("#exam-drag-handle").boundingBox();
  const before = await page.evaluate(() => ({
    left: document.querySelector("#exam-panel").style.left,
    top: document.querySelector("#exam-panel").style.top
  }));
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 70, handle.y + handle.height / 2 + 50, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(previous =>
    document.querySelector("#exam-panel").style.left !== previous.left ||
    document.querySelector("#exam-panel").style.top !== previous.top, before);
  const box = await page.locator("#exam-panel").boundingBox();
  const viewport = page.viewportSize();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1);
  await page.waitForFunction(async () => {
    const all = await chrome.storage.local.get(null);
    const key = Object.keys(all).find(name => name.startsWith("pdf-exam:"));
    if (!key) return false;
    const panel = JSON.parse(all[key]).panel;
    return panel.x !== 24 || panel.y !== 24;
  });
  saved = await examRecord();
  assert.notEqual(saved.panel.x, 24);
  await page.click("#exam-reset-position");
  await page.waitForFunction(() => document.querySelector("#exam-panel").style.left === "24px");
  await waitSavedExam("panel.x", 24);
  await waitSavedExam("panel.y", 24);
  assert.equal(await page.evaluate(() => document.querySelector("#exam-panel").style.top), "24px");

  await page.click("#exam-close");
  await page.waitForFunction(() => document.querySelector("#exam-panel").hidden);
  await page.click("#next");
  await page.waitForFunction(() => document.querySelector("#page").value === "2");
  assert.match(await page.innerText("#exam-note-page"), /2/);
  await page.click("#exam-toggle");
  await page.waitForSelector("#exam-panel:not([hidden])");
  assert.equal(await page.inputValue("#exam-name"), "Simulado E2E");
  assert.equal(await page.innerText("#exam-status"), "Prova em andamento");

  await page.fill("#exam-note", "  Revisar fórmula  ");
  await page.click("#exam-save-note");
  await page.waitForFunction(() => /fila offline|SOAA offline|Nota salva/.test(document.querySelector("#exam-note-status").textContent));
  assert.match(await page.innerText("#exam-note-status"), /Nota na fila offline/);
  assert.equal(await page.inputValue("#exam-note"), "  Revisar fórmula  ");
  const queued = await page.evaluate(async () => {
    const { studyRetryQueue = [] } = await chrome.storage.local.get("studyRetryQueue");
    return studyRetryQueue.find(item => item.endpoint.endsWith("/pdf/annotation"));
  });
  assert.ok(queued, "a nota deve ficar na fila local quando o SOAA não está conectado");
  assert.equal(queued.payload.kind, "exam-quick-note");
  assert.equal(queued.payload.pageNumber, 2);
  assert.equal(queued.payload.content, "Revisar fórmula");
  assert.equal(queued.payload.documentKey.startsWith("sha256:"), true);
  assert.equal(queued.payload.examSessionId.startsWith("exam-"), true);

  await page.waitForFunction(() => document.querySelector("#status").textContent.includes("2 de 3"));
  await page.reload();
  await openFile(2);
  await page.waitForFunction(() => document.querySelector("#exam-name").value === "Simulado E2E");
  assert.equal(await page.isVisible("#exam-panel"), true);
  assert.equal(await page.innerText("#exam-status"), "Prova em andamento");
  assert.equal(await page.locator("#exam-toggle").isEnabled(), true);

  await page.click("#exam-finish");
  await page.waitForFunction(() => document.querySelector("#exam-status").textContent === "Prova finalizada");
  await waitSavedExam("exam.status", "finished");
  assert.equal((await examRecord()).exam.status, "finished");
  assert.deepEqual(errors, []);
  console.log(channel, await page.evaluate(() => navigator.userAgent));
});
