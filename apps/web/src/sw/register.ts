/** Registers the service worker in production builds only (dev uses Vite's server and must stay uncached). */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((e: unknown) => console.warn("service worker:", e));
  });
}
