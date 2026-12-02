import asyncio
import websockets
import json

async def mock_scan(websocket):
    print("\n[INFO] Browser Extension Connected!")
    try:
        async for message in websocket:
            data = json.loads(message)

            tab_id = data.get("tab_id", "UNKNOWN")
            element_id = data.get("element_id", "UNKNOWN")
            scraped_text = data.get("text", "")

            print(f"[Tab {tab_id}] Tag: {element_id} -> '{scraped_text}'")

            is_toxic = "toxic" in data['text'].lower()
            
            if is_toxic:
                print(f"[WARN] Flagged as toxic! Sending blur command for element {data['element_id']}")
            
            reply = {
                "is_toxic": is_toxic,
                "tab_id": data.get("tab_id", 0), 
                "element_id": data.get("element_id", "")
            }
            await websocket.send(json.dumps(reply))
    except websockets.exceptions.ConnectionClosed:
        print("[INFO] Brower Extension Disconnected.")

async def main():
    async with websockets.serve(mock_scan, "127.0.0.1", 8083):
        print("Mock AI Daemon running on ws://127.0.0.1:8083...")
        await asyncio.Future()

if __name__ == "__main__":
    asyncio.run(main())