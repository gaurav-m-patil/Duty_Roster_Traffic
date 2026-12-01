/**
 * Traffic Police Duty Roster Management — Main Application Coordinator
 */

import { SECURITY_CONFIG } from "./firebase-config.js";
import {
  initDatabase,
  bootLoad,
  loadRoster,
  saveRoster,
  saveEmployees,
  saveConfig,
  saveLocalDraft,
  loadLocalDraft,
  clearLocalDraft,
  signInWithEmail,
  signOutUser,
  subscribeAuth,
  dbStats
} from "./db.js";
import {
  createEmptyRoster,
  normalizeRosterShape,
  cloneRosterForNewDay,
  detectRosterConflicts,
  clearUnavailableFromRoster,
  evaluateEmployeeStatus,
  formatWhatsAppSummary,
  getWeekday,
  shiftDate
} from "./roster-engine.js";
import { importExcelFile, exportBackupExcel } from "./excel-importer.js";
import { exportOfficialPdf } from "./pdf-exporter.js";
import { buildSampleSeedData } from "./sample-seed.js";
import { initModalCloseHandlers, openModal, showToast, escapeHtml } from "./ui/modal.js";
import { createRosterViewController } from "./ui/roster-view.js";
import { createDirectoryViewController } from "./ui/directory-view.js";
import { createConfigViewController } from "./ui/config-view.js";

const state = {
  config: null,
  employees: {},
  index: { docType: "index", dates: {} },
  roster: null,
  dirty: false,
  undoStack: [],
  redoStack: [],
  activeView: "roster",
  user: null
};

let rosterView = null;
let directoryView = null;
let configView = null;

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function updateTopStatus() {
  const pill = document.getElementById("db-status-pill");
  if (pill) {
    const modeLabel = dbStats.mode === "firebase" ? "Firebase Connected" : "Local Demo Mode";
    pill.textContent = `${modeLabel} • ${dbStats.reads} reads`;
    pill.classList.toggle("firebase", dbStats.mode === "firebase");
  }

  const unitEl = document.getElementById("header-unit-name");
  if (unitEl && state.config?.unitName) {
    unitEl.textContent = state.config.unitName;
  }

  const dirtyEl = document.getElementById("dirty-indicator");
  const finEl = document.getElementById("finalized-indicator");
  if (dirtyEl) dirtyEl.classList.toggle("hidden", !state.dirty);
  if (finEl) finEl.classList.toggle("hidden", state.roster?.status !== "finalized");

  const undoBtn = document.getElementById("btn-undo");
  const redoBtn = document.getElementById("btn-redo");
  if (undoBtn) undoBtn.disabled = state.undoStack.length === 0;
  if (redoBtn) redoBtn.disabled = state.redoStack.length === 0;
}

function populateHistorySelect() {
  const sel = document.getElementById("roster-history-select");
  if (!sel) return;
  const dates = Object.keys(state.index?.dates || {}).sort().reverse();
  sel.innerHTML = `<option value="">Saved Dates (${dates.length})…</option>` +
    dates
      .map((d) => {
        const meta = state.index.dates[d];
        return `<option value="${d}" ${state.roster?.date === d ? "selected" : ""}>${d} (${getWeekday(d).slice(0, 3)}) • ${meta.status}</option>`;
      })
      .join("");
}

function applyRosterChange(nextRoster, { recordUndo = true } = {}) {
  if (recordUndo && state.roster) {
    state.undoStack.push(structuredClone(state.roster));
    if (state.undoStack.length > 40) state.undoStack.shift();
    state.redoStack = [];
  }
  state.roster = nextRoster;
  state.dirty = true;
  updateTopStatus();
  rosterView.render();
}

function undo() {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(structuredClone(state.roster));
  state.roster = state.undoStack.pop();
  state.dirty = true;
  updateTopStatus();
  rosterView.render();
}

function redo() {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(structuredClone(state.roster));
  state.roster = state.redoStack.pop();
  state.dirty = true;
  updateTopStatus();
  rosterView.render();
}

