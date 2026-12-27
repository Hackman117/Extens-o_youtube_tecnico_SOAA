/* Chrome and Edge expose the WebExtensions APIs through `chrome`; the shared
   extension logic uses the promise based `browser` namespace. */
(() => {
  if (!globalThis.browser && globalThis.chrome) globalThis.browser = globalThis.chrome;
})();
