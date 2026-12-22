// Background script for Keyboard Shortcuts + Full Auto-Run Mode
const api = typeof browser !== "undefined" ? browser : chrome;

let autoRunTimer = null;

async function getState() {
  return new Promise((resolve) => {
    api.storage.local.get(
      ["queue", "currentIndex", "batchSize", "records", "autoRun", "autoTabId", "delaySec"],
      (res) => {
        resolve({
          queue: res.queue || [],
          currentIndex: res.currentIndex || 0,
          batchSize: res.batchSize || 35,
          records: res.records || [],
          autoRun: !!res.autoRun,
          autoTabId: res.autoTabId || null,
          delaySec: typeof res.delaySec === "number" ? res.delaySec : 4
        });
      }
    );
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
    if (r && r.trackingNumber) map.set(r.trackingNumber, r);
  }
  for (const r of incoming) {
    if (r && r.trackingNumber) map.set(r.trackingNumber, r);
  }
  return Array.from(map.values());
}

async function openNextBatch(targetTabId = null) {
  const state = await getState();
  if (!state.queue.length || state.currentIndex >= state.queue.length) {
    // Finished all batches -> stop auto-run
    if (state.autoRun) {
      await saveState({ autoRun: false, autoTabId: null });
    }
    return false;
  }

  const end = Math.min(state.currentIndex + state.batchSize, state.queue.length);
  const batch = state.queue.slice(state.currentIndex, end);
  const url = `https://tools.usps.com/go/TrackConfirmAction?tLabels=${batch.join(",")}`;

  await saveState({ currentIndex: end });

  let tabId = targetTabId || state.autoTabId;
  if (!tabId) {
    const [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
    if (activeTab && activeTab.id) tabId = activeTab.id;
  }

  if (tabId) {
    await saveState({ autoTabId: tabId });
    await api.tabs.update(tabId, { url });
  } else {
    const created = await api.tabs.create({ url });
    if (created && created.id) await saveState({ autoTabId: created.id });
  }
  return true;
}

async function captureTab(tabId) {
  if (!tabId) {
    const [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !activeTab.id) return { ok: false, count: 0 };
    tabId = activeTab.id;
  }

  return new Promise((resolve) => {
    api.tabs.sendMessage(tabId, { action: "EXTRACT_USPS" }, async (response) => {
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

// Auto-Run listener: triggers when the USPS batch page finishes loading
api.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  if (!tab.url || !tab.url.includes("tools.usps.com")) return;

  const state = await getState();
  if (!state.autoRun) return;
  if (state.autoTabId && tabId !== state.autoTabId) return;

  if (autoRunTimer) {
    clearTimeout(autoRunTimer);
    autoRunTimer = null;
  }

  // Wait a bit for USPS dynamic DOM/color styles to render, then capture & move next
  const waitMs = Math.max(2, state.delaySec) * 1000;
  autoRunTimer = setTimeout(async () => {
    const latest = await getState();
    if (!latest.autoRun) return;

    await captureTab(tabId);

    // Small buffer before navigating to next batch so USPS doesn't rate-limit
    setTimeout(async () => {
      const checkAgain = await getState();
      if (!checkAgain.autoRun) return;
      await openNextBatch(tabId);
    }, 1500);
  }, waitMs);
});

// Listen for messages from popup (Start / Stop Auto-Run)
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.action === "START_AUTO_RUN") {
    (async () => {
      const [activeTab] = await api.tabs.query({ active: true, currentWindow: true });
      const tabId = activeTab && activeTab.id ? activeTab.id : null;
      await saveState({ autoRun: true, autoTabId: tabId });
      const started = await openNextBatch(tabId);
      sendResponse({ ok: started });
    })();
    return true;
  }
  if (msg.action === "STOP_AUTO_RUN") {
    if (autoRunTimer) {
      clearTimeout(autoRunTimer);
      autoRunTimer = null;
    }
    saveState({ autoRun: false }).then(() => sendResponse({ ok: true }));
    return true;
  }
});

// Keyboard shortcuts
if (api.commands && api.commands.onCommand) {
  api.commands.onCommand.addListener(async (command) => {
    if (command === "capture-data") {
      await captureTab();
    } else if (command === "next-batch") {
      await openNextBatch();
    } else if (command === "capture-and-next") {
      await captureTab();
      await openNextBatch();
    }
  });
}
