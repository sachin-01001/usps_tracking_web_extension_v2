# usps_tracking_web_extension_v2
Browser extension for Chrome, Edge, and Firefox to capture USPS batch tracking IDs, active statuses, and remarks from live DOM pages and export a single deduplicated CSV for Excel.
# USPS Batch Status & Remarks Collector

A cross-browser web extension designed to collect USPS tracking numbers, active statuses, and below-status remarks across repeated tracking batches and export all accumulated records into a single CSV file without losing long tracking ID digits in Excel.

## Key Features
- **Live DOM Extraction:** Reads loaded tracking cards directly from `tools.usps.com` instead of relying on fragile raw text copy-paste.
- **Active Status vs. Progress Bar Accuracy:** Separates real active statuses (`Delivered`, `On the Way`, `Alert`, `Delivery Attempted` / `Delivery Attempt`, `Out for Delivery`, `Available for Pickup`, `Preparing for Delivery`, `Tracking Not Available`, etc.) from greyed-out progress-bar steps so non-delivered items are not mislabeled.
- **Remarks & Deduplication:** Extracts the relevant remark beneath each status while filtering out UI noise, dates, and city/ZIP lines, and merges or updates records by Tracking ID across multiple batches in local extension storage.
- **Excel-Safe CSV Export:** Exports accumulated rows as a single UTF-8 CSV with Tracking IDs formatted as text (`="ID"`) so Excel does not truncate digits into trailing zeros or scientific notation.
- **Multi-Browser Support:** Includes a Manifest V3 package (`chrome_edge_mv3/`) for Chrome and Edge, plus a Manifest V2 package (`firefox_mv2/`) for Firefox.

## Repository Structure
- `chrome_edge_mv3/` — Extension files (`manifest.json`, `popup.html`, `popup.js`) for Chrome and Microsoft Edge
- `firefox_mv2/` — Extension files (`manifest.json`, `popup.html`, `popup.js`) for Mozilla Firefox
- `README.md` — Project overview and setup guide

## Setup & Usage
1. Extract the release/project files locally.
2. **Chrome / Edge:** Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select `chrome_edge_mv3`.
3. **Firefox:** Open `about:debugging` -> **This Firefox** -> **Load Temporary Add-on...**, and select `firefox_mv2/manifest.json`.
4. Open a USPS tracking batch on `tools.usps.com`, wait for results to load, open the extension popup, and click **Capture Current Page** for each batch.
5. Once all batches are captured, click **Download Final File (CSV)** to export the combined file.
