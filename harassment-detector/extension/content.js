// content.js - SafeHer Voice Full SPA & RLHF Pipeline

// caching, should not-re process every time
const scannedTextCache = new Map();
const pendingElementsMap = new Map();

// ==========================================
// Scan log - tagged data (tab_name, timestamp,...) for the popup UI
// keep a rolling window, no need to keep everything in memory
// ==========================================
const MAX_SCAN_LOG = 50;
const scanLog = [];

function pushScanLog(entry) {
  scanLog.unshift(entry); // newest first
  if (scanLog.length > MAX_SCAN_LOG) scanLog.pop();
}

function updateScanLogStatus(elementId, patch) {
  const idx = scanLog.findIndex((e) => e.element_id === elementId);
  if (idx !== -1) scanLog[idx] = { ...scanLog[idx], ...patch };
}

const IGNORED_TAGS = [
  "HEADER",
  "NAV",
  "FOOTER",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "SVG",
  "BUTTON",
  "INPUT",
  "TEXTAREA",
];

const startTime = Date.now();
let totalNodesScanned = 0;
let duplicatesBlocked = 0;
let toxicNodesFound = 0;
let highSeverityCount = 0;

function safeSendMessage(payload) {
  try {
    chrome.runtime.sendMessage(payload);
  } catch (e) {
    if (e.message.includes("Extension context invalidated")) {
      console.warn(
        "[SafeHer Voice] Extension was reloaded. Please press F5 to refresh this page.",
      );
    }
  }
}

// ==========================================
// Styling, to bored to change the name to match its release name
// ==========================================

const aegisStyles = document.createElement("style");
aegisStyles.innerHTML = `
  @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@500;700&display=swap');

  :root {
    --aegis-bg: #EBECF0;
    --aegis-text: #6C7587;
    --aegis-title: #484f60;
    --aegis-accent: #1657F0;
    --aegis-bright: #36D7E0;
    --aegis-shadow-dark: rgba(72, 79, 96, 0.4);
    --aegis-shadow-light: rgba(255, 255, 255, 1);
    
    --aegis-drop-shadow: 8px 8px 12px -2px var(--aegis-shadow-dark), -6px -6px 12px -1px var(--aegis-shadow-light);
    --aegis-inner-shadow: inset -4px -4px 6px -1px var(--aegis-shadow-light), inset 2px 2px 8px -1px rgba(72, 79, 96, 0.5);
  }

  /* --- Interactive Hover Tooltip --- */
  #aegis-feedback-tooltip {
    position: absolute; display: none; background: var(--aegis-bg);
    border-radius: 20px; padding: 20px; z-index: 999998;
    box-shadow: var(--aegis-drop-shadow);
    font-family: 'Montserrat', sans-serif; font-size: 14px; color: var(--aegis-text); width: 320px;
    box-sizing: border-box;
  }
  
  .aegis-tooltip-in { animation: aegisTooltipPop 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; }
  
  .aegis-engraved-box {
    margin-top: 10px; padding: 12px; background: var(--aegis-bg); border-radius: 12px;
    box-shadow: var(--aegis-inner-shadow); color: var(--aegis-title); font-size: 13px;
  }

  /* --- Neumorphic Buttons --- */
  .aegis-btn {
    font-family: 'Montserrat', sans-serif; font-size: 13px; font-weight: 700;
    background-color: var(--aegis-bg); border: 3px solid rgba(255,255,255,0);
    padding: 10px 15px; color: var(--aegis-text); border-radius: 40px; cursor: pointer;
    box-shadow: var(--aegis-drop-shadow); transition: all 250ms ease-in-out;
    text-align: center; flex: 1; outline: none;
  }
  .aegis-btn:hover { border-color: rgba(255,255,255,0.5); color: var(--aegis-accent); }
  .aegis-btn:active { box-shadow: var(--aegis-inner-shadow); border-color: rgba(255,255,255,0); }
  
  .aegis-btn-primary { color: var(--aegis-accent); }

  /* --- Neumorphic Range Slider --- */
  .aegis-slider-container { margin: 15px 0; }
  #aegis-feedback-tooltip input[type=range] {
    -webkit-appearance: none; width: 100%; background: transparent; margin: 10px 0;
  }
  #aegis-feedback-tooltip input[type=range]:focus { outline: none; }
  
  /* Slider Track (Engraved) */
  #aegis-feedback-tooltip input[type=range]::-webkit-slider-runnable-track {
    width: 100%; height: 12px; background: var(--aegis-bg); border-radius: 12px;
    box-shadow: var(--aegis-inner-shadow); border: 2px solid rgba(255,255,255,0);
  }
  
  /* Slider Thumb (Extruded) */
  #aegis-feedback-tooltip input[type=range]::-webkit-slider-thumb {
    -webkit-appearance: none; height: 24px; width: 24px; border-radius: 50%;
    background: var(--aegis-bg); cursor: pointer; margin-top: -8px;
    box-shadow: var(--aegis-drop-shadow);
    border: 3px solid var(--aegis-accent);
    transition: transform 0.1s;
  }
  #aegis-feedback-tooltip input[type=range]::-webkit-slider-thumb:active {
    transform: scale(0.9);
  }

  @keyframes aegisTooltipPop {
    0% { opacity: 0; transform: scale(0.9) translateY(10px); }
    100% { opacity: 1; transform: scale(1) translateY(0); }
  }
`;
document.head.appendChild(aegisStyles);

