from fastapi import FastAPI, WebSocket, WebSocketDisconnect
import uvicorn
import json
from domain import OnnxConnection, DigestedMessage
from handler import process_message
import asyncio

import os
import sys


# for testing purpose

# Ensure the shared `steam/model` package is importable from this daemon folder
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.normpath(os.path.join(BASE_DIR, "model"))
if MODEL_DIR not in sys.path:
    sys.path.insert(0, MODEL_DIR)

import onnxruntime as ort
import numpy as np
from transformers import AutoTokenizer
from get_action import matching

# CONFIG
MODEL_PATH = os.path.join(MODEL_DIR, "phobert_hate.onnx")
MAX_LEN = 64

# Load ONNX model
tokenizer = AutoTokenizer.from_pretrained("vinai/phobert-base")
ort_session = ort.InferenceSession(MODEL_PATH)
def predict_PhoBERT(text):
    # Tokenize input text
    encoded = tokenizer(
        text,
        padding="max_length",
        truncation=True,
        max_length=MAX_LEN,
        return_tensors="np"
    )

    # Prepare inputs for ONNX model
    ort_inputs = {
        "input_ids": encoded["input_ids"].astype(np.int64),
        "attention_mask": encoded["attention_mask"].astype(np.int64)
    }

    # Run inference
    output = ort_session.run(None, ort_inputs)[0]

    # print(f"\n[LOG][ONNX] Raw output: {output}\n")

    # Get prediction (assuming binary classification with sigmoid output)
    # cls_pred = int(output[0][0] > 0.5)

    # return cls_pred
    try:
        # take the first input (the sentence itself)
        # extract the first token (#CLS - whole thing)
        # and first property (score)
        sentence_score = output[0][0][0].item()

        print(f"\n[LOG][ONNX] Final score: {sentence_score}")

        if sentence_score > 0.5:
            return 1
        else:
            return 0
        
    except ValueError:
        print(f"\n[FATAL] Model output shape mismatch! Raw ONNX output shape: {output.shape}")
        return 0


app = FastAPI()

@app.websocket("/scan")
async def websocket_connection(websocket: WebSocket):
    await websocket.accept()
    print("\n[INFO][+] Browser extension successfully connected via FastAPI!")

    onnx_conn = OnnxConnection(websocket)

    try:
        while True:
            raw_payload = await websocket.receive_text()

            if raw_payload == "ping":
                continue

            try:
                payload_dict = json.loads(raw_payload)
                msg = DigestedMessage(**payload_dict)
                # msg.text = "Hôm này trời đẹp lắm"

                print(f"\n[DEBUG][+] Receive content from tab {msg.tab_id}, element {msg.element_id}: '{msg.text}'")

                asyncio.create_task(process_message(msg, onnx_conn, predict_PhoBERT, matching))
            except Exception as e:
                print("\n[INFO][-] Disconnected with browser extension.")
                
    except WebSocketDisconnect:
        print("\n[INFO][-] Disconnected with browser extension.")



if __name__ == "__main__":
    print("Aegis Python Daemon running on ws://127.0.0.1:8083/scan ...")
    uvicorn.run(app, host="127.0.0.1", port=8083)