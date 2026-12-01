/**
 * Official A4 Portrait PDF Exporter (jsPDF + jsPDF-AutoTable)
 * ---------------------------------------------------------------------------
 * Pixel-faithful reproduction of the official MainSheet layout:
 * - Crisp black grid borders, bold headers, zero text clipping
 * - Merged Sr No. and Duty Place cells spanning exact slot rows per point
 * - Automatic pagination with repeated headers & rowPageBreak: "avoid"
 * - All 5 official tables + Strength Summary & Signature Block footer
 */

import {
  formatEmployeeDisplay,
  formatDisplayDate,
  computeLeaveSnapshot,
  computeStrengthSummary,
  getEffectiveDutyPoints
} from "./roster-engine.js";

/**
 * Export the official Traffic Police Duty Roster PDF.
 */
export function exportOfficialPdf(roster, employeesMap, config, { hideEmptyCustomPoints = false } = {}) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    throw new Error("jsPDF library is not loaded.");
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4"
  });

  if (typeof doc.autoTable !== "function") {
    throw new Error("jsPDF-AutoTable plugin is not loaded.");
  }

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const margin = 8; // 8mm margins -> 194mm usable width
  const usableWidth = pageWidth - margin * 2;
  const fmt = config.displayFormat || {};
  const fmtEmp = (id) => (id && employeesMap[id] ? formatEmployeeDisplay(employeesMap[id], fmt) : "");

  // Use frozen leaveSnapshot if finalized, else live snapshot
  const snapshot =
    roster.status === "finalized" && roster.leaveSnapshot
      ? roster.leaveSnapshot
      : computeLeaveSnapshot(employeesMap, roster.date);

  const summary = computeStrengthSummary(roster, employeesMap, config);

  // -------------------------------------------------------------------------
  // 1. TOP HEADER BANNER
  // -------------------------------------------------------------------------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(config.unitName || "Traffic Police Division — Duty Roster", pageWidth / 2, 10, { align: "center" });

  doc.autoTable({
    startY: 12.5,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      fontStyle: "bold",
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 1.5,
      halign: "center",
      valign: "middle"
    },
    body: [[
      { content: "Sr No.", styles: { fillColor: [232, 238, 247], cellWidth: 11 } },
      { content: "Date", styles: { fillColor: [232, 238, 247], cellWidth: 66 } },
      { content: formatDisplayDate(roster.date), styles: { fillColor: [255, 255, 255], cellWidth: 51 } },
      { content: roster.weekday || "", styles: { fillColor: [248, 250, 252], cellWidth: 66 } }
    ]]
  });

  // -------------------------------------------------------------------------
  // 2. TABLE 1 — MAIN DUTY ROSTER (with merged Sr No. and Duty Place cells)
  // -------------------------------------------------------------------------
  const s1Label = config.shiftTimings?.shift1?.label || "First Shift Duty";
  const s1Time = config.shiftTimings?.shift1?.time || "Morning 07:00 to Afternoon 15:00";
  const s2Label = config.shiftTimings?.shift2?.label || "Second Shift Duty";
  const s2Time = config.shiftTimings?.shift2?.time || "Afternoon 15:00 to Night 11:00";

  const mainHead = [
    [
      { content: "Sr No.", rowSpan: 3, styles: { valign: "middle", halign: "center" } },
      { content: s1Label, styles: { halign: "center" } },
      { content: "Duty Place", rowSpan: 3, styles: { valign: "middle", halign: "center" } },
      { content: s2Label, styles: { halign: "center" } }
    ],
    [
      { content: s1Time, styles: { halign: "center", fontSize: 7.2, fontStyle: "normal" } },
      { content: s2Time, styles: { halign: "center", fontSize: 7.2, fontStyle: "normal" } }
    ],
    [
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center", fontSize: 7 } },
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center", fontSize: 7 } }
    ]
  ];

  const mainBody = [];
  for (const dp of getEffectiveDutyPoints(roster, config)) {
    const s1 = roster.sections.mainDuty[dp.id]?.shift1 || [];
    const s2 = roster.sections.mainDuty[dp.id]?.shift2 || [];
    const hasAny = s1.some(Boolean) || s2.some(Boolean);
    if (hideEmptyCustomPoints && dp.isCustomDayPoint && !hasAny) {
      continue;
    }

    const slots = Math.max(1, Number(dp.slotsPerShift) || 1);
    for (let i = 0; i < slots; i++) {
      const row = [];
      if (i === 0) {
        row.push({
          content: String(dp.srNo),
          rowSpan: slots,
          styles: { halign: "center", valign: "middle", fontStyle: "bold" }
        });
      }
      row.push({
        content: fmtEmp(s1[i]),
        styles: { halign: "left", valign: "middle" }
      });
      if (i === 0) {
        row.push({
          content: dp.name,
          rowSpan: slots,
          styles: { halign: "center", valign: "middle", fontStyle: "bold" }
        });
      }
      row.push({
        content: fmtEmp(s2[i]),
        styles: { halign: "left", valign: "middle" }
      });
      mainBody.push(row);
    }
  }

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 1.5,
    margin: { left: margin, right: margin },
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.3,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.1, right: 1.4, bottom: 1.1, left: 1.4 },
      overflow: "linebreak"
    },
    headStyles: {
      fillColor: [232, 238, 247],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      fontSize: 7.6,
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: 66 },
      2: { cellWidth: 51 },
      3: { cellWidth: 66 }
    },
    head: mainHead,
    body: mainBody
  });

  // -------------------------------------------------------------------------
  // 3. TABLE 2 — RIDER DUTY (One Rider, One Vehicle)
  // -------------------------------------------------------------------------
  const riderHead = [
    [
      { content: "Sr No.", rowSpan: 3, styles: { valign: "middle", halign: "center" } },
      { content: "Rider Duty (One Rider, One Vehicle)", colSpan: 3, styles: { halign: "center", fillColor: [219, 230, 245] } }
    ],
    [
      { content: `${s1Label} (${s1Time})`, styles: { halign: "center", fontSize: 7 } },
      { content: "Duty Place (Road Name)", styles: { halign: "center", fontSize: 7.4 } },
      { content: `${s2Label} (${s2Time})`, styles: { halign: "center", fontSize: 7 } }
    ],
    [
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center", fontSize: 6.9 } },
      { content: "", styles: { halign: "center" } },
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center", fontSize: 6.9 } }
    ]
  ];

  const riderBody = (config.riderBeats || [])
    .filter((rb) => rb.active !== false)
    .map((rb) => {
      const r = roster.sections.riderDuty[rb.id] || {};
      return [
        { content: String(rb.srNo), styles: { halign: "center", fontStyle: "bold" } },
        { content: fmtEmp(r.shift1), styles: { halign: "left" } },
        { content: rb.name, styles: { halign: "center", fontStyle: "bold" } },
        { content: fmtEmp(r.shift2), styles: { halign: "left" } }
      ];
    });

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3,
    margin: { left: margin, right: margin },
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.3,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.2, right: 1.4, bottom: 1.2, left: 1.4 }
    },
    headStyles: {
      fillColor: [232, 238, 247],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: 66 },
      2: { cellWidth: 51 },
      3: { cellWidth: 66 }
    },
    head: riderHead,
    body: riderBody
  });

  // -------------------------------------------------------------------------
  // 4. TABLE 3 — CRANE DUTY
  // -------------------------------------------------------------------------
  const craneHead = [
    [
      { content: "Sr No.", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
      { content: "Crane Duty", colSpan: 3, styles: { halign: "center", fillColor: [219, 230, 245] } }
    ],
    [
      { content: "Crane Type", styles: { halign: "center" } },
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center" } },
      { content: "Road Name", styles: { halign: "center" } }
    ]
  ];

  const craneBody = (config.craneUnits || [])
    .filter((cu) => cu.active !== false)
    .map((cu) => {
      const c = roster.sections.craneDuty[cu.id] || {};
      return [
        { content: String(cu.srNo), styles: { halign: "center", fontStyle: "bold" } },
        { content: cu.craneType, styles: { halign: "left", fontStyle: "bold" } },
        { content: fmtEmp(c.empId), styles: { halign: "left" } },
        { content: c.roadName || cu.defaultRoad || "", styles: { halign: "center" } }
      ];
    });

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3,
    margin: { left: margin, right: margin },
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.4,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.2, right: 1.4, bottom: 1.2, left: 1.4 }
    },
    headStyles: {
      fillColor: [232, 238, 247],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: 52 },
      2: { cellWidth: 76 },
      3: { cellWidth: 55 }
    },
    head: craneHead,
    body: craneBody
  });

  // -------------------------------------------------------------------------
  // 5. TABLE 4 — NIGHT DUTY STAFF
  // -------------------------------------------------------------------------
  const nightHead = [
    [
      { content: "Sr No.", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
      { content: "Night Duty Staff", styles: { halign: "center", fillColor: [219, 230, 245] } }
    ],
    [
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center" } }
    ]
  ];

  const nightBody = (roster.sections.nightDuty || []).map((empId, idx) => [
    { content: String(idx + 1), styles: { halign: "center", fontStyle: "bold" } },
    { content: fmtEmp(empId), styles: { halign: "left" } }
  ]);

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3,
    margin: { left: margin, right: margin },
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.4,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.2, right: 1.4, bottom: 1.2, left: 1.4 }
    },
    headStyles: {
      fillColor: [232, 238, 247],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: usableWidth - 11 }
    },
    head: nightHead,
    body: nightBody
  });

  // -------------------------------------------------------------------------
  // 6. TABLE 5 — WEEKLY OFF / LEAVE (Categories 1-7 in exact order)
  // -------------------------------------------------------------------------
  const leaveCategories = [
    ["1", "Weekly Off", snapshot.weeklyOff || []],
    ["2", "Casual Leave", snapshot.casualLeave || []],
    ["3", "Earned Leave", snapshot.earnedLeave || []],
    ["4", "Absent", snapshot.absent || []],
    ["5", "Sick Report", snapshot.sickReport || []],
    ["6", "Maternity Leave", snapshot.maternityLeave || []],
    ["7", "Suspend", snapshot.suspend || []]
  ];

  const leaveHead = [
    [
      { content: "Sr No.", styles: { halign: "center" } },
      { content: "Weekly Off / Leave", styles: { halign: "center" } },
      { content: "Employee Name / Buckle No / Mobile No", styles: { halign: "center" } }
    ]
  ];

  const leaveBody = leaveCategories.map(([sr, label, ids]) => {
    const listText = ids.length ? ids.map(fmtEmp).filter(Boolean).join(", ") : "None";
    return [
      { content: sr, styles: { halign: "center", valign: "middle", fontStyle: "bold" } },
      { content: label, styles: { halign: "left", valign: "middle", fontStyle: "bold" } },
      { content: listText, styles: { halign: "left", valign: "middle" } }
    ];
  });

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 3,
    margin: { left: margin, right: margin },
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.3,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.4, right: 1.6, bottom: 1.4, left: 1.6 },
      overflow: "linebreak"
    },
    headStyles: {
      fillColor: [219, 230, 245],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: 36 },
      2: { cellWidth: usableWidth - 47 }
    },
    head: leaveHead,
    body: leaveBody
  });

  // -------------------------------------------------------------------------
  // 7. FOOTER: STRENGTH SUMMARY & SIGNATURE BLOCK
  // -------------------------------------------------------------------------
  let finalY = doc.lastAutoTable.finalY + 6;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (finalY + 24 > pageHeight) {
    doc.addPage();
    finalY = 16;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Total Strength Summary — Active Staff: ${summary.totalActive}  |  On Duty: ${summary.totalAssigned}  |  Weekly Off: ${summary.weeklyOffCount}  |  On Leave: ${summary.leaveCount}`,
    margin,
    finalY
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleString()}   |   Status: ${(roster.status || "draft").toUpperCase()}`, margin, finalY + 4.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text("Prepared By (Office Writer)", margin + 8, finalY + 18);
  doc.text("Police Inspector (Traffic)", pageWidth - margin - 48, finalY + 18);

  const fileName = `Traffic_Duty_Roster_${roster.date}.pdf`;
  doc.save(fileName);
  return fileName;
}
