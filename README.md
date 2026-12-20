# 📦 USPS Tracking Extractor (Bulk Edition v4)

A powerful, Manifest V3 browser extension (compatible with **Mozilla Firefox** and **Google Chrome**) designed to bulk-process, extract, and export **USPS Tracking** data effortlessly. It supports queueing 5,000+ tracking numbers, batch navigation, keyboard shortcuts, strict color-based delivery validation, and Excel-ready CSV/Clipboard exports.

---

## ✨ Key Features

- **Bulk Paste Queue (5,000+ IDs):** Paste thousands of tracking numbers separated by newlines, commas, or spaces. Automatically removes duplicates and tracks progress across browser sessions using `storage.local`.
- **Smart Batch Navigation:** Open tracking URLs in customizable batches (default: `35` per batch) directly in the active tab.
- **Strict Color-Based Extraction Logic:** Prevents false positives by inspecting both status text **and** the visual CSS/indicator color on the USPS page.
- **Clean Excel-Ready Export:**
  - Strips all extra UI text (e.g., `"Tracking Number"`, `"Copy"`, `"Add to Informed Delivery"`).
  - Formats tracking IDs strictly as text (`="9449050899561011194366"`) so **Microsoft Excel** and **Google Sheets** never convert them into scientific notation (`E+21`).
  - Supports both **Download CSV** and **Copy Table** (direct paste into spreadsheets).
- **Global Keyboard Shortcuts:** Capture data and navigate through batches rapidly even when the extension popup is closed.

---

## 🧠 Extraction Rules (Core Logic)

The extension checks both the **Status Text** and its **Indicator/Highlight Color**:

| Condition | Extracted Columns |
| :--- | :--- |
| **Green** + `Delivered` *(including `Delivered to Agent`)* | `Tracking Number`, `Status`, `Remark`, `Date`, `Location` |
| **All Other Statuses** *(`Alert`, `Accepted`, `On the Way`, `Delivery Attempt`, `Insufficient Address`, `Returned to Sender`, `Disposed by Post Office`, or Red/Alert `Delivered to Agent`)* | `Tracking Number`, `Status`, `Remark` *(Date & Location remain empty `""`)* |

---

## ⌨️ Keyboard Shortcuts

Work faster without reopening the extension popup:

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + C` | **Capture** data from the current USPS tracking page and save to the master list |
| `Alt + Shift + N` | **Next Batch** — load the next batch of tracking numbers |
| `Alt + Shift + X` | **Capture & Next** — capture current page and immediately open the next batch |

---

## 📂 Project Structure

```text
usps-tracker-extractor-extension/
├── manifest.json     # Extension configuration (Manifest V3)
├── background.js     # Keyboard shortcut listener & tab management
├── content.js        # DOM parsing, regex ID cleaning & color-check logic
├── popup.html        # Extension UI (Bulk paste box, controls, preview table)
├── popup.css         # Styling for the extension popup
└── popup.js          # Queue management, storage sync & Excel/CSV export
```

---

## 🚀 Installation Guide

### Mozilla Firefox
1. Download and unzip `usps-tracker-extractor-extension-v4.zip`.
2. Open Firefox and go to: `about:debugging#/runtime/this-firefox`
3. Click **Load Temporary Add-on...**
4. Select the `manifest.json` file inside the extracted folder.

### Google Chrome / Chromium
1. Download and unzip `usps-tracker-extractor-extension-v4.zip`.
2. Open Chrome and navigate to: `chrome://extensions`
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder.

---

## 📖 How to Use

1. Click the **USPS Tracking Extractor** extension icon.
2. Paste your list of tracking numbers (up to 5,000+) into the **Bulk Paste Box**.
3. Set your preferred **Batch Size** (default is `35`) and click **Save Queue**.
4. Click **Next Batch** to open the first batch on `tools.usps.com/tracking/...`.
5. Once the page finishes loading, press **`Alt + Shift + X`** (or click **Capture & Next**) to extract the records and automatically jump to the next batch.
6. Repeat until all batches are processed.
7. Click **Download CSV** or **Copy Table** to export your clean, Excel-ready dataset.

---

## 📄 Export Format Example

Tracking numbers are exported strictly as digits wrapped in Excel's text formula to preserve accuracy:

```csv
Tracking Number,Status,Remark,Date,Location
="9449036208192275545229",Delivered,Delivered to Agent,October 30 2026,"LAKEWOOD, NJ 08701"
="9449050899561011194366",Alert,Insufficient Address,,
="9449036208192275544048",Accepted,"Shipment Received, Package Acceptance Pending",,
```

---

## 🔄 Version History

- **v4:** Fixed regex parsing to strip `Tracking Number`, `Copy`, and `Add to Informed Delivery` UI text; double-checked numeric cleaning during CSV/Clipboard export.
- **v3:** Added Excel-safe text formatting (`="tracking number"`) for CSV and Copy Table exports.
- **v2:** Added Bulk Paste Box (5,000+ IDs), `storage.local` session persistence, batch controls, and global keyboard shortcuts (`Alt+Shift+C/N/X`).
- **v1:** Initial release with USPS tracking extraction and Green/Non-Green color validation.

---

## 📝 License

This project is open-source and available under the [MIT License](LICENSE).
