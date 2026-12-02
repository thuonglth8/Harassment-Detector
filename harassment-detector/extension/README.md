# Extension - functionality and instruction
---


## 1. Directory structure
```text
├── extension/                  
│   ├── manifest.json           # Defines permissions, provide extension information in Chrome.
│   ├── background.js           # Connector to the backend (check the payload format).
│   ├── content.js              # Reads the DOM, sends text/images, blurs toxic elements.
│   ├── popup.html              # The UI for the user to turn the scanner on/off
│   └── popup.js                # The actual script for popup.
```

`manifest.json` - not so important, defines several rules, which privileges should be granted, also contains the information to check in Chrome extension page. Remeber to systematic versioning before pushing code `<major-minor-tweak>`.

`background.js` - the wrapper, helps the extension to communicate with the websocket (runs by the daemon in the host machine). Also has it own payload format.

`content.js` - contains the logic to scrap the text, using cached to avoid scanning tons of duplicated words and also a small logic to detect "toxicity" in phrases or group of words.

`popup.*` - just the UI, currently displays uptime, how many words was scrapped and how many of them are in cached.

## 2. Logic

### 2.1. Content.js

```text
A website -> scrapped by `content.js`:
                            |___ initial sweep: scan the whole website (statical, dynamical contents,...).
                            |___ mutution sweep: scan each time new nodes (elements) are added.
                            |___ eventListener: also scan if the tab was changed (to make sure we don't miss).
                            |___ blur harassment elements (not work yet, or at least, not tested yet).
```

First one, we need to scan the static content, like, in a post, in a blog from Facebook, Instagram,...
```JavaScript
function scanExistingContent() {
    console.log("[INFO] Running initial sweep first.");
    const elements = document.querySelectorAll(TARGET_SELECTORS); // <---- scan everything in this page
    elements.forEach(processNode);                                // except some useless things: header, footer
}   
```
But the harassment does not only come from "posts", it also can come from messages, then, we have to check the `mutation` things:
```JavaScript
const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
            // Only care about actual elements (like <div> or <span> or <p>)
            if (node.nodeType === Node.ELEMENT_NODE) {

                if (node.matches && node.matches(TARGET_SELECTORS)) {
                    processNode(node)
                }

                else if (node.querySelectorAll) {
                    node.querySelectorAll(TARGET_SELECTORS).forEach(processNode);
                }
            }
        });
    });
});
```

And of course, the core logic for scan lies in the tiny function `processNode(node)`.

The payload format will be:
```JSON
{
    "action": "scan_text",
    "element_id": elementId,
    "text": textContent
}
```
But it is only in the scope of this file, not the one that backend should digest to detect the real "toxicity". 
### 2.2. Background.js

This file handles the connection between the front-end extension and the actually running daemon in the `websocket`. Remember to check and adjust the API endpoint if needed:
```JavaScript
ws://127.0.0.1:8083/scan
```
Also, this one has different payload format:
```JSON
{
    "tab_id": sender.tab_id ? sender.tab.id: null,
    "element_id": request.element_id,
    "text": request.text
}
```
This payload contains the `text` from `content.js`'s output payload in the field `text`, the same can be applied for `element_id` and for better tracking, `tab_id` was added.
