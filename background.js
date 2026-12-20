// Background script for keyboard shortcuts (works even when popup is closed)
const api = typeof browser !== "undefined" ? browser : chrome;

async function getState() {
  return new Promise((resolve) => {
    api.storage.local.get(["queue", "currentIndex", "batchSize", "records"], (res) => {
      resolve({
        queue: res.queue || [],
        currentIndex: res.currentIndex || 0,
        batchSize: res.batchSize || 35,
        records: res.records || []
      });
    });
  });
}

async function saveState(patch) {
  return new Promise((resolve) => {
    api.storage.local.set(patch, () => resolve());
  });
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

async function openNextBatch() {
  const state = await getState();
  if (!state.queue.length || state.currentIndex >= state.queue.length) {
    return false;
  }
  const end = Math.min(state.currentIndex + state.batchSize, state.queue.length);
  const batch = state.queue.slice(state.currentIndex, end);
  const url = `https://tools.usps.com/go/TrackConfirmAction?tLabels=${batch.join(",")}`;

  await saveState({ currentIndex: end });

  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    await api.tabs.update(tab.id, { url });
  } else {
    await api.tabs.create({ url });
  }
  return true;
}

async function captureCurrentTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return { ok: false, count: 0 };

  return new Promise((resolve) => {
    api.tabs.sendMessage(tab.id, { action: "EXTRACT_USPS" }, async (response) => {
      if (api.runtime.lastError || !response || !response.ok) {
        resolve({ ok: false, count: 0 });
        return;
      }
      const state = await getState();
      const incoming = response.data || [];
      const merged = mergeRecords(state.records, incoming);
      await saveState({ records: merged });
      resolve({ ok: true, count: incoming.length, total: merged.length });
    });
  });
}

if (api.commands && api.commands.onCommand) {
  api.commands.onCommand.addListener(async (command) => {
    if (command === "capture-data") {
      await captureCurrentTab();
    } else if (command === "next-batch") {
      await openNextBatch();
    } else if (command === "capture-and-next") {
      await captureCurrentTab();
      await openNextBatch();
    }
  });
}
