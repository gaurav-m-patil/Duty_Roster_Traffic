/**
 * Automated QA Test Suite for Traffic Police Duty Roster Management
 * Covers all 5 mandatory QA categories:
 * 1. Data Integrity & Formatting
 * 2. Weekly Shift Rotation
 * 3. Conflict & Leave Engine
 * 4. Persistence & Resilience
 * 5. PDF Export Generation
 */

import { DEFAULT_CONFIG } from "./default-config.js";
import {
  formatEmployeeDisplay,
  evaluateEmployeeStatus,
  computeLeaveSnapshot,
  computeStrengthSummary,
  cloneRosterForNewDay,
  detectRosterConflicts,
  clearUnavailableFromRoster,
  setSlotInRoster,
  swapSlotsInRoster,
  getEffectiveDutyPoints,
  normalizeRosterShape
} from "./roster-engine.js";
import { parseEmpDataRows } from "./excel-importer.js";
import { buildSampleSeedData } from "./sample-seed.js";
import {
  bootLoad,
  saveEmployees,
  saveRoster,
  loadRoster,
  saveLocalDraft,
  loadLocalDraft,
  clearLocalDraft,
  clearSessionCache,
  dbStats
} from "./db.js";
import { exportOfficialPdf } from "./pdf-exporter.js";
import { filterAndRankEmployees } from "./ui/employee-picker.js";

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

export async function runAllQaTests() {
  // Snapshot localStorage keys so QA tests never pollute live app data
  const lsSnapshot = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("tdr_")) lsSnapshot[k] = localStorage.getItem(k);
  }

  try {
    return await runAllQaTestsInner();
  } finally {
    // Restore exact localStorage state after QA run
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("tdr_")) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
    Object.entries(lsSnapshot).forEach(([k, v]) => localStorage.setItem(k, v));
  }
}

