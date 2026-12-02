// popup.js - Polls the content script for real-time telemetry

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function formatTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function renderScanLog(items) {
    const container = document.getElementById('scan-log');
    if (!items || items.length === 0) {
        container.innerHTML = '<div class="empty-log">No data yet...</div>';
        return;
    }

    container.innerHTML = items.map((item) => {
        const badgeClass = item.status === 'toxic' ? 'badge-toxic' : (item.status === 'safe' ? 'badge-safe' : 'badge-pending');
        const badgeText = item.status || 'pending';
        return `
            <div class="scan-item">
                <div class="scan-item-meta">
                    <span class="scan-item-tab" title="${escapeHtml(item.tab_name || '')}">${escapeHtml(item.tab_name || 'Untitled tab')}</span>
                    <span class="badge ${badgeClass}">${badgeText}</span>
                </div>
                <div class="scan-item-text">${escapeHtml(item.text || '')}</div>
                <div class="scan-item-time">${formatTime(item.timestamp)}</div>
            </div>
        `;
    }).join('');
}

function updateStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];

        // Security Check: Chrome blocks extensions on system pages
        if (!activeTab || activeTab.url.startsWith("chrome://") || activeTab.url.startsWith("edge://")) {
            document.getElementById('uptime').innerText = "N/A";
            return;
        }

        // Send ping to content.js asking for the numbers
        chrome.tabs.sendMessage(activeTab.id, { action: "get_stats" }, (response) => {
            // Catch disconnected tabs gracefully (prevents console errors)
            if (chrome.runtime.lastError) {
                return;
            }

            // Populate HTML using the exact IDs from popup.html
            if (response) {
                document.getElementById('uptime').innerText = response.uptime + "s";
                document.getElementById('scanned').innerText = response.totalScanned;
                document.getElementById('cached').innerText = response.cachedCount;
                renderScanLog(response.recentScans);
            }
        });
    });
}

// Start the UI lifecycle
document.addEventListener('DOMContentLoaded', () => {
    // Fetch immediately on click
    updateStats();

    // Poll for live updates every 1 second
    setInterval(updateStats, 1000);
});