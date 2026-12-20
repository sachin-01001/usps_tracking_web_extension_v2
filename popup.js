const api = typeof browser !== "undefined" ? browser : chrome;

let state = {
  queue: [],
  currentIndex: 0,
  batchSize: 35,
  records: []
};

const batchBadge = document.getElementById("batchBadge");
const bulkInput = document.getElementById("bulkInput");
const batchSizeInput = document.getElementById("batchSize");
const saveQueueBtn = document.getElementById("saveQueueBtn");
const nextBtn = document.getElementById("nextBtn");
const captureBtn = document.getElementById("captureBtn");
const captureNextBtn = document.getElementById("captureNextBtn");
const csvBtn = document.getElementById("csvBtn");
const copyBtn = document.getElementById("copyBtn");
const clearDataBtn = document.getElementById("clearDataBtn");
const resetAllBtn = document.getElementById("resetAllBtn");
const statusMsg = document.getElementById("statusMsg");
const resultBody = document.getElementById("resultBody");

function escapeCsv(val) {
  const s = (val || "").toString().replace(/"/g, '""');
  return `"${s}"`;
}

function updateBadge() {
  batchBadge.textContent = `Queue: ${state.currentIndex}/${state.queue.length} | Saved: ${state.records.length}`;
}

function renderTable(rows) {
  resultBody.innerHTML = "";
  if (!rows || rows.length === 0) {
    resultBody.innerHTML =
      '<tr><td colspan="5" class="empty">No saved records yet. Open a USPS batch and click "Capture".</td></tr>';
    csvBtn.disabled = true;
    copyBtn.disabled = true;
    return;
  }

  for (const r of rows) {
    const tr = document.createElement("tr");
    if (r.isGreenDelivery) tr.className = "green-row";

    [r.trackingNumber, r.status, r.remark, r.date, r.location].forEach((val) => {
      const td = document.createElement("td");
      td.textContent = val || "";
      tr.appendChild(td);
    });
    resultBody.appendChild(tr);
  }

  csvBtn.disabled = false;
  copyBtn.disabled = false;
}

function saveStorage(patch) {
  Object.assign(state, patch);
  return new Promise((resolve) => {
    api.storage.local.set(patch, () => {
      updateBadge();
      resolve();
    });
  });
}

function loadStorage() {
  return new Promise((resolve) => {
    api.storage.local.get(["queue", "currentIndex", "batchSize", "records"], (res) => {
      state.queue = res.queue || [];
      state.currentIndex = res.currentIndex || 0;
      state.batchSize = res.batchSize || 35;
      state.records = res.records || [];
      batchSizeInput.value = state.batchSize;
      updateBadge();
      renderTable(state.records);
      resolve();
    });
  });
}

function parseTrackingNumbers(text) {
  const tokens = (text || "").split(/[\s,;]+/).map((t) => t.replace(/[^0-9A-Za-z]/g, "").trim());
  const valid = [];
  const seen = new Set();
  for (const t of tokens) {
    if (t.length >= 8 && !seen.has(t)) {
      seen.add(t);
      valid.push(t);
    }
  }
  return valid;
}

function mergeRecords(existing, incoming) {
  const map = new Map();
  for (const r of existing) {
    map.set(r.trackingNumber, r);
  }
  for (const r of incoming) {
    if (r && r.trackingNumber) {
      map.set(r.trackingNumber, r);
    }
  }
  return Array.from(map.values());
}

saveQueueBtn.addEventListener("click", async () => {
  const list = parseTrackingNumbers(bulkInput.value);
  const bSize = Math.max(1, Math.min(35, parseInt(batchSizeInput.value, 10) || 35));
  if (!list.length) {
    statusMsg.textContent = "Please paste valid tracking numbers first.";
    return;
  }
  await saveStorage({ queue: list, currentIndex: 0, batchSize: bSize });
  statusMsg.textContent = `Saved ${list.length} unique tracking numbers (batch size: ${bSize}). Click "Next Batch"!`;
});

batchSizeInput.addEventListener("change", async () => {
  const bSize = Math.max(1, Math.min(35, parseInt(batchSizeInput.value, 10) || 35));
  batchSizeInput.value = bSize;
  await saveStorage({ batchSize: bSize });
});

async function goNextBatch() {
  if (!state.queue.length) {
    statusMsg.textContent = "Queue is empty. Paste tracking numbers and click Save Queue.";
    return false;
  }
  if (state.currentIndex >= state.queue.length) {
    statusMsg.textContent = "All batches completed! Click Download CSV to export.";
    return false;
  }
  const end = Math.min(state.currentIndex + state.batchSize, state.queue.length);
  const batch = state.queue.slice(state.currentIndex, end);
  const url = `https://tools.usps.com/go/TrackConfirmAction?tLabels=${batch.join(",")}`;

  await saveStorage({ currentIndex: end });
  statusMsg.textContent = `Opening items ${state.currentIndex - batch.length + 1}–${end} of ${state.queue.length}...`;

  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    await api.tabs.update(tab.id, { url });
  } else {
    await api.tabs.create({ url });
  }
  return true;
}

