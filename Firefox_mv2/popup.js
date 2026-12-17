const api = typeof browser !== "undefined" ? browser : chrome;
const STORAGE_KEY = "usps_collected_rows_v1";

function storageGet(keys) {
  return new Promise((resolve) => {
    if (typeof browser !== "undefined" && browser.storage && browser.storage.local.get.length <= 1) {
      resolve(browser.storage.local.get(keys));
    } else {
      api.storage.local.get(keys, (res) => resolve(res || {}));
    }
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    if (typeof browser !== "undefined" && browser.storage && browser.storage.local.set.length <= 1) {
      resolve(browser.storage.local.set(obj));
    } else {
      api.storage.local.set(obj, () => resolve());
    }
  });
}

function getActiveTab() {
  return new Promise((resolve) => {
    if (typeof browser !== "undefined" && browser.tabs && browser.tabs.query.length <= 1) {
      browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => resolve(tabs[0]));
    } else {
      api.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs && tabs[0]));
    }
  });
}

function runPageExtraction(tabId) {
  const code = `(${extractUspsRowsFromDom.toString()})()`;
  return new Promise((resolve, reject) => {
    if (typeof browser !== "undefined" && browser.tabs && browser.tabs.executeScript) {
      browser.tabs.executeScript(tabId, { code })
        .then((res) => resolve(Array.isArray(res) ? res[0] : res))
        .catch(reject);
    } else {
      api.tabs.executeScript(tabId, { code }, (res) => {
        if (api.runtime && api.runtime.lastError) {
          reject(new Error(api.runtime.lastError.message));
        } else {
          resolve(Array.isArray(res) ? res[0] : res);
        }
      });
    }
  });
}

