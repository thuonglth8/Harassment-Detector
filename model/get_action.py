import pandas as pd
import re
import os


#Convert Excel to CSV
def excel_to_csv(xlsx_path: str, csv_path: str) -> None:
    df = pd.read_excel(xlsx_path, engine='openpyxl')
    df.to_csv(csv_path, index=False, encoding='utf-8-sig')

# Load word list from CSV
def load_toxic_words(csv_path: str) -> list[dict]:
    df = pd.read_csv(csv_path, encoding='utf-8-sig')
    return (
        df.rename(columns={'Tu': 'word', 'Muc_do': 'level', 'Phan_loai': 'type'})[
            ['word', 'level', 'type']
        ]
        .to_dict('records')
    )

# Constants
SCORE_MAP = {'low': 1, 'medium': 2, 'high': 3}

TYPE_PRIORITY = {
    'threat': 0,
    'sexual_harassment': 1,
    'identity_attack': 2,
    'insult': 3,
    'body_shaming': 4,
    'general_toxicity': 5,
}

# Detect toxic words (longest-match, no overlaps) 
def detect_toxic_words(text: str, toxic_words: list[dict]) -> list[dict]:
    """
    Scan text and return matched entries.
    Longer phrases take priority to avoid double-counting substrings.
    """
    text_lower = text.lower()
    # Sort by phrase length desc so longer matches win
    sorted_words = sorted(toxic_words, key=lambda e: len(e['word']), reverse=True)

    covered_spans: list[tuple[int, int]] = []
    matched: list[dict] = []

    for entry in sorted_words:
        word = entry['word'].lower()
        for m in re.finditer(re.escape(word), text_lower):
            start, end = m.start(), m.end()
            # Skip if this span overlaps an already-covered region
            if any(s <= start < e or s < end <= e for s, e in covered_spans):
                continue
            covered_spans.append((start, end))
            matched.append(entry)
            break  # Count each dictionary word once per sentence

    return matched


# ─── 5. get_action ────────────────────────────────────────────────────────────
def get_action(words: list[str], toxic_words: list[dict]) -> dict:
    """
    Input : list of toxic words already detected, e.g. ['béo', 'vl']
    Output: {score, level, type, matched}

    score : sum of individual word scores (low=1, medium=2, high=3)
    level : based on the highest-scoring word found
    type  : highest-priority type across all matched words
    """
    if not words:
        return {'score': 0, 'level': 'none', 'type': 'none', 'action': 'none'}

    words_lower = [w.lower() for w in words]
    matched_entries: list[dict] = []

    for entry in toxic_words:
        if entry['word'].lower() in words_lower:
            matched_entries.append(entry)

    if not matched_entries:
        return {'score': 0, 'level': 'none', 'type': 'none', 'action': 'none'}

    total_score = sum(SCORE_MAP.get(e['level'], 0) for e in matched_entries)
    best_type = min(matched_entries, key=lambda e: TYPE_PRIORITY.get(e['type'], 99))['type']
    max_level_score = max(SCORE_MAP.get(e['level'], 0) for e in matched_entries)
    level = {1: 'low', 2: 'medium', 3: 'high'}[max_level_score]

    if total_score >= 3:
        action = "report"
    elif total_score == 2:
        action = "reply - Tôi không thích điều này, bạn hãy sửa lại cách nói chuyện nhé."
    else:
        action = "ignore"

    return {
        'score': total_score,
        'level': level,
        'type': best_type,
        'action': action,
    }


# Full pipeline: raw text → result
def analyze_text(text: str, toxic_words: list[dict]) -> dict:
    matched = detect_toxic_words(text, toxic_words)
    return get_action([e['word'] for e in matched], toxic_words)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
EXCEL_PATH = os.path.join(BASE_DIR, "toxic_dataset_full.xlsx")
CSV_PATH = os.path.join(BASE_DIR, "toxic_dataset_full.csv")
excel_to_csv(EXCEL_PATH, CSV_PATH)

TOXIC_WORDS: list[dict] = load_toxic_words(CSV_PATH)

def matching(text: str) -> dict:
    r = analyze_text(text, TOXIC_WORDS)
    print(f'\nText   : "{text}"')
    print(f'Score  : {r["score"]}')
    print(f'Level  : {r["level"]}')
    print(f'Type   : {r["type"]}')
    print(f'Action : {r["action"]}')
    return r

# Demo
# tests = [
#     'mày bị béo vl',
#     'đồ ngu, cút đi',
#     'hôm nay trời đẹp quá',
#     'con đĩ loại người như mày',
#     'con dien nay beo vl',               
# ]