async function switchRosterDate(dateStr) {
  if (!dateStr) return;
  if (state.dirty) {
    saveLocalDraft(state.roster.date, state.roster);
  }

  let loaded = await loadRoster(dateStr, state.config);
  if (!loaded) {
    loaded = createEmptyRoster(dateStr, state.config);
  }

  // Check for unsaved local draft recovery
  const draft = loadLocalDraft(dateStr);
  if (draft && draft.roster) {
    openModal({
      title: "Recover Unsaved Local Draft?",
      maxWidth: "460px",
      bodyHtml: `
        <p>An unsaved auto-saved draft was found for <strong>${escapeHtml(dateStr)}</strong> (saved at ${new Date(draft.savedAt).toLocaleString()}).</p>
        <p>Do you want to restore those edits or discard the draft?</p>
      `,
      footerButtons: [
        {
          label: "Discard Draft",
          onClick: ({ close }) => {
            clearLocalDraft(dateStr);
            close();
          }
        },
        {
          label: "Restore Draft",
          className: "btn-primary",
          onClick: ({ close }) => {
            state.roster = normalizeRosterShape(draft.roster, state.config);
            state.dirty = true;
            state.undoStack = [];
            state.redoStack = [];
            updateTopStatus();
            rosterView.render();
            close();
            showToast("Draft restored.", "success");
          }
        }
      ]
    });
  }

  state.roster = loaded;
  state.dirty = false;
  state.undoStack = [];
  state.redoStack = [];

  document.getElementById("roster-date-input").value = dateStr;
  document.getElementById("roster-weekday-tag").textContent = getWeekday(dateStr);
  populateHistorySelect();
  updateTopStatus();
  rosterView.render();
}

function openConflictModal({ prevDate = null } = {}) {
  const { roster, employees, config } = state;
  const { duplicates, unavailableAssigned } = detectRosterConflicts(roster, employees, config);

  // Also detect newly returned employees if cloned from prevDate
  let returnedHtml = "";
  if (prevDate) {
    const returned = Object.values(employees)
      .filter((e) => e.active !== false)
      .filter((e) => {
        const prevSt = evaluateEmployeeStatus(e, prevDate);
        const curSt = evaluateEmployeeStatus(e, roster.date);
        return (prevSt.status === "leave" || prevSt.status === "weekly_off") && curSt.status === "available";
      });
    if (returned.length) {
      returnedHtml = `
        <div style="margin-top:12px;padding:10px;background:#ecfdf5;border:1px solid #6ee7b7;border-radius:6px;">
          <strong>Newly Available Staff (${returned.length})</strong> — returned from Leave/Weekly Off since ${escapeHtml(prevDate)}:
          <ul style="margin:6px 0 0;padding-left:18px;max-height:110px;overflow-y:auto;">
            ${returned.map((e) => `<li>${escapeHtml(e.designationShort)} ${escapeHtml(e.buckleNo || "")} ${escapeHtml(e.lastName)} (${escapeHtml(e.fullName)})</li>`).join("")}
          </ul>
        </div>
      `;
    }
  }

  const unavailListHtml = unavailableAssigned.length
    ? `
      <p><strong>${unavailableAssigned.length} assigned personnel</strong> are on Weekly Off or Leave on <strong>${escapeHtml(roster.date)} (${escapeHtml(roster.weekday)})</strong>:</p>
      <ul style="padding-left:18px;max-height:180px;overflow-y:auto;">
        ${unavailableAssigned
          .map(
            (u) => `<li><strong>${escapeHtml(u.emp.designationShort)} ${escapeHtml(u.emp.lastName)}</strong> — <span class="badge badge-leave">${escapeHtml(u.reason)}</span> (${escapeHtml(u.locations.map((l) => l.label).join(", "))})</li>`
          )
          .join("")}
      </ul>
    `
    : `<p style="color:#059669;font-weight:700;">No Leave / Weekly Off conflicts detected.</p>`;

  const dupHtml = duplicates.length
    ? `<p style="color:#dc2626;font-weight:700;">Duplicates found: ${duplicates.map((d) => escapeHtml(d.emp?.lastName || d.empId)).join(", ")}</p>`
    : "";

  openModal({
    title: "Conflict Resolution & Reconciliation",
    maxWidth: "560px",
    bodyHtml: `${dupHtml}${unavailListHtml}${returnedHtml}`,
    footerButtons: [
      { label: "Close", onClick: ({ close }) => close() },
      ...(unavailableAssigned.length > 0
        ? [
            {
              label: "Clear All Unavailable",
              className: "btn-danger",
              onClick: ({ close }) => {
                const cleaned = clearUnavailableFromRoster(state.roster, state.employees, state.config);
                applyRosterChange(cleaned);
                close();
                showToast(`Cleared ${unavailableAssigned.length} unavailable assignments.`, "success");
              }
            }
          ]
        : [])
    ]
  });
}

