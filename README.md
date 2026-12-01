# Traffic Police Duty Roster Management System

A production-grade, zero-bloat static web application for managing daily and weekly Traffic Police shift rosters across traffic junctions, rider beats, crane units, night duty, and leave/weekly-off tracking.

Designed to be hosted directly on **GitHub Pages** and backed by **Firebase Firestore** using a **single-collection architecture** optimized for the Firebase Spark free tier (<= 4 reads on cold boot).

---

## Key Features

- **15-Minute (3–5 Min Routine) Roster Workflow**:
  - **Copy Previous Day** or **New Week (Auto-Swap Shifts)**: Automatically swaps `Shift 1 ↔ Shift 2` for rotatable junction points and all 4 Rider Beats while keeping fixed admin points, Crane Duty, and Night Duty unchanged.
  - **Conflict Resolution & Reconciliation**: Flags assigned personnel on Weekly Off or Leave with 1-click **Clear All Unavailable** and lists newly returned staff.
  - **Fast Assignment Mechanics**: Drag-and-drop from the sticky staff pool, click-to-focus + click-to-assign, and slot-to-slot drag swap.
  - **Hard Duplicate Prevention & Soft Leave Guardrail**: Prevents accidental double-booking across Main, Rider, Crane, and Night sections with a 1-click **Move to Here** prompt; Leave/Weekly Off assignments require explicit override confirmation.
  - **Live Strength Counter**: Real-time counts for Active Staff, Assigned (S1 / S2 / Rider / Crane / Night), Weekly Off, On Leave, Unassigned Available, and Conflicts.
- **Official A4 Portrait PDF Export (`jsPDF` + `jsPDF-AutoTable`)**:
  - Replicates the official `MainSheet` layout with merged `Sr No.` and `Duty Place` cells, repeated page headers, `rowPageBreak: "avoid"`, all 5 tables, Strength Summary, and Signature Block.
  - Finalized rosters freeze `leaveSnapshot` so historical PDFs remain 100% immutable.
- **One-Click Excel (`.xlsx`) Import & Backup Export (`SheetJS`)**:
  - Imports `Emp_Data` (preserving leading-zero Buckle Nos like `"00181"`, `"01174"`, `"030200"`, detecting Officers, skipping blank rows) and `MainSheet`.
  - Built-in **Load Sample Data** button seeds 94 personnel + the `2025-08-17` roster for instant offline/demo evaluation.
- **Resilience & Productivity**:
  - Undo / Redo (`Ctrl+Z` / `Ctrl+Y`), 10-second LocalStorage auto-draft recovery, `beforeunload` unsaved changes guard, and 1-click **WhatsApp / SMS Summary** copy.

---

## Project Structure

```text
├── index.html                  # Main application shell
├── css/
│   └── styles.css              # Enterprise Gov-tech UI styles
├── js/
│   ├── firebase-config.js      # Centralized COLLECTION_NAME, Firebase credentials & PIN gate
│   ├── default-config.js       # Pre-seeded 24 duty points, 4 rider beats, 2 cranes, 7 leave types
│   ├── roster-engine.js        # Pure business logic (formatting, rotation, leaves, conflicts)
│   ├── db.js                   # Single-collection Firestore v10+ SDK + LocalStorage fallback/cache
│   ├── excel-importer.js       # SheetJS .xlsx importer & backup exporter
│   ├── pdf-exporter.js         # Official A4 Portrait PDF generator
│   ├── sample-seed.js          # Built-in 94-staff + 2025-08-17 sample dataset
│   ├── qa-tests.js             # Automated QA self-test suite (11 tests across 5 categories)
│   ├── app.js                  # Main coordinator (Undo/Redo, auto-draft, modals, navigation)
│   └── ui/
│       ├── modal.js            # Modal & toast utilities
│       ├── roster-view.js      # Split-pane roster builder & sticky staff pool
│       ├── directory-view.js   # Employee Directory & Leave Manager
│       └── config-view.js      # Master Configuration editor
├── tests/
│   └── qa-suite.html           # Browser-based QA test runner
├── firestore.rules             # Ready-to-paste Firestore Security Rules
└── README.md
```

---

## Single-Collection Firestore Architecture

All documents live in one root collection defined by `COLLECTION_NAME` in `js/firebase-config.js`:

| Document ID | `docType` | Purpose |
|---|---|---|
| `config_master` | `"config"` | Unit header, shift timings, duty points, rider beats, crane units, night slots |
| `emp_data` | `"employees"` | Map of all personnel (`employees: { [empId]: EmployeeObject }`) |
| `roster_index` | `"index"` | Lightweight date metadata index for fast calendar/history lookup |
| `roster_YYYY-MM-DD` | `"roster"` | Daily roster assignments, overrides, and frozen `leaveSnapshot` |

---

## Firebase Setup

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. Enable **Cloud Firestore** (Start in production mode).
3. *(Recommended)* Enable **Authentication -> Email/Password** and create admin user accounts.
4. Register a **Web App** in Project Settings and copy `firebaseConfig` into `js/firebase-config.js`.
5. Set `COLLECTION_NAME` in `js/firebase-config.js` (default: `"GP_TDR_roster"`, adhering to the `GP_` prefix standard).
6. Paste the rules from `firestore.rules` into **Firestore Database -> Rules** (update the collection name if you changed `COLLECTION_NAME`):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /GP_TDR_roster/{docId} {
      allow read, write: if request.auth != null
        && docId.matches('^(config_master|emp_data|master_employees|roster_index|roster_\\d{4}-\\d{2}-\\d{2})$');
    }
  }
}
```

> **Note:** Until `firebaseConfig` is populated with real credentials, the app automatically runs in **Local Demo Mode** using browser `localStorage`.

---

## GitHub Pages Deployment

1. Push this repository to GitHub.
2. Go to **Repository Settings -> Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Your app will be live at `https://<username>.github.io/<repo-name>/` with zero build step required.
5. In Firebase Console -> **Authentication -> Settings -> Authorized domains**, add `<username>.github.io`.

---

## Automated QA Verification Summary

Open `tests/qa-suite.html` in a browser (served over HTTP) to run the built-in QA suite. All 11 tests across the 5 mandatory categories were executed and verified:

| Category | Test Case | Result |
|---|---|---|
| 1. Data Integrity | Leading-zero buckle numbers (`00181`, `01174`, `030200`) preserved | PASS |
| 1. Data Integrity | Officers without buckle numbers format cleanly (default & legacy) | PASS |
| 1. Data Integrity | Blank rows in `Emp_Data` ignored during import | PASS |
| 2. Weekly Rotation | New Week swaps rotatable Main Points & 4 Rider Beats; preserves fixed/Crane/Night; double swap restores original | PASS |
| 3. Conflict & Leave | Duplicate assignment across Main Duty & Night Duty detected | PASS |
| 3. Conflict & Leave | Sunday roster flags and clears employees with `weeklyOff === "Sunday"` | PASS |
| 3. Conflict & Leave | Open-ended & date-bounded leaves evaluate accurately on boundary dates | PASS |
| 3. Conflict & Leave | Employee on both Earned Leave & Weekly Off is not double-counted | PASS |
| 4. Persistence | Cold boot read count `<= 4` and LocalStorage draft recovery works | PASS |
| 4. Persistence | Finalized roster `leaveSnapshot` remains immutable after employee edits | PASS |
| 5. PDF Export | Official A4 PDF generates cleanly with merged cells & wrapped leave lists | PASS |
