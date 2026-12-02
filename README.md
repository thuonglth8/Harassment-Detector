# SafeHer Voice – Vietnamese Online Harassment Detector

SafeHer Voice is a hackathon prototype built for the STEAM competition. It helps people spot harassment on the web pages they read.

## Overview

**In plain words:** you install a Chrome extension and start a small program on your own computer. While you browse, the extension reads the text on the page (posts, comments, messages) and passes it to that program. The program uses an AI model to decide whether each piece of text is harmful. Harmful text is then highlighted on the page. The most serious cases are blurred, and a tooltip explains what kind of harassment it is and what you could do about it. All analysis happens on your own machine. Page text is never sent to a cloud service.

**Technically:**

- A Manifest V3 Chrome extension scrapes visible text nodes from the DOM. It deduplicates them and streams them over a WebSocket to a local Python daemon.
- The daemon is built with FastAPI and runs a fine-tuned PhoBERT model (a Vietnamese language model) through ONNX Runtime to flag the text as toxic or safe.
- When the model flags a text, a dictionary-based matcher assigns it a harassment type, a severity level and a suggested action. The verdict goes back to the extension, which updates the page.

The target language is **Vietnamese**.

## Features

### Browser extension (`harassment-detector/extension/`)

- **Full-page and live scanning.** The extension sweeps the page about 1 s after it loads. After that it re-scans, debounced by 800 ms, whenever:
  - the DOM changes (`MutationObserver`)
  - a single-page app changes route (it hooks `history.pushState`, `history.replaceState` and `popstate`)
  - the tab becomes visible again
- **Noise filtering.** The extension skips:
  - `HEADER`, `NAV`, `FOOTER`, `SCRIPT`, `STYLE`, `NOSCRIPT`, `SVG`, `BUTTON`, `INPUT` and `TEXTAREA` elements
  - editable content
  - text without letters, and very short fragments
  - text shorter than 4 or longer than 1999 characters
  - timestamps and common Vietnamese social-media UI strings (for example "thông báo", "chia sẻ", "bình luận")
- **Deduplication cache.** Identical text is sent to the daemon only once. If the same text appears again while the first request is still pending, the new element waits for that answer. Once the answer arrives, it is reused for every repeat of the text.
- **Visual flagging.** Toxic elements get a dotted underline and a tinted background: orange for low and medium severity, red for high. Elements whose suggested action is `report` are also blurred. Hovering shows the type, severity, score and suggestion.
- **Interactive tooltip.** Clicking a flagged element opens a panel that:
  - shows the detected type, severity and score
  - shows the suggested action or a suggested auto-reply
  - lets the user blur the content, or rate its toxicity on a 0–100 slider
