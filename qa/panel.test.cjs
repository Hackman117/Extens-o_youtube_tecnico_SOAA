"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {chromium} = require("playwright-core");
const {Builder} = require("selenium-webdriver");
const firefox = require("selenium-webdriver/firefox");

// Serve only a synthetic watch page. The study bridge never contacts a real account.
function instrument() {
  const timers = new Set();
  const schedule = window.setInterval.bind(window);
  const cancel = window.clearInterval.bind(window);
  window.setInterval = (...args) => {
    const id = schedule(...args);
    timers.add(id);
    return id;
  };
  window.clearInterval = id => { timers.delete(id); cancel(id); };
  let calls = 0;
  const video=document.querySelector("video");
  Object.defineProperties(video,{currentTime:{value:300},duration:{value:600}});
  const panelListeners = new Set();
  window.browser = {storage:{local:{get:async()=>({}),set:async()=>{}}},runtime:{
    id:"soaa-test",
    onMessage:{
      addListener(listener){panelListeners.add(listener);},
      removeListener(listener){panelListeners.delete(listener);}
    },
    async sendMessage(message) {
    if (message.type === "soaa:study:panel-state") calls++;
    return {ok:true, connected:true, subject:{id:1,name:"Eletrônica"}};
  }}};
  const navigate = url => {
    history.replaceState(null,"",url);
    document.dispatchEvent(new Event("yt-navigate-finish"));
  };
  const check = (expectedHosts, expectedTimers) => {
    const roots = document.querySelectorAll("#soaa-study-panel-root");
    if (panelListeners.size !== expectedHosts) throw Error("Unexpected panel listeners: "+panelListeners.size);
    if (roots.length !== expectedHosts || timers.size !== expectedTimers) {
      throw Error("Painéis: "+roots.length+" · intervalos: "+timers.size);
    }
    return roots[0]?.shadowRoot;
  };
  window.runCycles = count => {
    for (let i=0;i<count;i++) {
      navigate("/watch?v=lesson"+i+"&list=P&index=1");
      const root = check(1,0);
      const before = calls;
      root.querySelector(".launcher").click();
      check(1,1);
      if (root.querySelector("[data-tmc-position]").textContent!=="Aula 1 de 2" ||
          !root.querySelector("[data-tmc-video]").textContent.includes("05:00 / 10:00 · 50%")) throw Error("Posição incorreta");
      navigate("/watch?v=next"+i+"&list=P&index=2");
      check(1,1);
      if (calls-before !== 2) throw Error("Atualizações duplicadas ou ausentes");
      root.querySelector(".close").click();
      check(1,0);
      root.querySelector(".launcher").click();
      navigate("/feed");
      check(0,0);
    }
    return calls;
  };
}

async function fixture(t, target) {
  const js = ["content-youtube-panel.js","lib/track-course.js","track-watch.js"]
    .map(file=>fs.readFileSync(path.join(__dirname,"..",target,file),"utf8")).join("\n");
  const server = http.createServer((req,res)=>{
    if (req.url === "/panel.js") {
      res.setHeader("Content-Type","text/javascript");
      return res.end(js);
    }
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.end('<title>Aula</title><body><div id="movie_player"><video class="html5-main-video"></video></div><ytd-playlist-panel-renderer><span id="byline">1 / 2</span></ytd-playlist-panel-renderer><script>('+instrument.toString()+')()</script><script src="/panel.js"></script>');
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  return "http://127.0.0.1:"+server.address().port+"/feed";
}

for (const channel of ["msedge","chrome"]) test(channel+" · 50 ciclos de navegação",async t=>{
  const url = await fixture(t,"chromium-edge");
  const browser = await chromium.launch({channel,headless:true});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  const client = await page.context().newCDPSession(page);
  async function measure(){
    await client.send("HeapProfiler.collectGarbage");
    const {nodes, jsEventListeners} = await client.send("Memory.getDOMCounters");
    const {usedSize} = await client.send("Runtime.getHeapUsage");
    return {nodes,jsEventListeners,usedSize};
  }
  await page.goto(url);
  await page.evaluate(()=>window.runCycles(5));
  const before = await measure();
  await page.evaluate(()=>window.runCycles(50));
  const after = await measure();
  t.diagnostic(JSON.stringify({os:os.release(),version:browser.version(),before,after}));
  assert.deepEqual(errors,[]);
  assert.ok(after.jsEventListeners<=before.jsEventListeners);
  assert.ok(after.nodes<=before.nodes);
});

test("Firefox · 50 ciclos de navegação",async t=>{
  const url = await fixture(t,"firefox");
  const options = new firefox.Options().addArguments("-headless");
  const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).build();
  t.after(()=>driver.quit());
  await driver.get(url);
  const calls = await driver.executeScript("return window.runCycles(50)");
  assert.equal(calls,150);
  t.diagnostic("Firefox "+(await driver.getCapabilities()).get("browserVersion"));
});
