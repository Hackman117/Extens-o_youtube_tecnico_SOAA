"use strict";
(() => {
  const defaults = Object.freeze({mode:"pen",color:"#d23b52"});
  const storageKey = hash => "pdf-tool-preferences:" + hash;
  function normalize(value) {
    const mode = ["pen","highlighter","eraser","lasso","line","arrow","rectangle","ellipse"].includes(value?.mode) ? value.mode : defaults.mode;
    const color = typeof value?.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color)
      ? value.color.toLowerCase() : defaults.color;
    return {mode,color};
  }
  async function load(storage, hash, demo, session) {
    const key = storageKey(hash);
    if (demo) return normalize(session.get(key));
    try {
      const stored = await storage.local.get(key);
      return normalize(stored[key]);
    } catch { return normalize(null); }
  }
  async function save(storage, hash, value, demo, session) {
    const key = storageKey(hash);
    const preference = normalize(value);
    if (demo) { session.set(key,preference); return "session"; }
    try {
      const state = await storage.local.get("extensionDemoEnabled");
      if (state.extensionDemoEnabled) return "demo-changed";
      await storage.local.set({[key]:preference});
      return "saved";
    } catch { return "failed"; }
  }
  globalThis.SoaaPdfToolSettings = Object.freeze({storageKey,normalize,load,save});
})();