- **Manual selection tooltip.** Selecting any text opens a "Scan with AI / Report as Toxic" panel. See [Limitations](#limitations) for what this currently does.
- **Popup dashboard.** Clicking the extension icon opens a popup that polls the active tab every second. It shows session uptime, the number of nodes scanned and the 20 most recent scans, each with its tab title, text, time and a pending/safe/toxic badge.
- **Resilient connection.** The background service worker reconnects to the daemon with exponential backoff (1 s up to 30 s). It sends a `ping` every 25 s to keep the socket alive.

### Local daemon (`harassment-detector/daemon/py_backend/`)

- WebSocket endpoint `ws://127.0.0.1:8083/scan`, bound to localhost only.
- Each incoming message is validated with Pydantic and processed as its own `asyncio` task. Replies to one connection are sent one at a time through an `asyncio.Lock`.
- **Stage 1 – AI classification.** The text is tokenized with the `vinai/phobert-base` tokenizer (max 64 tokens) and run through `phobert_hate.onnx`. If the score at the first output position is above 0.5, the text is flagged as toxic.
- **Stage 2 – dictionary scoring.** This stage runs only when the model flags the text. It matches the text against a 60-entry Vietnamese dictionary (`toxic_dataset_full.xlsx`). Matching is case-insensitive and longest-phrase-first, and overlapping matches are not counted twice. The dictionary has six categories with 10 entries each:
  - `threat`
  - `sexual_harassment`
  - `identity_attack`
  - `insult`
  - `body_shaming`
  - `general_toxicity`

  Each entry has a level, worth points: `low` = 1, `medium` = 2, `high` = 3. Then:
  - `score` is the sum of the matched entries' points.
  - `level` is the highest level among the matches.
  - `type` is the most serious category found, in the order listed above.
  - `action` depends on the score:

    | Score | Action |
    |---|---|
    | 3 or more | `report` |
    | 2 | `reply - …` with a ready-made polite Vietnamese reply |
    | 1 | `ignore` |
    | 0 (no match) | `none` |
- Every verdict is logged to the console with the tab, text, AI flag, score, level, type and action.

### Model training (`model/`)

- `PhoBERT_HOS.ipynb` fine-tunes `vinai/phobert-base` on the [ViHOS](https://github.com/phusroyal/ViHOS) dataset (Vietnamese Hate and Offensive Spans). The model is a per-token classifier: a linear layer plus sigmoid on top of each hidden state, trained with BCE loss, Adam, `lr=5e-6`, batch size 64 and 50 epochs. After each epoch it reports the span macro-F1 on the dev set.
- `export_onnx.ipynb` loads the trained weights and exports them to `phobert_hate.onnx` (opset 17, inputs `input_ids` and `attention_mask`). It then checks the exported file with ONNX Runtime.

## Tech Stack

| Layer | Technology |
|---|---|
| Browser extension | JavaScript, Chrome Extension Manifest V3 (service worker, content script, popup) |
| Transport | WebSocket (JSON messages) |
| Daemon | Python, FastAPI, Uvicorn, Pydantic, asyncio |
| Inference | ONNX Runtime, Hugging Face `transformers` (PhoBERT tokenizer), NumPy |
| Rule engine | pandas, openpyxl, Python `re` |
| Training | PyTorch, `transformers`, scikit-learn, Jupyter / Google Colab |
| Testing aid | Python `websockets` (mock daemon) |

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Chrome browser"]
        Page["Web page DOM"]
        CS["content.js<br/>scan, filter, cache,<br/>highlight / blur, tooltip"]
        BG["background.js<br/>service worker<br/>WebSocket bridge"]
        Popup["popup.html / popup.js<br/>live stats & recent scans"]
        Page -- "text nodes<br/>(MutationObserver, SPA hooks)" --> CS
        CS -- "scan_text<br/>{element_id, text, tab_name, timestamp}" --> BG
        BG -- "verdict<br/>(chrome.tabs.sendMessage)" --> CS
        CS -- "styles, data-aegis-* attributes" --> Page
        Popup -- "get_stats (every 1 s)" --> CS
    end

    subgraph Daemon["Local Python daemon (127.0.0.1:8083)"]
        WS["main.py<br/>FastAPI /scan WebSocket"]
        H["handler.py<br/>process_message"]
        M["PhoBERT ONNX model<br/>toxic / safe"]
        R["get_action.py<br/>dictionary match<br/>score, level, type, action"]
        D[("toxic_dataset_full.xlsx<br/>60 entries")]
        WS -- "DigestedMessage" --> H
        H --> M
        H --> R
        R --- D
        H -- "OngoingMessage" --> WS
    end

    BG <-- "ws://127.0.0.1:8083/scan<br/>JSON + keep-alive ping" --> WS

    subgraph Training["Offline training (model/)"]
        V[("ViHOS dataset")] --> T["PhoBERT_HOS.ipynb<br/>fine-tune"]
        T --> E["export_onnx.ipynb"]
    end
    E -. "phobert_hate.onnx" .-> M
```

### Message contracts

The extension sends this to the daemon (`DigestedMessage` in `domain.py`):

```json
{
  "tab_id": 123,
  "element_id": "aegis-k3j9x0abc",
  "text": "text scraped from the page",
  "tab_name": "Page title",
  "timestamp": 1735689600000
}
```

`tab_name` and `timestamp` are optional. The string `"ping"` is accepted and ignored.

The daemon replies with this (`OngoingMessage` in `domain.py`):

```json
{
  "tab_id": 123,
  "element_id": "aegis-k3j9x0abc",
  "is_toxic": true,
  "score": 3,
  "level": "high",
  "type": "insult",
  "action": "report"
}
```

## Project Structure

```text
steam/
├── README.md                          # This file
├── harassment-detector/
│   ├── README.md                      # Earlier design notes (describes a planned Go daemon)
│   ├── architecture.png               # Hand-drawn architecture sketch
│   ├── hackathon-steam-her-analyze.excalidraw
│   ├── daemon/
│   │   └── py_backend/
│   │       ├── main.py                # FastAPI app, WebSocket endpoint, ONNX model loading
│   │       ├── handler.py             # Per-message pipeline: model -> dictionary -> reply
│   │       ├── domain.py              # Pydantic message models, lock-protected socket writer
│   │       ├── get_action.py          # Dictionary matcher and scoring rules
│   │       ├── toxic_dataset_full.xlsx  # Toxic phrase dictionary (source of truth)
│   │       └── toxic_dataset_full.csv   # CSV regenerated from the .xlsx at startup
│   ├── extension/
│   │   ├── manifest.json              # MV3 manifest (permissions, scripts, popup)
│   │   ├── background.js              # WebSocket bridge to the daemon
│   │   ├── content.js                 # DOM scanning, caching, highlighting, tooltip UI
│   │   ├── popup.html / popup.js      # Popup dashboard
│   │   └── README.md                  # Extension implementation notes
│   └── test/
│       ├── mock_daemon.py             # Fake daemon for testing the extension without a model
│       ├── tempCodeRunnerFile.py      # Older copy of the mock daemon
│       └── README.md
└── model/
    ├── PhoBERT_HOS.ipynb              # Fine-tuning notebook
    ├── export_onnx.ipynb              # PyTorch -> ONNX export notebook
    ├── backend.py                     # Standalone script: model + dictionary on one sentence
    ├── get_action.py                  # Near-identical copy of the daemon's matcher
    ├── toxic_dataset_full.xlsx / .csv # Same dictionary as the daemon
    └── requirements.txt               # Training dependencies
```

Model artifacts (`*.onnx`, `*.pt`), the cloned ViHOS dataset and `vihos_model_backup/` are excluded by the repository `.gitignore`.

## Build and Run

### Prerequisites

- Python 3.9 or newer (the code uses built-in generic type hints such as `list[dict]`; the bytecode cache in the repo comes from Python 3.10)
- Google Chrome, or another Chromium-based browser that supports Manifest V3
- The exported model file `phobert_hate.onnx` (see [Training the model](#training-the-model-optional))
- Internet access on the first run, to download the `vinai/phobert-base` tokenizer from Hugging Face

### 1. Install the daemon dependencies

The daemon has no requirements file of its own. Install its packages directly:

```bash
cd steam/harassment-detector/daemon/py_backend
python -m venv venv
# Linux / macOS
source venv/bin/activate
# Windows (PowerShell)
.\venv\Scripts\Activate.ps1

pip install fastapi "uvicorn[standard]" pydantic onnxruntime numpy transformers pandas openpyxl
```

### 2. Place the model

`main.py` loads the model from the `model/` subfolder next to it:

```text
steam/harassment-detector/daemon/py_backend/model/phobert_hate.onnx
```

Create that folder and copy `phobert_hate.onnx` into it.

### 3. Start the daemon

```bash
cd steam/harassment-detector/daemon/py_backend
python main.py
```

The daemon listens on `ws://127.0.0.1:8083/scan`. At startup it regenerates `toxic_dataset_full.csv` from `toxic_dataset_full.xlsx`.

### 4. Load the extension

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select `steam/harassment-detector/extension/`.
4. Open or refresh any web page. When the extension connects, the daemon console prints `Browser extension successfully connected via FastAPI!`, and each scanned text is logged with its verdict.

The extension keeps trying to reconnect, so the daemon and the browser can be started in either order.

### Training the model (optional)

```bash
cd steam/model
git clone https://github.com/phusroyal/ViHOS.git
pip install -r requirements.txt
```

1. Run `PhoBERT_HOS.ipynb`. It trains for 50 epochs and saves the weights to `./vihos_model_backup/model.pt`. Optional cells also save a copy to Google Drive.
2. Run `export_onnx.ipynb`. This notebook was written for Google Colab and reads and writes under `/content/drive/MyDrive/`. To run it elsewhere, change `MODEL_DIR` and `ONNX_PATH` to local paths.
3. Copy the resulting `phobert_hate.onnx` into the daemon as described in step 2.

`requirements.txt` includes `tensorflow` and `tensorflow-cuda`. They are used only to turn on GPU memory growth in the training notebook, and the daemon does not need them.

## Testing

The project has **no automated test suite**. Testing so far has been manual:

- **Extension without the model.** `test/mock_daemon.py` is a stand-in daemon on the same address (`ws://127.0.0.1:8083`). It flags any text that contains the word "toxic" and needs only `pip install websockets`.

  ```bash
  cd steam/harassment-detector/test
  python mock_daemon.py
  ```

  Then load the extension and open a page that contains the word "toxic". That element should be highlighted. The mock's reply has no `level`, `type`, `score` or `action`, so the tooltip shows default values. `test/README.md` mentions port 8080, but the script actually uses 8083.

- **Model and dictionary without the browser.** `model/backend.py` loads `phobert_hate.onnx` from `model/`, runs the two-stage check on one hard-coded sentence and prints the result.

  ```bash
  cd steam/model
  python backend.py
  ```

- **End to end.** Run the real daemon, browse pages with Vietnamese content and check the daemon's console log against what the page shows.

## Limitations

- **Model output vs. training objective.** The model was trained to label each token, marking which words are offensive. The daemon reads only the output at the first position (`output[0][0][0]`) and uses it as a score for the whole sentence. Also, the training notebook pads or truncates the ViHOS word-level labels to 64 positions without lining them up with PhoBERT's sub-word tokens.
- **Small, substring-based dictionary.** Type, level and action come from only 60 phrases. Matching is by plain substring without word boundaries, so a short phrase can match inside a longer, unrelated word. If the model flags a text but no phrase matches, the reply has `is_toxic: true` with level `none`, and the extension treats that as safe.
- **Vietnamese only.** Inputs are capped at 64 tokens, and longer texts are truncated.
- **Manual scan is a placeholder.** "Scan with AI" sends a `manual_scan` message that `background.js` does not handle. The result shown in the tooltip comes from a local check for the word "toxic".
- **Feedback is not stored.** The tooltip's blur and score buttons send `send_feedback` messages, but nothing receives them, so the feedback is neither persisted nor used for retraining.
- **Popup counters.** The "Threats Blocked" and "High Severity" cards in the popup are never filled in by `popup.js`. They always show 0, even though the content script tracks both numbers.
- **Offline behaviour.** If the daemon is not connected, scan requests are dropped rather than queued. Those texts stay marked as pending in the cache for the rest of the page session and are not retried.
- **Blocking inference.** ONNX inference runs synchronously inside the async handler, so it blocks the event loop while it runs. Every message is processed on its own; there is no batching.
- **No authentication or origin check** on the local WebSocket. Any local process can connect to it.
- **Broad permissions.** The extension runs on `<all_urls>`. It also injects a Google Fonts stylesheet import into every page it runs on.
- **Setup friction.** The daemon has no `requirements.txt`. The ONNX model is not in the repository and has to be produced with the notebooks. The export notebook assumes Google Colab paths.

## Future Work

- Turn the model into a real sentence classifier (or align span labels with sub-word tokens). Then use the per-token output to highlight only the offensive words instead of the whole element.
- Grow the dictionary and match on word boundaries. Handle accent-free Vietnamese spellings.
- Send `manual_scan` and `send_feedback` through the daemon. Store user feedback so it can be used to evaluate and retrain the model.
- Fill in the missing popup counters and add an on/off switch for scanning.
- Queue or retry scan requests while the daemon is offline.
- Run inference in a worker thread or batch requests. Add an origin check to the WebSocket endpoint.
- Add a `requirements.txt` for the daemon, unit tests for `get_action.py` and the message models, and an automated test that runs the extension against `mock_daemon.py`.
- Make the export notebook runnable outside Colab, and document how to measure the model's accuracy on the ViHOS test split.
