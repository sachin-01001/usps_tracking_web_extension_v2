# 📦 USPS Tracking Bulk Extractor (v5 — Auto-Run Edition)

A high-performance, Manifest V3 browser extension (compatible with **Mozilla Firefox** and **Google Chrome / Chromium**) engineered to **bulk-process 5,000+ USPS tracking numbers** automatically. It features a persistent queue, **full Auto-Run batch automation**, **strict color-verified delivery logic**, clean numeric ID parsing, global keyboard shortcuts, and **Excel-safe CSV / TSV exports**.

---

##📑 Table of Contents

1. [Key Features](#-key-features)
2. [How It Works (Workflow & Architecture)](#-how-it-works-workflow--architecture)
3. [Data Extraction Rules (Color & Status Logic)](#-data-extraction-rules-color--status-logic)
4. [Auto-Run Automation Engine (v5)](#-auto-run-automation-engine-v5)
5. [Project Structure & File Responsibilities](#-project-structure--file-responsibilities)
6. [Data Schema & Export Format](#-data-schema--export-format)
7. [Keyboard Shortcuts](#-keyboard-shortcuts)
8. [Installation Guide](#-installation-guide)
9. [Step-by-Step Usage Guide](#-step-by-step-usage-guide)
10. [Version History (v1 → v5)](#-version-history-v1--v5)
11. [Troubleshooting & Best Practices](#-troubleshooting--best-practices)
12. [License](#-license)

---

## ✨ Key Features

* **Bulk Paste Queue (5,000+ Numbers):** Paste thousands of tracking IDs at once (separated by newlines, commas, or spaces). Automatic deduplication keeps your queue clean.
* **Full Auto-Run Mode (`v5`):** Paste once and click **Start Auto-Run**. The extension opens batches automatically, waits for page load, captures records, buffers safely, and advances to the next batch until completion.
* **Persistent Session Storage (`storage.local`):** Queue progress (`Queue: X/5000`), saved records (`Saved: X`), batch size, wait timer, and Auto-Run status persist safely across popup closes and browser reloads.
* **Strict Color-Verified Logic:** Validates both **status text** and **computed CSS indicator/highlight color** to guarantee accurate delivery classification.
* **Zero Junk Tracking IDs:** Regex-based extraction ensures only pure numeric digits are saved (strips `"Tracking Number"`, `"Copy"`, `"Add to Informed Delivery"`, etc.).
* **Excel-Safe Text Formatting:** Exports tracking numbers strictly wrapped as `="9449036208192275545229"` so **Microsoft Excel** and **Google Sheets** never convert them into scientific notation (`9.44E+21`).
* **One-Click Dual Export:** Supports both **Download CSV** and **Copy Table** (Tab-Separated Values for instant spreadsheet pasting).
* **Global Keyboard Shortcuts:** Trigger manual capture or navigation even when the extension popup is closed.

---

## 🔄 How It Works (Workflow & Architecture)

The extension follows a clean **3-tier Manifest V3 architecture** communicating via Chrome/Firefox Runtime Messaging and `storage.local`:

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         USER (Popup UI)                              │
│  Bulk Paste 5,000+ IDs ──► Save Queue ──► Start Auto-Run / Manual   │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ (storage.local + runtime messages)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    BACKGROUND SERVICE (background.js)                │
│  • Manages Batch Queue & Active Tab URL Navigation                   │
│  • Runs Auto-Run State Machine (Load Wait → Capture → Buffer → Next) │
│  • Listens to Global Keyboard Shortcuts (Alt+Shift+C / N / X)        │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ (DOM Injection / Message Trigger)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                     CONTENT SCRIPT (content.js)                      │
│  • Runs on tools.usps.com/tracking/*                                 │
│  • Extracts pure numeric Tracking ID via Regex                       │
│  • Checks Status Text + Computed CSS Color (Green vs Red/Other)      │
│  • Returns structured JSON array of tracking records                 │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   STORAGE & EXPORT (popup.js)                        │
│  • Appends unique records into master dataset (storage.local)        │
│  • Renders live table preview with Green row highlights              │
│  • Exports clean Excel-safe CSV / Clipboard TSV (="tracking_number") │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 🧠 Data Extraction Rules (Color & Status Logic)

To eliminate false positives (such as a Red Alert containing the phrase `"Delivered to Agent"`), the extension evaluates **both the text and its visual indicator color**:

| Condition | Tracking # | Status | Remark | Date | Location |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Green** + `Delivered` *(including `Delivered to Agent`)* | ✅ | ✅ | ✅ | ✅ | ✅ |
| **All Other Statuses** *(`Alert`, `Accepted`, `On the Way`, `Delivery Attempt`, `Insufficient Address`, `Returned to Sender`, `Disposed by Post Office`, etc.)* | ✅ | ✅ | ✅ | `""` *(blank)* | `""` *(blank)* |
| **Red / Alert** containing `Delivered to Agent` | ✅ | ✅ | ✅ | `""` *(blank)* | `""` *(blank)* |

---

## 🤖 Auto-Run Automation Engine (v5)

When you click **▶ Start Auto-Run**, `background.js` runs an autonomous loop:

1. **Batch Slice:** Pulls the next batch of tracking numbers (default: `35`, which is the maximum USPS supports per URL).
2. **Navigate:** Updates the active tab to `https://tools.usps.com/tracking/<ID1>,<ID2>,...`.
3. **Wait for Load:** Waits for the browser tab to complete loading, then pauses for the user-configured **`Wait (s)`** delay (default: `4` seconds; increase to `6–8` seconds for slower networks).
4. **Auto-Capture:** Requests structured data from `content.js`, applies the color-check rule, strips junk text, and appends results to `storage.local`.
5. **Cooldown Buffer:** Pauses `1.5` seconds before launching the next batch to reduce browser throttling.
6. **Auto-Stop:** Automatically stops once the queue reaches `100%` completion (or immediately if you click **■ Stop Auto-Run**).

---

## 📂 Project Structure & File Responsibilities

```text
usps-tracker-extractor-extension-v5/
├── manifest.json     # Extension config (Manifest V3), permissions & shortcuts
├── background.js     # Auto-Run engine, queue controller, tab updater & hotkeys
├── content.js        # USPS DOM scraper, color inspector & regex ID cleaner
├── popup.html        # UI layout (Paste box, Auto-Run controls, preview table)
├── popup.css         # Responsive popup styling & green delivery row highlights
├── popup.js          # Queue parser, live storage sync, CSV & Copy Table exporters
└── README.md         # Complete technical & user documentation
```

---

## 📊 Data Schema & Export Format

### Internal Record Structure (JSON)
Each captured tracking item is stored internally in `storage.local` as:

```json
{
  "trackingNumber": "9449036208192275545229",
  "status": "Delivered",
  "remark": "Delivered to Agent",
  "date": "October 30, 2026 at 1:42 pm",
  "location": "LAKEWOOD, NJ 08701",
  "isGreenDelivered": true
}
```

### CSV Export Format (Excel-Ready)
On export, tracking IDs are **double-checked with regex** to guarantee only digits exist, then wrapped in Excel's formula-text syntax (`="number"`):

```csv
Tracking Number,Status,Remark,Date,Location
="9449036208192275545229",Delivered,Delivered to Agent,"October 30, 2026 at 1:42 pm","LAKEWOOD, NJ 08701"
="9449050899561011194366",Alert,Insufficient Address,,
="9449036208192275544048",Accepted,"Shipment Received, Package Acceptance Pending",,
```

---

## ⌨️ Keyboard Shortcuts

Work manually at high speed even when the extension popup is closed:

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + C` | **Capture** tracking data from the current USPS tab |
| `Alt + Shift + N` | Open the **Next Batch** in the active tab |
| `Alt + Shift + X` | **Capture & Next** — capture current page and immediately open the next batch |

---

## 🚀 Installation Guide

### Mozilla Firefox
1. Download and unzip `usps-tracker-extractor-extension-v5.zip`.
2. Open `about:debugging#/runtime/this-firefox` in the address bar.
3. Click **Load Temporary Add-on...**.
4. Select `manifest.json` inside the extracted folder.

### Google Chrome / Microsoft Edge / Brave
1. Download and unzip `usps-tracker-extractor-extension-v5.zip`.
2. Open `chrome://extensions` and enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the extracted folder.

---

## 📖 Step-by-Step Usage Guide

1. Click the **USPS Tracking Extractor** icon in your browser toolbar.
2. Paste your tracking numbers (up to `5,000+`) into the **Bulk Paste Box**.
3. Set your **Batch Size** (default: `35`) and **Wait (s)** (default: `4` seconds).
4. Click **Save Queue** — duplicates are removed and progress resets to `0/N`.
5. Click **▶ Start Auto-Run** to let the extension process every batch automatically.
   * *(Optional)* You can close the popup; the Auto-Run loop continues in the background.
   * *(Optional)* Click **■ Stop Auto-Run** anytime to pause safely.
6. Once finished, click **Download CSV** (for Excel/backup) or **Copy Table** (to paste directly into Excel/Google Sheets).
7. Use **Clear Saved** to clear captured results without erasing the queue, or **Reset All** to start completely fresh.

---

## 📜 Version History (v1 → v5)

* **v5 (`5.0.0`):** Added full **Auto-Run Automation Engine** (`Start / Stop Auto-Run`), configurable `Wait (s)` load delay, automatic batch looping, and live `AUTO ON` status syncing.
* **v4 (`2.2.0`):** Fixed tracking ID extraction regex to strip junk UI text (`TrackingNumber`, `Copy`, `Add to Informed Delivery`) and added double-check digit filtering on export.
* **v3 (`2.1.0`):** Added Excel-safe text formatting (`="tracking_number"`) for both CSV download and Copy Table exports.
* **v2 (`2.0.0`):** Added Bulk Paste Box (`5,000+` IDs), `storage.local` session persistence, batch navigation buttons, and global keyboard shortcuts (`Alt+Shift+C / N / X`).
* **v1 (`1.0.0`):** Initial release with DOM extraction, strict Green `Delivered` / `Delivered to Agent` color verification, table preview, and CSV/Clipboard export.

---

## 🛠️ Troubleshooting & Best Practices

* **Slow Internet / Incomplete Captures:** Increase **Wait (s)** from `4` to `6–8` seconds so USPS finishes rendering every card before Auto-Run captures the page.
* **Tracking IDs Showing Scientific Notation in Excel:** Always open the exported CSV directly or use **Copy Table** — the `="number"` wrapper prevents Excel from truncating long numbers.
* **Firefox Temporary Add-on Reset:** Temporary add-ons clear when Firefox restarts; your saved data in `storage.local` can be exported anytime before closing Firefox.

---

## 📝 License

This project is open-source and available under the [MIT License](LICENSE).
