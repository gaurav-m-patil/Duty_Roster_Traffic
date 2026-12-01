/**
 * Roster Builder View Controller
 * - Adaptive Desktop Tables + Mobile Stacked Duty Point Cards (< 768px)
 * - Segmented Shift Filter (Both | Shift 1 | Shift 2)
 * - Slide-Up Bottom Sheet Staff Pool on Mobile
 * - Pointer-Events Touch & Desktop Drag-and-Drop (Drag Handle OR 250ms Long-Press,
 *   Ghost Preview, Top/Bottom 15% Edge Auto-Scroll, Atomic Move/Swap)
 * - One-Handed Move/Swap Modal & Dynamic Point Rename/Delete/Add Slot
 */

import {
  formatEmployeeDisplay,
  evaluateEmployeeStatus,
  computeLeaveSnapshot,
  computeStrengthSummary,
  getAssignmentsMap,
  findEmployeeAssignment,
  clearSlotInRoster,
  setSlotInRoster,
  swapSlotsInRoster,
  getEffectiveDutyPoints,
  normalizeRosterShape
} from "../roster-engine.js";
import { escapeHtml, openModal, showToast } from "./modal.js";
import { createSearchableEmployeePicker } from "./employee-picker.js";

export function createRosterViewController({
  getState,
  applyRosterChange,
  onSaveConfig,
  onOpenConflictModal,
  onOpenAddLeave,
  onOpenAddPointModal
}) {
  let focusedSlot = null; // { section, itemId, shiftKey, slotIndex }
  let mobileShiftFilter = "both"; // "both" | "shift1" | "shift2"

  // Pointer-Events DnD State
  let dnd = {
    active: false,
    pendingTimer: null,
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    payload: null, // { type: "emp", empId, label } | { type: "slot", slot, label }
    ghostEl: null,
    sourceEl: null,
    hoveredSlotEl: null,
    rafScrollId: null
  };

  const elCanvas = document.getElementById("roster-canvas");
  const elPoolList = document.getElementById("staff-pool-list");
  const elSearch = document.getElementById("staff-search-input");
  const elFilters = document.getElementById("pool-filter-pills");
  const elStrengthBar = document.getElementById("strength-bar");
  const elSidebar = document.getElementById("staff-sidebar");
  const elSheetBackdrop = document.getElementById("sheet-backdrop");
  const elSheetContext = document.getElementById("sheet-context-label");

  function isMobileViewport() {
    return window.innerWidth < 768;
  }

  function openStaffSheet(contextLabel = "Tap staff to assign") {
    if (isMobileViewport()) {
      if (elSheetContext) elSheetContext.textContent = contextLabel;
      elSidebar?.classList.add("sheet-open");
      elSheetBackdrop?.classList.remove("hidden");
    }
    staffPicker.focusInput();
  }

  function closeStaffSheet() {
    elSidebar?.classList.remove("sheet-open");
    elSheetBackdrop?.classList.add("hidden");
  }

  function sameSlot(a, b) {
    return (
      a &&
      b &&
      a.section === b.section &&
      a.itemId === b.itemId &&
      a.shiftKey === b.shiftKey &&
      a.slotIndex === b.slotIndex
    );
  }

  function renderSlotHtml(slot, empId, assignmentsMap, employees, config, roster) {
    const isFocused = sameSlot(focusedSlot, slot);
    const emp = empId ? employees[empId] : null;
    const fmt = config.displayFormat || {};

    let cls = "duty-slot";
    if (emp) cls += " filled";
    if (isFocused) cls += " focused";

    let conflictBadge = "";
    if (emp) {
      const st = evaluateEmployeeStatus(emp, roster.date);
      const dups = (assignmentsMap.get(empId) || []).length > 1;
      const isOverridden = (roster.overrides || []).some((o) => o.empId === empId);
      if (dups) {
        cls += " conflict";
        conflictBadge = `<span class="badge badge-leave" title="Duplicate assignment">DUP</span>`;
      } else if (st.status === "leave" || st.status === "weekly_off" || st.status === "inactive") {
        if (isOverridden) {
          cls += " overridden";
          conflictBadge = `<span class="badge badge-off" title="Overridden: ${escapeHtml(st.category)}">OVR</span>`;
        } else {
          cls += " conflict";
          conflictBadge = `<span class="badge badge-leave" title="${escapeHtml(st.category || "Unavailable")}">${escapeHtml(st.category || "Off")}</span>`;
        }
      }
    }

    const dataAttrs = `data-section="${slot.section}" data-item="${escapeHtml(slot.itemId)}" data-shift="${slot.shiftKey}" data-idx="${slot.slotIndex}"`;

    if (!emp) {
      return `
        <div class="${cls}" ${dataAttrs} tabindex="0" title="Tap to assign staff">
          <span class="slot-placeholder">${isFocused ? "Select staff →" : "+ Assign staff"}</span>
        </div>
      `;
    }

    const displayStr = formatEmployeeDisplay(emp, fmt);
    return `
      <div class="${cls}" ${dataAttrs} data-emp-id="${escapeHtml(emp.id)}" data-emp-label="${escapeHtml(displayStr)}">
        <div class="slot-left">
          <span class="drag-handle" data-drag-handle="slot" title="Drag to move or swap">⋮⋮</span>
          <span class="slot-emp-text">${escapeHtml(displayStr)}</span>
        </div>
        <span class="slot-actions">
          ${conflictBadge}
          <button type="button" class="slot-move-btn" data-action="move-slot" ${dataAttrs} title="Move / Swap to another point">⇄</button>
          <button type="button" class="slot-clear-btn" data-action="clear-slot" ${dataAttrs} title="Clear slot">×</button>
        </span>
      </div>
    `;
  }

  function renderStrengthBar() {
    const { roster, employees, config } = getState();
    if (!roster) return;
    const s = computeStrengthSummary(roster, employees, config);
    const conflictCls = s.conflictCount > 0 ? "conflict-warn" : "conflict-ok";

    elStrengthBar.innerHTML = `
      <span class="strength-pill">Active: <strong>${s.totalActive}</strong></span>
      <span class="strength-pill">Assigned: <strong>${s.totalAssigned}</strong> (S1:${s.shift1Count} S2:${s.shift2Count} R:${s.riderCount} C:${s.craneCount} N:${s.nightCount})</span>
      <span class="strength-pill">Off: <strong>${s.weeklyOffCount}</strong></span>
      <span class="strength-pill">Leave: <strong>${s.leaveCount}</strong></span>
      <span class="strength-pill">Avail: <strong>${s.unassignedAvailableCount}</strong></span>
      <span class="strength-pill ${conflictCls}" id="strength-conflict-pill" title="Tap to inspect conflicts">
        Conflicts: <strong>${s.conflictCount}</strong>
      </span>
    `;

    document.getElementById("strength-conflict-pill")?.addEventListener("click", () => {
      onOpenConflictModal?.();
    });
  }

  function renderPointActionsHtml(dp) {
    const customBtns = dp.isCustomDayPoint
      ? `<button type="button" class="point-mini-btn" data-rename-point="${escapeHtml(dp.id)}">Rename</button>
         <button type="button" class="point-mini-btn danger" data-delete-point="${escapeHtml(dp.id)}">Delete</button>`
      : "";
    return `
      <div class="point-inline-actions">
        <button type="button" class="point-mini-btn" data-add-point-slot="${escapeHtml(dp.id)}" title="Add 1 more slot to this point">+ Slot</button>
        ${customBtns}
      </div>
    `;
  }

  function renderRosterTables() {
    const { roster, employees, config } = getState();
    if (!roster) return;
    const assignmentsMap = getAssignmentsMap(roster, config);
    const fmt = config.displayFormat || {};
    const effectivePoints = getEffectiveDutyPoints(roster, config);

    const s1Label = config.shiftTimings?.shift1?.label || "First Shift Duty";
    const s1Time = config.shiftTimings?.shift1?.time || "";
    const s2Label = config.shiftTimings?.shift2?.label || "Second Shift Duty";
    const s2Time = config.shiftTimings?.shift2?.time || "";

    const th1 = document.getElementById("th-shift1");
    const th2 = document.getElementById("th-shift2");
    if (th1) th1.innerHTML = `${escapeHtml(s1Label)}<br><small style="font-weight:500;">${escapeHtml(s1Time)}</small>`;
    if (th2) th2.innerHTML = `${escapeHtml(s2Label)}<br><small style="font-weight:500;">${escapeHtml(s2Time)}</small>`;

    // 1. Main Duty Points (Desktop Table + Mobile Cards)
    const mainBody = document.getElementById("main-duty-tbody");
    const mainCards = document.getElementById("main-duty-cards");
    const mainRows = [];
    const cardHtmls = [];

    for (const dp of effectivePoints) {
      const slots = Math.max(1, Number(dp.slotsPerShift) || 1);
      const s1Arr = roster.sections.mainDuty[dp.id]?.shift1 || [];
      const s2Arr = roster.sections.mainDuty[dp.id]?.shift2 || [];

      const s1SlotHtmls = [];
      const s2SlotHtmls = [];

      for (let i = 0; i < slots; i++) {
        const s1Html = renderSlotHtml(
          { section: "mainDuty", itemId: dp.id, shiftKey: "shift1", slotIndex: i },
          s1Arr[i] || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        const s2Html = renderSlotHtml(
          { section: "mainDuty", itemId: dp.id, shiftKey: "shift2", slotIndex: i },
          s2Arr[i] || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        s1SlotHtmls.push(s1Html);
        s2SlotHtmls.push(s2Html);

        mainRows.push(`
          <tr>
            ${i === 0 ? `<td class="sr-col" rowspan="${slots}">${dp.srNo}</td>` : ""}
            <td class="slot-cell">${s1Html}</td>
            ${i === 0 ? `<td class="place-col" rowspan="${slots}">${escapeHtml(dp.name)}<span class="point-meta">${dp.rotatesWeekly ? "Rotates Weekly" : "Fixed Shift"}${dp.isCustomDayPoint ? " • Today Only" : ""}</span>${renderPointActionsHtml(dp)}</td>` : ""}
            <td class="slot-cell">${s2Html}</td>
          </tr>
        `);
      }

      const showS1 = mobileShiftFilter === "both" || mobileShiftFilter === "shift1";
      const showS2 = mobileShiftFilter === "both" || mobileShiftFilter === "shift2";

      cardHtmls.push(`
        <div class="duty-point-card">
          <div class="duty-point-card-head">
            <div>
              <div class="duty-point-card-title">${dp.srNo}. ${escapeHtml(dp.name)}</div>
              <span class="point-meta">${dp.rotatesWeekly ? "Rotates Weekly" : "Fixed Shift"}${dp.isCustomDayPoint ? " • Today Only" : ""}</span>
            </div>
            ${renderPointActionsHtml(dp)}
          </div>
          <div class="duty-point-card-body">
            ${showS1 ? `<div><div class="shift-group-label">${escapeHtml(s1Label)}</div><div class="shift-slots-stack">${s1SlotHtmls.join("")}</div></div>` : ""}
            ${showS2 ? `<div><div class="shift-group-label">${escapeHtml(s2Label)}</div><div class="shift-slots-stack">${s2SlotHtmls.join("")}</div></div>` : ""}
          </div>
        </div>
      `);
    }
    mainBody.innerHTML = mainRows.join("");
    if (mainCards) mainCards.innerHTML = cardHtmls.join("");

    // 2. Rider Duty (Desktop Table + Mobile Cards)
    const riderBody = document.getElementById("rider-duty-tbody");
    const riderCards = document.getElementById("rider-duty-cards");
    const riderCardHtmls = [];
    riderBody.innerHTML = (config.riderBeats || [])
      .filter((rb) => rb.active !== false)
      .map((rb) => {
        const r = roster.sections.riderDuty[rb.id] || {};
        const s1Html = renderSlotHtml(
          { section: "riderDuty", itemId: rb.id, shiftKey: "shift1", slotIndex: 0 },
          r.shift1 || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        const s2Html = renderSlotHtml(
          { section: "riderDuty", itemId: rb.id, shiftKey: "shift2", slotIndex: 0 },
          r.shift2 || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        const showS1 = mobileShiftFilter === "both" || mobileShiftFilter === "shift1";
        const showS2 = mobileShiftFilter === "both" || mobileShiftFilter === "shift2";
        riderCardHtmls.push(`
          <div class="duty-point-card">
            <div class="duty-point-card-head">
              <div class="duty-point-card-title">${rb.srNo}. ${escapeHtml(rb.name)}</div>
              <span class="point-meta">Rotates Weekly</span>
            </div>
            <div class="duty-point-card-body">
              ${showS1 ? `<div><div class="shift-group-label">Shift 1</div>${s1Html}</div>` : ""}
              ${showS2 ? `<div><div class="shift-group-label">Shift 2</div>${s2Html}</div>` : ""}
            </div>
          </div>
        `);
        return `
          <tr>
            <td class="sr-col">${rb.srNo}</td>
            <td class="slot-cell">${s1Html}</td>
            <td class="place-col">${escapeHtml(rb.name)}<span class="point-meta">Rotates Weekly</span></td>
            <td class="slot-cell">${s2Html}</td>
          </tr>
        `;
      })
      .join("");
    if (riderCards) riderCards.innerHTML = riderCardHtmls.join("");

    // 3. Crane Duty (Desktop Table + Mobile Cards)
    const craneBody = document.getElementById("crane-duty-tbody");
    const craneCards = document.getElementById("crane-duty-cards");
    const craneCardHtmls = [];
    craneBody.innerHTML = (config.craneUnits || [])
      .filter((cu) => cu.active !== false)
      .map((cu) => {
        const c = roster.sections.craneDuty[cu.id] || {};
        const slotHtml = renderSlotHtml(
          { section: "craneDuty", itemId: cu.id, shiftKey: "empId", slotIndex: 0 },
          c.empId || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        const roadVal = escapeHtml(c.roadName ?? cu.defaultRoad ?? "");
        craneCardHtmls.push(`
          <div class="duty-point-card">
            <div class="duty-point-card-head">
              <div class="duty-point-card-title">${cu.srNo}. ${escapeHtml(cu.craneType)}</div>
            </div>
            <div class="duty-point-card-body">
              ${slotHtml}
              <input type="text" class="inline-road-input" data-crane-road="${escapeHtml(cu.id)}" value="${roadVal}" placeholder="Road Name…" />
            </div>
          </div>
        `);
        return `
          <tr>
            <td class="sr-col">${cu.srNo}</td>
            <td style="font-weight:700;">${escapeHtml(cu.craneType)}</td>
            <td class="slot-cell">${slotHtml}</td>
            <td><input type="text" class="inline-road-input" data-crane-road="${escapeHtml(cu.id)}" value="${roadVal}" /></td>
          </tr>
        `;
      })
      .join("");
    if (craneCards) craneCards.innerHTML = craneCardHtmls.join("");

    // 4. Night Duty
    const nightBody = document.getElementById("night-duty-tbody");
    nightBody.innerHTML = (roster.sections.nightDuty || [])
      .map((empId, idx) => {
        const slotHtml = renderSlotHtml(
          { section: "nightDuty", itemId: "night", shiftKey: "nightDuty", slotIndex: idx },
          empId || null,
          assignmentsMap,
          employees,
          config,
          roster
        );
        return `
          <tr>
            <td class="sr-col">${idx + 1}</td>
            <td class="slot-cell">${slotHtml}</td>
          </tr>
        `;
      })
      .join("");

    // 5. Weekly Off & Leave Summary
    const snap = computeLeaveSnapshot(employees, roster.date);
    const categories = [
      ["1", "Weekly Off", snap.weeklyOff],
      ["2", "Casual Leave", snap.casualLeave],
      ["3", "Earned Leave", snap.earnedLeave],
      ["4", "Absent", snap.absent],
      ["5", "Sick Report", snap.sickReport],
      ["6", "Maternity Leave", snap.maternityLeave],
      ["7", "Suspend", snap.suspend]
    ];
    const leaveBody = document.getElementById("leave-summary-tbody");
    leaveBody.innerHTML = categories
      .map(([sr, label, ids]) => {
        const text = ids.length
          ? ids.map((id) => (employees[id] ? formatEmployeeDisplay(employees[id], fmt) : "")).filter(Boolean).join(", ")
          : `<span style="color:#94a3b8;">None</span>`;
        return `
          <tr>
            <td class="sr-col">${sr}</td>
            <td style="font-weight:700;">${escapeHtml(label)}</td>
            <td>${ids.length ? escapeHtml(text) : text}</td>
          </tr>
        `;
      })
      .join("");
  }

  const staffPicker = createSearchableEmployeePicker({
    inputEl: elSearch,
    clearBtnEl: document.getElementById("btn-clear-staff-search"),
    countEl: document.getElementById("pool-count-label"),
    listEl: elPoolList,
    filterPillsEl: elFilters,
    getContext: getState,
    initialFilter: "available",
    withDragHandles: true,
    onSelect: (emp) => {
      if (dnd.active) return;
      if (!focusedSlot) {
        showToast("Tap an empty duty slot first, or drag this card onto a slot.", "info");
        return;
      }
      attemptAssignEmployeeToSlot(emp.id, focusedSlot);
    },
    onEscape: closeStaffSheet
  });

  function renderStaffPool() {
    staffPicker.render();
  }

  function attemptAssignEmployeeToSlot(empId, targetSlot) {
    const { roster, employees, config } = getState();
    const emp = employees[empId];
    if (!emp) return;

    const existingLoc = findEmployeeAssignment(roster, empId, config);
    if (existingLoc && sameSlot(existingLoc, targetSlot)) return;

    const performWrite = (overrideReason = null) => {
      let next = existingLoc ? clearSlotInRoster(roster, existingLoc) : structuredClone(roster);
      next = setSlotInRoster(next, targetSlot, empId);
      if (overrideReason) {
        next.overrides = [
          ...(next.overrides || []).filter((o) => o.empId !== empId),
          { empId, reason: overrideReason, section: targetSlot.section }
        ];
      }
      applyRosterChange(next);
      focusedSlot = null;
      closeStaffSheet();
      showToast(`Assigned ${emp.designationShort} ${emp.lastName} to duty`, "success");
    };

    const checkLeaveAndWrite = () => {
      const st = evaluateEmployeeStatus(emp, roster.date);
      if (st.status === "leave" || st.status === "weekly_off") {
        openModal({
          title: "Leave / Weekly Off Guardrail",
          maxWidth: "460px",
          bodyHtml: `
            <p><strong>${escapeHtml(emp.fullName)}</strong> (${escapeHtml(emp.designationShort)} ${escapeHtml(emp.buckleNo || "")}) is marked as <strong>${escapeHtml(st.category)}</strong> on ${escapeHtml(roster.date)}.</p>
            <p>Do you want to override this status for emergency duty?</p>
          `,
          footerButtons: [
            { label: "Cancel", onClick: ({ close }) => close() },
            {
              label: "Override & Assign",
              className: "btn-warning",
              onClick: ({ close }) => {
                close();
                performWrite(`Emergency override (${st.category})`);
              }
            }
          ]
        });
        return;
      }
      performWrite();
    };

    if (existingLoc) {
      openModal({
        title: "Employee Already Assigned",
        maxWidth: "460px",
        bodyHtml: `
          <p><strong>${escapeHtml(emp.fullName)}</strong> is already assigned to:</p>
          <p style="background:#f1f5f9;padding:8px 10px;border-radius:6px;font-weight:700;">${escapeHtml(existingLoc.label)}</p>
          <p>Move them from their current point to this slot?</p>
        `,
        footerButtons: [
          { label: "Cancel", onClick: ({ close }) => close() },
          {
            label: "Move to Here",
            className: "btn-primary",
            onClick: ({ close }) => {
              close();
              checkLeaveAndWrite();
            }
          }
        ]
      });
      return;
    }

    checkLeaveAndWrite();
  }

  function openOneHandedMoveModal(sourceSlot) {
    const { roster, employees, config } = getState();
    const effectivePoints = getEffectiveDutyPoints(roster, config);
    const options = [];

    for (const dp of effectivePoints) {
      const slots = Math.max(1, Number(dp.slotsPerShift) || 1);
      for (const sk of ["shift1", "shift2"]) {
        const sLabel = sk === "shift1" ? "Shift 1" : "Shift 2";
        for (let i = 0; i < slots; i++) {
          const occId = roster.sections.mainDuty[dp.id]?.[sk]?.[i];
          const occText = occId && employees[occId] ? ` (Swap w/ ${employees[occId].lastName})` : " (Empty)";
          options.push({
            value: `mainDuty|${dp.id}|${sk}|${i}`,
            label: `${dp.srNo}. ${dp.name} — ${sLabel} #${i + 1}${occText}`
          });
        }
      }
    }
    for (const rb of config.riderBeats || []) {
      if (rb.active === false) continue;
      for (const sk of ["shift1", "shift2"]) {
        const occId = roster.sections.riderDuty[rb.id]?.[sk];
        const occText = occId && employees[occId] ? ` (Swap w/ ${employees[occId].lastName})` : " (Empty)";
        options.push({
          value: `riderDuty|${rb.id}|${sk}|0`,
          label: `Rider: ${rb.name} — ${sk === "shift1" ? "Shift 1" : "Shift 2"}${occText}`
        });
      }
    }
    for (const cu of config.craneUnits || []) {
      if (cu.active === false) continue;
      const occId = roster.sections.craneDuty[cu.id]?.empId;
      const occText = occId && employees[occId] ? ` (Swap w/ ${employees[occId].lastName})` : " (Empty)";
      options.push({
        value: `craneDuty|${cu.id}|empId|0`,
        label: `Crane: ${cu.craneType}${occText}`
      });
    }
    (roster.sections.nightDuty || []).forEach((occId, i) => {
      const occText = occId && employees[occId] ? ` (Swap w/ ${employees[occId].lastName})` : " (Empty)";
      options.push({
        value: `nightDuty|night|nightDuty|${i}`,
        label: `Night Duty #${i + 1}${occText}`
      });
    });

    openModal({
      title: "Move / Swap Assignment",
      maxWidth: "480px",
      bodyHtml: `
        <div class="form-field" style="margin-bottom:10px;">
          <label>Filter Target Point / Shift</label>
          <input type="search" id="f-move-search" class="search-input" style="margin:0;" placeholder="Type point name, Rider, Crane, Night…" autocomplete="off" />
        </div>
        <div class="picker-modal-list" id="f-move-list"></div>
      `,
      footerButtons: [{ label: "Cancel", onClick: ({ close }) => close() }]
    });

    const moveSearch = document.getElementById("f-move-search");
    const moveList = document.getElementById("f-move-list");
    const renderMoveOpts = (q = "") => {
      const ql = q.trim().toLowerCase();
      const filtered = ql ? options.filter((o) => o.label.toLowerCase().includes(ql)) : options;
      moveList.innerHTML = filtered.length
        ? filtered
            .map(
              (o) => `<button type="button" class="btn" style="justify-content:flex-start;text-align:left;min-height:44px;white-space:normal;" data-move-val="${escapeHtml(o.value)}">${escapeHtml(o.label)}</button>`
            )
            .join("")
        : `<div class="picker-empty">No matching duty slot</div>`;
    };
    renderMoveOpts("");
    setTimeout(() => moveSearch?.focus(), 40);

    moveSearch?.addEventListener("input", (e) => renderMoveOpts(e.target.value));
    moveList?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-move-val]");
      if (!btn) return;
      const [section, itemId, shiftKey, idxStr] = btn.dataset.moveVal.split("|");
      const targetSlot = { section, itemId, shiftKey, slotIndex: parseInt(idxStr, 10) };
      if (!sameSlot(sourceSlot, targetSlot)) {
        applyRosterChange(swapSlotsInRoster(roster, sourceSlot, targetSlot));
        showToast("Moved / swapped assignment.", "success");
      }
      document.getElementById("modal-close-btn")?.click();
    });
  }

  function extractSlotFromEl(el) {
    if (!el || !el.dataset.section) return null;
    return {
      section: el.dataset.section,
      itemId: el.dataset.item,
      shiftKey: el.dataset.shift,
      slotIndex: parseInt(el.dataset.idx, 10)
    };
  }

  // =========================================================================
  // POINTER-EVENTS TOUCH + DESKTOP DRAG-AND-DROP ENGINE
  // =========================================================================
  function startDrag(clientX, clientY, payload, sourceEl) {
    dnd.active = true;
    dnd.curX = clientX;
    dnd.curY = clientY;
    dnd.payload = payload;
    dnd.sourceEl = sourceEl;
    sourceEl?.classList.add("dragging-source");

    try { navigator.vibrate?.(20); } catch {}

    const ghost = document.createElement("div");
    ghost.className = "dnd-ghost";
    ghost.textContent = payload.label || "Moving…";
    ghost.style.left = `${clientX}px`;
    ghost.style.top = `${clientY}px`;
    document.body.appendChild(ghost);
    dnd.ghostEl = ghost;

    // Edge auto-scroll loop (top/bottom 15% of viewport)
    const autoScrollTick = () => {
      if (!dnd.active) return;
      const vh = window.innerHeight;
      const edge = vh * 0.15;
      if (dnd.curY < edge) {
        window.scrollBy(0, -10);
      } else if (dnd.curY > vh - edge) {
        window.scrollBy(0, 10);
      }
      dnd.rafScrollId = requestAnimationFrame(autoScrollTick);
    };
    dnd.rafScrollId = requestAnimationFrame(autoScrollTick);
  }

  function cancelPendingDrag() {
    if (dnd.pendingTimer) {
      clearTimeout(dnd.pendingTimer);
      dnd.pendingTimer = null;
    }
  }

  function cleanupDrag() {
    cancelPendingDrag();
    if (dnd.rafScrollId) {
      cancelAnimationFrame(dnd.rafScrollId);
      dnd.rafScrollId = null;
    }
    if (dnd.ghostEl) {
      dnd.ghostEl.remove();
      dnd.ghostEl = null;
    }
    if (dnd.sourceEl) {
      dnd.sourceEl.classList.remove("dragging-source");
      dnd.sourceEl = null;
    }
    if (dnd.hoveredSlotEl) {
      dnd.hoveredSlotEl.classList.remove("drag-over");
      dnd.hoveredSlotEl = null;
    }
    dnd.active = false;
    dnd.payload = null;
  }

  function bindPointerDnD() {
    document.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;

      const handleEl = e.target.closest("[data-drag-handle]");
      const slotEl = e.target.closest(".duty-slot.filled");
      const poolCard = e.target.closest(".staff-card[data-pool-emp]");

      if (!slotEl && !poolCard) return;

      // Ignore clicks on clear/move buttons
      if (e.target.closest("button")) return;

      let payload = null;
      let sourceEl = null;

      if (slotEl) {
        const slot = extractSlotFromEl(slotEl);
        payload = { type: "slot", slot, label: slotEl.dataset.empLabel || "Assigned Staff" };
        sourceEl = slotEl;
      } else if (poolCard) {
        payload = { type: "emp", empId: poolCard.dataset.poolEmp, label: poolCard.dataset.empLabel || "Staff" };
        sourceEl = poolCard;
      }

      dnd.startX = e.clientX;
      dnd.startY = e.clientY;

      if (handleEl) {
        // Immediate drag via dedicated handle
        e.preventDefault();
        startDrag(e.clientX, e.clientY, payload, sourceEl);
      } else {
        // 250ms long-press so normal vertical scroll is never hijacked
        cancelPendingDrag();
        dnd.pendingTimer = setTimeout(() => {
          startDrag(dnd.curX || dnd.startX, dnd.curY || dnd.startY, payload, sourceEl);
        }, 250);
      }
    }, { passive: false });

    document.addEventListener("pointermove", (e) => {
      dnd.curX = e.clientX;
      dnd.curY = e.clientY;

      if (!dnd.active) {
        if (dnd.pendingTimer) {
          const dist = Math.hypot(e.clientX - dnd.startX, e.clientY - dnd.startY);
          if (dist > 8) cancelPendingDrag(); // User is scrolling
        }
        return;
      }

      e.preventDefault();
      if (dnd.ghostEl) {
        dnd.ghostEl.style.left = `${e.clientX}px`;
        dnd.ghostEl.style.top = `${e.clientY}px`;
      }

      const els = document.elementsFromPoint(e.clientX, e.clientY);
      const targetSlotEl = els.find((el) => el.classList && el.classList.contains("duty-slot"));

      if (dnd.hoveredSlotEl && dnd.hoveredSlotEl !== targetSlotEl) {
        dnd.hoveredSlotEl.classList.remove("drag-over");
      }
      if (targetSlotEl) {
        targetSlotEl.classList.add("drag-over");
        dnd.hoveredSlotEl = targetSlotEl;
      } else {
        dnd.hoveredSlotEl = null;
      }
    }, { passive: false });

    const finishPointer = (e) => {
      cancelPendingDrag();
      if (!dnd.active) return;

      const els = document.elementsFromPoint(e.clientX, e.clientY);
      const targetSlotEl = els.find((el) => el.classList && el.classList.contains("duty-slot"));

      if (targetSlotEl && dnd.payload) {
        const targetSlot = extractSlotFromEl(targetSlotEl);
        if (dnd.payload.type === "emp") {
          attemptAssignEmployeeToSlot(dnd.payload.empId, targetSlot);
        } else if (dnd.payload.type === "slot") {
          if (!sameSlot(dnd.payload.slot, targetSlot)) {
            const { roster } = getState();
            applyRosterChange(swapSlotsInRoster(roster, dnd.payload.slot, targetSlot));
            showToast("Moved / swapped duty slot", "success");
          }
        }
      }
      cleanupDrag();
    };

    document.addEventListener("pointerup", finishPointer);
    document.addEventListener("pointercancel", cleanupDrag);
  }

  function bindEvents() {
    // Segmented shift toggle on mobile
    document.getElementById("mobile-shift-bar")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mobile-shift]");
      if (!btn) return;
      mobileShiftFilter = btn.dataset.mobileShift;
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderRosterTables();
    });

    // Bottom sheet controls
    document.getElementById("btn-mobile-assign-fab")?.addEventListener("click", () => {
      openStaffSheet(focusedSlot ? "Tap staff to assign to selected slot" : "Tap any slot or drag staff");
    });
    document.getElementById("btn-close-sheet")?.addEventListener("click", closeStaffSheet);
    elSheetBackdrop?.addEventListener("click", closeStaffSheet);

    // Canvas event delegation: click slot / clear slot / move slot / point actions
    elCanvas?.addEventListener("click", (e) => {
      const clearBtn = e.target.closest("[data-action='clear-slot']");
      if (clearBtn) {
        e.stopPropagation();
        const slot = extractSlotFromEl(clearBtn);
        if (slot) {
          const { roster } = getState();
          applyRosterChange(clearSlotInRoster(roster, slot));
          if (sameSlot(focusedSlot, slot)) focusedSlot = null;
        }
        return;
      }

      const moveBtn = e.target.closest("[data-action='move-slot']");
      if (moveBtn) {
        e.stopPropagation();
        const slot = extractSlotFromEl(moveBtn);
        if (slot) openOneHandedMoveModal(slot);
        return;
      }

      // Inline + Slot on a duty point
      const addSlotBtn = e.target.closest("[data-add-point-slot]");
      if (addSlotBtn) {
        const dpId = addSlotBtn.dataset.addPointSlot;
        const { roster, config } = getState();
        const dp = getEffectiveDutyPoints(roster, config).find((p) => p.id === dpId);
        if (!dp) return;
        const nextCount = Math.min(5, dp.slotsPerShift + 1);
        if (nextCount === dp.slotsPerShift) {
          showToast("Maximum 5 slots per shift reached.", "info");
          return;
        }
        let next = structuredClone(roster);
        if (dp.isCustomDayPoint) {
          next.customPoints = (next.customPoints || []).map((c) =>
            c.id === dpId ? { ...c, slotsPerShift: nextCount } : c
          );
        } else {
          next.slotOverrides = { ...(next.slotOverrides || {}), [dpId]: nextCount };
        }
        next = normalizeRosterShape(next, config);
        applyRosterChange(next);
        showToast(`Added slot #${nextCount} to ${dp.name}`, "success");
        return;
      }

      // Rename custom point
      const renameBtn = e.target.closest("[data-rename-point]");
      if (renameBtn) {
        const dpId = renameBtn.dataset.renamePoint;
        const { roster } = getState();
        const cp = (roster.customPoints || []).find((c) => c.id === dpId);
        if (!cp) return;
        openModal({
          title: "Rename Duty Point",
          maxWidth: "400px",
          bodyHtml: `<div class="form-field"><label>Point Name</label><input type="text" id="f-rename-pt" value="${escapeHtml(cp.name)}" /></div>`,
          footerButtons: [
            { label: "Cancel", onClick: ({ close }) => close() },
            {
              label: "Save",
              className: "btn-primary",
              onClick: ({ close }) => {
                const name = document.getElementById("f-rename-pt").value.trim();
                if (!name) return;
                const next = structuredClone(roster);
                next.customPoints = (next.customPoints || []).map((c) =>
                  c.id === dpId ? { ...c, name } : c
                );
                applyRosterChange(next);
                close();
              }
            }
          ]
        });
        return;
      }

      // Delete custom point (with confirmation if staff assigned)
      const delBtn = e.target.closest("[data-delete-point]");
      if (delBtn) {
        const dpId = delBtn.dataset.deletePoint;
        const { roster } = getState();
        const cp = (roster.customPoints || []).find((c) => c.id === dpId);
        if (!cp) return;
        const s1 = roster.sections.mainDuty[dpId]?.shift1 || [];
        const s2 = roster.sections.mainDuty[dpId]?.shift2 || [];
        const assignedCount = [...s1, ...s2].filter(Boolean).length;

        const doDelete = () => {
          const next = structuredClone(roster);
          next.customPoints = (next.customPoints || []).filter((c) => c.id !== dpId);
          delete next.sections.mainDuty[dpId];
          applyRosterChange(next);
          showToast(
            assignedCount > 0
              ? `Deleted "${cp.name}" and returned ${assignedCount} staff to Available Pool.`
              : `Deleted "${cp.name}".`,
            "info"
          );
        };

        if (assignedCount > 0) {
          openModal({
            title: "Delete Point with Assigned Staff?",
            maxWidth: "440px",
            bodyHtml: `<p><strong>${escapeHtml(cp.name)}</strong> currently has <strong>${assignedCount}</strong> assigned staff. Deleting it will return them to the Available Staff Pool.</p>`,
            footerButtons: [
              { label: "Cancel", onClick: ({ close }) => close() },
              {
                label: "Delete & Return Staff",
                className: "btn-danger",
                onClick: ({ close }) => {
                  close();
                  doDelete();
                }
              }
            ]
          });
        } else {
          doDelete();
        }
        return;
      }

      // Tap slot to focus (and open bottom sheet on mobile if empty)
      const slotEl = e.target.closest(".duty-slot");
      if (slotEl) {
        const slot = extractSlotFromEl(slotEl);
        focusedSlot = sameSlot(focusedSlot, slot) ? null : slot;
        renderRosterTables();
        if (focusedSlot && !slotEl.classList.contains("filled")) {
          openStaffSheet(`Assign to ${slot.shiftKey === "shift2" ? "Shift 2" : "Shift 1"}`);
        }
      }
    });

    // Inline Crane Road Name edit
    elCanvas?.addEventListener("change", (e) => {
      const roadInput = e.target.closest("[data-crane-road]");
      if (!roadInput) return;
      const craneId = roadInput.dataset.craneRoad;
      const { roster } = getState();
      const next = structuredClone(roster);
      if (next.sections.craneDuty[craneId]) {
        next.sections.craneDuty[craneId].roadName = roadInput.value;
        applyRosterChange(next);
      }
    });

    document.getElementById("btn-add-night-slot")?.addEventListener("click", () => {
      const { roster } = getState();
      const next = structuredClone(roster);
      next.sections.nightDuty.push(null);
      applyRosterChange(next);
    });

    document.getElementById("btn-remove-night-slot")?.addEventListener("click", () => {
      const { roster } = getState();
      if (roster.sections.nightDuty.length <= 1) return;
      const last = roster.sections.nightDuty[roster.sections.nightDuty.length - 1];
      if (last) {
        showToast("Clear the last Night Duty slot before removing it.", "warn");
        return;
      }
      const next = structuredClone(roster);
      next.sections.nightDuty.pop();
      applyRosterChange(next);
    });

    document.getElementById("btn-quick-add-leave")?.addEventListener("click", () => {
      onOpenAddLeave?.();
    });

    document.getElementById("btn-add-point-bottom")?.addEventListener("click", () => {
      onOpenAddPointModal?.();
    });

    bindPointerDnD();
  }

  bindEvents();

  return {
    render() {
      renderStrengthBar();
      renderRosterTables();
      renderStaffPool();
    }
  };
}
