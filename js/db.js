/**
 * Single-Collection Firestore & Offline LocalStorage Persistence Layer
 * ---------------------------------------------------------------------------
 * All Firestore documents live in `COLLECTION_NAME`:
 *   - config_master      (docType: "config")
 *   - master_employees   (docType: "employees")
 *   - roster_index       (docType: "index")
 *   - roster_YYYY-MM-DD  (docType: "roster")
 *
 * Cold boot performs at most 4 reads (config_master, master_employees,
 * roster_index, and the active date's roster_YYYY-MM-DD).
 * Falls back seamlessly to LocalStorage when Firebase credentials are not yet
 * configured, enabling instant offline/demo usage and zero-config testing.
 */

import { COLLECTION_NAME, firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";
import { DEFAULT_CONFIG } from "./default-config.js";
import { computeLeaveSnapshot, computeStrengthSummary, normalizeRosterShape } from "./roster-engine.js";

const LS_PREFIX = `tdr_${COLLECTION_NAME}_`;
const DRAFT_PREFIX = `tdr_draft_${COLLECTION_NAME}_`;

let fbApp = null;
let fbDb = null;
let fbAuth = null;
let fsMod = null;
let authMod = null;

export const dbStats = {
  mode: "local", // "firebase" | "local"
  reads: 0,
  writes: 0,
  lastSyncAt: null
};

// In-memory session cache to avoid redundant Firestore reads
const memCache = {
  config: null,
  employees: null,
  index: null,
  rosters: new Map()
};

function lsGet(key) {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function lsSet(key, val) {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(val));
  } catch (err) {
    console.warn("LocalStorage write failed:", err);
  }
}

/**
 * Initialize Firebase SDK v10+ dynamically if credentials are configured.
 */
export async function initDatabase() {
  if (!isFirebaseConfigured()) {
    dbStats.mode = "local";
    return { mode: "local" };
  }

  try {
    const [appMod, firestoreMod, authenticationMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")
    ]);

    fsMod = firestoreMod;
    authMod = authenticationMod;

    fbApp = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
    fbDb = fsMod.getFirestore(fbApp);
    fbAuth = authMod.getAuth(fbApp);
    dbStats.mode = "firebase";
    return { mode: "firebase", auth: fbAuth };
  } catch (err) {
    console.error("Firebase initialization failed, falling back to local mode:", err);
    dbStats.mode = "local";
    return { mode: "local", error: err.message };
  }
}

export function getAuthInstance() {
  return fbAuth;
}

export async function signInWithEmail(email, password) {
  if (!fbAuth || !authMod) throw new Error("Firebase Auth is not initialized.");
  return authMod.signInWithEmailAndPassword(fbAuth, email, password);
}

export async function signOutUser() {
  if (!fbAuth || !authMod) return;
  return authMod.signOut(fbAuth);
}

export function subscribeAuth(callback) {
  if (!fbAuth || !authMod) {
    callback(null);
    return () => {};
  }
  return authMod.onAuthStateChanged(fbAuth, callback);
}

async function readDoc(docId) {
  if (dbStats.mode === "firebase" && fbDb && fsMod) {
    const ref = fsMod.doc(fbDb, COLLECTION_NAME, docId);
    const snap = await fsMod.getDoc(ref);
    dbStats.reads += 1;
    return snap.exists() ? snap.data() : null;
  }
  dbStats.reads += 1;
  return lsGet(docId);
}

async function writeDoc(docId, data) {
  if (dbStats.mode === "firebase" && fbDb && fsMod) {
    const ref = fsMod.doc(fbDb, COLLECTION_NAME, docId);
    await fsMod.setDoc(ref, data);
    dbStats.writes += 1;
    dbStats.lastSyncAt = new Date().toISOString();
  }
  lsSet(docId, data);
  if (dbStats.mode === "local") {
    dbStats.writes += 1;
    dbStats.lastSyncAt = new Date().toISOString();
  }
}

/**
 * Cold boot load: fetches config_master, master_employees, roster_index,
 * and optionally the active date's roster in parallel (<= 4 Firestore reads).
 */
