(() => {
  function addGetOrInsertComputed(proto) {
    if (typeof proto.getOrInsertComputed === "function") return;
    Object.defineProperty(proto, "getOrInsertComputed", {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed(key, callbackfn) {
        if (typeof callbackfn !== "function") throw new TypeError("callbackfn is not a function");
        if (this.has(key)) return this.get(key);
        const value = callbackfn(key);
        this.set(key, value);
        return value;
      }
    });
  }
  addGetOrInsertComputed(Map.prototype);
  addGetOrInsertComputed(WeakMap.prototype);
})();
