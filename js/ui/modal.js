/**
 * Shared UI Utilities: Escaping, Toast Notifications, and Modal Dialogs
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function showToast(message, type = "info", durationMs = 3400) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, durationMs);
}

export function openModal({ title, bodyHtml, footerButtons = [], maxWidth = "640px" }) {
  const backdrop = document.getElementById("modal-backdrop");
  const box = backdrop.querySelector(".modal-box");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");

  box.style.maxWidth = maxWidth;
  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  footerEl.innerHTML = "";

  for (const btnCfg of footerButtons) {
    const btn = document.createElement("button");
    btn.className = `btn ${btnCfg.className || ""}`;
    btn.textContent = btnCfg.label;
    btn.addEventListener("click", () => {
      if (btnCfg.onClick) btnCfg.onClick({ close: closeModal, bodyEl });
    });
    footerEl.appendChild(btn);
  }

  backdrop.classList.remove("hidden");
  return { close: closeModal, bodyEl, footerEl };
}

export function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  if (backdrop) backdrop.classList.add("hidden");
}

export function initModalCloseHandlers() {
  const backdrop = document.getElementById("modal-backdrop");
  const closeBtn = document.getElementById("modal-close-btn");
  closeBtn?.addEventListener("click", closeModal);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
}
