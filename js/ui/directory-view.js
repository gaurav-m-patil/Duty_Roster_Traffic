/**
 * Employee Directory & Leave Manager View Controller
 * - Full CRUD for master_employees with leading-zero buckleNo preservation
 * - Inline Weekly Off editor
 * - Leave & Absence Manager: Add Leave (bounded or open-ended) + 1-click Mark Returned
 */

import { WEEKDAYS } from "../default-config.js";
import { evaluateEmployeeStatus, isOfficerRank, shiftDate } from "../roster-engine.js";
import { escapeHtml, openModal, showToast } from "./modal.js";
import { createSearchableEmployeePicker, normalizeSearchToken, stripDotsAndSpaces } from "./employee-picker.js";

export function createDirectoryViewController({ getState, onSaveEmployees }) {
  let subTab = "employees"; // "employees" | "leaves"
  let searchQuery = "";

  const btnEmpTab = document.getElementById("subtab-emp-btn");
  const btnLeaveTab = document.getElementById("subtab-leave-btn");
  const panelEmp = document.getElementById("dir-employees-panel");
  const panelLeave = document.getElementById("dir-leaves-panel");
  const searchInput = document.getElementById("dir-search-input");

  function renderEmployeesTable() {
    const { employees, roster } = getState();
    const refDate = roster?.date || new Date().toISOString().slice(0, 10);
    const qNorm = normalizeSearchToken(searchQuery);
    const qStripped = stripDotsAndSpaces(searchQuery);

    const list = Object.values(employees || {})
      .sort((a, b) => (a.srNo || 9999) - (b.srNo || 9999))
      .filter((emp) => {
        if (!qNorm) return true;
        const hay = `${emp.buckleNo || ""} ${emp.fullName || ""} ${emp.designationShort || ""} ${emp.mobileNo || ""}`.toLowerCase();
        const hayStripped = stripDotsAndSpaces(`${emp.designationShort || ""} ${emp.fullName || ""} ${emp.buckleNo || ""} ${emp.mobileNo || ""}`);
        return hay.includes(qNorm) || (qStripped && hayStripped.includes(qStripped));
      });

    const tbody = document.getElementById("dir-employees-tbody");
    tbody.innerHTML = list
      .map((emp) => {
        const st = evaluateEmployeeStatus(emp, refDate);
        const leaveLabel =
          st.status === "leave"
            ? `<span class="badge badge-leave">${escapeHtml(st.category)}</span>`
            : `<span style="color:#94a3b8;">—</span>`;
        const weeklyOffOpts = [`<option value="">None</option>`]
          .concat(
            WEEKDAYS.map(
              (w) => `<option value="${w}" ${emp.weeklyOff === w ? "selected" : ""}>${w}</option>`
            )
          )
          .join("");

        return `
          <tr>
            <td>${emp.srNo}</td>
            <td><strong>${escapeHtml(emp.designationShort)}</strong></td>
            <td>${emp.buckleNo ? `<code>${escapeHtml(emp.buckleNo)}</code>` : `<span style="color:#94a3b8;">Officer</span>`}</td>
            <td>${escapeHtml(emp.fullName)} ${emp.gender === "F" ? `<span class="badge badge-w">W</span>` : ""}</td>
            <td>${escapeHtml(emp.mobileNo)}</td>
            <td>
              <select class="btn btn-sm" data-inline-weekly-off="${escapeHtml(emp.id)}">
                ${weeklyOffOpts}
              </select>
            </td>
            <td>${leaveLabel}</td>
            <td>${emp.active !== false ? `<span class="badge" style="background:#dcfce7;color:#166534;">Active</span>` : `<span class="badge">Inactive</span>`}</td>
            <td>
              <button class="btn btn-sm" data-edit-emp="${escapeHtml(emp.id)}">Edit</button>
              <button class="btn btn-sm" data-toggle-active="${escapeHtml(emp.id)}">${emp.active !== false ? "Deactivate" : "Activate"}</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderLeavesTable() {
    const { employees } = getState();
    const q = searchQuery.trim().toLowerCase();
    const rows = [];

    const sorted = Object.values(employees || {}).sort((a, b) => (a.srNo || 9999) - (b.srNo || 9999));
    for (const emp of sorted) {
      for (const lv of emp.leaves || []) {
        if (q) {
          const hay = `${emp.fullName} ${emp.buckleNo || ""} ${lv.type} ${lv.remarks || ""}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        rows.push({ emp, lv });
      }
    }

    const tbody = document.getElementById("dir-leaves-tbody");
    tbody.innerHTML = rows.length
      ? rows
          .map(({ emp, lv }) => `
            <tr>
              <td><strong>${escapeHtml(emp.designationShort)} ${emp.buckleNo ? escapeHtml(emp.buckleNo) : ""} ${escapeHtml(emp.lastName)}</strong><br><small>${escapeHtml(emp.fullName)}</small></td>
              <td><span class="badge badge-leave">${escapeHtml(lv.type)}</span></td>
              <td>${lv.fromDate || "<em>Open</em>"}</td>
              <td>${lv.toDate || "<em>Open-ended</em>"}</td>
              <td>${escapeHtml(lv.remarks || "")}</td>
              <td>
                <button class="btn btn-sm btn-success" data-close-leave="${escapeHtml(emp.id)}|${escapeHtml(lv.id)}" title="Set To Date to yesterday">Mark Returned</button>
                <button class="btn btn-sm btn-danger" data-delete-leave="${escapeHtml(emp.id)}|${escapeHtml(lv.id)}">Delete</button>
              </td>
            </tr>
          `)
          .join("")
      : `<tr><td colspan="6" style="text-align:center;padding:18px;color:#64748b;">No leave records found.</td></tr>`;
  }

  function openEmployeeModal(empId = null) {
    const { employees } = getState();
    const existing = empId ? employees[empId] : null;
    const nextSr = existing ? existing.srNo : Object.keys(employees).length + 1;

    openModal({
      title: existing ? `Edit Employee #${existing.srNo}` : "Add New Employee",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-field">
            <label>Sr No</label>
            <input type="number" id="f-emp-sr" value="${nextSr}" />
          </div>
          <div class="form-field">
            <label>Designation Short</label>
            <select id="f-emp-rank">
              ${["P. I.", "A. P. I.", "P. S. I.", "A. S. I.", "H. C.", "W. H. C.", "P. C.", "W. P. C.", "P. C. D"]
                .map((r) => `<option value="${r}" ${existing?.designationShort === r ? "selected" : ""}>${r}</option>`)
                .join("")}
            </select>
          </div>
          <div class="form-field full">
            <label>Full Name</label>
            <input type="text" id="f-emp-full" value="${escapeHtml(existing?.fullName || "")}" placeholder="e.g., Vishwas Ramchandra Bandgar" />
          </div>
          <div class="form-field">
            <label>Last Name (for Roster Display)</label>
            <input type="text" id="f-emp-last" value="${escapeHtml(existing?.lastName || "")}" placeholder="e.g., Bandgar" />
          </div>
          <div class="form-field">
            <label>Gender</label>
            <select id="f-emp-gender">
              <option value="M" ${existing?.gender === "M" ? "selected" : ""}>Male (M)</option>
              <option value="F" ${existing?.gender === "F" ? "selected" : ""}>Female (F)</option>
            </select>
          </div>
          <div class="form-field">
            <label>Buckle No (leading zeros preserved)</label>
            <input type="text" id="f-emp-buckle" value="${escapeHtml(existing?.buckleNo || "")}" placeholder="Leave blank for PI/API/PSI" />
          </div>
          <div class="form-field">
            <label>Mobile No (10 digits)</label>
            <input type="text" id="f-emp-mobile" value="${escapeHtml(existing?.mobileNo || "")}" />
          </div>
          <div class="form-field">
            <label>Weekly Off</label>
            <select id="f-emp-off">
              <option value="">None</option>
              ${WEEKDAYS.map((w) => `<option value="${w}" ${existing?.weeklyOff === w ? "selected" : ""}>${w}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Notes (optional)</label>
            <input type="text" id="f-emp-notes" value="${escapeHtml(existing?.notes || "")}" />
          </div>
        </div>
      `,
      footerButtons: [
        { label: "Cancel", onClick: ({ close }) => close() },
        {
          label: "Save Employee",
          className: "btn-primary",
          onClick: async ({ close }) => {
            const rank = document.getElementById("f-emp-rank").value;
            const fullName = document.getElementById("f-emp-full").value.trim();
            const lastName = document.getElementById("f-emp-last").value.trim() || fullName.split(/\s+/).pop() || "";
            const buckleRaw = document.getElementById("f-emp-buckle").value.trim();
            const mobileNo = document.getElementById("f-emp-mobile").value.trim();
            const officer = isOfficerRank(rank);

            if (!fullName || !mobileNo) {
              showToast("Full Name and Mobile No are required.", "warn");
              return;
            }

            const id = existing ? existing.id : `emp_${Date.now()}`;
            const updated = {
              ...employees,
              [id]: {
                id,
                srNo: parseInt(document.getElementById("f-emp-sr").value, 10) || nextSr,
                fullName,
                firstName: existing?.firstName || fullName.split(/\s+/)[0] || "",
                middleName: existing?.middleName || "",
                lastName,
                designation: existing?.designation || rank,
                designationShort: rank,
                isOfficer: officer,
                gender: document.getElementById("f-emp-gender").value,
                buckleNo: officer || !buckleRaw ? null : buckleRaw,
                mobileNo,
                weeklyOff: document.getElementById("f-emp-off").value || null,
                leaves: existing?.leaves || [],
                active: existing ? existing.active : true,
                notes: document.getElementById("f-emp-notes").value.trim()
              }
            };
            await onSaveEmployees(updated);
            close();
            showToast("Employee saved.", "success");
          }
        }
      ]
    });
  }

  function openAddLeaveModal() {
    const { employees, config, roster } = getState();
    const leaveTypes = (config.leaveTypes || []).filter((t) => t !== "Weekly Off");
    const defaultDate = roster?.date || new Date().toISOString().slice(0, 10);
    let selectedEmpId = null;

    openModal({
      title: "Add Leave / Absence Entry",
      maxWidth: "520px",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-field full">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <label>Search &amp; Select Employee *</label>
              <span id="lv-picker-count" style="font-size:11px;font-weight:700;color:#475569;"></span>
            </div>
            <div id="lv-selected-banner" class="picker-selected-banner hidden">
              <span id="lv-selected-text"></span>
              <button type="button" class="btn btn-sm" id="lv-change-emp">Change</button>
            </div>
            <div id="lv-picker-wrap">
              <div class="search-wrap" style="margin-bottom:6px;">
                <input type="search" id="lv-emp-search" class="search-input" placeholder="Type Name, Buckle No, Rank, Mobile…" autocomplete="off" />
                <button type="button" class="search-clear-btn hidden" id="lv-emp-clear" aria-label="Clear search">×</button>
              </div>
              <div class="picker-modal-list" id="lv-emp-list"></div>
            </div>
          </div>
          <div class="form-field">
            <label>Leave Type</label>
            <select id="f-lv-type">
              ${leaveTypes.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>From Date (leave blank if open)</label>
            <input type="date" id="f-lv-from" value="${defaultDate}" />
          </div>
          <div class="form-field">
            <label>To Date (blank = open-ended)</label>
            <input type="date" id="f-lv-to" value="${defaultDate}" />
          </div>
          <div class="form-field">
            <label>Remarks</label>
            <input type="text" id="f-lv-remarks" placeholder="Optional remarks" />
          </div>
        </div>
      `,
      footerButtons: [
        { label: "Cancel", onClick: ({ close }) => close() },
        {
          label: "Add Leave",
          className: "btn-primary",
          onClick: async ({ close }) => {
            if (!selectedEmpId) {
              showToast("Please search and select an employee first.", "warn");
              return;
            }
            const type = document.getElementById("f-lv-type").value;
            const fromDate = document.getElementById("f-lv-from").value || null;
            const toDate = document.getElementById("f-lv-to").value || null;
            const remarks = document.getElementById("f-lv-remarks").value.trim();

            if (fromDate && toDate && toDate < fromDate) {
              showToast("To Date cannot be earlier than From Date.", "warn");
              return;
            }

            const emp = employees[selectedEmpId];
            if (!emp) return;
            const nextEmp = {
              ...emp,
              leaves: [
                ...(emp.leaves || []),
                { id: `lv_${Date.now()}`, type, fromDate, toDate, remarks }
              ]
            };
            await onSaveEmployees({ ...employees, [selectedEmpId]: nextEmp });
            close();
            showToast(`Added ${type} for ${emp.lastName}.`, "success");
          }
        }
      ]
    });

    const pickerWrap = document.getElementById("lv-picker-wrap");
    const banner = document.getElementById("lv-selected-banner");
    const bannerText = document.getElementById("lv-selected-text");

    const lvPicker = createSearchableEmployeePicker({
      inputEl: document.getElementById("lv-emp-search"),
      clearBtnEl: document.getElementById("lv-emp-clear"),
      countEl: document.getElementById("lv-picker-count"),
      listEl: document.getElementById("lv-emp-list"),
      getContext: getState,
      initialFilter: "all",
      onSelect: (emp) => {
        selectedEmpId = emp.id;
        bannerText.textContent = `${emp.designationShort} ${emp.buckleNo ? emp.buckleNo + " • " : ""}${emp.fullName} (${emp.mobileNo || ""})`;
        banner.classList.remove("hidden");
        pickerWrap.classList.add("hidden");
      }
    });
    lvPicker.render();
    lvPicker.focusInput();

    document.getElementById("lv-change-emp")?.addEventListener("click", () => {
      selectedEmpId = null;
      banner.classList.add("hidden");
      pickerWrap.classList.remove("hidden");
      lvPicker.focusInput();
    });
  }

  function bindEvents() {
    btnEmpTab?.addEventListener("click", () => {
      subTab = "employees";
      btnEmpTab.classList.add("btn-primary");
      btnLeaveTab.classList.remove("btn-primary");
      panelEmp.classList.remove("hidden");
      panelLeave.classList.add("hidden");
      render();
    });

    btnLeaveTab?.addEventListener("click", () => {
      subTab = "leaves";
      btnLeaveTab.classList.add("btn-primary");
      btnEmpTab.classList.remove("btn-primary");
      panelLeave.classList.remove("hidden");
      panelEmp.classList.add("hidden");
      render();
    });

    const clearDirBtn = document.getElementById("btn-clear-dir-search");
    searchInput?.addEventListener("input", (e) => {
      searchQuery = e.target.value;
      clearDirBtn?.classList.toggle("hidden", searchQuery.length === 0);
      render();
    });
    clearDirBtn?.addEventListener("click", () => {
      searchQuery = "";
      if (searchInput) searchInput.value = "";
      clearDirBtn.classList.add("hidden");
      render();
      searchInput?.focus();
    });

    document.getElementById("btn-add-employee")?.addEventListener("click", () => openEmployeeModal(null));
    document.getElementById("btn-dir-add-leave")?.addEventListener("click", openAddLeaveModal);

    panelEmp?.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-inline-weekly-off]");
      if (!sel) return;
      const empId = sel.dataset.inlineWeeklyOff;
      const { employees } = getState();
      const emp = employees[empId];
      if (!emp) return;
      await onSaveEmployees({
        ...employees,
        [empId]: { ...emp, weeklyOff: sel.value || null }
      });
      showToast(`Updated Weekly Off for ${emp.lastName}`, "success");
    });

    panelEmp?.addEventListener("click", async (e) => {
      const editBtn = e.target.closest("[data-edit-emp]");
      if (editBtn) {
        openEmployeeModal(editBtn.dataset.editEmp);
        return;
      }
      const toggleBtn = e.target.closest("[data-toggle-active]");
      if (toggleBtn) {
        const empId = toggleBtn.dataset.toggleActive;
        const { employees } = getState();
        const emp = employees[empId];
        if (!emp) return;
        await onSaveEmployees({
          ...employees,
          [empId]: { ...emp, active: emp.active === false }
        });
        showToast(`${emp.lastName} status updated.`, "info");
      }
    });

    panelLeave?.addEventListener("click", async (e) => {
      const closeBtn = e.target.closest("[data-close-leave]");
      if (closeBtn) {
        const [empId, lvId] = closeBtn.dataset.closeLeave.split("|");
        const { employees, roster } = getState();
        const emp = employees[empId];
        if (!emp) return;
        const yesterday = shiftDate(roster?.date || new Date().toISOString().slice(0, 10), -1);
        const nextLeaves = (emp.leaves || []).map((lv) =>
          lv.id === lvId ? { ...lv, toDate: yesterday } : lv
        );
        await onSaveEmployees({ ...employees, [empId]: { ...emp, leaves: nextLeaves } });
        showToast(`${emp.lastName} marked returned (closed as of ${yesterday}).`, "success");
        return;
      }

      const delBtn = e.target.closest("[data-delete-leave]");
      if (delBtn) {
        const [empId, lvId] = delBtn.dataset.deleteLeave.split("|");
        const { employees } = getState();
        const emp = employees[empId];
        if (!emp) return;
        const nextLeaves = (emp.leaves || []).filter((lv) => lv.id !== lvId);
        await onSaveEmployees({ ...employees, [empId]: { ...emp, leaves: nextLeaves } });
        showToast("Leave entry deleted.", "info");
      }
    });
  }

  function render() {
    if (subTab === "employees") renderEmployeesTable();
    else renderLeavesTable();
  }

  bindEvents();

  return { render, openAddLeaveModal };
}
