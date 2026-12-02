// bridge connecting background <-------> browser
let socket = null;
let reconnectInterval = 1000;
const MAX_RECONNECT_INTERVAL = 30000;
let pingIntervalId = null;

function connectWebSocket() {
  if (
    socket &&
    (socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  console.log("[SafeHer Voice] Attempting to connect to Python Daemon...");
  socket = new WebSocket("ws://127.0.0.1:8083/scan");

  // Removed the duplicate onopen function and combined them here
  socket.onopen = () => {
    console.log("[SafeHer Voice] Connected to local Python Daemon!");
    reconnectInterval = 1000;

    if (pingIntervalId) clearInterval(pingIntervalId);
    pingIntervalId = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send("ping");
      }
    }, 25000);
  };

  socket.onmessage = (event) => {
    try {
      const response = JSON.parse(event.data);
      if (response.tab_id && response.element_id) {
        chrome.tabs.sendMessage(response.tab_id, response).catch((err) => { });
      }
    } catch (error) {
      console.error("Failed to parse WebSocket message:", error);
    }
  };

  socket.onclose = () => {
    console.log(
      `[SafeHer Voice] Disconnected. Retrying in ${reconnectInterval / 1000}s...`,
    );
    if (pingIntervalId) clearInterval(pingIntervalId);

    setTimeout(connectWebSocket, reconnectInterval);

    reconnectInterval = Math.min(reconnectInterval * 2, MAX_RECONNECT_INTERVAL);
  };

  socket.onerror = (error) => { };
}

connectWebSocket();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "scan_text") {
    const currentTabId = sender.tab && sender.tab.id ? sender.tab.id : 0;

    // Tag the payload: tab_id (only known here, in the service worker),
    // tab_name + timestamp (already tagged by content.js at scan-time,
    // fall back to sender.tab.title / now() just in case).
    const payload = {
      tab_id: currentTabId,
      tab_name: request.tab_name || (sender.tab && sender.tab.title) || "",
      timestamp: request.timestamp || Date.now(),
      element_id: request.element_id,
      text: request.text,
    };

    // Only attempt to send if the tunnel is actually open
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }
});