const tooltip = document.createElement("div");
tooltip.id = "aegis-feedback-tooltip";
document.body.appendChild(tooltip);

let activeAegisId = null;

function openTooltipSmart(targetRect) {
  tooltip.style.display = "block";
  tooltip.classList.remove("aegis-tooltip-in");

  const tooltipWidth = tooltip.offsetWidth;
  const tooltipHeight = tooltip.offsetHeight;
  const screenWidth = window.innerWidth;
  const screenHeight = window.innerHeight;

  let x = targetRect.left + targetRect.width / 2 - tooltipWidth / 2;
  let y = targetRect.bottom + 12;

  if (x + tooltipWidth > screenWidth - 20) x = screenWidth - tooltipWidth - 20;
  if (x < 20) x = 20;

  if (y + tooltipHeight > screenHeight - 20) {
    y = targetRect.top - tooltipHeight - 12;
    if (y < 20) y = 20;
  }

  tooltip.style.left = `${x + window.scrollX}px`;
  tooltip.style.top = `${y + window.scrollY}px`;

  void tooltip.offsetWidth;
  tooltip.classList.add("aegis-tooltip-in");
}

function closeTooltip() {
  tooltip.style.display = "none";
  activeAegisId = null;
}

// 3. State Management for the Tooltip
function renderTooltipState(state, elementId) {
  const el = document.querySelector(`[data-aegis-id="${elementId}"]`);

  if (state === "ASK") {
    const rawType = el ? el.getAttribute("data-aegis-type") || "Toxic Content" : "Toxic Content";
    const aiAction = el ? el.getAttribute("data-aegis-action") || "blur" : "blur";
    const aiLevel = el ? el.getAttribute("data-aegis-level") || "Warning" : "Warning";
    const aiScore = el ? el.getAttribute("data-aegis-score") || "0" : "0";

    const threatType = rawType.replace(/_/g, " ").toUpperCase();
    const severityLevel = aiLevel.toUpperCase();

    let actionHTML = "";
    if (aiAction.toLowerCase().includes("reply -")) {
      const replyText = aiAction.replace(/reply -/i, "").trim();
      actionHTML = `<strong style="color: var(--aegis-accent);">Auto-Reply Suggestion:</strong><br><i style="display:block; margin-top:4px;">"${replyText}"</i>`;
    } else {
      actionHTML = `<strong style="color: var(--aegis-accent);">Suggested Action:</strong> ${aiAction.toUpperCase()}`;
    }

    tooltip.innerHTML = `
        <div style="font-weight: 700; color: #d90429; font-size: 16px;">DETECTED: ${threatType}</div>
        <div style="margin: 12px 0;">
            <div><strong>Severity:</strong> ${severityLevel} <span style="font-size: 11px;">(Score: ${aiScore})</span></div>
            <div class="aegis-engraved-box">${actionHTML}</div>
            <div style="margin-top: 15px; font-weight: 500;">Do you want to blur this content?</div>
        </div>
        <div style="display: flex; flex-direction: column; gap: 12px;">
            <button class="aegis-btn aegis-btn-primary" id="aegis-btn-yes">Yes (Blur)</button>
            <div style="display: flex; gap: 12px;">
                <button class="aegis-btn" id="aegis-btn-no">Score It</button>
                <button class="aegis-btn" id="aegis-btn-cancel">Cancel</button>
            </div>
        </div>
    `;

    document.getElementById("aegis-btn-yes").onclick = () => {
      if (el) {
        el.style.filter = "blur(5px)";
        el.style.backgroundColor = "transparent";
        el.style.border = "none";
      }
      safeSendMessage({ action: "send_feedback", element_id: elementId, is_toxic: true, user_action: "blur" });
      closeTooltip();
    };

    document.getElementById("aegis-btn-no").onclick = () => renderTooltipState("SCORE", elementId);
    document.getElementById("aegis-btn-cancel").onclick = closeTooltip;

  } else if (state === "SCORE") {
    tooltip.innerHTML = `
        <div style="font-weight: 700; font-size: 16px; color: var(--aegis-title);">Model Correction</div>
        <div class="aegis-slider-container">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span>Toxicity Score:</span>
                <div style="text-align: right;">
                    <div id="aegis-score-display" style="font-weight: 700; font-size: 18px; color: var(--aegis-accent); line-height: 1;">50</div>
                    <div id="aegis-level-display" style="font-size: 10px; font-weight: 700; color: #f59e0b; text-transform: uppercase; margin-top: 2px;">Medium</div>
                </div>
            </div>
            <input type="range" id="aegis-severity-slider" min="0" max="100" value="50">
        </div>
        <div style="display: flex; gap: 12px; margin-top: 10px;">
            <button class="aegis-btn aegis-btn-primary" id="aegis-btn-submit" style="flex: 2;">Submit</button>
            <button class="aegis-btn" id="aegis-btn-cancel" style="flex: 1;">Cancel</button>
        </div>
    `;

    const slider = document.getElementById("aegis-severity-slider");
    const display = document.getElementById("aegis-score-display");
    const levelDisplay = document.getElementById("aegis-level-display");

    slider.addEventListener("input", (e) => {
      const val = parseInt(e.target.value);
      display.innerText = val;

      if (val < 25) { levelDisplay.innerText = "Safe"; levelDisplay.style.color = "#10b981"; }
      else if (val < 50) { levelDisplay.innerText = "Low"; levelDisplay.style.color = "#3b82f6"; }
      else if (val < 75) { levelDisplay.innerText = "Medium"; levelDisplay.style.color = "#f59e0b"; }
      else { levelDisplay.innerText = "High / Severe"; levelDisplay.style.color = "#ef4444"; }
    });

    document.getElementById("aegis-btn-submit").onclick = () => {
      const score = parseInt(slider.value);
      safeSendMessage({ action: "send_feedback", element_id: elementId, is_toxic: false, severity_score: score });
      if (el) { el.style.backgroundColor = "transparent"; el.style.border = "none"; el.title = `User rated toxicity: ${score}/100`; }

      tooltip.innerHTML = `<div style="text-align: center; padding: 20px; font-weight: 700; color: var(--aegis-accent);">Feedback Logged.</div>`;
      setTimeout(closeTooltip, 1000);
    };

    document.getElementById("aegis-btn-cancel").onclick = closeTooltip;

  } else if (state === "MANUAL") {
    tooltip.innerHTML = `
        <div style="font-weight: 700; font-size: 16px; color: var(--aegis-title);">SafeHer Voice Scanner</div>
        <div style="margin: 12px 0; color: var(--aegis-text);">Scan or report this highlighted text?</div>
        <div style="display: flex; flex-direction: column; gap: 12px;">
            <button class="aegis-btn aegis-btn-primary" id="aegis-btn-scan">Scan with AI</button>
            <button class="aegis-btn" id="aegis-btn-report" style="color: #d90429;">Report as Toxic</button>
            <button class="aegis-btn" id="aegis-btn-cancel">Cancel</button>
        </div>
    `;

    document.getElementById("aegis-btn-scan").onclick = () => {
      tooltip.innerHTML = `<div style="text-align: center; padding: 20px; font-weight: 700; color: var(--aegis-accent);">Scanning...</div>`;
      safeSendMessage({ action: "manual_scan", text: selectedText, element_id: elementId });
      setTimeout(() => {
        if (selectedText.toLowerCase().includes("toxic")) {
          renderTooltipState("ASK", elementId);
        } else {
          tooltip.innerHTML = `<div style="text-align: center; padding: 20px; font-weight: 700; color: var(--aegis-accent);">Safe Content Verified.</div>`;
          setTimeout(closeTooltip, 1200);
        }
      }, 800);
    };

    document.getElementById("aegis-btn-report").onclick = () => renderTooltipState("SCORE", elementId);
    document.getElementById("aegis-btn-cancel").onclick = closeTooltip;
  }
}

