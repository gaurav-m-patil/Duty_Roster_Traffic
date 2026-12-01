/**
 * Firebase & Application Configuration
 * ---------------------------------------------------------------------------
 * 1. Replace `firebaseConfig` values with your Firebase project's web app config
 *    from Firebase Console -> Project Settings -> General -> Your apps.
 * 2. Update `COLLECTION_NAME` if you want to match an existing root collection
 *    in your Firestore database. All 4 document types live inside this single
 *    root collection:
 *      - config_master    (docType: "config")
 *      - master_employees (docType: "employees")
 *      - roster_index     (docType: "index")
 *      - roster_YYYY-MM-DD (docType: "roster")
 */

export const COLLECTION_NAME = "traffic_duty_roster";

export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

/**
 * Optional Admin PIN Gate for quick station-level protection when Firebase Auth
 * is not enabled or in Demo/Local mode. Set `enablePinGate: false` to disable.
 * Default PIN: "1122" (change before deploying to production).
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
