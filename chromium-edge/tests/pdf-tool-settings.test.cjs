const {test} = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
require(path.join(__dirname,"..","pdf-tool-settings.js"));

function settingsModule() {
  return globalThis.SoaaPdfToolSettings;
}

test("preferências PDF normalizam ferramenta e cor e isolam o modo demo", async () => {
  const settings = settingsModule();
  const values = {};
  const session = new Map();
  const storage = {local:{
    get:async key=>({[key]:values[key],extensionDemoEnabled:false}),
    set:async patch=>Object.assign(values,patch)
  }};
  const key = settings.storageKey("arquivo-a");
  assert.deepEqual({...settings.normalize({mode:"highlighter",color:"#00AAEE"})},{mode:"highlighter",color:"#00aaee"});
  assert.deepEqual({...settings.normalize({mode:"rectangle",color:"#123456"})},{mode:"rectangle",color:"#123456"});
  assert.deepEqual({...settings.normalize({mode:"lasso",color:"#123456"})},{mode:"lasso",color:"#123456"});
  assert.deepEqual({...settings.normalize({mode:"unknown",color:"red"})},{mode:"pen",color:"#d23b52"});
  assert.equal(key,"pdf-tool-preferences:arquivo-a");
  assert.equal(await settings.save(storage,"arquivo-a",{mode:"highlighter",color:"#00aaee"},false,session),"saved");
  assert.deepEqual({...await settings.load(storage,"arquivo-a",false,session)},{mode:"highlighter",color:"#00aaee"});
  assert.equal(await settings.save(storage,"arquivo-b",{mode:"pen",color:"#112233"},true,session),"session");
  assert.deepEqual({...await settings.load(storage,"arquivo-b",true,session)},{mode:"pen",color:"#112233"});
  assert.equal(values[settings.storageKey("arquivo-b")],undefined,"demo não deve persistir preferências reais");
});

test("preferências PDF toleram modo demo alterado e armazenamento bloqueado", async () => {
  const settings = settingsModule();
  const session = new Map();
  const changed = {local:{get:async()=>({extensionDemoEnabled:true}),set:async()=>assert.fail("não deve gravar")}};
  assert.equal(await settings.save(changed,"arquivo",{mode:"pen",color:"#123456"},false,session),"demo-changed");
  assert.deepEqual({...await settings.load(changed,"arquivo",true,session)},{mode:"pen",color:"#d23b52"});
  const unavailable = {local:{get:async()=>{throw Error("storage indisponível")},set:async()=>{throw Error("storage indisponível")}}};
  assert.equal(await settings.save(unavailable,"arquivo",{mode:"pen",color:"#123456"},false,session),"failed");
  assert.deepEqual({...await settings.load(unavailable,"arquivo",false,session)},{mode:"pen",color:"#d23b52"});
});