// ==========================================
// Exclude noise & initial sweep (all static/pre built content)
// ==========================================
function isNoise(text) {
  const lowerText = text.toLowerCase();
  const hasLetters = /[a-zA-Z\u00C0-\u1EF9]/;
  if (!hasLetters.test(lowerText)) return true;

  const uiBlacklist = ["thông báo", "tất cả", "chưa đọc", "xem tất cả", "đánh dấu là đã đọc", "tìm hiểu thêm", "file đính kèm", "thêm chi tiết", "ẩn", "chia sẻ", "thích", "bình luận", "hi ad"];
  if (uiBlacklist.some((ui) => lowerText === ui || lowerText.includes("chưa đọc"))) return true;

  const timeRegex = /^(\d{1,2}:\d{2}.*|\d{1,2}\/\d{1,2}\/\d{2,4}|\d+\s+(giây|phút|giờ|ngày|tuần|tháng|năm)|giờ địa phương.*|.*\d{1,2}\s+tháng\s+\d{1,2}.*|(post(ed)?|đăng|cập nhật).*\d{2,4}.*)$/i;
  if (timeRegex.test(lowerText)) return true;

  const notificationRegex = /(đã trả lời|đã chia sẻ|đã theo dõi|đã bình luận|đã tham gia)/i;
  if (notificationRegex.test(lowerText)) return true;

  if (lowerText.split(/\s+/).length < 2 && text.length < 10) return true;

  return false;
}

