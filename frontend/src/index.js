import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import BUILD_VERSION from "./buildVersion";

// Detect deployments while a customer keeps an older tab open.
// The version endpoint is fetched with cache: 'no-store' so browser/CDN caches
// cannot hide a newly deployed build. Avoid reloading while a form is being edited.
if (process.env.NODE_ENV === "production") {
  let checking = false;
  const checkForNewBuild = async () => {
    if (checking || document.visibilityState !== "visible") return;

    // Never reload during checkout: a payment gateway dialog or verification
    // callback may be active even when no form field currently has focus.
    const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";
    if (currentPath === "/checkout") return;

    checking = true;
    try {
      const response = await fetch(`/build-version.json?check=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!response.ok) return;
      const latest = await response.json();
      if (latest.version && latest.version !== BUILD_VERSION) {
        const active = document.activeElement;
        const editing = active && (
          active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.isContentEditable
        );
        // Retry soon rather than discarding a customer's/admin's in-progress input.
        if (!editing) window.location.reload();
      }
    } catch (_) {
      // A temporary network failure must not interrupt shopping.
    } finally {
      checking = false;
    }
  };

  window.setInterval(checkForNewBuild, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForNewBuild();
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