async function copyFromPreviousDay({ applyWeeklyRotation = false }) {
  const targetDate = state.roster.date;
  const savedDates = Object.keys(state.index?.dates || {})
    .filter((d) => d < targetDate)
    .sort()
    .reverse();

  const defaultSource = savedDates[0] || shiftDate(targetDate, -1);

  openModal({
    title: applyWeeklyRotation ? "New Week — Copy & Swap Shifts" : "Copy Previous Day Roster",
    maxWidth: "460px",
    bodyHtml: `
      <p>${applyWeeklyRotation
        ? "This copies a previous roster and automatically swaps <strong>Shift 1 ↔ Shift 2</strong> for all rotatable Main Duty Points and all 4 Rider Beats (fixed admin points, Crane, and Night Duty remain unchanged)."
        : "Copy all shift assignments from a previous date onto <strong>" + escapeHtml(targetDate) + "</strong>."}</p>
      <div class="form-field">
        <label>Source Date</label>
        <input type="date" id="f-copy-source-date" value="${defaultSource}" />
      </div>
    `,
    footerButtons: [
      { label: "Cancel", onClick: ({ close }) => close() },
      {
        label: applyWeeklyRotation ? "Copy & Swap Shifts" : "Copy Roster",
        className: "btn-primary",
        onClick: async ({ close }) => {
          const srcDate = document.getElementById("f-copy-source-date").value;
          if (!srcDate) return;
          const srcRoster = await loadRoster(srcDate, state.config);
          if (!srcRoster) {
            showToast(`No saved roster found for ${srcDate}.`, "warn");
            return;
          }
          const next = cloneRosterForNewDay(srcRoster, targetDate, state.config, { applyWeeklyRotation });
          applyRosterChange(next);
          close();
          showToast(
            applyWeeklyRotation
              ? `Weekly rotation applied from ${srcDate} → ${targetDate}.`
              : `Copied roster from ${srcDate}.`,
            "success"
          );
          openConflictModal({ prevDate: srcDate });
        }
      }
    ]
  });
}