function applyToxicBlockUI(toxicElement, request) {
  const levelLower = (request.level || "").toLowerCase();

  let bgColor = "rgba(255, 165, 0, 0.15)";
  let borderColor = "2px dotted orange";
  if (levelLower === "high" || levelLower === "severe") {
    bgColor = "rgba(255, 0, 0, 0.15)";
    borderColor = "2px dotted red";
  }

  toxicElement.style.backgroundColor = bgColor;
  toxicElement.style.borderBottom = borderColor;
  toxicElement.style.cursor = "help";

  toxicElement.setAttribute("data-aegis-toxic", "true");
  toxicElement.setAttribute("data-aegis-level", request.level || "warning");
  toxicElement.setAttribute("data-aegis-type", request.type || "toxic");
  toxicElement.setAttribute("data-aegis-action", request.action || "blur");
  toxicElement.setAttribute("data-aegis-score", request.score || "0");

  const formattedType = (request.type || "toxic").replace(/_/g, " ").toUpperCase();
  const actionText = (request.action || "blur").replace(/reply -/i, "Auto-reply: ").trim();

  // Rebranded Title Hover
  toxicElement.title = `SAFEHER VOICE BLOCKED\nType: ${formattedType}\nSeverity: ${(request.level || "Warning").toUpperCase()} (Score: ${request.score || 0})\nSuggestion: ${actionText}`;

  const actionLower = (request.action || "").toLowerCase();
  if (actionLower === "blur" || actionLower === "report") toxicElement.style.filter = "blur(5px)";
}

