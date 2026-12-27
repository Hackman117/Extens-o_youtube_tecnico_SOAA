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

for (const channel of ["msedge","chrome"]) test(channel+" · caneta, pressão, borracha e histórico",async t=>{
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
  await page.click("#ink-toggle");
  await page.selectOption("#ink-width","6");
  const overlay=page.locator("#ink-overlay");
  const box=await overlay.boundingBox();
  const gesture=(type,x,pressure,id=1,pointerType="pen",button=0)=>overlay.dispatchEvent(type,{
    pointerType,isPrimary:true,pointerId:id,clientX:box.x+x,clientY:box.y+80,pressure,button,bubbles:true
  });
  const alpha=x=>overlay.evaluate((c,x)=>{
    const r=c.getBoundingClientRect();
    return c.getContext("2d").getImageData(x*c.width/r.width,80*c.height/r.height,1,1).data[3];
  },x);
  await gesture("pointerdown",20,0.1);
  await gesture("pointerdown",150,0.5,2,"touch");
  await gesture("pointerup",150,0,2,"touch");
  await gesture("pointermove",120,0.9);
  assert.ok(await alpha(70));
  await gesture("pointerup",120,0);
  await page.click("#ink-save");
  await page.waitForFunction(()=>document.querySelector("#ink-save").disabled);
  const points=await page.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).find(([k])=>k.startsWith("pdf-ink:"))[1][0].points);
  assert.ok(points[0][2]<points[1][2]);
  await page.selectOption("#ink-mode","eraser");
  await gesture("pointerdown",70,0.4);
  await gesture("pointerup",70,0);
  assert.equal(await alpha(70),0);
  await page.click("#ink-undo");
  assert.ok(await alpha(70));
  await page.click("#ink-redo");
  assert.equal(await alpha(70),0);
  await page.click("#ink-undo");
  await page.selectOption("#ink-mode","pen");
  await gesture("pointerdown",70,0.4,1,"pen",5);
  await gesture("pointerup",70,0,1,"pen",5);
  assert.equal(await alpha(70),0);
  await page.click("#ink-undo");
  await page.click("#ink-save");
  await page.waitForFunction(()=>document.querySelector("#ink-save").disabled);
  await page.click("#next");
  await page.waitForFunction(()=>document.querySelector("#page").value==="2");
  assert.equal(await alpha(70),0);
  assert.ok(await page.isDisabled("#ink-undo"));
  await page.click("#prev");
  await page.waitForFunction(()=>document.querySelector("#page").value==="1"&&!document.querySelector("#next").disabled);
  assert.ok(await alpha(70));
  const rect=await overlay.boundingBox();
  await page.mouse.move(rect.x+20,rect.y+80);
  await page.mouse.down();
  await page.mouse.move(rect.x+120,rect.y+80,{steps:5});
  await page.mouse.up();
  assert.ok(await page.isEnabled("#ink-undo"));
  await page.keyboard.press("Control+z");
  assert.ok(await page.isEnabled("#ink-redo"));
  await page.keyboard.press("Control+y");
  assert.ok(await page.isEnabled("#ink-undo"));
  assert.deepEqual(errors,[]);
});
