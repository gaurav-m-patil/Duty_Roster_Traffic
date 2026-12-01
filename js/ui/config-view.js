/**
 * Master Configuration View Controller
 * - Unit Header, Shift 1/2 Labels & Timings, Legacy Empty-Buckle Slashes toggle
 * - Duty Points (add/edit/reorder/slotsPerShift 1-5/rotatesWeekly/active)
 * - Rider Beats, Crane Units, Night Duty slot count
 */

import { escapeHtml, showToast } from "./modal.js";

export function createConfigViewController({ getState, onSaveConfig }) {
  let draftConfig = null;

  function ensureDraft() {
    if (!draftConfig) {
      draftConfig = structuredClone(getState().config);
    }
    return draftConfig;
  }

  function renderGeneralForm() {
    const cfg = ensureDraft();
    const el = document.getElementById("config-general-form");
    el.innerHTML = `
      <div class="form-field full">
        <label>Unit Header Title</label>
        <input type="text" id="cfg-unit-name" value="${escapeHtml(cfg.unitName || "")}" />
      </div>
      <div class="form-field">
        <label>First Shift Label</label>
        <input type="text" id="cfg-s1-label" value="${escapeHtml(cfg.shiftTimings?.shift1?.label || "")}" />
      </div>
      <div class="form-field">
        <label>First Shift Timing</label>
        <input type="text" id="cfg-s1-time" value="${escapeHtml(cfg.shiftTimings?.shift1?.time || "")}" />
      </div>
      <div class="form-field">
        <label>Second Shift Label</label>
        <input type="text" id="cfg-s2-label" value="${escapeHtml(cfg.shiftTimings?.shift2?.label || "")}" />
      </div>
      <div class="form-field">
        <label>Second Shift Timing</label>
        <input type="text" id="cfg-s2-time" value="${escapeHtml(cfg.shiftTimings?.shift2?.time || "")}" />
      </div>
      <div class="form-field">
        <label>Default Night Duty Slots</label>
        <input type="number" min="1" max="15" id="cfg-night-slots" value="${Number(cfg.nightDutySlots) || 5}" />
      </div>
      <div class="form-field" style="justify-content:center;">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input type="checkbox" id="cfg-empty-slashes" ${cfg.displayFormat?.includeEmptyBuckleSlashes ? "checked" : ""} />
          Legacy Officer Format ("A. P. I. /  / Gawari / 8788626924")
        </label>
      </div>
    `;
  }

  function renderDutyPoints() {
    const cfg = ensureDraft();
    const tbody = document.getElementById("config-points-tbody");
    tbody.innerHTML = (cfg.dutyPoints || [])
      .map(
        (dp, idx) => `
      <tr data-dp-idx="${idx}">
        <td>${dp.srNo}</td>
        <td><input type="text" class="inline-road-input" data-dp-field="name" value="${escapeHtml(dp.name)}" /></td>
        <td>
          <select class="btn btn-sm" data-dp-field="slotsPerShift">
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${Number(dp.slotsPerShift) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </td>
        <td>
          <select class="btn btn-sm" data-dp-field="category">
            ${["junction", "admin", "special"].map((c) => `<option value="${c}" ${dp.category === c ? "selected" : ""}>${c}</option>`).join("")}
          </select>
        </td>
        <td><input type="checkbox" data-dp-field="rotatesWeekly" ${dp.rotatesWeekly ? "checked" : ""} /></td>
        <td><input type="checkbox" data-dp-field="active" ${dp.active !== false ? "checked" : ""} /></td>
        <td>
          <button class="btn btn-sm" data-dp-move="up" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button class="btn btn-sm" data-dp-move="down" ${idx === cfg.dutyPoints.length - 1 ? "disabled" : ""}>↓</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  function renderRiderAndCrane() {
    const cfg = ensureDraft();
    const el = document.getElementById("config-rider-crane-panel");
    el.innerHTML = `
      <h4 style="margin:0 0 8px;">Rider Beats</h4>
      <table class="data-table" style="margin-bottom:14px;">
        <thead><tr><th>Sr</th><th>Road Name</th><th>Rotates Weekly</th><th>Active</th></tr></thead>
        <tbody>
          ${(cfg.riderBeats || [])
            .map(
              (rb, idx) => `
            <tr data-rb-idx="${idx}">
              <td>${rb.srNo}</td>
              <td><input type="text" class="inline-road-input" data-rb-field="name" value="${escapeHtml(rb.name)}" /></td>
              <td><input type="checkbox" data-rb-field="rotatesWeekly" ${rb.rotatesWeekly !== false ? "checked" : ""} /></td>
              <td><input type="checkbox" data-rb-field="active" ${rb.active !== false ? "checked" : ""} /></td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>

      <h4 style="margin:0 0 8px;">Crane Units</h4>
      <table class="data-table">
        <thead><tr><th>Sr</th><th>Crane Type</th><th>Default Road</th><th>Active</th></tr></thead>
        <tbody>
          ${(cfg.craneUnits || [])
            .map(
              (cu, idx) => `
            <tr data-cu-idx="${idx}">
              <td>${cu.srNo}</td>
              <td><input type="text" class="inline-road-input" data-cu-field="craneType" value="${escapeHtml(cu.craneType)}" /></td>
              <td><input type="text" class="inline-road-input" data-cu-field="defaultRoad" value="${escapeHtml(cu.defaultRoad || "")}" /></td>
              <td><input type="checkbox" data-cu-field="active" ${cu.active !== false ? "checked" : ""} /></td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    `;
  }

  function syncGeneralFieldsToDraft() {
    const cfg = ensureDraft();
    const unit = document.getElementById("cfg-unit-name")?.value;
    if (unit !== undefined) cfg.unitName = unit.trim();
    cfg.shiftTimings = {
      shift1: {
        label: document.getElementById("cfg-s1-label")?.value.trim() || "First Shift Duty",
        time: document.getElementById("cfg-s1-time")?.value.trim() || ""
      },
      shift2: {
        label: document.getElementById("cfg-s2-label")?.value.trim() || "Second Shift Duty",
        time: document.getElementById("cfg-s2-time")?.value.trim() || ""
      }
    };
    cfg.nightDutySlots = Math.max(1, parseInt(document.getElementById("cfg-night-slots")?.value, 10) || 5);
    cfg.displayFormat = {
      includeEmptyBuckleSlashes: Boolean(document.getElementById("cfg-empty-slashes")?.checked)
    };
  }

  function bindEvents() {
    document.getElementById("btn-add-duty-point")?.addEventListener("click", () => {
      const cfg = ensureDraft();
      const nextSr = cfg.dutyPoints.length + 1;
      cfg.dutyPoints.push({
        id: `dp_${Date.now()}`,
        srNo: nextSr,
        name: `[Custom Slot ${nextSr}]`,
        slotsPerShift: 2,
        rotatesWeekly: false,
        active: true,
        category: "special"
      });
      renderDutyPoints();
    });

    document.getElementById("config-points-tbody")?.addEventListener("change", (e) => {
      const tr = e.target.closest("[data-dp-idx]");
      if (!tr) return;
      const idx = parseInt(tr.dataset.dpIdx, 10);
      const field = e.target.dataset.dpField;
      if (!field) return;
      const cfg = ensureDraft();
      const dp = cfg.dutyPoints[idx];
      if (field === "slotsPerShift") dp[field] = parseInt(e.target.value, 10) || 1;
      else if (field === "rotatesWeekly" || field === "active") dp[field] = e.target.checked;
      else dp[field] = e.target.value;
    });

    document.getElementById("config-points-tbody")?.addEventListener("click", (e) => {
      const moveBtn = e.target.closest("[data-dp-move]");
      if (!moveBtn) return;
      const tr = moveBtn.closest("[data-dp-idx]");
      const idx = parseInt(tr.dataset.dpIdx, 10);
      const dir = moveBtn.dataset.dpMove;
      const cfg = ensureDraft();
      const swapWith = dir === "up" ? idx - 1 : idx + 1;
      if (swapWith < 0 || swapWith >= cfg.dutyPoints.length) return;
      const tmp = cfg.dutyPoints[idx];
      cfg.dutyPoints[idx] = cfg.dutyPoints[swapWith];
      cfg.dutyPoints[swapWith] = tmp;
      cfg.dutyPoints.forEach((d, i) => (d.srNo = i + 1));
      renderDutyPoints();
    });

    document.getElementById("config-rider-crane-panel")?.addEventListener("change", (e) => {
      const cfg = ensureDraft();
      const rbTr = e.target.closest("[data-rb-idx]");
      if (rbTr) {
        const rb = cfg.riderBeats[parseInt(rbTr.dataset.rbIdx, 10)];
        const f = e.target.dataset.rbField;
        if (f === "rotatesWeekly" || f === "active") rb[f] = e.target.checked;
        else rb[f] = e.target.value;
        return;
      }
      const cuTr = e.target.closest("[data-cu-idx]");
      if (cuTr) {
        const cu = cfg.craneUnits[parseInt(cuTr.dataset.cuIdx, 10)];
        const f = e.target.dataset.cuField;
        if (f === "active") cu[f] = e.target.checked;
        else cu[f] = e.target.value;
      }
    });

    document.getElementById("btn-save-config")?.addEventListener("click", async () => {
      syncGeneralFieldsToDraft();
      await onSaveConfig(structuredClone(draftConfig));
      showToast("Master configuration saved.", "success");
    });
  }

  bindEvents();

  return {
    resetDraft() {
      draftConfig = structuredClone(getState().config);
    },
    render() {
      draftConfig = structuredClone(getState().config);
      renderGeneralForm();
      renderDutyPoints();
      renderRiderAndCrane();
    }
  };
}