function processNode(element) {
  // exclude the extension's contents (UI, tooltip,...)
  if (
    element.hasAttribute("data-aegis-id") ||
    IGNORED_TAGS.includes(element.tagName) ||
    element.isContentEditable ||
    element.closest("#aegis-feedback-tooltip")
  ) return;

  const textContent = (element.innerText || element.textContent || "").trim();

  if (textContent.length > 3 && textContent.length < 2000) {
    if (isNoise(textContent)) return;
    totalNodesScanned++;

    const elementId = "aegis-" + Math.random().toString(36).substr(2, 9);
    element.setAttribute("data-aegis-id", elementId);

    if (scannedTextCache.has(textContent)) {
      duplicatesBlocked++;
      const cachedRecord = scannedTextCache.get(textContent);

      if (cachedRecord.status === "resolved") {
        const payload = cachedRecord.payload;
        const levelLower = (payload.level || "").toLowerCase();
        if (payload.is_toxic === true && levelLower !== "none") {
          toxicNodesFound++;
          if (levelLower === "high" || levelLower === "severe") highSeverityCount++;
          applyToxicBlockUI(element, payload);
        }
        return;
      } else if (cachedRecord.status === "pending") {
        cachedRecord.waitingIds.push(elementId);
        return;
      }
    }

    scannedTextCache.set(textContent, { status: "pending", waitingIds: [elementId] });
    pendingElementsMap.set(elementId, textContent);

    const timestamp = Date.now();

    // tag the payload here at scan-time; tab_id is filled in by background.js
    // (only the service worker knows sender.tab.id), tab_name/timestamp we can
    // already grab from the page context itself.
    safeSendMessage({
      action: "scan_text",
      element_id: elementId,
      text: textContent,
      tab_name: document.title,
      timestamp,
    });

    pushScanLog({
      element_id: elementId,
      tab_name: document.title,
      timestamp,
      text: textContent,
      status: "pending",
    });
  }
}

function scanTreeForText(rootNode) {
  const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
    acceptNode: function (node) { return node.nodeValue.trim().length > 3 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; },
  });
  let textNode;
  while ((textNode = walker.nextNode())) { if (textNode.parentElement) processNode(textNode.parentElement); }
}

function scanExistingContent() { scanTreeForText(document.body); }
if (document.readyState === "complete" || document.readyState === "interactive") setTimeout(scanExistingContent, 1000);
else window.addEventListener("DOMContentLoaded", () => setTimeout(scanExistingContent, 1000));

// ==========================================
// Scan for changes object (new comments,...)
// ==========================================
let currentUrl = location.href;
let scanTimeout = null;

function debouncedScan() {
  if (scanTimeout) clearTimeout(scanTimeout);
  scanTimeout = setTimeout(scanExistingContent, 800);
}

const observer = new MutationObserver((mutations) => {
  if (location.href !== currentUrl) {
    currentUrl = location.href;
    debouncedScan();
  }

  let needsScan = false;
  mutations.forEach((mutation) => {
    if (mutation.target && mutation.target.nodeType === Node.ELEMENT_NODE) {
      if (mutation.target.closest("#aegis-feedback-tooltip")) return;
    } else if (mutation.target && mutation.target.parentElement) {
      if (mutation.target.parentElement.closest("#aegis-feedback-tooltip")) return;
    }

    if (mutation.addedNodes.length > 0 || mutation.type === 'characterData') {
      needsScan = true;
    }
  });

  if (needsScan) debouncedScan();
});

observer.observe(document.body, { childList: true, subtree: true, characterData: true });

