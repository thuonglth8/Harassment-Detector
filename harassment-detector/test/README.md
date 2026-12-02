# Mock AI Daemon (WebSocket Server)

This Python script implements a fake WebSocket application designed to test browser extensions. It listens on port 8080, parses incoming detection text from the extension, performs basic toxicity labeling, and sends back transformation commands (such as blurring elements).

> [!IMPORTANT]
> **AI Disclaimer:** This content was created by AI, but the coding and underlying logic are not.

---

### Table of Contents
1. [Overview](#overview)
2. [Setup Environment](#setup-environment)
3. [Usage](#usage)
4. [Functional Logic](#functional-logic)

---

### Overview
The `mock_daemon.py` serves as a local backend to simulate an AI processing engine. It allows developers to verify if their browser extension correctly sends scraped data and handles the subsequent JSON response to modify the DOM (e.g., blurring toxic content).

---

### Setup Environment

Follow these steps to configure your local environment and install the required dependencies.

#### 1. Create a Virtual Environment
It is recommended to use a virtual environment to manage dependencies:
```bash
# Navigate to the project directory
cd /path/to/your/project

# Create the virtual environment
python3 -m venv venv

# Activate the environment
# On Linux/macOS:
source venv/bin/activate
# On Windows:
.\venv\Scripts\activate
```

#### 2. Install Necessary Packages
This script requires the `websockets` library. You can install it using the following command:

```bash
pip install websockets asyncio
```
---
### Usage

#### 1. Start the Daemon:
Run the script using Python. It will begin listening for connections on `ws://localhost:8080`.
```Bash
python mock_daemon.py
```
#### 2. Connect the Extension:
Ensure your browser extension is configured to point to the local WebSocket address: `ws://localhost:8080`.

#### 3. Monitor Output:
The terminal will print logs for:

- Successful connections/disconnections.

- Scraped text received from the extension.

- Toxicity flags and blur commands sent back to the client.
---
### Functional Logic

The daemon processes incoming messages with the following workflow:

- Parsing: Receives a JSON message containing `text`, `element_id`, and `tab_id`.

- Labeling: Checks if the word "toxic" exists in the text (case-insensitive).

- Transformation/Output: Returns a JSON object to the extension. If `is_toxic` is true, the extension is expected to trigger a blur effect on the corresponding `element_id`.

Example Response Format:
```JSON
{
    "is_toxic": true,
    "tab_id": 123,
    "element_id": "comment-block-01"
}