export async function bootLoad(activeDate) {
  const docIds = ["config_master", "master_employees", "roster_index"];
  if (activeDate) docIds.push(`roster_${activeDate}`);

  const results = await Promise.all(docIds.map((id) => readDoc(id)));

  let config = results[0];
  if (!config) {
    config = structuredClone(DEFAULT_CONFIG);
    await writeDoc("config_master", config);
  } else {
    let changed = false;
    if (config.unitName === "Traffic Police Division — Duty Roster") {
      config = { ...config, unitName: DEFAULT_CONFIG.unitName };
      changed = true;
    }
    // Remove legacy static "[Custom Slot 23]" / "[Custom Slot 24]" placeholders if unedited
    const filteredPoints = (config.dutyPoints || []).filter(
      (dp) => !/^\[Custom Slot \d+\]$/.test(dp.name || "")
    );
    if (filteredPoints.length !== (config.dutyPoints || []).length) {
      filteredPoints.forEach((dp, i) => { dp.srNo = i + 1; });
      config = { ...config, dutyPoints: filteredPoints };
      changed = true;
    }
    if (changed) await writeDoc("config_master", config);
  }
  memCache.config = config;

  let employeesDoc = results[1];
  if (!employeesDoc) {
    employeesDoc = { docType: "employees", employees: {}, updatedAt: new Date().toISOString() };
  }
  memCache.employees = employeesDoc.employees || {};

  let indexDoc = results[2];
  if (!indexDoc) {
    indexDoc = { docType: "index", dates: {} };
  }
  memCache.index = indexDoc;

  let activeRoster = null;
  if (activeDate && results[3]) {
    activeRoster = normalizeRosterShape(results[3], config);
    memCache.rosters.set(activeDate, activeRoster);
  }

  return {
    config: memCache.config,
    employees: memCache.employees,
    index: memCache.index,
    activeRoster
  };
}

/**
 * Load a specific roster date. Uses session memory cache first (0 reads).
 */
export async function loadRoster(dateStr, config) {
  if (memCache.rosters.has(dateStr)) {
    return normalizeRosterShape(memCache.rosters.get(dateStr), config);
  }
  const raw = await readDoc(`roster_${dateStr}`);
  if (!raw) return null;
  const normalized = normalizeRosterShape(raw, config);
  memCache.rosters.set(dateStr, normalized);
  return normalized;
}

/**
 * Save a roster document + update roster_index in a single batch (or localStorage).
 * Computes and freezes `leaveSnapshot` on save so historical PDFs remain immutable.
 */
export async function saveRoster(roster, employeesMap, config) {
  const now = new Date().toISOString();
  const snapshot = computeLeaveSnapshot(employeesMap, roster.date);
  const summary = computeStrengthSummary(roster, employeesMap, config);

  const rosterToSave = {
    ...roster,
    docType: "roster",
    leaveSnapshot: snapshot,
    updatedAt: now
  };

  const nextIndex = {
    docType: "index",
    dates: {
      ...(memCache.index?.dates || {}),
      [roster.date]: {
        status: rosterToSave.status || "draft",
        assignedCount: summary.totalAssigned,
        leaveCount: summary.leaveCount + summary.weeklyOffCount,
        updatedAt: now,
        rotated: Boolean(rosterToSave.wasWeeklyRotationApplied)
      }
    }
  };

  if (dbStats.mode === "firebase" && fbDb && fsMod) {
    const batch = fsMod.writeBatch(fbDb);
    batch.set(fsMod.doc(fbDb, COLLECTION_NAME, `roster_${roster.date}`), rosterToSave);
    batch.set(fsMod.doc(fbDb, COLLECTION_NAME, "roster_index"), nextIndex);
    await batch.commit();
    dbStats.writes += 2;
    dbStats.lastSyncAt = now;
  } else {
    dbStats.writes += 2;
    dbStats.lastSyncAt = now;
  }

  lsSet(`roster_${roster.date}`, rosterToSave);
  lsSet("roster_index", nextIndex);
  memCache.rosters.set(roster.date, rosterToSave);
  memCache.index = nextIndex;
  clearLocalDraft(roster.date);

  return { roster: rosterToSave, index: nextIndex };
}

/**
 * Save entire master_employees map (1 document write).
 */
export async function saveEmployees(employeesMap) {
  const payload = {
    docType: "employees",
    employees: employeesMap,
    updatedAt: new Date().toISOString()
  };
  await writeDoc("master_employees", payload);
  memCache.employees = employeesMap;
  return payload;
}

/**
 * Save master configuration (1 document write).
 */
export async function saveConfig(config) {
  const payload = {
    ...config,
    docType: "config",
    updatedAt: new Date().toISOString()
  };
  await writeDoc("config_master", payload);
  memCache.config = payload;
  return payload;
}

/**
 * LocalStorage auto-draft persistence (every 10s / on edit) for crash resilience.
 */
export function saveLocalDraft(dateStr, roster) {
  if (!dateStr || !roster) return;
  try {
    localStorage.setItem(
      DRAFT_PREFIX + dateStr,
      JSON.stringify({ savedAt: new Date().toISOString(), roster })
    );
  } catch {
    // ignore quota errors
  }
}

export function loadLocalDraft(dateStr) {
  if (!dateStr) return null;
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + dateStr);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearLocalDraft(dateStr) {
  if (!dateStr) return;
  try {
    localStorage.removeItem(DRAFT_PREFIX + dateStr);
  } catch {
    // ignore
  }
}

export function clearSessionCache() {
  memCache.rosters.clear();
}
