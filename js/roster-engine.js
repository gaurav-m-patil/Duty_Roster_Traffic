/**
 * Core Traffic Police Roster Engine
 * Pure, deterministic, side-effect-free business logic for:
 * - DS_BK_LN_MB formatting (preserving leading-zero buckle numbers)
 * - Leave & Weekly Off date evaluation (bounded & open-ended)
 * - Automatic Weekly Shift Rotation (Shift 1 <-> Shift 2 for rotatable points & rider beats)
 * - Hard duplicate prevention & conflict reconciliation
 * - Live strength counters & immutable leave snapshots
 */

import { WEEKDAYS, OFFICER_SHORT_RANKS, LEAVE_KEY_MAP } from "./default-config.js";

/**
 * Derive weekday name ("Sunday".."Saturday") from "YYYY-MM-DD" in UTC-safe manner.
 */
export function getWeekday(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[dt.getUTCDay()];
}

/**
 * Format "YYYY-MM-DD" to "17-Aug-2025" for official display/PDF.
 */
export function formatDisplayDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, m, d] = dateStr.split("-");
  const idx = parseInt(m, 10) - 1;
  return `${d}-${months[idx] || m}-${y}`;
}

/**
 * Compute ISO week string e.g. "2025-W33".
 */
export function getIsoWeekString(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Add/subtract days from "YYYY-MM-DD".
 */
export function shiftDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Determine whether an employee is an officer (no buckle number).
 */
export function isOfficerRank(designationShort) {
  return OFFICER_SHORT_RANKS.has((designationShort || "").trim());
}

/**
 * Format employee display string (DS_BK_LN_MB):
 * - Standard: "H. C. / 040051 / Bandgar / 9870337905"
 * - Officer (default): "A. P. I. / Gawari / 8788626924"
 * - Officer (legacy empty-buckle slashes): "A. P. I. /  / Gawari / 8788626924"
 * Never strips leading zeros from buckleNo and never outputs "undefined" or "null".
 */
export function formatEmployeeDisplay(emp, displayFormat = {}) {
  if (!emp) return "";
  const rank = (emp.designationShort || "").trim();
  const lastName = (emp.lastName || emp.fullName || "").trim();
  const mobile = (emp.mobileNo || "").trim();
  const buckle = emp.buckleNo != null ? String(emp.buckleNo).trim() : "";
  const isOfficer = Boolean(emp.isOfficer) || isOfficerRank(rank) || buckle === "";

  if (isOfficer) {
    if (displayFormat.includeEmptyBuckleSlashes) {
      return `${rank} /  / ${lastName} / ${mobile}`;
    }
    return `${rank} / ${lastName} / ${mobile}`;
  }
  return `${rank} / ${buckle} / ${lastName} / ${mobile}`;
}

/**
 * Evaluate an employee's leave or weekly-off status on a given rosterDate ("YYYY-MM-DD").
 * Priority rule: Active Leave overrides Weekly Off so an employee is never double-counted.
 * Returns: { status: "available" | "leave" | "weekly_off", category: String | null, leaveEntry: Object | null }
 */
export function evaluateEmployeeStatus(emp, dateStr) {
  if (!emp || emp.active === false) {
    return { status: "inactive", category: null, leaveEntry: null };
  }

  const leaves = Array.isArray(emp.leaves) ? emp.leaves : [];
  for (const lv of leaves) {
    if (!lv || !lv.type || lv.type === "Weekly Off") continue;
    const fromOk = !lv.fromDate || lv.fromDate <= dateStr;
    const toOk = !lv.toDate || lv.toDate >= dateStr;
    if (fromOk && toOk) {
      return { status: "leave", category: lv.type, leaveEntry: lv };
    }
  }

  const weekday = getWeekday(dateStr);
  if (emp.weeklyOff && weekday && emp.weeklyOff === weekday) {
    return { status: "weekly_off", category: "Weekly Off", leaveEntry: null };
  }

  return { status: "available", category: null, leaveEntry: null };
}

/**
 * Compute immutable leaveSnapshot for a roster date from master_employees.
 */
export function computeLeaveSnapshot(employeesMap, dateStr) {
  const snapshot = {
    weeklyOff: [],
    casualLeave: [],
    earnedLeave: [],
    absent: [],
    sickReport: [],
    maternityLeave: [],
    suspend: []
  };

  const sorted = Object.values(employeesMap || {})
    .filter((e) => e && e.active !== false)
    .sort((a, b) => (a.srNo || 9999) - (b.srNo || 9999));

  for (const emp of sorted) {
    const evalRes = evaluateEmployeeStatus(emp, dateStr);
    if (evalRes.status === "leave" || evalRes.status === "weekly_off") {
      const key = LEAVE_KEY_MAP[evalRes.category];
      if (key && Array.isArray(snapshot[key])) {
        snapshot[key].push(emp.id);
      }
    }
  }

  return snapshot;
}

/**
 * Return the ordered list of active duty points for a given roster:
 * active master points from config + day-specific roster.customPoints,
 * with sequential srNo (1..N) and per-roster slotOverrides applied.
 */
export function getEffectiveDutyPoints(roster, config) {
  const master = (config?.dutyPoints || [])
    .filter((dp) => dp.active !== false)
    .map((dp) => ({ ...dp, isCustomDayPoint: false }));
  const custom = (roster?.customPoints || [])
    .filter((dp) => dp.active !== false)
    .map((dp) => ({ ...dp, isCustomDayPoint: true }));
  const combined = [...master, ...custom];
  const slotOverrides = roster?.slotOverrides || {};
  return combined.map((dp, idx) => ({
    ...dp,
    srNo: idx + 1,
    slotsPerShift: Math.max(
      1,
      Number(slotOverrides[dp.id] ?? dp.slotsPerShift) || 1
    )
  }));
}

/**
 * Create a blank roster document for a target date based on config_master.
 */
export function createEmptyRoster(dateStr, config) {
  const mainDuty = {};
  for (const dp of config.dutyPoints || []) {
    if (dp.active === false) continue;
    const count = Math.max(1, Number(dp.slotsPerShift) || 1);
    mainDuty[dp.id] = {
      shift1: Array(count).fill(null),
      shift2: Array(count).fill(null)
    };
  }

  const riderDuty = {};
  for (const rb of config.riderBeats || []) {
    if (rb.active === false) continue;
    riderDuty[rb.id] = { shift1: null, shift2: null };
  }

  const craneDuty = {};
  for (const cu of config.craneUnits || []) {
    if (cu.active === false) continue;
    craneDuty[cu.id] = { empId: null, roadName: cu.defaultRoad || "" };
  }

  const nightCount = Math.max(1, Number(config.nightDutySlots) || 5);

  return {
    docType: "roster",
    date: dateStr,
    weekday: getWeekday(dateStr),
    weekNumber: getIsoWeekString(dateStr),
    status: "draft",
    customPoints: [],
    slotOverrides: {},
    sections: {
      mainDuty,
      riderDuty,
      craneDuty,
      nightDuty: Array(nightCount).fill(null)
    },
    leaveSnapshot: {
      weeklyOff: [],
      casualLeave: [],
      earnedLeave: [],
      absent: [],
      sickReport: [],
      maternityLeave: [],
      suspend: []
    },
    overrides: [],
    updatedAt: new Date().toISOString(),
    createdFromDate: null,
    wasWeeklyRotationApplied: false
  };
}

/**
 * Ensure a loaded roster matches current config_master + customPoints slots without losing existing assignments.
 */
export function normalizeRosterShape(roster, config) {
  const base = createEmptyRoster(roster.date, config);
  const src = roster.sections || {};
  const effectivePoints = getEffectiveDutyPoints(roster, config);

  base.sections.mainDuty = {};
  for (const dp of effectivePoints) {
    const count = Math.max(1, Number(dp.slotsPerShift) || 1);
    const existing = src.mainDuty?.[dp.id] || { shift1: [], shift2: [] };
    base.sections.mainDuty[dp.id] = {
      shift1: Array.from({ length: count }, (_, i) => existing.shift1?.[i] ?? null),
      shift2: Array.from({ length: count }, (_, i) => existing.shift2?.[i] ?? null)
    };
  }

  for (const rb of config.riderBeats || []) {
    if (rb.active === false) continue;
    const existing = src.riderDuty?.[rb.id] || {};
    base.sections.riderDuty[rb.id] = {
      shift1: existing.shift1 ?? null,
      shift2: existing.shift2 ?? null
    };
  }

  for (const cu of config.craneUnits || []) {
    if (cu.active === false) continue;
    const existing = src.craneDuty?.[cu.id] || {};
    base.sections.craneDuty[cu.id] = {
      empId: existing.empId ?? null,
      roadName: existing.roadName !== undefined ? existing.roadName : (cu.defaultRoad || "")
    };
  }

  const nightLen = Math.max(
    Number(config.nightDutySlots) || 5,
    Array.isArray(src.nightDuty) ? src.nightDuty.length : 0
  );
  base.sections.nightDuty = Array.from({ length: nightLen }, (_, i) => src.nightDuty?.[i] ?? null);

  return {
    ...roster,
    weekday: getWeekday(roster.date),
    weekNumber: getIsoWeekString(roster.date),
    sections: base.sections,
    overrides: Array.isArray(roster.overrides) ? roster.overrides : []
  };
}

/**
 * Build a Map<empId, Array<AssignmentDescriptor>> of every active duty assignment in a roster.
 */
export function getAssignmentsMap(roster, config) {
  const map = new Map();
  const add = (empId, desc) => {
    if (!empId) return;
    if (!map.has(empId)) map.set(empId, []);
    map.get(empId).push(desc);
  };

  const sec = roster?.sections || {};
  const dpLookup = new Map(getEffectiveDutyPoints(roster, config).map((d) => [d.id, d]));
  const rbLookup = new Map((config?.riderBeats || []).map((r) => [r.id, r]));
  const cuLookup = new Map((config?.craneUnits || []).map((c) => [c.id, c]));

  for (const [pointId, shifts] of Object.entries(sec.mainDuty || {})) {
    const dp = dpLookup.get(pointId);
    const pointName = dp ? dp.name : pointId;
    (shifts.shift1 || []).forEach((empId, idx) => {
      add(empId, { section: "mainDuty", itemId: pointId, shiftKey: "shift1", slotIndex: idx, label: `${pointName} (Shift 1 #${idx + 1})` });
    });
    (shifts.shift2 || []).forEach((empId, idx) => {
      add(empId, { section: "mainDuty", itemId: pointId, shiftKey: "shift2", slotIndex: idx, label: `${pointName} (Shift 2 #${idx + 1})` });
    });
  }

  for (const [beatId, shifts] of Object.entries(sec.riderDuty || {})) {
    const rb = rbLookup.get(beatId);
    const beatName = rb ? rb.name : beatId;
    if (shifts.shift1) {
      add(shifts.shift1, { section: "riderDuty", itemId: beatId, shiftKey: "shift1", slotIndex: 0, label: `Rider: ${beatName} (Shift 1)` });
    }
    if (shifts.shift2) {
      add(shifts.shift2, { section: "riderDuty", itemId: beatId, shiftKey: "shift2", slotIndex: 0, label: `Rider: ${beatName} (Shift 2)` });
    }
  }

  for (const [craneId, unit] of Object.entries(sec.craneDuty || {})) {
    if (unit?.empId) {
      const cu = cuLookup.get(craneId);
      add(unit.empId, { section: "craneDuty", itemId: craneId, shiftKey: "empId", slotIndex: 0, label: `Crane: ${cu ? cu.craneType : craneId}` });
    }
  }

  (sec.nightDuty || []).forEach((empId, idx) => {
    add(empId, { section: "nightDuty", itemId: "night", shiftKey: "nightDuty", slotIndex: idx, label: `Night Duty #${idx + 1}` });
  });

  return map;
}

/**
 * Find the first assignment for a given employee ID in the roster.
 */
export function findEmployeeAssignment(roster, empId, config) {
  if (!empId) return null;
  const map = getAssignmentsMap(roster, config);
  const list = map.get(empId);
  return list && list.length > 0 ? list[0] : null;
}

/**
 * Clear a specific slot in a roster (returns a deep-cloned updated roster).
 */
export function clearSlotInRoster(roster, { section, itemId, shiftKey, slotIndex }) {
  const next = structuredClone(roster);
  if (section === "mainDuty") {
    if (next.sections.mainDuty[itemId]?.[shiftKey]) {
      next.sections.mainDuty[itemId][shiftKey][slotIndex] = null;
    }
  } else if (section === "riderDuty") {
    if (next.sections.riderDuty[itemId]) {
      next.sections.riderDuty[itemId][shiftKey] = null;
    }
  } else if (section === "craneDuty") {
    if (next.sections.craneDuty[itemId]) {
      next.sections.craneDuty[itemId].empId = null;
    }
  } else if (section === "nightDuty") {
    next.sections.nightDuty[slotIndex] = null;
  }
  return next;
}

/**
 * Set a specific slot in a roster (returns a deep-cloned updated roster).
 */
export function setSlotInRoster(roster, { section, itemId, shiftKey, slotIndex }, empId) {
  const next = structuredClone(roster);
  if (section === "mainDuty") {
    next.sections.mainDuty[itemId][shiftKey][slotIndex] = empId;
  } else if (section === "riderDuty") {
    next.sections.riderDuty[itemId][shiftKey] = empId;
  } else if (section === "craneDuty") {
    next.sections.craneDuty[itemId].empId = empId;
  } else if (section === "nightDuty") {
    next.sections.nightDuty[slotIndex] = empId;
  }
  return next;
}

/**
 * Swap two slots in the roster cleanly.
 */
export function swapSlotsInRoster(roster, slotA, slotB) {
  const getVal = (r, s) => {
    if (s.section === "mainDuty") return r.sections.mainDuty[s.itemId]?.[s.shiftKey]?.[s.slotIndex] ?? null;
    if (s.section === "riderDuty") return r.sections.riderDuty[s.itemId]?.[s.shiftKey] ?? null;
    if (s.section === "craneDuty") return r.sections.craneDuty[s.itemId]?.empId ?? null;
    if (s.section === "nightDuty") return r.sections.nightDuty[s.slotIndex] ?? null;
    return null;
  };
  const valA = getVal(roster, slotA);
  const valB = getVal(roster, slotB);
  let next = setSlotInRoster(roster, slotA, valB);
  next = setSlotInRoster(next, slotB, valA);
  return next;
}

/**
 * Clone a source roster onto a new target date, optionally applying Weekly Shift Rotation.
 * Rotation Rules:
 * - Main Duty Points where rotatesWeekly === true: swap shift1 <-> shift2
 * - Main Duty Points where rotatesWeekly === false: keep shift1 & shift2 unchanged
 * - Rider Duty: swap shift1 <-> shift2 for all beats where rotatesWeekly !== false
 * - Crane Duty & Night Duty: keep unchanged
 */
export function cloneRosterForNewDay(sourceRoster, targetDateStr, config, { applyWeeklyRotation = false } = {}) {
  const cloned = normalizeRosterShape(structuredClone(sourceRoster), config);
  cloned.date = targetDateStr;
  cloned.weekday = getWeekday(targetDateStr);
  cloned.weekNumber = getIsoWeekString(targetDateStr);
  cloned.status = "draft";
  cloned.createdFromDate = sourceRoster.date || null;
  cloned.wasWeeklyRotationApplied = Boolean(applyWeeklyRotation);
  cloned.overrides = [];
  cloned.updatedAt = new Date().toISOString();

  if (applyWeeklyRotation) {
    for (const dp of getEffectiveDutyPoints(cloned, config)) {
      if (dp.rotatesWeekly && cloned.sections.mainDuty[dp.id]) {
        const s1 = [...cloned.sections.mainDuty[dp.id].shift1];
        const s2 = [...cloned.sections.mainDuty[dp.id].shift2];
        cloned.sections.mainDuty[dp.id].shift1 = s2;
        cloned.sections.mainDuty[dp.id].shift2 = s1;
      }
    }

    for (const rb of config.riderBeats || []) {
      if (rb.active === false) continue;
      if (rb.rotatesWeekly !== false && cloned.sections.riderDuty[rb.id]) {
        const s1 = cloned.sections.riderDuty[rb.id].shift1;
        const s2 = cloned.sections.riderDuty[rb.id].shift2;
        cloned.sections.riderDuty[rb.id].shift1 = s2;
        cloned.sections.riderDuty[rb.id].shift2 = s1;
      }
    }
  }

  return cloned;
}

/**
 * Detect all conflicts in a roster for its target date:
 * - duplicates: employee assigned >1 time on the same day
 * - unavailableAssigned: employee assigned while on Leave or Weekly Off
 */
export function detectRosterConflicts(roster, employeesMap, config) {
  const assignments = getAssignmentsMap(roster, config);
  const duplicates = [];
  const unavailableAssigned = [];

  for (const [empId, locs] of assignments.entries()) {
    const emp = employeesMap[empId];
    if (locs.length > 1) {
      duplicates.push({ empId, emp, locations: locs });
    }
    if (emp) {
      const st = evaluateEmployeeStatus(emp, roster.date);
      if (st.status === "leave" || st.status === "weekly_off" || st.status === "inactive") {
        const isOverridden = (roster.overrides || []).some((o) => o.empId === empId);
        unavailableAssigned.push({
          empId,
          emp,
          reason: st.category || "Inactive",
          statusType: st.status,
          locations: locs,
          overridden: isOverridden
        });
      }
    }
  }

  return { duplicates, unavailableAssigned };
}

/**
 * Remove all employees who are on Leave / Weekly Off / Inactive from their assigned slots.
 * (Preserves overridden employees only if keepOverridden is true.)
 */
export function clearUnavailableFromRoster(roster, employeesMap, config, { keepOverridden = false } = {}) {
  let next = structuredClone(roster);
  const { unavailableAssigned } = detectRosterConflicts(next, employeesMap, config);
  for (const item of unavailableAssigned) {
    if (keepOverridden && item.overridden) continue;
    for (const loc of item.locations) {
      next = clearSlotInRoster(next, loc);
    }
  }
  return next;
}

/**
 * Compute real-time strength summary for the top dashboard bar.
 */
export function computeStrengthSummary(roster, employeesMap, config) {
  const activeEmployees = Object.values(employeesMap || {}).filter((e) => e && e.active !== false);
  const totalActive = activeEmployees.length;

  const assignments = getAssignmentsMap(roster, config);
  const assignedIds = new Set(assignments.keys());

  let shift1Count = 0;
  let shift2Count = 0;
  let riderCount = 0;
  let craneCount = 0;
  let nightCount = 0;

  const sec = roster?.sections || {};
  for (const shifts of Object.values(sec.mainDuty || {})) {
    shift1Count += (shifts.shift1 || []).filter(Boolean).length;
    shift2Count += (shifts.shift2 || []).filter(Boolean).length;
  }
  for (const shifts of Object.values(sec.riderDuty || {})) {
    if (shifts.shift1) riderCount++;
    if (shifts.shift2) riderCount++;
  }
  for (const unit of Object.values(sec.craneDuty || {})) {
    if (unit?.empId) craneCount++;
  }
  nightCount = (sec.nightDuty || []).filter(Boolean).length;

  const snapshot = computeLeaveSnapshot(employeesMap, roster.date);
  const weeklyOffCount = snapshot.weeklyOff.length;
  const leaveCount =
    snapshot.casualLeave.length +
    snapshot.earnedLeave.length +
    snapshot.absent.length +
    snapshot.sickReport.length +
    snapshot.maternityLeave.length +
    snapshot.suspend.length;

  const unavailableSet = new Set([
    ...snapshot.weeklyOff,
    ...snapshot.casualLeave,
    ...snapshot.earnedLeave,
    ...snapshot.absent,
    ...snapshot.sickReport,
    ...snapshot.maternityLeave,
    ...snapshot.suspend
  ]);

  let unassignedAvailableCount = 0;
  for (const emp of activeEmployees) {
    if (!assignedIds.has(emp.id) && !unavailableSet.has(emp.id)) {
      unassignedAvailableCount++;
    }
  }

  const { duplicates, unavailableAssigned } = detectRosterConflicts(roster, employeesMap, config);
  const unacknowledgedConflicts =
    duplicates.length + unavailableAssigned.filter((u) => !u.overridden).length;

  return {
    totalActive,
    shift1Count,
    shift2Count,
    riderCount,
    craneCount,
    nightCount,
    totalAssigned: assignedIds.size,
    weeklyOffCount,
    leaveCount,
    unassignedAvailableCount,
    conflictCount: unacknowledgedConflicts
  };
}

/**
 * Generate a clean WhatsApp / SMS duty summary text for a roster.
 */
export function formatWhatsAppSummary(roster, employeesMap, config, shiftFilter = "all") {
  const lines = [];
  const fmt = config.displayFormat || {};
  lines.push(`*${config.unitName || "Traffic Duty Roster"}*`);
  lines.push(`Date: *${formatDisplayDate(roster.date)} (${roster.weekday})*`);
  lines.push("");

  const fmtEmp = (id) => (id && employeesMap[id] ? formatEmployeeDisplay(employeesMap[id], fmt) : "—");

  const effectivePoints = getEffectiveDutyPoints(roster, config);

  if (shiftFilter === "all" || shiftFilter === "shift1") {
    lines.push(`*FIRST SHIFT (${config.shiftTimings?.shift1?.time || "07:00 - 15:00"})*`);
    for (const dp of effectivePoints) {
      const slots = (roster.sections.mainDuty[dp.id]?.shift1 || []).filter(Boolean);
      if (slots.length) {
        lines.push(`${dp.srNo}. ${dp.name}:`);
        slots.forEach((id) => lines.push(`   • ${fmtEmp(id)}`));
      }
    }
    lines.push("");
  }

  if (shiftFilter === "all" || shiftFilter === "shift2") {
    lines.push(`*SECOND SHIFT (${config.shiftTimings?.shift2?.time || "15:00 - 23:00"})*`);
    for (const dp of effectivePoints) {
      const slots = (roster.sections.mainDuty[dp.id]?.shift2 || []).filter(Boolean);
      if (slots.length) {
        lines.push(`${dp.srNo}. ${dp.name}:`);
        slots.forEach((id) => lines.push(`   • ${fmtEmp(id)}`));
      }
    }
    lines.push("");
  }

  if (shiftFilter === "all") {
    lines.push("*RIDER DUTY*");
    for (const rb of config.riderBeats || []) {
      if (rb.active === false) continue;
      const r = roster.sections.riderDuty[rb.id] || {};
      if (r.shift1 || r.shift2) {
        lines.push(`${rb.srNo}. ${rb.name}`);
        if (r.shift1) lines.push(`   S1: ${fmtEmp(r.shift1)}`);
        if (r.shift2) lines.push(`   S2: ${fmtEmp(r.shift2)}`);
      }
    }
    lines.push("");
    lines.push("*CRANE & NIGHT DUTY*");
    for (const cu of config.craneUnits || []) {
      const c = roster.sections.craneDuty[cu.id];
      if (c?.empId) lines.push(`• ${cu.craneType} (${c.roadName}): ${fmtEmp(c.empId)}`);
    }
    const nights = (roster.sections.nightDuty || []).filter(Boolean);
    if (nights.length) {
      lines.push(`Night Duty:`);
      nights.forEach((id, i) => lines.push(`  ${i + 1}. ${fmtEmp(id)}`));
    }
  }

  return lines.join("\n");
}
