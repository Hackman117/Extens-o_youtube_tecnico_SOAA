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
  const checkFit=async()=>{
    const sheet=await page.locator("#sheet").boundingBox();
    const header=await page.locator("header").boundingBox();
    assert.ok(header.height<=32 && sheet.y>=header.height);
    assert.ok(sheet.y+sheet.height<=page.viewportSize().height+1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await checkFit();
  await page.click("#fit");
  assert.ok((await page.locator("#sheet").boundingBox()).height>page.viewportSize().height);
  const checkWidth=async()=>{
    const [x,end,left,right]=await page.evaluate(()=>{
      const bounds=id=>document.getElementById(id).getBoundingClientRect();
      const pdf=bounds("sheet");
      return [pdf.left,pdf.right,bounds("notebook").right,bounds("tools").left || document.documentElement.clientWidth];
    });
    assert.ok(Math.abs(x-left)<1 && Math.abs(end-right)<1,JSON.stringify({x,end,left,right}));
  };
  await checkWidth();
  for(const button of ["#sidebar-toggle","#tools-toggle","#sidebar-toggle","#tools-toggle"]){
    await page.click(button);
    await checkWidth();
  }
  await page.click("#fit");
  await checkFit();
  await page.click("#bookmark");
  await page.fill("#page-note","Revisar diagrama");
  await page.click("#save-note");
  await page.waitForFunction(()=>document.querySelector("#note-state").textContent.includes("salva"));
  await page.click('[data-page="35"]');
  await page.waitForFunction(()=>document.querySelector("#page").value==="35" && !document.querySelector("#next").disabled);
  assert.equal(await page.inputValue("#page-note"),"");
  await page.click("#saved-only");
  await page.click('[data-page="34"]');
  await page.waitForFunction(()=>document.querySelector("#page-note").value==="Revisar diagrama");
  await page.reload();
  await page.setInputFiles("#file",file);
  await page.waitForFunction(()=>document.querySelector("#page-note").value==="Revisar diagrama");
  assert.equal(await page.getAttribute("#bookmark","aria-pressed"),"true");
  await page.setViewportSize({width:390,height:780});
  await page.click("#sidebar-toggle");
  assert.ok(await page.isVisible("#notebook"));
  await page.click("#sidebar-toggle");
  assert.ok(!await page.isVisible("#notebook"));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await checkFit();
  await page.click("#tools-toggle");
  await page.click("#pen-only");
  assert.equal(await page.getAttribute("#pen-only","aria-pressed"),"true");
  await page.click("#tools-toggle");
  await page.setViewportSize({width:1920,height:1080});
  await checkFit();
  await page.fill("#page","1");
  await page.press("#page","Enter");
  await page.waitForFunction(()=>document.querySelector("#page").value==="1"&&!document.querySelector("#next").disabled);
  await page.click("#add-page");
  await page.waitForFunction(()=>document.querySelector("#total").textContent==="414" && !document.querySelector("#next").disabled);
  assert.equal(await page.inputValue("#page"),"2");
  assert.match(await page.innerText('[data-page="2"]'),/1 · Extra 1/);
  assert.equal(await page.locator('[data-page="2"]').evaluate(e=>e.classList.contains("extra")),true);
  assert.match(await page.innerText('[data-page="3"]'),/Página 2/);
  assert.deepEqual(await pixel(),[255,255,255,255]);
  await page.click("#ink-toggle");
  const layer=page.locator("#ink-overlay");
  const rect=await layer.boundingBox();
  const draw=async()=>{
    await page.mouse.move(rect.x+20,rect.y+40);
    await page.mouse.down();
    await page.mouse.move(rect.x+140,rect.y+40,{steps:8});
    await page.mouse.up();
  };
  await draw();
  assert.ok(await page.isDisabled("#ink-save"));
  await page.click("#pen-only");
  await draw();
  await page.click("#ink-save");
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("Resolução salva"));
  await page.fill("#page-note","Resposta 1");
  await page.click("#save-note");
  await page.waitForFunction(()=>document.querySelector("#note-state").textContent.includes("salva"));
  await page.click("#next");
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("2 de 413"));
  assert.equal(await page.inputValue("#page"),"3");
  assert.deepEqual(await pixel(),[255,0,0,255]);
  assert.deepEqual(await queue(),[2]);
  await page.reload();
  await page.setInputFiles("#file",file);
  await page.waitForFunction(()=>document.querySelector("#page").value==="3");
  await page.click("#prev");
  await page.waitForFunction(()=>document.querySelector("#page-note").value==="Resposta 1");
  assert.deepEqual(await pixel(),[255,255,255,255]);
  assert.ok(await layer.evaluate(c=>{
    const r=c.getBoundingClientRect();
    return c.getContext("2d").getImageData(80*c.width/r.width,40*c.height/r.height,1,1).data[3];
  }));
  await page.click("#add-page");
  await page.waitForFunction(()=>document.querySelector("#total").textContent==="415" && !document.querySelector("#next").disabled);
  assert.equal(await page.inputValue("#page"),"3");
  assert.equal(await page.inputValue("#page-note"),"");
  await page.click("#prev");
  await page.waitForFunction(()=>document.querySelector("#page-note").value==="Resposta 1");
  assert.match(await page.innerText('[data-page="3"]'),/1 · Extra 2/);
  assert.match(await page.innerText('[data-page="2"]'),/1 · Extra 1/);
  const png=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=300;c.height=200;
    const ctx=c.getContext("2d");ctx.fillStyle="#008833";ctx.fillRect(0,0,300,200);
    return c.toDataURL().split(",")[1];
  });
  await page.selectOption("#paper","grid");
  await page.waitForFunction(()=>document.querySelector("#media-state").textContent.includes("Salvo"));
  await page.setInputFiles("#image-file",{name:"invalid.png",mimeType:"image/png",buffer:Buffer.from("invalid")});
  await page.waitForFunction(()=>document.querySelector("#media-state").textContent.includes("inválida"));
  const upload=()=>page.setInputFiles("#image-file",{name:"figura.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await upload();
  const waitSaved=()=>page.waitForFunction(()=>document.querySelector("#media-state").textContent.includes("Salvo"));
  await waitSaved();
  const media=page.locator("#media-layer");
  const color=()=>media.evaluate(c=>Array.from(c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data));
  assert.deepEqual(await color(),[0,136,51,255]);
  await page.click("#edit-image");
  const box=await media.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+20,y+15);await page.mouse.up();
  await waitSaved();
  await page.locator("#image-size").press("ArrowLeft");
  await waitSaved();
  await page.click("#edit-image");
  if(await page.getAttribute("#ink-toggle","aria-pressed")==="false")await page.click("#ink-toggle");
  await page.mouse.move(x-30,y);await page.mouse.down();await page.mouse.move(x+30,y,{steps:6});await page.mouse.up();
  await page.click("#ink-save");
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("Resolução salva"));
  await page.reload();
  await page.setInputFiles("#file",file);
  await page.waitForFunction(()=>!document.querySelector("#prev").disabled);
  await page.click('[data-page="2"]');
  await page.waitForFunction(()=>document.querySelector("#page-note").value==="Resposta 1"&&!document.querySelector("#next").disabled);
  assert.deepEqual(await color(),[0,136,51,255]);
  assert.ok(await layer.evaluate(c=>c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data[3]));
  const download=page.waitForEvent("download");
  await page.click("#export-sheet");
  assert.match((await download).suggestedFilename(),/png$/);
  await page.click("#edit-image");
  await page.click("#delete-image");
  await waitSaved();
  assert.equal(await page.inputValue("#paper"),"grid");
  await page.selectOption("#paper","plain");await waitSaved();
  assert.equal((await color())[3],0);
  await page.click("#media-undo");await waitSaved();
  assert.ok(await layer.evaluate(c=>c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data[3]));
  await page.click("#media-undo");
  await waitSaved();
  assert.deepEqual(await color(),[0,136,51,255]);
  await page.click("#recent-pdfs");
  await page.waitForSelector("#recent-list button");
  assert.match(await page.innerText("#recent-list"),/Página 2 de 413/);
  await page.click("#keep-pdf");
  await page.waitForSelector("#recent-list [data-stored]");
  await page.reload();
  await page.click("#recent-pdfs");
  await page.click("#recent-list [data-stored]");
  await page.waitForFunction(()=>document.querySelector("#page").value==="4"&&!document.querySelector("#next").disabled);
  assert.deepEqual(await pixel(),[255,0,0,255]);
  await page.evaluate(()=>chrome.storage.local.set({settings:{soaaToken:"token-de-teste"}}));
  await page.route("http://127.0.0.1:3333/api/extension/pdf/recent",route=>route.fulfill({
    contentType:"application/json",body:JSON.stringify([{title:"Geometria",currentPage:26,totalPages:80,updatedAt:"2026-12-26T20:00:00Z",fileHash:"sha256:"+"a".repeat(64)}])
  }));
  await page.click("#recent-pdfs");
  await page.waitForFunction(()=>document.querySelector("#recent-list").textContent.includes("Geometria"));
  assert.match(await page.innerText("#recent-list"),/Página 26 de 80/);
  await page.click("#recent-close");
  await page.emulateMedia({media:"print"});
  assert.equal(await page.isVisible("#notebook"),false);
  assert.equal(await page.isVisible("#tools"),false);
  assert.equal(await page.isVisible("#sheet"),true);
  assert.deepEqual(errors,[]);
  t.diagnostic(channel+" "+ctx.browser().version());
});
