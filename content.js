// USPS Tracking Data Extractor - Content Script (Color-Verified Logic)
// Rule:
// 1. Check status text AND computed color / theme class.
// 2. ONLY if Status is Green AND contains "Delivered" (including "Delivered to Agent"):
//      -> Extract Tracking #, Status, Remark, Date, Location.
// 3. For ALL other cases (Alert/Red, On the Way/Blue, Accepted, Delivery Attempt, etc.):
//      -> Extract Tracking #, Status, Remark ONLY. Leave Date & Location BLANK ("").

(function () {
  function isGreenColor(colorStr) {
    if (!colorStr) return false;
    const match = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!match) return false;
    const r = parseInt(match[1], 10);
    const g = parseInt(match[2], 10);
    const b = parseInt(match[3], 10);
    return g > r + 20 && g > b + 15 && g > 70;
  }

  function isRedColor(colorStr) {
    if (!colorStr) return false;
    const match = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!match) return false;
    const r = parseInt(match[1], 10);
    const g = parseInt(match[2], 10);
    const b = parseInt(match[3], 10);
    return r > g + 30 && r > b + 30 && r > 120;
  }

  function checkElementIsGreen(el) {
    if (!el) return false;
    let cur = el;
    for (let i = 0; i < 4 && cur; i++) {
      const cls = (cur.className || "").toString().toLowerCase();
      if (
        cls.includes("delivered") &&
        !cls.includes("not-delivered") &&
        !cls.includes("alert") &&
        !cls.includes("undelivered")
      ) {
        const cs = window.getComputedStyle(cur);
        if (!isRedColor(cs.color) && !isRedColor(cs.borderLeftColor) && !isRedColor(cs.backgroundColor)) {
          return true;
        }
      }
      if (cls.includes("alert") || cls.includes("red") || cls.includes("error")) {
        return false;
      }
      const style = window.getComputedStyle(cur);
      if (
        isGreenColor(style.color) ||
        isGreenColor(style.backgroundColor) ||
        isGreenColor(style.borderLeftColor) ||
        isGreenColor(style.borderColor)
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function parseDateAndLocation(text) {
    let date = "";
    let location = "";
    if (!text) return { date, location };

    const dateMatch = text.match(
      /([A-Z][a-z]+\s+\d{1,2},\s+\d{4}(?:,?\s*(?:at\s+)?\d{1,2}:\d{2}\s*(?:am|pm|AM|PM))?)/
    );
    if (dateMatch) {
      date = dateMatch[1].replace(/\s+/g, " ").trim();
    }

    const locMatch = text.match(/\b([A-Z][A-Za-z\s.'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?)\b/);
    if (locMatch) {
      location = locMatch[1].trim();
    }

    return { date, location };
  }

  function extractFromCard(card) {
    let trackingNumber = "";
    const tnEl =
      card.querySelector(".tracking-number, .tracking_number, [class*='tracking-number']") ||
      card.querySelector("span.tracking-number");
    if (tnEl) {
      const rawTn = tnEl.innerText || "";
      // Strictly extract only the numeric tracking ID (ignore "Tracking Number", "Copy", "Add to Informed Delivery", etc.)
      const digitMatch = rawTn.match(/(9\d{19,25}|\d{18,34})/) || rawTn.match(/\d{10,}/);
      if (digitMatch) {
        trackingNumber = digitMatch[1] || digitMatch[0];
      } else {
        trackingNumber = rawTn.replace(/\D/g, "").trim();
      }
    }
    if (!trackingNumber) {
      const m = card.innerText.match(/(9\d{19,25}|\d{20,22})/);
      if (m) trackingNumber = m[1];
    }

    const statusBannerEl =
      card.querySelector(
        ".tb-step.current-step .tb-status, .tb-status, .delivery_status h2, .banner-header, .status_feed h2, .tb-status-detail"
      ) || card.querySelector("h2");
    const currentStepEl = card.querySelector(".tb-step.current-step, .delivery_status, .track-bar-container");

    let statusText = "";
    let remarkText = "";
    let detailBlockText = "";

    const stepStatus = card.querySelector(".tb-step.current-step .tb-status");
    const stepDetail = card.querySelector(".tb-step.current-step .tb-status-detail");
    const stepDate = card.querySelector(".tb-step.current-step .tb-date");
    const stepLoc = card.querySelector(".tb-step.current-step .tb-location");

    if (stepStatus) {
      statusText = stepStatus.innerText.trim();
    } else if (statusBannerEl) {
      statusText = statusBannerEl.innerText.trim();
    }

    if (stepDetail) {
      remarkText = stepDetail.innerText.trim();
    } else {
      const bannerTextEl = card.querySelector(".banner-content, .status_feed p, .tb-status-detail, p.tb-status-detail");
      if (bannerTextEl) remarkText = bannerTextEl.innerText.trim();
    }

    detailBlockText = [
      stepDate ? stepDate.innerText : "",
      stepLoc ? stepLoc.innerText : "",
      remarkText,
      card.querySelector(".delivery_status")?.innerText || ""
    ].join(" | ");

    statusText = statusText.replace(/\s+/g, " ").trim();
    remarkText = remarkText.replace(/\s+/g, " ").trim();

    // Color + Text rule check
    const combinedLower = (statusText + " " + remarkText).toLowerCase();
    const isDeliveredText =
      combinedLower.includes("delivered") &&
      !combinedLower.includes("out for delivery") &&
      !combinedLower.includes("preparing for delivery") &&
      !combinedLower.includes("delivery attempt") &&
      !combinedLower.includes("could not be delivered") &&
      !combinedLower.includes("undeliverable") &&
      !combinedLower.includes("returned to sender");

    const colorCheckTarget = stepStatus || currentStepEl || statusBannerEl || card;
    const isGreen = checkElementIsGreen(colorCheckTarget);

    const cardCls = (currentStepEl?.className || "").toLowerCase();
    const isAlertBox =
      cardCls.includes("alert") ||
      statusText.toLowerCase().includes("alert") ||
      (colorCheckTarget && isRedColor(window.getComputedStyle(colorCheckTarget).color));

    const isFinalGreenDelivery = isDeliveredText && isGreen && !isAlertBox;

    let date = "";
    let location = "";

    if (isFinalGreenDelivery) {
      if (stepDate) date = stepDate.innerText.replace(/\s+/g, " ").trim();
      if (stepLoc) location = stepLoc.innerText.replace(/\s+/g, " ").trim();
      if (!date || !location) {
        const parsed = parseDateAndLocation(detailBlockText);
        if (!date) date = parsed.date;
        if (!location) location = parsed.location;
      }
    }

    if (!trackingNumber && !statusText) return null;

    return {
      trackingNumber: trackingNumber || "UNKNOWN",
      status: statusText || "Unknown",
      remark: remarkText || "",
      date: date,
      location: location,
      isGreenDelivery: isFinalGreenDelivery
    };
  }

  function extractAll() {
    const results = [];
    let cards = Array.from(
      document.querySelectorAll(".track-bar-container, .tracking-result, [id^='tracked-numbers'] > div")
    );
    cards = cards.filter((c) => c.innerText && c.innerText.trim().length > 20);

    if (cards.length === 0) {
      const single = extractFromCard(document.body);
      if (single) results.push(single);
    } else {
      const seen = new Set();
      for (const card of cards) {
        const item = extractFromCard(card);
        if (item) {
          const key = item.trackingNumber + "|" + item.status;
          if (!seen.has(key)) {
            seen.add(key);
            results.push(item);
          }
        }
      }
    }
    return results;
  }

  const api = typeof browser !== "undefined" ? browser : chrome;
  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.action === "EXTRACT_USPS") {
      const data = extractAll();
      sendResponse({ ok: true, data });
    }
    return true;
  });
})();
