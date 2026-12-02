import os

import onnxruntime as ort
import numpy as np
from transformers import AutoTokenizer
from get_action import matching

# CONFIG
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "phobert_hate.onnx")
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

    # Get prediction (assuming binary classification with sigmoid output)
    cls_pred = int(output[0][0] > 0.5)

    return cls_pred

# TEST
def predict(text):
    if predict_PhoBERT(text) ==1:
        result_matching = matching(text)
    else:
        result_matching = {
            'score': 0,
            'level': 'none',
            'type': 'none',
            'action': 'none'
        }
    return result_matching
# Demo
# tests = [
#     'mày bị béo vl',
#     'đồ thần kinh dm cút đi',
#     'hôm nay trời đẹp quá',
#     'con đĩ loại người như mày',
#     'con điên này béo vl',               
# ]
if __name__ == "__main__":
    test_text = "Lại Huyền Thương"
    result = predict(test_text)
    print(result)