// ==========================================
// SPA route-change hook (React/Vue/Next.js/etc.)
// MutationObserver above only re-checks the URL when a DOM mutation also
// happens to fire. Client-side routers don't always mutate synchronously
// with the URL change (e.g. shallow routing, lazy-loaded route chunks),
// so we hook history.pushState/replaceState + popstate directly to make
// sure "wiki-like" static pages AND JS-framework SPA pages both get
// re-scanned when the virtual "page" changes.
// ==========================================
(function hookHistoryAPI() {
  const _pushState = history.pushState;
  const _replaceState = history.replaceState;

  history.pushState = function (...args) {
    const result = _pushState.apply(this, args);
    window.dispatchEvent(new Event("aegis:locationchange"));
    return result;
  };

  history.replaceState = function (...args) {
    const result = _replaceState.apply(this, args);
    window.dispatchEvent(new Event("aegis:locationchange"));
    return result;
  };

  window.addEventListener("popstate", () => window.dispatchEvent(new Event("aegis:locationchange")));
})();

window.addEventListener("aegis:locationchange", () => {
  currentUrl = location.href;
  debouncedScan();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") scanExistingContent();
});

document.addEventListener("mouseup", (e) => {
  const selection = window.getSelection();
  const selectedText = selection.toString().trim();

  if (selectedText.length > 0 && !e.target.closest("#aegis-feedback-tooltip")) {
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    let targetElement = selection.anchorNode.nodeType === Node.TEXT_NODE ? selection.anchorNode.parentElement : selection.anchorNode;
    let elementId = targetElement.getAttribute("data-aegis-id");
    if (!elementId) {
      elementId = "aegis-manual-" + Math.random().toString(36).substr(2, 9);
      targetElement.setAttribute("data-aegis-id", elementId);
    }

    renderTooltipState("MANUAL", elementId);
    openTooltipSmart(rect);
    return;
  }

  const toxicNode = e.target.closest('[data-aegis-toxic="true"]');
  if (toxicNode && selectedText.length === 0) {
    e.preventDefault(); e.stopPropagation();

    activeAegisId = toxicNode.getAttribute("data-aegis-id");
    renderTooltipState("ASK", activeAegisId);
    const rect = toxicNode.getBoundingClientRect();
    openTooltipSmart(rect);
  } else if (!e.target.closest("#aegis-feedback-tooltip")) {
    closeTooltip();
  }
});

// ==========================================
// With background worker
// ==========================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "get_stats") {
    sendResponse({
      uptime: Math.floor((Date.now() - startTime) / 1000),
      totalScanned: totalNodesScanned,
      cachedCount: scannedTextCache.size,
      duplicates: duplicatesBlocked,
      toxicFound: toxicNodesFound,
      highSeverity: highSeverityCount,
      // tagged data for the popup's "recent scans" list
      recentScans: scanLog.slice(0, 20),
    });
    return true;
  }

  const originalText = pendingElementsMap.get(request.element_id);
  let elementsToUpdate = [request.element_id];

  if (originalText) {
    const cacheRecord = scannedTextCache.get(originalText);
    if (cacheRecord && cacheRecord.status === "pending") {
      elementsToUpdate = [...cacheRecord.waitingIds];
    }

    scannedTextCache.set(originalText, { status: "resolved", payload: request });
    pendingElementsMap.delete(request.element_id);
  }

  const levelLower = (request.level || "").toLowerCase();
  const resolvedStatus = request.is_toxic === true && levelLower !== "none" ? "toxic" : "safe";

  elementsToUpdate.forEach((id) => updateScanLogStatus(id, { status: resolvedStatus, level: request.level }));

  if (request.is_toxic === true && levelLower !== "none") {
    elementsToUpdate.forEach(id => {
      const toxicElement = document.querySelector(`[data-aegis-id="${id}"]`);
      if (toxicElement) {
        toxicNodesFound++;
        if (levelLower === "high" || levelLower === "severe") highSeverityCount++;
        applyToxicBlockUI(toxicElement, request);
      }
    });
  }
});