function openExcelModal() {
  openModal({
    title: "Excel (.xlsx) Import & Backup Export",
    maxWidth: "520px",
    bodyHtml: `
      <div style="margin-bottom:14px;">
        <h4 style="margin:0 0 6px;">Import Duty Sheet.xlsx</h4>
        <p style="margin:0 0 8px;color:#475569;">Parses <code>Emp_Data</code> (preserving leading-zero Buckle Nos, leaves, weekly offs, skipping blank rows) and optionally imports <code>MainSheet</code> as an initial roster.</p>
        <input type="file" id="f-excel-file" accept=".xlsx,.xls,.csv" />
        <label style="display:flex;align-items:center;gap:6px;margin-top:8px;">
          <input type="checkbox" id="f-import-mainsheet" checked />
          Also import MainSheet roster snapshot
        </label>
        <div id="excel-preview-box" style="margin-top:10px;"></div>
      </div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:12px 0;" />
      <div>
        <h4 style="margin:0 0 6px;">Export Backup (.xlsx)</h4>
        <p style="margin:0 0 8px;color:#475569;">Downloads a complete 2-sheet Excel workbook (<code>MainSheet</code> + <code>Emp_Data</code>) for archival.</p>
        <button type="button" class="btn btn-success" id="btn-modal-export-xlsx">Download Duty_Sheet_${escapeHtml(state.roster.date)}.xlsx</button>
      </div>
    `,
    footerButtons: [{ label: "Close", onClick: ({ close }) => close() }]
  });

  document.getElementById("btn-modal-export-xlsx")?.addEventListener("click", () => {
    exportBackupExcel(state.roster, state.employees, state.config);
    showToast("Excel backup downloaded.", "success");
  });

  document.getElementById("f-excel-file")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const previewEl = document.getElementById("excel-preview-box");
    previewEl.innerHTML = `<span style="color:#2563eb;">Parsing workbook…</span>`;
    try {
      const res = await importExcelFile(file, state.config);
      const importMain = document.getElementById("f-import-mainsheet")?.checked;
      const sampleBuckles = Object.values(res.employees)
        .filter((emp) => emp.buckleNo && emp.buckleNo.startsWith("0"))
        .slice(0, 4)
        .map((emp) => emp.buckleNo)
        .join(", ");

      previewEl.innerHTML = `
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:10px;">
          <div><strong>Parsed Staff:</strong> ${res.employeeCount} active personnel</div>
          ${sampleBuckles ? `<div><strong>Leading-Zero Check:</strong> <code>${escapeHtml(sampleBuckles)}</code></div>` : ""}
          ${res.importedRoster ? `<div><strong>MainSheet Date:</strong> ${escapeHtml(res.importedRoster.date)}</div>` : ""}
          <button type="button" class="btn btn-primary btn-sm" id="btn-confirm-excel-import" style="margin-top:8px;">Confirm &amp; Save to Database</button>
        </div>
      `;

      document.getElementById("btn-confirm-excel-import")?.addEventListener("click", async () => {
        state.employees = res.employees;
        await saveEmployees(state.employees);
        if (importMain && res.importedRoster) {
          const saved = await saveRoster(res.importedRoster, state.employees, state.config);
          state.roster = saved.roster;
          state.index = saved.index;
          state.dirty = false;
          document.getElementById("roster-date-input").value = state.roster.date;
          document.getElementById("roster-weekday-tag").textContent = state.roster.weekday;
          populateHistorySelect();
        }
        updateTopStatus();
        rosterView.render();
        directoryView.render();
        showToast(`Imported ${res.employeeCount} employees successfully.`, "success");
      });
    } catch (err) {
      previewEl.innerHTML = `<span style="color:#dc2626;">Import error: ${escapeHtml(err.message)}</span>`;
    }
  });
}

function openWhatsAppModal() {
  const buildText = (mode) => formatWhatsAppSummary(state.roster, state.employees, state.config, mode);
  openModal({
    title: "WhatsApp / SMS Duty Summary",
    maxWidth: "560px",
    bodyHtml: `
      <div style="display:flex;gap:6px;margin-bottom:8px;">
        <button type="button" class="btn btn-sm btn-primary" data-wa-mode="all">Full Day</button>
        <button type="button" class="btn btn-sm" data-wa-mode="shift1">Shift 1 Only</button>
        <button type="button" class="btn btn-sm" data-wa-mode="shift2">Shift 2 Only</button>
      </div>
      <textarea id="wa-summary-text" rows="14" style="width:100%;font-family:monospace;font-size:11.5px;padding:8px;">${escapeHtml(buildText("all"))}</textarea>
    `,
    footerButtons: [
      { label: "Close", onClick: ({ close }) => close() },
      {
        label: "Copy to Clipboard",
        className: "btn-success",
        onClick: async () => {
          const txt = document.getElementById("wa-summary-text").value;
          await navigator.clipboard.writeText(txt);
          showToast("Summary copied to clipboard!", "success");
        }
      }
    ]
  });

  document.querySelectorAll("[data-wa-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("wa-summary-text").value = buildText(btn.dataset.waMode);
    });
  });
}

