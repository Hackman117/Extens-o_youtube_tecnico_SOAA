"use strict";
(() => {
  let db;
  async function access(key, value, mode) {
    db ||= new Promise((resolve,reject)=>{
      const request = indexedDB.open("soaa-reading",1);
      request.onupgradeneeded = () => request.result.createObjectStore("pages");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const connection = await db;
    return new Promise((resolve,reject)=>{
      const tx = connection.transaction("pages",mode==="read" || mode==="keys" ? "readonly":"readwrite");
      const store = tx.objectStore("pages");
      const op = mode==="keys" ? store.getAllKeys() : mode==="read" ? store.get(key) : mode==="delete" ? store.delete(key) : store.put(value,key);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  globalThis.pdfShelf = {
    keys:()=>access(null,null,"keys"),
    read:key=>access(key,null,"read"),
    put:(key,value)=>access(key,value,"put"),
    remove:key=>access(key,null,"delete")
  };
})();
