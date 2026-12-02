import re
import asyncio
from domain import DigestedMessage, OngoingMessage, OnnxConnection

async def process_message(msg: DigestedMessage, onnx_conn: OnnxConnection, predict_fn, matching_fn):
    try:
        
        # function predict
        phobert_result = predict_fn(msg.text)

        # matching regex with the database
        result_matching = matching_fn(msg.text)

        if phobert_result == 1 :
            result_matching = matching_fn(msg.text)
            is_toxic = True
        else:             
            is_toxic = False
            result_matching = {
                'score': 0,
                'level': 'none',
                'type': 'none',
                'action': 'none'
            }
        # logger
        status = "TOXIC" if is_toxic else "SAFE"
        print(f"\n[{status}] Tab: {msg.tab_id} ({msg.tab_name or 'unknown'}) @ {msg.timestamp}")
        print(f"Text    : '{msg.text}'")
        print(f"AI Flag : {phobert_result}")
        print(f"Score   : {result_matching['score']}")
        print(f"Level   : {result_matching['level']}")
        print(f"Type    : {result_matching['type']}")
        print(f"Action  : {result_matching['action']}\n")

        reply = OngoingMessage(
            tab_id=msg.tab_id,
            element_id=msg.element_id,
            is_toxic=is_toxic,
            score=result_matching['score'],
            level=result_matching['level'],
            type=result_matching['type'],
            action=result_matching['action']
        )

        await onnx_conn.write_data(reply)

    except Exception as e:
        print(f"[ERROR] Failed to process message for Tab {msg.tab_id}: {e}")