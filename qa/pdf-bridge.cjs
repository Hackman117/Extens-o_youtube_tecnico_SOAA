"use strict";
// Run via the SOAA integration test. Both the database and browser profiles are disposable.
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const makePdf=require("./pdf-fixture.cjs");
const port=Number(process.env.SOAA_TEST_PORT);
const token=process.env.SOAA_TEST_TOKEN;
assert.ok(Number.isInteger(port) && port>1024 && port<=65535 && port!==3333 && token);
const root=path.join(process.env.SOAA_TEST_DIR,"extension");
fs.cpSync(path.resolve(__dirname,"../chromium-edge"),root,{recursive:true,errorOnExist:true,force:false});
for (const filename of ["manifest.json","background.js","pdf-recent.js"]) {
  const file=path.join(root,filename);
  fs.writeFileSync(file,fs.readFileSync(file,"utf8").replaceAll(":3333",":"+port));
}
const pair=page=>page.evaluate(soaaToken=>chrome.storage.local.set({settings:{soaaToken}}),token);
async function reader(channel,run) {
  const ctx=await chromium.launchPersistentContext("",{
    channel,headless:true,ignoreDefaultArgs:["--disable-extensions"],
    args:["--enable-unsafe-extension-debugging","--load-extension="+root,"--disable-sync","--no-first-run"]
  });
  try {
    const cdp=await ctx.browser().newBrowserCDPSession();
    let id;
    try {({id}=await cdp.send("Extensions.loadUnpacked",{path:root}));}
    catch {
      const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker",{timeout:10000});
      id=new URL(worker.url()).host;
    }
    const page=await ctx.newPage();
    page.setDefaultTimeout(12000);
    await page.goto("chrome-extension://"+id+"/pdf-reader.html");
    await run(page);
  } finally {await ctx.close();}
}
(async()=>{
  const file=makePdf();
  await reader("msedge",async page=>{
    await page.setInputFiles("#file",file);
    await page.fill("#page","33");
    await page.press("#page","Enter");
    await page.waitForFunction(async()=> (await chrome.storage.local.get("studyRetryQueue")).studyRetryQueue?.[0]?.payload.currentPage===33);
    await pair(page);
    await page.click("#next");
    await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("34 de 413"));
    const status=await page.innerText("#status");
    assert.match(status,/sincronizada/);
    assert.equal(await page.evaluate(async()=> (await chrome.storage.local.get({studyRetryQueue:[]})).studyRetryQueue.length),0);
    console.log("Edge: página 33 na fila, página 34 sincronizada.");
  });
  await reader("chrome",async page=>{
    const denied=await page.evaluate(async port=>{
      const response=await fetch("http://127.0.0.1:"+port+"/api/extension/pdf/recent",{
        method:"POST", headers:{Authorization:"Bearer teste-invalido"}
      });
      return response.status;
    },port);
    assert.equal(denied,401);
    await pair(page);
    const reply=page.waitForResponse(r=>r.url().endsWith("/pdf/recent") && r.request().method()!=="OPTIONS");
    await page.click("#recent-pdfs");
    const response=await reply;
    assert.equal(response.status(),200);
    const rows=await response.json();
    assert.equal(rows.length,1);
    assert.equal(rows[0].currentPage,34);
    assert.equal(rows[0].totalPages,413);
    assert.equal(rows[0].sourceUrl,undefined);
    await page.waitForSelector("#recent-list button");
    assert.match(await page.innerText("#recent-list"),/Página 34 de 413/);
    await page.locator("#recent-list button").first().click();
    await page.setInputFiles("#recent-file",{...file,buffer:Buffer.from("outro arquivo")});
    await page.waitForFunction(()=>document.querySelector("#recent-state").textContent.includes("Arquivo diferente"));
    await page.setInputFiles("#recent-file",file);
    await page.waitForFunction(()=>document.querySelector("#page").value==="34" && !document.querySelector("#next").disabled);
    await page.reload();
    await page.setInputFiles("#file",file);
    await page.waitForFunction(()=>!document.querySelector("#next").disabled);
    assert.equal(await page.inputValue("#page"),"34","A página retomada do SOAA deve persistir no novo perfil");
    console.log("Chrome: arquivo divergente recusado, PDF correto retomado na página 34.");
  });
})().catch(error=>{console.error(error);process.exitCode=1;});