function openAddPointModal() {
  openModal({
    title: "Add New Duty Point",
    maxWidth: "460px",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-field full">
          <label>Point Name *</label>
          <input type="text" id="f-ap-name" placeholder="e.g., VIP Route Bandobasth or Dadar TT Circle" autofocus />
        </div>
        <div class="form-field">
          <label>Slots per Shift (1–5)</label>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn btn-sm" id="f-ap-dec">−</button>
            <input type="number" id="f-ap-slots" min="1" max="5" value="1" style="width:64px;text-align:center;" />
            <button type="button" class="btn btn-sm" id="f-ap-inc">+</button>
          </div>
        </div>
        <div class="form-field" style="justify-content:center;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" id="f-ap-rotates" />
            Rotates Weekly? (Shift 1 ↔ 2)
          </label>
        </div>
        <div class="form-field full">
          <label>Scope</label>
          <select id="f-ap-scope">
            <option value="today">Today's Roster Only (Temporary / Bandobasth)</option>
            <option value="master">Save Permanently to Master Points</option>
          </select>
        </div>
      </div>
    `,
    footerButtons: [
      { label: "Cancel", onClick: ({ close }) => close() },
      {
        label: "Create Point",
        className: "btn-primary",
        onClick: async ({ close }) => {
          const name = document.getElementById("f-ap-name").value.trim();
          if (!name) {
            showToast("Point Name is required.", "warn");
            return;
          }
          const slotsPerShift = Math.min(5, Math.max(1, parseInt(document.getElementById("f-ap-slots").value, 10) || 1));
          const rotatesWeekly = document.getElementById("f-ap-rotates").checked;
          const scope = document.getElementById("f-ap-scope").value;

          const newPoint = {
            id: `dp_${Date.now()}`,
            srNo: (state.config.dutyPoints?.length || 0) + (state.roster.customPoints?.length || 0) + 1,
            name,
            slotsPerShift,
            rotatesWeekly,
            active: true,
            category: "special"
          };

          if (scope === "master") {
            const nextCfg = structuredClone(state.config);
            nextCfg.dutyPoints = [...(nextCfg.dutyPoints || []), newPoint];
            nextCfg.dutyPoints.forEach((d, i) => { d.srNo = i + 1; });
            state.config = nextCfg;
            await saveConfig(nextCfg);
            configView?.resetDraft();
            const nextRoster = normalizeRosterShape(state.roster, state.config);
            applyRosterChange(nextRoster);
            showToast(`Added "${name}" to Master Points.`, "success");
          } else {
            let nextRoster = structuredClone(state.roster);
            nextRoster.customPoints = [...(nextRoster.customPoints || []), newPoint];
            nextRoster = normalizeRosterShape(nextRoster, state.config);
            applyRosterChange(nextRoster);
            showToast(`Added "${name}" to today's roster.`, "success");
          }
          close();
        }
      }
    ]
  });

  const slotsInput = document.getElementById("f-ap-slots");
  document.getElementById("f-ap-dec")?.addEventListener("click", () => {
    slotsInput.value = String(Math.max(1, (parseInt(slotsInput.value, 10) || 1) - 1));
  });
  document.getElementById("f-ap-inc")?.addEventListener("click", () => {
    slotsInput.value = String(Math.min(5, (parseInt(slotsInput.value, 10) || 1) + 1));
  });
}

function setupMobileOverflowMenu() {
  const btn = document.getElementById("btn-mobile-overflow");
  const menu = document.getElementById("mobile-overflow-dropdown");
  if (!btn || !menu) return;

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = menu.classList.toggle("hidden");
    btn.setAttribute("aria-expanded", String(!isHidden));
  });

  menu.addEventListener("click", (e) => {
    const item = e.target.closest("[data-proxy]");
    if (!item) return;
    menu.classList.add("hidden");
    btn.setAttribute("aria-expanded", "false");
    document.getElementById(item.dataset.proxy)?.click();
  });

  document.addEventListener("click", (e) => {
    if (!menu.classList.contains("hidden") && !menu.contains(e.target) && e.target !== btn) {
      menu.classList.add("hidden");
      btn.setAttribute("aria-expanded", "false");
    }
  });
}

function setupNavigation() {
  const tabs = document.querySelectorAll(".nav-tab[data-view]");
  const views = {
    roster: document.getElementById("view-roster"),
    directory: document.getElementById("view-directory"),
    config: document.getElementById("view-config")
  };

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.view;
      state.activeView = target;
      tabs.forEach((t) => t.classList.toggle("active", t.dataset.view === target));
      Object.entries(views).forEach(([k, el]) => el.classList.toggle("hidden", k !== target));
      if (target === "roster") rosterView.render();
      if (target === "directory") directoryView.render();
      if (target === "config") configView.render();
    });
  });
}

