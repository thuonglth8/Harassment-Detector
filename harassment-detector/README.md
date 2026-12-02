```text
harassment-detector/
├── daemon/                     # The Go Edge-AI Backend
│   ├── cmd/
│   │   └── server/
│   │       └── main.go         # The entry point (starts WebSockets and loads ONNX)
│   ├── internal/               # Private application code
│   │   ├── ml/                 # ONNX runtime wrappers
│   │   │   ├── nlp.go          # PhoBERT execution logic
│   │   │   └── vision.go       # YOLO execution logic
│   │   ├── segmenter/          # Vietnamese word segmentation logic
│   │   └── ws/                 # WebSocket connection handlers
│   ├── go.mod
│   └── go.sum
│
├── extension/                  
│   ├── manifest.json           # Defines permissions, provide extension information in Chrome.
│   ├── background.js           # Connector to the backend (check the payload format).
│   ├── content.js              # Reads the DOM, sends text/images, blurs toxic elements.
│   ├── popup.html              # The UI for the user to turn the scanner on/off
│   └── popup.js                # The actual script for popup.
│
├── models/                     # The ML Artifacts (Excluded from Git)
│   ├── backend.py      
│   └── get_action.py
│   └── PhoBERT_HOS.ipynb
│   └── export_onnx.ipynb
│   └── phobert_hate.onnx
│   └── phobert_hate.onnx
│   └── requirement.txt
│   └── toxic_dataset_full.csv
│   └── toxic_dataset_full.excel      
│
├── scripts/                    # Automation and MLOps
│   ├── export_phobert.py       # The Hugging Face ONNX export script
│   └── build_extension.sh      # Zips the extension for easy Chrome loading
│
├── .gitignore
└── README.md                   # Formatted with 'Argument Reference' and 'Attribute Reference' sections
```

![Architecture](architecture.png)

Currently, the goal is: the extension captures all the changes (for simplify, we will ignore the header, footer and several not-so-important tags), then parse them with the on-machine-long-running program (a.k.a the Daemon) to output a result.

- Currently: running (front-end extension)
- Status: back-end 100% empty
- First test result: quite good, but:
    - Duplicated detections.
    - Speed.
    - Can only detect "hard-coded" (but for test, it's okay)

- Next steps:
    - Cache words.
    - Explicit choose tags.
    - Maybe apply manual logic about text length? Since the harassment should be from 1-4 consecutive words?

Status: Extensions prototype and dummy test script are done.

- Link to the documentation of extension [Here](extension/README.md)
- Link to the documentation of test script [Here](test/README.md)