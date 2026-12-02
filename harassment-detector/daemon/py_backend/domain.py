import asyncio
from typing import Optional
from pydantic import BaseModel
from fastapi import WebSocket

class DigestedMessage(BaseModel):
    tab_id: int
    element_id: str
    text: str
    # tagged by the FE at scan-time (content.js / background.js).
    # Optional + defaulted so older extension builds without these fields
    # don't break the socket contract.
    tab_name: Optional[str] = None
    timestamp: Optional[int] = None  # epoch ms

class OngoingMessage(BaseModel):
    tab_id: int
    element_id: str
    is_toxic: bool
    score: int
    level: str
    type: str
    action: str

class OnnxConnection:
    def __init__(self, websocket: WebSocket):
        self.websocket = websocket
        self.lock = asyncio.Lock()

    async def write_data(self, data: OngoingMessage):
        async with self.lock:
            await self.websocket.send_json(data.model_dump())