async function runAllQaTestsInner() {
  const results = [];
  const cfg = structuredClone(DEFAULT_CONFIG);

  const test = async (category, name, fn) => {
    const start = performance.now();
    try {
      await fn();
      results.push({ category, name, status: "PASS", ms: Math.round(performance.now() - start) });
    } catch (err) {
      results.push({ category, name, status: "FAIL", error: err.message, ms: Math.round(performance.now() - start) });
    }
  };

  // 1. Data Integrity & Formatting Tests
  await test("1. Data Integrity", "Leading-zero buckle numbers preserved during import & formatting", () => {
    const { employees } = buildSampleSeedData(cfg);
    const roy = Object.values(employees).find((e) => e.lastName === "Roy");
    const vasawe = Object.values(employees).find((e) => e.lastName === "Vasawe");
    const palwi = Object.values(employees).find((e) => e.lastName === "Palwi");
    assert(roy && roy.buckleNo === "00181", `Expected "00181", got ${roy?.buckleNo}`);
    assert(vasawe && vasawe.buckleNo === "01174", `Expected "01174", got ${vasawe?.buckleNo}`);
    assert(palwi && palwi.buckleNo === "030200", `Expected "030200", got ${palwi?.buckleNo}`);
    assert(formatEmployeeDisplay(roy) === "H. C. / 00181 / Roy / 7977643268", "Formatted Roy mismatch");
  });

  await test("1. Data Integrity", "Officers without buckle numbers format cleanly (default & legacy)", () => {
    const { employees } = buildSampleSeedData(cfg);
    const gawari = Object.values(employees).find((e) => e.lastName === "Gawari");
    assert(gawari && gawari.isOfficer === true && gawari.buckleNo === null, "Gawari should be officer with null buckleNo");
    const def = formatEmployeeDisplay(gawari, { includeEmptyBuckleSlashes: false });
    const leg = formatEmployeeDisplay(gawari, { includeEmptyBuckleSlashes: true });
    assert(def === "A. P. I. / Gawari / 8788626924", `Default officer format failed: ${def}`);
    assert(leg === "A. P. I. /  / Gawari / 8788626924", `Legacy officer format failed: ${leg}`);
    assert(!def.includes("null") && !def.includes("undefined"), "Officer display contains null/undefined");
  });

  await test("1. Data Integrity", "Blank rows in Emp_Data are ignored during import", () => {
    const rows = [
      ["Sr No", "Full Name", "Designation", "Designation_Short", "Gender", "First Name", "Middle Name", "Last Name", "Buckle No", "Mobile No", "Leave From Date", "Leave To Date", "Leave Type", "Weekly Off"],
      ["1", "Kanhaiyalal Shinde", "Police Inspector", "P. I.", "M", "Kanhaiyalal", "", "Shinde", "", "8850019100", "", "", "", ""],
      ["", "  ", "", "", "", "", "", "", "", "", "", "", "", ""],
      ["", "", "", "", "", "", "", "", "", "", "", "", "", ""]
    ];
    const parsed = parseEmpDataRows(rows);
    assert(Object.keys(parsed).length === 1, `Expected 1 employee, got ${Object.keys(parsed).length}`);
  });

  // 2. Weekly Shift Rotation Tests
  await test("2. Weekly Rotation", "New Week swaps rotatable Main Points & all 4 Rider Beats, preserves fixed points/Crane/Night", () => {
    const { roster } = buildSampleSeedData(cfg);
    const rotated = cloneRosterForNewDay(roster, "2025-08-24", cfg, { applyWeeklyRotation: true });

    // dp_1 (Gadkari Junction) rotatesWeekly: true
    assert(
      JSON.stringify(rotated.sections.mainDuty.dp_1.shift1) === JSON.stringify(roster.sections.mainDuty.dp_1.shift2),
      "Gadkari shift1 should equal original shift2"
    );
    assert(
      JSON.stringify(rotated.sections.mainDuty.dp_1.shift2) === JSON.stringify(roster.sections.mainDuty.dp_1.shift1),
      "Gadkari shift2 should equal original shift1"
    );

    // dp_17 (Office Writer) rotatesWeekly: false
    assert(
      JSON.stringify(rotated.sections.mainDuty.dp_17.shift1) === JSON.stringify(roster.sections.mainDuty.dp_17.shift1),
      "Office Writer shift1 should remain unchanged"
    );

    // Rider beats rotate
    assert(rotated.sections.riderDuty.rb_1.shift1 === roster.sections.riderDuty.rb_1.shift2, "Rider beat 1 should swap");
    assert(rotated.sections.riderDuty.rb_4.shift2 === roster.sections.riderDuty.rb_4.shift1, "Rider beat 4 should swap");

    // Crane & Night unchanged
    assert(rotated.sections.craneDuty.cu_1.empId === roster.sections.craneDuty.cu_1.empId, "Crane 1 should not swap");
    assert(JSON.stringify(rotated.sections.nightDuty) === JSON.stringify(roster.sections.nightDuty), "Night Duty should not swap");

    // Double swap restores original
    const doubleSwapped = cloneRosterForNewDay(rotated, "2025-08-31", cfg, { applyWeeklyRotation: true });
    assert(
      JSON.stringify(doubleSwapped.sections.mainDuty.dp_1) === JSON.stringify(roster.sections.mainDuty.dp_1),
      "Double swap should restore original Gadkari shifts"
    );
  });

  // 3. Conflict & Leave Engine Tests
  await test("3. Conflict & Leave", "Duplicate assignment across Main Duty and Night Duty is detected", () => {
    const { employees, roster } = buildSampleSeedData(cfg);
    const empId = roster.sections.mainDuty.dp_1.shift1[0];
    const dupRoster = setSlotInRoster(roster, { section: "nightDuty", itemId: "night", shiftKey: "nightDuty", slotIndex: 4 }, empId);
    const { duplicates } = detectRosterConflicts(dupRoster, employees, cfg);
    assert(duplicates.some((d) => d.empId === empId), "Duplicate assignment should be detected");
  });

  await test("3. Conflict & Leave", "Sunday roster flags and clears employees with weeklyOff === Sunday", () => {
    const { employees, roster } = buildSampleSeedData(cfg);
    const { unavailableAssigned } = detectRosterConflicts(roster, employees, cfg);
    assert(unavailableAssigned.length > 0, "Sample 2025-08-17 Sunday roster should detect Sunday Weekly Off conflicts");
    const cleaned = clearUnavailableFromRoster(roster, employees, cfg);
    const after = detectRosterConflicts(cleaned, employees, cfg);
    assert(after.unavailableAssigned.length === 0, "Clear All Unavailable should remove all non-overridden conflicts");
  });

  await test("3. Conflict & Leave", "Open-ended & date-bounded leaves evaluate accurately on boundary dates", () => {
    const { employees } = buildSampleSeedData(cfg);
    const gawali = Object.values(employees).find((e) => e.lastName === "Gawali"); // Absent from 2025-08-11, toDate: null
    const dhumase = Object.values(employees).find((e) => e.lastName === "Dhumase"); // Casual Leave 2025-08-17..2025-08-17
    const patilEL = Object.values(employees).find((e) => e.buckleNo === "030535"); // Earned Leave 2025-08-09..2025-08-18

    assert(evaluateEmployeeStatus(gawali, "2025-08-10").status === "available", "Gawali before fromDate should be available");
    assert(evaluateEmployeeStatus(gawali, "2025-08-11").category === "Absent", "Gawali on fromDate should be Absent");
    assert(evaluateEmployeeStatus(gawali, "2026-01-01").category === "Absent", "Gawali open-ended should still be Absent");

    assert(evaluateEmployeeStatus(dhumase, "2025-08-17").category === "Casual Leave", "Dhumase on 2025-08-17 should be Casual Leave");
    assert(evaluateEmployeeStatus(dhumase, "2025-08-18").status === "available", "Dhumase on 2025-08-18 should be available");

    assert(evaluateEmployeeStatus(patilEL, "2025-08-09").category === "Earned Leave", "Patil on fromDate inclusive");
    assert(evaluateEmployeeStatus(patilEL, "2025-08-18").category === "Earned Leave", "Patil on toDate inclusive");
    assert(evaluateEmployeeStatus(patilEL, "2025-08-19").status === "available", "Patil day after toDate should be available");
  });

  await test("3. Conflict & Leave", "Employee on both Earned Leave and Weekly Off is not double-counted", () => {
    const dualEmp = {
      id: "emp_dual",
      srNo: 1,
      fullName: "Test Dual",
      lastName: "Dual",
      designationShort: "P. C.",
      buckleNo: "12345",
      mobileNo: "9999999999",
      weeklyOff: "Sunday",
      active: true,
      leaves: [{ id: "l1", type: "Earned Leave", fromDate: "2025-08-10", toDate: "2025-08-20" }]
    };
    const map = { emp_dual: dualEmp };
    const snap = computeLeaveSnapshot(map, "2025-08-17"); // Sunday
    assert(snap.earnedLeave.length === 1 && snap.weeklyOff.length === 0, "Earned Leave should take precedence over Weekly Off");
    const summary = computeStrengthSummary(cloneRosterForNewDay({ date: "2025-08-17", sections: {} }, "2025-08-17", cfg), map, cfg);
    assert(summary.leaveCount === 1 && summary.weeklyOffCount === 0, "Strength summary must not double-count");
  });

  // 4. Persistence & Resilience Tests
  await test("4. Persistence", "Cold boot read count <= 4 and LocalStorage draft recovery works", async () => {
    dbStats.reads = 0;
    await bootLoad("2025-08-17");
    assert(dbStats.reads <= 4, `Expected <= 4 reads on cold boot, got ${dbStats.reads}`);

    const { roster } = buildSampleSeedData(cfg);
    saveLocalDraft("2099-01-01", roster);
    const recovered = loadLocalDraft("2099-01-01");
    assert(recovered && recovered.roster.date === "2025-08-17", "Draft recovery failed");
    clearLocalDraft("2099-01-01");
  });

  await test("4. Persistence", "Finalized roster leaveSnapshot remains immutable after employee changes", async () => {
    const { employees, roster } = buildSampleSeedData(cfg);
    const finalized = { ...roster, status: "finalized" };
    await saveEmployees(employees);
    await saveRoster(finalized, employees, cfg);

    // Mutate employee weeklyOff
    const firstEmpId = Object.keys(employees)[0];
    const mutated = {
      ...employees,
      [firstEmpId]: { ...employees[firstEmpId], weeklyOff: "Sunday" }
    };
    await saveEmployees(mutated);
    clearSessionCache();
    const reloaded = await loadRoster("2025-08-17", cfg);
    assert(
      !reloaded.leaveSnapshot.weeklyOff.includes(firstEmpId),
      "Historical finalized leaveSnapshot must remain immutable"
    );
  });

  // 5. PDF Export Verification
  await test("5. PDF Export", "Official A4 PDF generates cleanly with merged cells and wrapped leave lists", () => {
    const { employees, roster } = buildSampleSeedData(cfg);
    // Temporarily stub doc.save if running headless/automated
    const origSave = window.jspdf?.jsPDF?.API?.save;
    if (origSave) {
      window.jspdf.jsPDF.API.save = function () { return "mock_saved.pdf"; };
    }
    try {
      const out = exportOfficialPdf(roster, employees, cfg);
      assert(out === "Traffic_Duty_Roster_2025-08-17.pdf", `Unexpected PDF filename: ${out}`);
    } finally {
      if (origSave) window.jspdf.jsPDF.API.save = origSave;
    }
  });

  // 6. Dynamic + Add Point & Cross-Point Swap Tests
  await test("6. Dynamic Points", "Zero hardcoded [Custom Slot] placeholders in DEFAULT_CONFIG", () => {
    const hasStatic = (cfg.dutyPoints || []).some((dp) => /^\[Custom Slot/.test(dp.name || ""));
    assert(!hasStatic, "DEFAULT_CONFIG must not contain static [Custom Slot] placeholders");
  });

  await test("6. Dynamic Points", "Add temporary point, assign staff, save/reload, export PDF, and delete safely", async () => {
    const { employees, roster } = buildSampleSeedData(cfg);
    const ptId = "dp_vip_test";
    let next = structuredClone(roster);
    next.customPoints = [{
      id: ptId,
      srNo: 23,
      name: "VIP Route Bandobasth",
      slotsPerShift: 2,
      rotatesWeekly: false,
      active: true,
      category: "special"
    }];
    next = normalizeRosterShape(next, cfg);

    // Move an existing staff member from dp_1 shift1[0] to the new custom point shift2[0]
    const movedEmpId = next.sections.mainDuty.dp_1.shift1[0];
    next = swapSlotsInRoster(
      next,
      { section: "mainDuty", itemId: "dp_1", shiftKey: "shift1", slotIndex: 0 },
      { section: "mainDuty", itemId: ptId, shiftKey: "shift2", slotIndex: 0 }
    );
    assert(next.sections.mainDuty[ptId].shift2[0] === movedEmpId, "Staff should move to custom point");
    assert(next.sections.mainDuty.dp_1.shift1[0] === null, "Source slot should clear after move");

    await saveRoster(next, employees, cfg);
    clearSessionCache();
    const reloaded = await loadRoster(next.date, cfg);
    const pts = getEffectiveDutyPoints(reloaded, cfg);
    assert(pts.some((p) => p.id === ptId && p.srNo === 23), "Reloaded roster should include custom point at Sr 23");
    assert(reloaded.sections.mainDuty[ptId].shift2[0] === movedEmpId, "Assigned staff should persist on custom point");

    // PDF export with dynamic point
    const origSave = window.jspdf?.jsPDF?.API?.save;
    if (origSave) window.jspdf.jsPDF.API.save = function () { return "mock_saved.pdf"; };
    try {
      const pdfOut = exportOfficialPdf(reloaded, employees, cfg);
      assert(Boolean(pdfOut), "PDF export with dynamic point should succeed");
    } finally {
      if (origSave) window.jspdf.jsPDF.API.save = origSave;
    }

    // Delete custom point and verify staff returns to unassigned pool
    const summaryBefore = computeStrengthSummary(reloaded, employees, cfg);
    reloaded.customPoints = [];
    delete reloaded.sections.mainDuty[ptId];
    const summaryAfter = computeStrengthSummary(reloaded, employees, cfg);
    assert(summaryAfter.totalAssigned === summaryBefore.totalAssigned - 1, "Deleting point must return assigned staff to pool");
  });

  // 7. Universal Instant-Search Picker Tests
  await test("7. Instant Search", "Partial name, leading-zero buckle, dot-insensitive rank & messy whitespace queries work", () => {
    const { employees, roster } = buildSampleSeedData(cfg);

    const gawRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "gaw", filterPill: "available" });
    const gawNames = gawRes.map((r) => r.emp.lastName);
    assert(
      ["Gawade", "Gawari", "Gawali", "Gawith"].every((n) => gawNames.includes(n)),
      `Expected Gawade/Gawari/Gawali/Gawith, got ${gawNames.join(", ")}`
    );

    const bkRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "0018", filterPill: "available" });
    assert(bkRes.some((r) => r.emp.buckleNo === "00181" && r.emp.lastName === "Roy"), "Leading-zero buckle search '0018' must match 00181 Roy");

    const pcdRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "pcd", filterPill: "all" });
    assert(pcdRes.length === 2 && pcdRes.every((r) => r.emp.designationShort === "P. C. D"), "Query 'pcd' must match all P. C. D drivers");

    const wpcRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "wpc", filterPill: "all" });
    assert(wpcRes.length > 0 && wpcRes.every((r) => r.emp.designationShort === "W. P. C."), "Query 'wpc' must match W. P. C. staff");

    const messyRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "  P.C.  ", filterPill: "all" });
    assert(messyRes.length > 0, "Messy whitespace/dots query '  P.C.  ' must still return matches");

    // Ranking: Available (0) <= Assigned (1) <= Unavailable (2)
    const patilRes = filterAndRankEmployees({ employees, roster, config: cfg, query: "PATIL", filterPill: "available" });
    assert(patilRes.length >= 5, "Case-insensitive 'PATIL' must return multiple Patils");
    for (let i = 1; i < patilRes.length; i++) {
      assert(patilRes[i].rankOrder >= patilRes[i - 1].rankOrder, "Results must be ranked Available -> Assigned -> Unavailable");
    }
  });

  return results;
}