function bindTopActions() {
  document.getElementById("roster-date-input")?.addEventListener("change", (e) => {
    switchRosterDate(e.target.value);
  });

  document.getElementById("roster-history-select")?.addEventListener("change", (e) => {
    if (e.target.value) switchRosterDate(e.target.value);
  });

  document.getElementById("btn-copy-prev")?.addEventListener("click", () => {
    copyFromPreviousDay({ applyWeeklyRotation: false });
  });

  document.getElementById("btn-new-week")?.addEventListener("click", () => {
    copyFromPreviousDay({ applyWeeklyRotation: true });
  });

  document.getElementById("btn-check-conflicts")?.addEventListener("click", () => {
    openConflictModal();
  });

  document.getElementById("btn-undo")?.addEventListener("click", undo);
  document.getElementById("btn-redo")?.addEventListener("click", redo);

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && state.activeView === "roster") {
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && state.activeView === "roster") {
      redo();
    }
  });

  const handleSave = async (status) => {
    const next = { ...state.roster, status };
    const { roster, index } = await saveRoster(next, state.employees, state.config);
    state.roster = roster;
    state.index = index;
    state.dirty = false;
    populateHistorySelect();
    updateTopStatus();
    rosterView.render();
    showToast(status === "finalized" ? "Roster finalized & leave snapshot locked!" : "Draft saved.", "success");
  };

  document.getElementById("btn-save-draft")?.addEventListener("click", () => handleSave("draft"));
  document.getElementById("btn-finalize")?.addEventListener("click", () => handleSave("finalized"));

  document.getElementById("btn-export-pdf")?.addEventListener("click", () => {
    try {
      const file = exportOfficialPdf(state.roster, state.employees, state.config);
      showToast(`Exported ${file}`, "success");
    } catch (err) {
      showToast(`PDF Export failed: ${err.message}`, "error");
    }
  });

  document.getElementById("btn-whatsapp-copy")?.addEventListener("click", openWhatsAppModal);
  document.getElementById("btn-excel-modal")?.addEventListener("click", openExcelModal);
  document.getElementById("btn-add-point-top")?.addEventListener("click", openAddPointModal);

  document.getElementById("btn-seed-sample")?.addEventListener("click", async () => {
    const { employees, roster } = buildSampleSeedData(state.config);
    state.employees = employees;
    await saveEmployees(employees);
    const saved = await saveRoster(roster, employees, state.config);
    state.roster = saved.roster;
    state.index = saved.index;
    state.dirty = false;
    state.undoStack = [];
    state.redoStack = [];
    document.getElementById("roster-date-input").value = state.roster.date;
    document.getElementById("roster-weekday-tag").textContent = state.roster.weekday;
    populateHistorySelect();
    updateTopStatus();
    rosterView.render();
    directoryView.render();
    showToast(`Loaded ${Object.keys(employees).length} personnel + 2025-08-17 roster!`, "success");
  });

  document.getElementById("btn-auth-action")?.addEventListener("click", () => {
    if (dbStats.mode !== "firebase") {
      showToast("Running in Local Demo Mode. Configure js/firebase-config.js to connect Firebase.", "info");
      return;
    }
    if (state.user) {
      signOutUser().then(() => showToast("Signed out.", "info"));
      return;
    }
    openModal({
      title: "Admin Sign In (Firebase Auth)",
      maxWidth: "400px",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-field full"><label>Email</label><input type="email" id="auth-email" /></div>
          <div class="form-field full"><label>Password</label><input type="password" id="auth-pass" /></div>
        </div>
      `,
      footerButtons: [
        { label: "Cancel", onClick: ({ close }) => close() },
        {
          label: "Sign In",
          className: "btn-primary",
          onClick: async ({ close }) => {
            try {
              await signInWithEmail(
                document.getElementById("auth-email").value.trim(),
                document.getElementById("auth-pass").value
              );
              close();
              showToast("Signed in.", "success");
            } catch (err) {
              showToast(err.message, "error");
            }
          }
        }
      ]
    });
  });

  // 10-second LocalStorage auto-draft save
  setInterval(() => {
    if (state.dirty && state.roster) {
      saveLocalDraft(state.roster.date, state.roster);
    }
  }, 10000);

  // Unsaved changes guard
  window.addEventListener("beforeunload", (e) => {
    if (state.dirty) {
      saveLocalDraft(state.roster.date, state.roster);
      e.preventDefault();
      e.returnValue = "";
    }
  });
}

function checkPinGate() {
  if (!SECURITY_CONFIG.enablePinGate) return Promise.resolve();
  return new Promise((resolve) => {
    openModal({
      title: "Station Access PIN Required",
      maxWidth: "360px",
      bodyHtml: `
        <div class="form-field">
          <label>Enter Station PIN</label>
          <input type="password" id="pin-gate-input" autofocus />
        </div>
      `,
      footerButtons: [
        {
          label: "Unlock",
          className: "btn-primary",
          onClick: ({ close }) => {
            const val = document.getElementById("pin-gate-input").value;
            if (val === SECURITY_CONFIG.stationPin) {
              close();
              resolve();
            } else {
              showToast("Incorrect PIN", "error");
            }
          }
        }
      ]
    });
  });
}

function dismissSplash(splashEl) {
  if (!splashEl || splashEl.dataset.dismissed === "true") return;
  splashEl.dataset.dismissed = "true";
  splashEl.classList.add("fade-out");
  setTimeout(() => {
    splashEl.remove();
  }, 320);
}

async function bootstrap() {
  const splashStart = performance.now();
  const splashEl = document.getElementById("splash-overlay");
  // Fail-safe timeout (max 3.5s) so slow networks never trap the user
  const failSafeTimer = setTimeout(() => dismissSplash(splashEl), 3500);

  try {
    initModalCloseHandlers();
    await checkPinGate();
    await initDatabase();

    if (dbStats.mode === "firebase") {
      subscribeAuth((user) => {
        state.user = user;
        const btn = document.getElementById("btn-auth-action");
        if (btn) btn.textContent = user ? `Sign Out (${user.email})` : "Sign In";
      });
    }

    const initialDate = todayIso();
    const boot = await bootLoad(initialDate);
    state.config = boot.config;
    state.employees = boot.employees;
    state.index = boot.index;
    state.roster = boot.activeRoster || createEmptyRoster(initialDate, state.config);

    rosterView = createRosterViewController({
      getState: () => state,
      applyRosterChange,
      onSaveConfig: async (nextCfg) => {
        state.config = nextCfg;
        await saveConfig(nextCfg);
      },
      onOpenConflictModal: () => openConflictModal(),
      onOpenAddLeave: () => directoryView.openAddLeaveModal(),
      onOpenAddPointModal: openAddPointModal
    });

    directoryView = createDirectoryViewController({
      getState: () => state,
      onSaveEmployees: async (nextMap) => {
        state.employees = nextMap;
        await saveEmployees(nextMap);
        updateTopStatus();
        directoryView.render();
        rosterView.render();
      }
    });

    configView = createConfigViewController({
      getState: () => state,
      onSaveConfig: async (nextCfg) => {
        state.config = nextCfg;
        await saveConfig(nextCfg);
        state.roster = normalizeRosterShape(state.roster, state.config);
        updateTopStatus();
        rosterView.render();
      }
    });

    setupNavigation();
    setupMobileOverflowMenu();
    bindTopActions();

    const draft = loadLocalDraft(initialDate);
    if (draft && draft.roster) {
      state.roster = normalizeRosterShape(draft.roster, state.config);
      state.dirty = true;
      showToast("Recovered unsaved local draft.", "info");
    }

    document.getElementById("roster-date-input").value = state.roster.date;
    document.getElementById("roster-weekday-tag").textContent = state.roster.weekday;
    populateHistorySelect();
    updateTopStatus();
    rosterView.render();
  } finally {
    clearTimeout(failSafeTimer);
    const elapsed = performance.now() - splashStart;
    const minWait = Math.max(0, 500 - elapsed);
    setTimeout(() => dismissSplash(splashEl), minWait);
  }
}

bootstrap();
