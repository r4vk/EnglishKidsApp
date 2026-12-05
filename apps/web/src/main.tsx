import "@fontsource/andika/latin-400.css";
import "@fontsource/andika/latin-700.css";
import "@fontsource/patrick-hand/latin-400.css";
import "./ui/theme.css";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { isAdminPath } from "./admin/paths.js";
import { forgetSavedData } from "./progress.js";
import { reloadOnStaleChunk, sessionStore } from "./stale-chunk.js";
import { registerServiceWorker } from "./sw/register.js";

// The admin panel is a separate chunk: children never download it, and it never registers the service worker.
const AdminApp = lazy(() => import("./admin/AdminApp.js"));
const admin = isAdminPath(window.location.pathname);

reloadOnStaleChunk(window, sessionStore(window));
if (!admin) {
  try {
    forgetSavedData(window.localStorage);
  } catch {
    // site storage blocked: nothing was saved there
  }
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      {admin ? (
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
      ) : (
        <App />
      )}
    </StrictMode>,
  );
}

if (!admin) registerServiceWorker();
