/**
 * Universal Instant-Search Employee Picker Component
 * ---------------------------------------------------------------------------
 * Reusable across:
 * - Roster Builder Staff Pool (Desktop Sticky Sidebar & Mobile Bottom Sheet)
 * - Leave & Absence Manager (Add Leave Modal)
 * - Any other employee selection flow
 *
 * Features:
 * - Multi-field instant filtering (<30ms) across Name, Buckle No, Rank/Short (dot-insensitive), Mobile
 * - Smart ranking: Available first -> Assigned -> On Leave / Weekly Off
 * - Substring match highlighting (<mark>)
 * - Inline Clear (×) button, live match count, clean empty state
 * - Desktop keyboard navigation (ArrowUp / ArrowDown / Enter / Escape)
 * - >= 44x44px mobile touch targets & clear status pills
 */

import { DESIGNATION_GROUPS } from "../default-config.js";
import {
  evaluateEmployeeStatus,
  getAssignmentsMap,
  getWeekday,
  shiftDate
} from "../roster-engine.js";
import { escapeHtml } from "./modal.js";

/**
 * Normalize text for dot/space-insensitive rank & name matching
 * e.g., "  P.C.  " -> "p.c." and stripped "pc", "P. C. D" -> "pcd".
 */
export function normalizeSearchToken(str) {
  return String(str || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function stripDotsAndSpaces(str) {
  return String(str || "").toLowerCase().replace(/[.\s]+/g, "");
}

/**
 * Highlight matched substring safely in HTML.
 */
export function highlightMatch(text, rawQuery) {
  const safeText = escapeHtml(text);
  const q = normalizeSearchToken(rawQuery);
  if (!q) return safeText;
  const idx = safeText.toLowerCase().indexOf(q);
  if (idx === -1) return safeText;
  return (
    safeText.slice(0, idx) +
    `<mark class="match-hl">${safeText.slice(idx, idx + q.length)}</mark>` +
    safeText.slice(idx + q.length)
  );
}

/**
 * Filter & rank employees for a given query, filter pill, and roster/date context.
 */
export function filterAndRankEmployees({
  employees,
  roster,
  config,
  query = "",
  filterPill = "all"
}) {
  const refDate = roster?.date || new Date().toISOString().slice(0, 10);
  const assignmentsMap = roster ? getAssignmentsMap(roster, config) : new Map();
  const qNorm = normalizeSearchToken(query);
  const qStripped = stripDotsAndSpaces(query);

  const list = Object.values(employees || {})
    .filter((e) => e && e.active !== false)
    .sort((a, b) => (a.srNo || 9999) - (b.srNo || 9999));

  const results = [];
  for (const emp of list) {
    const assignedLocs = assignmentsMap.get(emp.id) || [];
    const isAssigned = assignedLocs.length > 0;
    const st = evaluateEmployeeStatus(emp, refDate);
    const isUnavailable = st.status === "leave" || st.status === "weekly_off";

    // When user types a search query, search across ALL active staff (never hide matching staff),
    // unless they explicitly selected a category pill like "assigned" or "unavailable".
    if (!qNorm) {
      if (filterPill === "available" && (isAssigned || isUnavailable)) continue;
      if (filterPill === "assigned" && !isAssigned) continue;
      if (filterPill === "unavailable" && !isUnavailable) continue;
      if (filterPill === "pc" && (isAssigned || isUnavailable || !DESIGNATION_GROUPS.pc.includes(emp.designationShort))) continue;
      if (filterPill === "hc" && (isAssigned || isUnavailable || !DESIGNATION_GROUPS.hc.includes(emp.designationShort))) continue;
      if (filterPill === "drivers" && (isAssigned || isUnavailable || !DESIGNATION_GROUPS.drivers.includes(emp.designationShort))) continue;
      if (filterPill === "officers" && (isAssigned || isUnavailable || !DESIGNATION_GROUPS.officers.includes(emp.designationShort))) continue;
    } else {
      if (filterPill === "pc" && !DESIGNATION_GROUPS.pc.includes(emp.designationShort)) continue;
      if (filterPill === "hc" && !DESIGNATION_GROUPS.hc.includes(emp.designationShort)) continue;
      if (filterPill === "drivers" && !DESIGNATION_GROUPS.drivers.includes(emp.designationShort)) continue;
      if (filterPill === "officers" && !DESIGNATION_GROUPS.officers.includes(emp.designationShort)) continue;
      if (filterPill === "assigned" && !isAssigned) continue;
      if (filterPill === "unavailable" && !isUnavailable) continue;
    }

    if (qNorm) {
      const hayRaw = `${emp.buckleNo || ""} ${emp.lastName || ""} ${emp.firstName || ""} ${emp.fullName || ""} ${emp.designationShort || ""} ${emp.designation || ""} ${emp.mobileNo || ""}`.toLowerCase();
      // Join stripped fields with '|' so rank + firstName don't accidentally concatenate (e.g. "P. C." + "Dyaneshwar" != "pcd")
      const hayStripped = [
        stripDotsAndSpaces(emp.designationShort),
        stripDotsAndSpaces(emp.designation),
        stripDotsAndSpaces(emp.fullName),
        stripDotsAndSpaces(emp.buckleNo),
        stripDotsAndSpaces(emp.mobileNo)
      ].join("|");
      if (!hayRaw.includes(qNorm) && (!qStripped || !hayStripped.includes(qStripped))) {
        continue;
      }
    }

    // Rank priority: 0 = Available, 1 = Assigned, 2 = On Leave / Weekly Off
    const rankOrder = !isAssigned && !isUnavailable ? 0 : isAssigned ? 1 : 2;
    results.push({ emp, assignedLocs, st, rankOrder });
  }

  results.sort((a, b) => {
    if (a.rankOrder !== b.rankOrder) return a.rankOrder - b.rankOrder;
    return (a.emp.srNo || 9999) - (b.emp.srNo || 9999);
  });

  return results;
}

/**
 * Create an embedded SearchableEmployeePicker inside a container element.
 * Supports:
 * - Instant search + Clear (×) button
 * - Optional filter pills
 * - Keyboard navigation (ArrowUp / ArrowDown / Enter / Escape)
 * - Highlighted matches & status pills
 */
export function createSearchableEmployeePicker({
  inputEl,
  clearBtnEl,
  countEl,
  listEl,
  filterPillsEl = null,
  getContext,
  onSelect,
  onEscape = null,
  initialFilter = "available",
  withDragHandles = false
}) {
  let query = "";
  let activeFilter = initialFilter;
  let highlightedIndex = -1;
  let currentResults = [];
  let debounceTimer = null;

  function renderList() {
    const { employees, roster, config } = getContext();
    const refDate = roster?.date || new Date().toISOString().slice(0, 10);
    const tomorrowWeekday = getWeekday(shiftDate(refDate, 1));

    currentResults = filterAndRankEmployees({
      employees,
      roster,
      config,
      query,
      filterPill: activeFilter
    });

    if (highlightedIndex >= currentResults.length) {
      highlightedIndex = currentResults.length > 0 ? 0 : -1;
    }

    if (countEl) {
      countEl.textContent = `${currentResults.length} matching staff`;
    }
    if (clearBtnEl) {
      clearBtnEl.classList.toggle("hidden", query.length === 0);
    }

    if (currentResults.length === 0) {
      listEl.innerHTML = `<div class="picker-empty">No matching employee found</div>`;
      return;
    }

    listEl.innerHTML = currentResults
      .map(({ emp, assignedLocs, st }, idx) => {
        const isAssigned = assignedLocs.length > 0;
        const isUnavail = st.status === "leave" || st.status === "weekly_off";
        let cardCls = "staff-card";
        if (isAssigned) cardCls += " assigned";
        if (isUnavail) cardCls += " unavailable";
        if (idx === highlightedIndex) cardCls += " kbd-active";

        const badges = [];
        if (emp.gender === "F") badges.push(`<span class="badge badge-w" title="Female Constable">W</span>`);
        if (emp.designationShort === "P. C. D") badges.push(`<span class="badge badge-d" title="Driver">D</span>`);
        if (emp.weeklyOff === tomorrowWeekday) badges.push(`<span class="badge badge-off" title="Weekly Off Tomorrow">Off Tmrw</span>`);

        if (isUnavail) {
          badges.push(`<span class="badge badge-leave">${escapeHtml(st.category)}</span>`);
        } else if (isAssigned) {
          badges.push(`<span class="badge badge-assigned" title="${escapeHtml(assignedLocs[0].label)}">Assigned: ${escapeHtml(assignedLocs[0].label)}</span>`);
        } else {
          badges.push(`<span class="badge badge-avail">Available</span>`);
        }

        const bucklePart = emp.buckleNo ? ` • ${highlightMatch(emp.buckleNo, query)}` : "";
        const titleLine = `${highlightMatch(emp.designationShort, query)}${bucklePart} • ${highlightMatch(emp.lastName || emp.fullName, query)}`;
        const subLine = `${highlightMatch(emp.fullName, query)} • ${highlightMatch(emp.mobileNo || "", query)}`;
        const plainLabel = `${emp.designationShort} ${emp.buckleNo || ""} ${emp.lastName || emp.fullName}`.trim();

        return `
          <div class="${cardCls}" data-picker-idx="${idx}" data-pool-emp="${escapeHtml(emp.id)}" data-emp-label="${escapeHtml(plainLabel)}" role="option" aria-selected="${idx === highlightedIndex}">
            ${withDragHandles ? `<span class="drag-handle" data-drag-handle="pool" title="Drag to slot">⋮⋮</span>` : ""}
            <div class="staff-card-main">
              <div class="staff-card-name">${titleLine}</div>
              <div class="staff-card-sub">${subLine}</div>
            </div>
            <div class="badges-row">${badges.join("")}</div>
          </div>
        `;
      })
      .join("");
  }

  function setQuery(val) {
    query = val;
    if (inputEl && inputEl.value !== val) inputEl.value = val;
    highlightedIndex = val.trim() ? 0 : -1;
    renderList();
  }

  function focusInput() {
    if (!inputEl) return;
    setTimeout(() => {
      inputEl.focus();
    }, 40);
  }

  inputEl?.addEventListener("input", (e) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      query = e.target.value;
      highlightedIndex = query.trim() ? 0 : -1;
      renderList();
    }, 15);
  });

  inputEl?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (currentResults.length > 0) {
        highlightedIndex = (highlightedIndex + 1) % currentResults.length;
        renderList();
        listEl.querySelector(`[data-picker-idx="${highlightedIndex}"]`)?.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (currentResults.length > 0) {
        highlightedIndex = highlightedIndex <= 0 ? currentResults.length - 1 : highlightedIndex - 1;
        renderList();
        listEl.querySelector(`[data-picker-idx="${highlightedIndex}"]`)?.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "Enter") {
      if (highlightedIndex >= 0 && currentResults[highlightedIndex]) {
        e.preventDefault();
        onSelect?.(currentResults[highlightedIndex].emp, currentResults[highlightedIndex]);
      }
    } else if (e.key === "Escape") {
      if (query) {
        e.stopPropagation();
        setQuery("");
      } else {
        onEscape?.();
      }
    }
  });

  clearBtnEl?.addEventListener("click", () => {
    setQuery("");
    inputEl?.focus();
  });

  filterPillsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    filterPillsEl.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    highlightedIndex = -1;
    renderList();
  });

  listEl?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-pool-emp]");
    if (!card) return;
    const idx = parseInt(card.dataset.pickerIdx, 10);
    const item = currentResults[idx];
    if (item) onSelect?.(item.emp, item);
  });

  return {
    render: renderList,
    setQuery,
    focusInput,
    getResults: () => currentResults
  };
}
