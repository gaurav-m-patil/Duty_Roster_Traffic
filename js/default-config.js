/**
 * Default Master Configuration & Reference Constants
 * Pre-seeded with the 22 official Traffic Police duty points + 2 custom slots,
 * 4 Rider Beats, 2 Crane Units, 5 Night Duty slots, and 7 Leave categories.
 */

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

export const OFFICER_SHORT_RANKS = new Set(["P. I.", "A. P. I.", "P. S. I."]);

export const DESIGNATION_GROUPS = {
  officers: ["P. I.", "A. P. I.", "P. S. I.", "A. S. I."],
  hc: ["H. C.", "W. H. C."],
  pc: ["P. C.", "W. P. C."],
  drivers: ["P. C. D"]
};

export const DEFAULT_CONFIG = {
  docType: "config",
  unitName: "Mumbai Traffic Police - Dadar Division",
  shiftTimings: {
    shift1: {
      label: "First Shift Duty",
      time: "Morning 07:00 to Afternoon 15:00"
    },
    shift2: {
      label: "Second Shift Duty",
      time: "Afternoon 15:00 to Night 11:00"
    }
  },
  displayFormat: {
    includeEmptyBuckleSlashes: false
  },
  dutyPoints: [
    { id: "dp_1", srNo: 1, name: "Gadkari Junction", slotsPerShift: 3, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_2", srNo: 2, name: "Kotwal Garden", slotsPerShift: 3, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_3", srNo: 3, name: "Bal Mohan School", slotsPerShift: 1, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_4", srNo: 4, name: "Tilak Bridge", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_5", srNo: 5, name: "Girgaon Panche Depot", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_6", srNo: 6, name: "Panheri Signal", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_7", srNo: 7, name: "Hanuman Mandir", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_8", srNo: 8, name: "Kabutarkhana", slotsPerShift: 1, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_9", srNo: 9, name: "Gopinath Chauhan Chowk", slotsPerShift: 1, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_10", srNo: 10, name: "Tata Showroom / Desai Marg / Ahuja Tower", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_11", srNo: 11, name: "Shri Siddhivinayak Mandir", slotsPerShift: 3, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_12", srNo: 12, name: "Keshavsuth Bridge", slotsPerShift: 2, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_13", srNo: 13, name: "Elphinstone Junction", slotsPerShift: 3, rotatesWeekly: true, active: true, category: "junction" },
    { id: "dp_14", srNo: 14, name: "Wireless Operator", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_15", srNo: 15, name: "COR / Bewaras", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_16", srNo: 16, name: "Motor Vehicle Driver", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_17", srNo: 17, name: "Office Writer", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_18", srNo: 18, name: "Prabhari Head Constable", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_19", srNo: 19, name: "Khatla Court", slotsPerShift: 1, rotatesWeekly: false, active: true, category: "admin" },
    { id: "dp_20", srNo: 20, name: "Special Karwai", slotsPerShift: 3, rotatesWeekly: false, active: true, category: "special" },
    { id: "dp_21", srNo: 21, name: "Bandobasth", slotsPerShift: 3, rotatesWeekly: false, active: true, category: "special" },
    { id: "dp_22", srNo: 22, name: "Byculla Training", slotsPerShift: 2, rotatesWeekly: false, active: true, category: "special" }
  ],
  riderBeats: [
    { id: "rb_1", srNo: 1, name: "Sawarkar Road / Appasaheb Marathe", slotsPerShift: 1, rotatesWeekly: true, active: true },
    { id: "rb_2", srNo: 2, name: "Gokhale Marg / S. K. Bhole Marg", slotsPerShift: 1, rotatesWeekly: true, active: true },
    { id: "rb_3", srNo: 3, name: "Bhawani Shankar Marg / N. C. Kelkar Marg", slotsPerShift: 1, rotatesWeekly: true, active: true },
    { id: "rb_4", srNo: 4, name: "Senapati Bapat Marg", slotsPerShift: 1, rotatesWeekly: true, active: true }
  ],
  craneUnits: [
    { id: "cu_1", srNo: 1, craneType: "Two Wheeler Crane (VIPL)", defaultRoad: "N. C. Kelkar Marg", rotatesWeekly: false, active: true },
    { id: "cu_2", srNo: 2, craneType: "Four Wheeler Crane (VIPL)", defaultRoad: "Bhawani Shankar Marg", rotatesWeekly: false, active: true }
  ],
  nightDutySlots: 5,
  leaveTypes: [
    "Weekly Off",
    "Casual Leave",
    "Earned Leave",
    "Absent",
    "Sick Report",
    "Maternity Leave",
    "Suspend"
  ]
};

export const LEAVE_KEY_MAP = {
  "Weekly Off": "weeklyOff",
  "Casual Leave": "casualLeave",
  "Earned Leave": "earnedLeave",
  "Absent": "absent",
  "Sick Report": "sickReport",
  "Maternity Leave": "maternityLeave",
  "Suspend": "suspend"
};
