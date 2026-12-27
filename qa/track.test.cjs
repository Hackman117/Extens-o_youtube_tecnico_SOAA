"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require("playwright-core");

for (const channel of ["msedge","chrome"]) test(channel+" · biblioteca TrackMyCourse",async t=>{
  const root = path.resolve(__dirname,"../chromium-edge");
  const ctx = await chromium.launchPersistentContext("",{
    channel,headless:true,ignoreDefaultArgs:["--disable-extensions"],
    args:["--enable-unsafe-extension-debugging","--load-extension="+root,"--disable-sync","--no-first-run"]
  });
  t.after(()=>ctx.close());
  const cdp = await ctx.browser().newBrowserCDPSession();
  let id;
  try { ({id}=await cdp.send("Extensions.loadUnpacked",{path:root})); }
  catch {
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker",{timeout:8000});
    id = new URL(worker.url()).host;
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  await page.goto("chrome-extension://"+id+"/library.html");
  const data={P:{courseName:"Eletrônica",videoWatchStatus:{AAA:false,BBB:true},lastWatchedVideoId:"BBB"}};
  await page.setInputFiles("#tmc-file",{name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({version:1,data}))});
  await page.waitForSelector("#tmc-preview li");
  assert.equal(await page.locator("#playlists").getByText("Eletrônica").count(),0);
  await page.click("#tmc-confirm");
  const link=page.locator("#playlists").getByText("Continuar no YouTube");
  assert.equal(await link.getAttribute("href"),"https://www.youtube.com/watch?v=BBB&list=P");
  await page.reload();
  await link.waitFor();
  assert.match(await page.locator("#playlists").innerText(),/Eletrônica/);
});