function extractUspsRowsFromDom() {
  const TRACKING_RE = /\b(?:9[2345]\d{18,24}|420\d{27,31}|[A-Z]{2}\d{9}US)\b/g;
  const STATUS_LIST = [
    "Tracking Not Available",
    "Delivered",
    "Delivery Attempted",
    "Delivery Attempt",
    "Out for Delivery",
    "Available for Pickup",
    "Preparing for Delivery",
    "On the Way",
    "Alert",
    "In Transit",
    "Accepted",
    "Shipping Label Created",
    "Return to Sender",
    "Forwarded",
    "Held at Post Office"
  ];
  const PROGRESS_STEPS = new Set([
    "delivered",
    "out for delivery",
    "preparing for delivery",
    "on the way",
    "in transit",
    "accepted",
    "shipping label created"
  ]);
  const NOISE_RE = /^(?:tracking number|track another package|copy|add to informed delivery|text & email updates|latest update|history|show less|show more|more|less|usps tracking|status|remarks|delivery date|scheduled delivery|get more out of usps tracking:?|usps tracking plus®?|product information|see all tracking history|what do usps tracking statuses mean\??|delivery instructions|remove|usps tracking plus™? archives|if you'd like to see the tracking information for an item sent in the past, go to usps tracking plus®? archives\.?|your item could not be delivered.*|we now anticipate delivery.*|your item was returned to the sender.*|your item arrived at our usps facility.*|your item was forwarded.*|your item is being processed.*|this is a reminder to arrange.*|we were unable to deliver.*|we could not access the delivery location.*|the return on your item was processed.*|your item arrived at the .* post office.*|your shipment was received.*)$/i;
  const DATE_RE = /^(?:(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+\d{4}(?:\s+\d{1,2}:\d{2}\s*(?:AM|PM))?|\d{1,2}[-/]\d{1,2}[-/]\d{4}(?:\s+\d{1,2}:\d{2}\s*(?:AM|PM))?)$/i;
  const CITY_STATE_RE = /^[A-Z][A-Z\s.'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?$/;

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();

  function matchStatus(line) {
    const t = clean(line);
    for (const st of STATUS_LIST) {
      const re = new RegExp(`^${st.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
      if (re.test(t)) {
        return /^delivery\s+attempt$/i.test(t) ? "Delivery Attempted" : st;
      }
    }
    return "";
  }

  function isGreyedOrDisabled(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const opacity = parseFloat(style.opacity || "1");
    if (opacity < 0.65) return true;
    const cls = (el.className || "").toString().toLowerCase();
    if (cls.includes("disabled") || cls.includes("inactive") || cls.includes("upcoming") || cls.includes("pending-step")) {
      return true;
    }
    return false;
  }

  const allEls = Array.from(document.querySelectorAll("body *"));
  const cardContainers = [];
  const seenContainers = new Set();

  for (const el of allEls) {
    if (!el.children || el.children.length > 12) continue;
    const txt = clean(el.innerText || "");
    if (!txt || txt.length > 2500) continue;
    if (/tracking number/i.test(txt) && TRACKING_RE.test(txt)) {
      TRACKING_RE.lastIndex = 0;
      let box = el;
      for (let up = 0; up < 5 && box && box.parentElement; up++) {
        const pTxt = clean(box.parentElement.innerText || "");
        const idMatches = pTxt.match(TRACKING_RE) || [];
        if (idMatches.length > 1) break;
        box = box.parentElement;
      }
      if (box && !seenContainers.has(box)) {
        seenContainers.add(box);
        cardContainers.push(box);
      }
    }
  }

  const results = [];
  const seenIds = new Set();

  for (const box of cardContainers) {
    const lines = (box.innerText || "")
      .split("\n")
      .map(clean)
      .filter(Boolean);

    let tid = "";
    let tidIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(TRACKING_RE);
      if (m) {
        tid = m[0].toUpperCase();
        tidIdx = i;
        break;
      }
    }
    if (!tid || seenIds.has(tid)) continue;
    seenIds.add(tid);

    const afterLines = lines.slice(tidIdx + 1).filter((ln) => !ln.toUpperCase().includes(tid) && !NOISE_RE.test(ln));

    let status = "";
    let remarks = "";

    const statusCandidates = Array.from(box.querySelectorAll("h1, h2, h3, h4, h5, strong, b, span, div, p"))
      .filter((node) => {
        if (isGreyedOrDisabled(node)) return false;
        const ownText = clean(node.innerText || "");
        return Boolean(matchStatus(ownText));
      });

    for (const node of statusCandidates) {
      const st = matchStatus(node.innerText || "");
      if (!st) continue;
      if (st === "Tracking Not Available") {
        status = "Tracking Not Available";
        remarks = "Tracking Not Available";
        break;
      }
      if (st === "Delivered") {
        const hasAnotherActiveBelow = statusCandidates.some((other) => {
          if (other === node) return false;
          const oSt = matchStatus(other.innerText || "");
          return oSt && oSt !== "Delivered" && (node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        if (hasAnotherActiveBelow) continue;
      }
      status = st;
      const parent = node.parentElement;
      if (parent) {
        const pLines = (parent.innerText || "").split("\n").map(clean).filter(Boolean);
        const idxInP = pLines.findIndex((x) => matchStatus(x).toLowerCase() === st.toLowerCase());
        for (let k = idxInP + 1; k < pLines.length; k++) {
          const cand = pLines[k];
          if (!cand || NOISE_RE.test(cand) || DATE_RE.test(cand) || CITY_STATE_RE.test(cand)) continue;
          if (PROGRESS_STEPS.has(cand.toLowerCase())) continue;
          remarks = cand.slice(0, 180);
          break;
        }
      }
      if (status) break;
    }

    if (!status) {
      for (let j = 0; j < afterLines.length; j++) {
        const st = matchStatus(afterLines[j]);
        if (!st) continue;
        const nextLine = afterLines[j + 1] || "";
        if (st !== "Tracking Not Available" && PROGRESS_STEPS.has(st.toLowerCase()) && (!nextLine || DATE_RE.test(nextLine) || CITY_STATE_RE.test(nextLine))) {
          continue;
        }
        status = st;
        if (st === "Tracking Not Available") {
          remarks = "Tracking Not Available";
        } else if (st !== "Delivered") {
          for (let k = j + 1; k < afterLines.length; k++) {
            const c = afterLines[k];
            if (!c || NOISE_RE.test(c) || DATE_RE.test(c) || CITY_STATE_RE.test(c) || PROGRESS_STEPS.has(c.toLowerCase())) continue;
            remarks = c.slice(0, 180);
            break;
          }
        }
        break;
      }
    }

    results.push({
      tracking_id: tid,
      status: status || "Check Status",
      remarks: remarks || ""
    });
  }

  return results;
}

function csvEscape(val) {
  const s = String(val ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

async function refreshCount() {
  const data = await storageGet(STORAGE_KEY);
  const rows = data[STORAGE_KEY] || [];
  document.getElementById("count").textContent = String(rows.length);
}

document.getElementById("captureBtn").addEventListener("click", async () => {
  const msg = document.getElementById("msg");
  msg.textContent = "Reading page...";
  try {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      msg.textContent = "No active tab found.";
      return;
    }
    const extracted = await runPageExtraction(tab.id);
    const list = Array.isArray(extracted) ? extracted : [];

    const data = await storageGet(STORAGE_KEY);
    const existing = data[STORAGE_KEY] || [];
    const byId = new Map(existing.map((r) => [r.tracking_id, r]));

    let added = 0;
    for (const r of list) {
      if (!byId.has(r.tracking_id)) {
        added += 1;
      }
      byId.set(r.tracking_id, r);
    }

    const updated = Array.from(byId.values());
    await storageSet({ [STORAGE_KEY]: updated });
    await refreshCount();
    msg.textContent = `Captured ${list.length} on page (${added} new). Total: ${updated.length}`;
  } catch (err) {
    msg.textContent = "Error: " + (err && err.message ? err.message : String(err));
  }
});

document.getElementById("downloadBtn").addEventListener("click", async () => {
  const msg = document.getElementById("msg");
  const data = await storageGet(STORAGE_KEY);
  const rows = data[STORAGE_KEY] || [];
  if (!rows.length) {
    msg.textContent = "No saved records to download.";
    return;
  }

  const header = ["Tracking ID", "Status", "Remarks"].map(csvEscape).join(",");
  const lines = rows.map((r) => [`="${String(r.tracking_id ?? "").replace(/"/g, '""')}"`, csvEscape(r.status), csvEscape(r.remarks)].join(","));
  const csvContent = "\uFEFF" + [header, ...lines].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "usps_tracking_final.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  msg.textContent = `Downloaded ${rows.length} rows.`;
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  await storageSet({ [STORAGE_KEY]: [] });
  await refreshCount();
  document.getElementById("msg").textContent = "Saved data cleared.";
});

refreshCount();
