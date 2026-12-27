"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require("playwright-core");

function makePdf() {
  const pages = Array.from({length:413},(_,i)=>(i+3)+" 0 R");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 413 /Kids ["+pages.join(" ")+"] >>"
  ];
  // Different colors make a stale canvas detectable even when the input changes.
  for(let i=1;i<=413;i++) {
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> /Contents "+(416+i%2)+" 0 R >>");
  }
  for(const color of ["1 0 0","0 0 1"]) {
    const stream = color+" rg 0 0 595 842 re f";
    objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");
  }
  let pdf = "%PDF-1.4\n";
  const count = objects.length+1;
  let xref = "xref\n0 "+count+"\n0000000000 65535 f \n";
  objects.forEach((body,i)=>{
    xref+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+body+"\nendobj\n";
  });
  return {name:"ARQUIT~2.PDF",mimeType:"application/pdf",
    buffer:Buffer.from(pdf+xref+"trailer\n<< /Size "+count+" /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF")};
}

for (const channel of ["msedge","chrome"]) test(channel+" · PDF local com 413 páginas",async t=>{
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
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  const file = makePdf();
  const queue = () => page.evaluate(async()=>{
    const {studyRetryQueue=[]} = await chrome.storage.local.get("studyRetryQueue");
    return studyRetryQueue.map(item=>item.payload.currentPage);
  });
  const pixel = () => page.evaluate(()=>Array.from(document.querySelector("#sheet")
    .getContext("2d").getImageData(10,10,1,1).data));
  await page.goto("chrome-extension://"+id+"/pdf-reader.html");
  await page.setInputFiles("#file",file);
  await page.waitForFunction(()=>document.querySelector("#page").value==="1");
  assert.deepEqual(await queue(),[]);
  await page.fill("#page","33");
  await page.press("#page","Enter");
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("33 de 413"));
  assert.deepEqual(await pixel(),[0,0,255,255]);
  assert.deepEqual(await queue(),[33]);
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await page.mouse.move(450,480);
  await page.mouse.wheel(0,240);
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("34 de 413"));
  assert.deepEqual(await pixel(),[255,0,0,255]);
  assert.deepEqual(await queue(),[34]);
  await page.reload();
  await page.setInputFiles("#file",file);
  await page.waitForFunction(()=>document.querySelector("#page").value==="34");
  assert.deepEqual(await pixel(),[255,0,0,255]);
  assert.deepEqual(await queue(),[34]);
  assert.deepEqual(errors,[]);
  t.diagnostic(channel+" "+ctx.browser().version());
});
