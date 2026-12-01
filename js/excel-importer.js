/**
 * Client-Side Excel Importer & Backup Exporter (SheetJS / XLSX)
 * ---------------------------------------------------------------------------
 * - Preserves leading-zero Buckle Numbers ("00181", "01174", "030200") as strings.
 * - Skips blank/template rows in Emp_Data.
 * - Parses bounded and open-ended leaves + Weekly Off.
 * - Optionally parses MainSheet into an initial roster snapshot.
 * - Exports full backup .xlsx with MainSheet + Emp_Data sheets.
 */

import {
  formatEmployeeDisplay,
  isOfficerRank,
  createEmptyRoster,
  computeLeaveSnapshot,
  getWeekday,
  getEffectiveDutyPoints
} from "./roster-engine.js";
import { WEEKDAYS } from "./default-config.js";

/**
 * Convert an Excel cell value (string, Date, or serial number) to "YYYY-MM-DD" or null.
 */
export function parseExcelDate(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return null;
  }
  if (typeof val === "number" && val > 20000) {
    // Excel serial date (days since 1899-12-30)
    const utcDays = Math.floor(val - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    return dt.toISOString().slice(0, 10);
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Read a cell from a SheetJS worksheet preserving formatted text (e.g., leading zeros).
 */
function getCellText(sheet, r, c) {
  const addr = window.XLSX.utils.encode_cell({ r, c });
  const cell = sheet[addr];
  if (!cell) return "";
  if (cell.t === "s") return String(cell.v ?? "").trim();
  if (cell.w !== undefined && cell.w !== null) return String(cell.w).trim();
  if (cell.v !== undefined && cell.v !== null) return String(cell.v).trim();
  return "";
}

function getCellRaw(sheet, r, c) {
  const addr = window.XLSX.utils.encode_cell({ r, c });
  const cell = sheet[addr];
  return cell ? cell.v : null;
}

function normalizeWeekday(val) {
  if (!val) return null;
  const clean = String(val).trim().toLowerCase();
  return WEEKDAYS.find((w) => w.toLowerCase() === clean) || null;
}

function makeStableEmpId(srNo, buckleNo, mobileNo, lastName) {
  const key = buckleNo
    ? `b_${String(buckleNo).replace(/[^a-zA-Z0-9]/g, "")}`
    : `m_${String(mobileNo || lastName || srNo).replace(/[^a-zA-Z0-9]/g, "")}`;
  return `emp_${key}`;
}

/**
 * Parse Emp_Data rows (array of arrays or SheetJS worksheet) into { [empId]: EmployeeObject }.
 * Works both with SheetJS worksheet objects and plain 2D arrays (for unit tests).
 */
export function parseEmpDataRows(rows) {
  if (!rows || rows.length < 2) return {};
  const header = rows[0].map((h) => String(h || "").trim().toLowerCase());

  const colIdx = (names) => {
    for (const n of names) {
      const idx = header.indexOf(n.toLowerCase());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iSr = colIdx(["sr no", "srno"]);
  const iFull = colIdx(["full name", "fullname"]);
  const iDesig = colIdx(["designation"]);
  const iShort = colIdx(["designation_short", "designation short"]);
  const iGender = colIdx(["gender"]);
  const iFirst = colIdx(["first name", "firstname"]);
  const iMid = colIdx(["middle name", "middlename"]);
  const iLast = colIdx(["last name", "lastname"]);
  const iBuckle = colIdx(["buckle no", "buckleno"]);
  const iMobile = colIdx(["mobile no", "mobileno"]);
  const iFrom = colIdx(["leave from date", "from date"]);
  const iTo = colIdx(["leave to date", "to date"]);
  const iLeaveType = colIdx(["leave type", "leavetype"]);
  const iWeeklyOff = colIdx(["weekly off", "weeklyoff"]);

  const employees = {};

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const srRaw = iSr >= 0 ? String(row[iSr] ?? "").trim() : "";
    const fullName = iFull >= 0 ? String(row[iFull] ?? "").trim() : "";
    const lastName = iLast >= 0 ? String(row[iLast] ?? "").trim() : "";
    const mobileNo = iMobile >= 0 ? String(row[iMobile] ?? "").trim() : "";
    const desigShort = iShort >= 0 ? String(row[iShort] ?? "").trim() : "";

    // Skip blank/template rows (e.g. ",  ,,,,,,,,, /  /  / ,,,,")
    if (!fullName && !lastName && !mobileNo) continue;
    if (!desigShort && !mobileNo) continue;

    const srNo = parseInt(srRaw, 10) || Object.keys(employees).length + 1;
    const designation = iDesig >= 0 ? String(row[iDesig] ?? "").trim() : "";
    const gender = (iGender >= 0 ? String(row[iGender] ?? "").trim().toUpperCase() : "M") === "F" ? "F" : "M";
    const firstName = iFirst >= 0 ? String(row[iFirst] ?? "").trim() : "";
    const middleName = iMid >= 0 ? String(row[iMid] ?? "").trim() : "";
    const rawBuckle = iBuckle >= 0 && row[iBuckle] !== null && row[iBuckle] !== undefined
      ? String(row[iBuckle]).trim()
      : "";

    const isOfficer = isOfficerRank(desigShort);
    const buckleNo = isOfficer || rawBuckle === "" ? null : rawBuckle;

    const leaveType = iLeaveType >= 0 ? String(row[iLeaveType] ?? "").trim() : "";
    const fromDate = iFrom >= 0 ? parseExcelDate(row[iFrom]) : null;
    const toDate = iTo >= 0 ? parseExcelDate(row[iTo]) : null;
    const weeklyOff = iWeeklyOff >= 0 ? normalizeWeekday(row[iWeeklyOff]) : null;

    const leaves = [];
    if (leaveType && leaveType !== "Weekly Off") {
      leaves.push({
        id: `lv_${srNo}_1`,
        type: leaveType,
        fromDate,
        toDate,
        remarks: "Imported from Excel"
      });
    }

    const empId = makeStableEmpId(srNo, buckleNo, mobileNo, lastName);
    employees[empId] = {
      id: empId,
      srNo,
      fullName: fullName || [firstName, middleName, lastName].filter(Boolean).join(" "),
      firstName,
      middleName,
      lastName: lastName || fullName.split(/\s+/).pop() || "",
      designation,
      designationShort: desigShort,
      isOfficer,
      gender,
      buckleNo,
      mobileNo,
      weeklyOff,
      leaves,
      active: true,
      notes: desigShort === "P. C. D" ? "Driver" : ""
    };
  }

  return employees;
}

/**
 * Match a display string like "P. C. / 141307 / Shirsath / 8424062019"
 * or "A. P. I. /  / Gawari / 8788626924" to an empId in employeesMap.
 */
function matchDisplayStringToEmpId(text, lookupIndex) {
  if (!text) return null;
  const clean = String(text).trim();
  if (!clean || clean === "/  /  /" || /^[\s/]+$/.test(clean)) return null;

  // Try mobile number match (last 10-digit token)
  const parts = clean.split("/").map((p) => p.trim()).filter(Boolean);
  const lastPart = parts[parts.length - 1];
  if (lastPart && /^\d{8,12}$/.test(lastPart) && lookupIndex.byMobile.has(lastPart)) {
    return lookupIndex.byMobile.get(lastPart);
  }

  // Try normalized string match
  const norm = parts.join("|").toLowerCase();
  if (lookupIndex.byNorm.has(norm)) {
    return lookupIndex.byNorm.get(norm);
  }
  return null;
}

function buildEmployeeLookup(employeesMap) {
  const byMobile = new Map();
  const byNorm = new Map();
  for (const emp of Object.values(employeesMap || {})) {
    if (emp.mobileNo) byMobile.set(String(emp.mobileNo).trim(), emp.id);
    const key1 = [emp.designationShort, emp.buckleNo, emp.lastName, emp.mobileNo]
      .filter(Boolean)
      .map((s) => String(s).trim().toLowerCase())
      .join("|");
    byNorm.set(key1, emp.id);
  }
  return { byMobile, byNorm };
}

/**
 * Parse MainSheet 2D rows into a Roster object for the detected date.
 */
export function parseMainSheetRows(rows, employeesMap, config) {
  if (!rows || rows.length < 10) return null;

  // Row 0: Sr No., Date, 2025-08-17, Sunday
  let dateStr = parseExcelDate(rows[0]?.[2]) || new Date().toISOString().slice(0, 10);
  const roster = createEmptyRoster(dateStr, config);
  const lookup = buildEmployeeLookup(employeesMap);

  // Build name -> config point/beat/crane lookups
  const dpByName = new Map(
    (config.dutyPoints || []).map((dp) => [dp.name.toLowerCase().trim(), dp])
  );
  // Common Excel typos / aliases
  dpByName.set("hanuman manidr", dpByName.get("hanuman mandir"));

  const rbByName = new Map(
    (config.riderBeats || []).map((rb) => [rb.name.toLowerCase().trim(), rb])
  );
  const cuByType = new Map(
    (config.craneUnits || []).map((cu) => [cu.craneType.toLowerCase().trim(), cu])
  );

  let sectionMode = "main"; // "main" | "rider" | "crane" | "night" | "leave"
  let currentPoint = null;
  let currentPointSlot = 0;
  let nightSlotIdx = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const c0 = String(row[0] ?? "").trim();
    const c1 = String(row[1] ?? "").trim();
    const c2 = String(row[2] ?? "").trim();
    const c3 = String(row[3] ?? "").trim();

    const joined = `${c0} ${c1} ${c2}`.toLowerCase();
    if (joined.includes("rider duty")) {
      sectionMode = "rider";
      currentPoint = null;
      continue;
    }
    if (joined.includes("crane duty")) {
      sectionMode = "crane";
      currentPoint = null;
      continue;
    }
    if (joined.includes("night duty staff")) {
      sectionMode = "night";
      nightSlotIdx = 0;
      continue;
    }
    if (joined.includes("weekly off / leave")) {
      sectionMode = "leave";
      continue;
    }

    // Skip subheader rows
    if (
      c1.toLowerCase().includes("first shift") ||
      c1.toLowerCase().includes("monrning") ||
      c1.toLowerCase().includes("morning") ||
      c1.toLowerCase().includes("employee name") ||
      c1.toLowerCase() === "crane type"
    ) {
      continue;
    }

    if (sectionMode === "main") {
      if (c2) {
        const matched = dpByName.get(c2.toLowerCase()) ||
          (config.dutyPoints || []).find((dp) => dp.srNo === parseInt(c0, 10));
        if (matched) {
          currentPoint = matched;
          currentPointSlot = 0;
        } else {
          currentPoint = null;
        }
      }
      if (currentPoint && roster.sections.mainDuty[currentPoint.id]) {
        const s1Arr = roster.sections.mainDuty[currentPoint.id].shift1;
        const s2Arr = roster.sections.mainDuty[currentPoint.id].shift2;
        if (currentPointSlot < s1Arr.length) {
          const e1 = matchDisplayStringToEmpId(c1, lookup);
          const e2 = matchDisplayStringToEmpId(c3, lookup);
          if (e1) s1Arr[currentPointSlot] = e1;
          if (e2) s2Arr[currentPointSlot] = e2;
          currentPointSlot++;
        }
      }
    } else if (sectionMode === "rider") {
      if (c2) {
        const matchedBeat = rbByName.get(c2.toLowerCase()) ||
          (config.riderBeats || []).find((rb) => rb.srNo === parseInt(c0, 10));
        if (matchedBeat && roster.sections.riderDuty[matchedBeat.id]) {
          roster.sections.riderDuty[matchedBeat.id].shift1 = matchDisplayStringToEmpId(c1, lookup);
          roster.sections.riderDuty[matchedBeat.id].shift2 = matchDisplayStringToEmpId(c3, lookup);
        }
      }
    } else if (sectionMode === "crane") {
      if (c1) {
        const matchedCrane = cuByType.get(c1.toLowerCase()) ||
          (config.craneUnits || []).find((cu) => cu.srNo === parseInt(c0, 10));
        if (matchedCrane && roster.sections.craneDuty[matchedCrane.id]) {
          roster.sections.craneDuty[matchedCrane.id].empId = matchDisplayStringToEmpId(c2, lookup);
          if (c3) roster.sections.craneDuty[matchedCrane.id].roadName = c3;
        }
      }
    } else if (sectionMode === "night") {
      if (/^\d+$/.test(c0) && nightSlotIdx < roster.sections.nightDuty.length) {
        roster.sections.nightDuty[nightSlotIdx] = matchDisplayStringToEmpId(c1, lookup);
        nightSlotIdx++;
      }
    }
  }

  roster.leaveSnapshot = computeLeaveSnapshot(employeesMap, roster.date);
  return roster;
}

/**
 * Convert a SheetJS worksheet to a 2D array preserving formatted text (`w`) for strings/numbers
 * so leading zeros in Buckle No ("00181") are never lost!
 */
function sheetToFormattedRows(sheet) {
  if (!sheet || !sheet["!ref"]) return [];
  const range = window.XLSX.utils.decode_range(sheet["!ref"]);
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = window.XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (!cell) {
        row.push("");
      } else if (cell.t === "n" && cell.w && /^\d{4}-\d{2}-\d{2}$/.test(cell.w)) {
        row.push(cell.w);
      } else if (cell.t === "n" && cell.v > 20000 && cell.w && /\d{2,4}/.test(cell.w) && cell.z && /[ymd]/i.test(cell.z)) {
        // Excel date serial
        row.push(parseExcelDate(cell.v) || cell.w);
      } else {
        row.push(getCellText(sheet, r, c) || getCellRaw(sheet, r, c) || "");
      }
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Parse an uploaded .xlsx / .xls / .csv File object using SheetJS.
 */
export async function importExcelFile(file, config) {
  if (!window.XLSX) {
    throw new Error("SheetJS (XLSX) library is not loaded.");
  }
  const buffer = await file.arrayBuffer();
  const wb = window.XLSX.read(buffer, { type: "array", cellDates: false });

  const empSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes("emp")) || wb.SheetNames[0];
  const empRows = sheetToFormattedRows(wb.Sheets[empSheetName]);
  const employees = parseEmpDataRows(empRows);

  let importedRoster = null;
  const mainSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes("main"));
  if (mainSheetName && wb.Sheets[mainSheetName]) {
    const mainRows = sheetToFormattedRows(wb.Sheets[mainSheetName]);
    importedRoster = parseMainSheetRows(mainRows, employees, config);
  }

  return {
    employees,
    employeeCount: Object.keys(employees).length,
    importedRoster,
    sheetNames: wb.SheetNames
  };
}

/**
 * Export current Roster + Master Employees to a downloadable .xlsx backup file.
 */
export function exportBackupExcel(roster, employeesMap, config) {
  if (!window.XLSX) {
    throw new Error("SheetJS (XLSX) library is not loaded.");
  }
  const fmt = config.displayFormat || {};
  const empDisp = (id) => (id && employeesMap[id] ? formatEmployeeDisplay(employeesMap[id], fmt) : "");

  const mainRows = [
    ["Sr No.", "Date", roster.date, roster.weekday || getWeekday(roster.date)],
    ["", config.shiftTimings?.shift1?.label || "First Shift Duty", "Duty Place", config.shiftTimings?.shift2?.label || "Second Shift Duty"],
    ["", config.shiftTimings?.shift1?.time || "Morning 07:00 to Afternoon 15:00", "", config.shiftTimings?.shift2?.time || "Afternoon 15:00 to Night 11:00"],
    ["", "Employee Name / Buckle No / Mobile No", "", "Employee Name / Buckle No / Mobile No"]
  ];

  for (const dp of getEffectiveDutyPoints(roster, config)) {
    const s1 = roster.sections.mainDuty[dp.id]?.shift1 || [];
    const s2 = roster.sections.mainDuty[dp.id]?.shift2 || [];
    const count = Math.max(1, dp.slotsPerShift || 1);
    for (let i = 0; i < count; i++) {
      mainRows.push([
        i === 0 ? dp.srNo : "",
        empDisp(s1[i]),
        i === 0 ? dp.name : "",
        empDisp(s2[i])
      ]);
    }
  }

  mainRows.push(["", "", "", ""]);
  mainRows.push(["Sr No.", "Rider Duty (One Rider, One Vehicle)", "", ""]);
  mainRows.push(["", "First Shift Duty", "Duty Place (Road Name)", "Second Shift Duty"]);
  for (const rb of config.riderBeats || []) {
    if (rb.active === false) continue;
    const r = roster.sections.riderDuty[rb.id] || {};
    mainRows.push([rb.srNo, empDisp(r.shift1), rb.name, empDisp(r.shift2)]);
  }

  mainRows.push(["", "", "", ""]);
  mainRows.push(["Sr No.", "Crane Duty", "", ""]);
  mainRows.push(["", "Crane Type", "Employee Name / Buckle No / Mobile No", "Road Name"]);
  for (const cu of config.craneUnits || []) {
    if (cu.active === false) continue;
    const c = roster.sections.craneDuty[cu.id] || {};
    mainRows.push([cu.srNo, cu.craneType, empDisp(c.empId), c.roadName || cu.defaultRoad]);
  }

  mainRows.push(["", "", "", ""]);
  mainRows.push(["Sr No.", "Night Duty Staff", "", ""]);
  (roster.sections.nightDuty || []).forEach((id, i) => {
    mainRows.push([i + 1, empDisp(id), "", ""]);
  });

  const snap = computeLeaveSnapshot(employeesMap, roster.date);
  const leaveCategories = [
    ["Weekly Off", snap.weeklyOff],
    ["Casual Leave", snap.casualLeave],
    ["Earned Leave", snap.earnedLeave],
    ["Absent", snap.absent],
    ["Sick Report", snap.sickReport],
    ["Maternity Leave", snap.maternityLeave],
    ["Suspend", snap.suspend]
  ];
  mainRows.push(["", "", "", ""]);
  mainRows.push(["Sr No.", "Weekly Off / Leave", "Employee Name / Buckle No / Mobile No", ""]);
  leaveCategories.forEach(([label, ids], idx) => {
    const text = ids.length ? ids.map(empDisp).join(", ") : "None";
    mainRows.push([idx + 1, label, text, ""]);
  });

  // Emp_Data sheet
  const empRows = [[
    "Sr No", "Full Name", "Designation", "Designation_Short", "Gender",
    "First Name", "Middle Name", "Last Name", "Buckle No", "Mobile No",
    "DS_BK_LN_MB", "Leave From Date", "Leave To Date", "Leave Type", "Weekly Off"
  ]];

  const sortedEmps = Object.values(employeesMap || {}).sort((a, b) => (a.srNo || 9999) - (b.srNo || 9999));
  for (const emp of sortedEmps) {
    const activeLeave = (emp.leaves || []).find((lv) => !lv.toDate || lv.toDate >= roster.date) || emp.leaves?.[0];
    empRows.push([
      emp.srNo,
      emp.fullName,
      emp.designation,
      emp.designationShort,
      emp.gender,
      emp.firstName,
      emp.middleName,
      emp.lastName,
      emp.buckleNo || "",
      emp.mobileNo || "",
      formatEmployeeDisplay(emp, fmt),
      activeLeave?.fromDate || "",
      activeLeave?.toDate || "",
      activeLeave?.type || "",
      emp.weeklyOff || ""
    ]);
  }

  const wb = window.XLSX.utils.book_new();
  const wsMain = window.XLSX.utils.aoa_to_sheet(mainRows);
  const wsEmp = window.XLSX.utils.aoa_to_sheet(empRows);

  // Force Buckle No & Mobile No columns as text in Emp_Data
  for (let r = 1; r < empRows.length; r++) {
    const bkCell = wsEmp[window.XLSX.utils.encode_cell({ r, c: 8 })];
    if (bkCell) bkCell.t = "s";
    const mbCell = wsEmp[window.XLSX.utils.encode_cell({ r, c: 9 })];
    if (mbCell) mbCell.t = "s";
  }

  window.XLSX.utils.book_append_sheet(wb, wsMain, "MainSheet");
  window.XLSX.utils.book_append_sheet(wb, wsEmp, "Emp_Data");
  window.XLSX.writeFile(wb, `Duty_Sheet_${roster.date}.xlsx`);
}
