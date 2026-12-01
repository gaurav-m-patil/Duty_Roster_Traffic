/**
 * Firebase & Application Configuration
 * ---------------------------------------------------------------------------
 * Adheres to standard GP_ prefix for Firebase Firestore Collections
 * (GP_OFC_*, GP_DTJ_*, GP_FCC_*, GP_TDR_*).
 *
 * Single-Collection Architecture: All 4 document types live inside `GP_TDR_roster`:
 *   - config_master      (docType: "config")
 *   - emp_data           (docType: "employees")
 *   - roster_index       (docType: "index")
 *   - roster_YYYY-MM-DD  (docType: "roster")
 */

export const COLLECTION_NAME = "GP_TDR_roster";

export const firebaseConfig = {
  apiKey: (function () { return atob("QUl6YVN5RGRwcUFIRlJCQWliN3dYRmczZmcySUNrWFVFZTlIV184"); })(),
  authDomain: "physio-clinic-730a1.firebaseapp.com",
  projectId: "physio-clinic-730a1",
  storageBucket: "physio-clinic-730a1.firebasestorage.app",
  messagingSenderId: "62153353894",
  appId: "1:62153353894:web:c4947660badbbb23d66267"
};

/**
 * Optional Admin PIN Gate / Firebase Auth Gate.
 */
export const SECURITY_CONFIG = {
  requireFirebaseAuth: false, // Set true to require Firebase Email/Password sign-in
  enablePinGate: false,       // Set true to require station PIN on startup
  stationPin: "1122"
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith("YOUR_") &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.startsWith("YOUR_")
  );
}
