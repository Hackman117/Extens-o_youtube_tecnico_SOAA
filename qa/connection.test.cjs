"use strict";

// Run on Windows with node --test qa/connection.test.cjs. Use only disposable profiles and
// an isolated loopback bridge. No request should reach the student's Desktop.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const { chromium } = require("playwright-core");
const { Builder } = require("selenium-webdriver");
const firefox = require("selenium-webdriver/firefox");

async function waitFor(predicate, milliseconds) {
  const deadline = Date.now() + milliseconds;
  while (!(await predicate())) {
    if (Date.now() >= deadline) assert.fail("Timeout: " + predicate.toString());
    await sleep(500);
  }
}

async function openLibrary(t, channel, root) {
  if (channel === "firefox") {
    const uuid = randomUUID();
    const options = new firefox.Options().addArguments("-headless")
      .setPreference("extensions.webextensions.uuids", JSON.stringify({"youtube-tecnico-soaa@soaa.local": uuid}));
    const service = new firefox.ServiceBuilder().addArguments("--allow-system-access");
    const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
    t.after(() => driver.quit());
    await driver.installAddon(root, true);
    await driver.setContext("chrome");
    await driver.executeScript("gBrowser.selectedTab=gBrowser.addTab(arguments[0],{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})", "moz-extension://" + uuid + "/library.html");
    await driver.setContext("content");
    await driver.switchTo().window((await driver.getAllWindowHandles()).at(-1));
    await driver.wait(async () => (await driver.getCurrentUrl()).includes("library.html"), 20000);
    return (fn, arg) => driver.executeScript("return (" + fn.toString() + ")(arguments[0])", arg ?? null);
  }
  const context = await chromium.launchPersistentContext("", {
    channel, headless: true, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--load-extension=" + root, "--disable-sync", "--no-first-run"]
  });
  t.after(() => context.close());
  const session = await context.browser().newBrowserCDPSession();
  let id;
  try { ({id} = await session.send("Extensions.loadUnpacked", {path: root})); }
  catch {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", {timeout: 15000});
    id = new URL(worker.url()).host;
  }
  const page = await context.newPage();
  await page.goto("chrome-extension://" + id + "/library.html");
  return (fn, arg) => page.evaluate(fn, arg);
}

async function run(t, channel) {
  const key = randomUUID();
  let online = false, attempts = 0, reads = 0, notes = 0;
  const server = http.createServer((req, res) => {

    function reply(status) {
      res.writeHead(status, {"Content-Type":"application/json"});
      res.end(JSON.stringify({ok:status === 200}));
    }
    const origin = req.headers.origin || "";
    if (!/^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(origin)) return reply(403);
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-SOAA-Read");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") return reply(204);
    if (req.headers.authorization !== "Bearer " + key) return reply(401);
    if (req.url === "/api/extension/status" && (req.method === "GET" ||
        (req.method === "POST" && req.headers["x-soaa-read"] === "1" && !Number(req.headers["content-length"])))) {
      if (!online) { attempts++; return reply(503); }
      reads++;
      return reply(200);
    }
    if (req.url === "/api/extension/quick-note" && req.method === "POST" && !req.headers["x-soaa-read"]) {
      if (!online) return reply(503);
      notes++;
      return reply(200);
    }
    reply(404);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const port = server.address().port;
  assert.notEqual(port, 3333);
  const root = fs.mkdtempSync(path.resolve(os.tmpdir(), "soaa-connect-"));
  const variant = channel === "firefox" ? "firefox" : "chromium-edge";
  fs.cpSync(path.join(__dirname, "..", variant), root, {recursive:true});
  for (const name of ["manifest.json","background.js","library.js","popup.js","pdf-recent.js","content-youtube-panel.js","options.js"]) {
    const file = path.join(root,name);
    fs.writeFileSync(file,fs.readFileSync(file,"utf8").replaceAll("127.0.0.1:3333", "127.0.0.1:" + port));
  }
  const evaluate = await openLibrary(t, channel, root);
  t.after(() => {
    if (path.dirname(root) !== path.resolve(os.tmpdir()) || !/^soaa-connect-[a-zA-Z0-9]+$/.test(path.basename(root))) {
      throw Error("Unexpected temporary extension path");
    }
    fs.rmSync(root, {recursive:true, force:true, maxRetries:3});
  });
  await evaluate(token => browser.storage.local.set({settings:{soaaToken:token}}), key);
  await waitFor(() => attempts > 0, 30000);
  const result = await evaluate(() => browser.runtime.sendMessage({
    type:"soaa:study:note", payload:{url:"https://www.youtube.com/watch?v=sample",note:"QA"}
  }));
  assert.equal(result.queued,true);
  const pending = () => evaluate(async () => (await browser.storage.local.get("studyRetryQueue")).studyRetryQueue.length);
  assert.equal(await pending(),1);
  online = true;
  await waitFor(async () => reads > 0 && (await pending()) === 0, 95000);
  assert.equal(notes,1);
}

test("SOAA · reconexão após indisponibilidade", {concurrency:true}, async t => {
  await Promise.all(["chrome","msedge","firefox"].map(channel => t.test(channel, child => run(child,channel))));
});