function captureCurrent() {
  return new Promise(async (resolve) => {
    statusMsg.textContent = "Capturing current page...";
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      statusMsg.textContent = "No active tab found.";
      resolve(false);
      return;
    }

    api.tabs.sendMessage(tab.id, { action: "EXTRACT_USPS" }, async (response) => {
      if (api.runtime.lastError || !response || !response.ok) {
        statusMsg.textContent = "Open a USPS tracking page, wait for it to load (or refresh), then try again.";
        resolve(false);
        return;
      }
      const incoming = response.data || [];
      const merged = mergeRecords(state.records, incoming);
      await saveStorage({ records: merged });
      renderTable(merged);
      const greenCount = incoming.filter((d) => d.isGreenDelivery).length;
      statusMsg.textContent = `Captured ${incoming.length} (${greenCount} Green Delivered). Total saved: ${merged.length}`;
      resolve(true);
    });
  });
}

nextBtn.addEventListener("click", goNextBatch);
captureBtn.addEventListener("click", captureCurrent);
captureNextBtn.addEventListener("click", async () => {
  await captureCurrent();
  await goNextBatch();
});

csvBtn.addEventListener("click", () => {
  if (!state.records.length) return;
  const header = ["Tracking Number", "Status", "Remark", "Date", "Location"];
  const lines = [header.map(escapeCsv).join(",")];
  for (const r of state.records) {
    const rawTn = (r.trackingNumber || "").toString(); const mTn = rawTn.match(/(9\d{19,25}|\d{18,34})/) || rawTn.match(/\d{10,}/); const cleanTn = mTn ? (mTn[1] || mTn[0]) : rawTn.replace(/\D/g, "").trim();
    const excelTextTn = cleanTn ? `="${cleanTn}"` : "";
    lines.push([excelTextTn, escapeCsv(r.status), escapeCsv(r.remark), escapeCsv(r.date), escapeCsv(r.location)].join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `usps_tracking_export_${state.records.length}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

copyBtn.addEventListener("click", async () => {
  if (!state.records.length) return;
  const header = ["Tracking Number", "Status", "Remark", "Date", "Location"];
  const lines = [header.join("\t")];
  for (const r of state.records) {
    const rawTn = (r.trackingNumber || "").toString(); const mTn = rawTn.match(/(9\d{19,25}|\d{18,34})/) || rawTn.match(/\d{10,}/); const cleanTn = mTn ? (mTn[1] || mTn[0]) : rawTn.replace(/\D/g, "").trim();
    const excelTextTn = cleanTn ? `="${cleanTn}"` : "";
    lines.push([excelTextTn, r.status, r.remark, r.date, r.location].join("\t"));
  }
  await navigator.clipboard.writeText(lines.join("\n"));
  statusMsg.textContent = `Copied ${state.records.length} records to clipboard!`;
});

clearDataBtn.addEventListener("click", async () => {
  await saveStorage({ records: [] });
  renderTable([]);
  statusMsg.textContent = "Cleared saved records (queue kept).";
});

resetAllBtn.addEventListener("click", async () => {
  bulkInput.value = "";
  await saveStorage({ queue: [], currentIndex: 0, records: [] });
  renderTable([]);
  statusMsg.textContent = "Full reset complete.";
});

// Initialize on popup open
loadStorage();
