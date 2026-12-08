import os
import json
import uuid as _uuid
from groq import AsyncGroq
from dotenv import load_dotenv
from sqlalchemy import select
from app.db.session import AsyncSessionLocal
from app.db.models import Meeting, Summary, Flashcard, Task, Speaker

load_dotenv()

client = AsyncGroq(api_key=os.getenv("GROQ_API_KEY", ""))
MODEL = "openai/gpt-oss-120b"


async def _get_meeting_context(meeting_id: str):
    """Get transcript, speaker names, duration for a meeting."""
    async with AsyncSessionLocal() as db:
        meeting = await db.get(Meeting, _uuid.UUID(meeting_id))
        if not meeting:
            return None, [], 0

        result = await db.execute(
            select(Speaker).where(Speaker.meeting_id == _uuid.UUID(meeting_id))
        )
        speakers = result.scalars().all()
        speaker_names = [
            s.name if s.name else f"Speaker {s.speaker_index}"
            for s in sorted(speakers, key=lambda x: x.speaker_index)
        ]
        duration_minutes = round((meeting.duration_seconds or 0) / 60, 1)
        return meeting.full_transcript, speaker_names, duration_minutes


async def _call_groq(prompt: str) -> dict:
    """Call Groq and parse JSON response."""
    response = await client.chat.completions.create(
        model=MODEL,
        messages=[{"role": "user", "content": prompt}],
        temperature=0.3,
        max_tokens=2000,
    )
    raw = response.choices[
        0
    ].message.content.strip()  # pyright: ignore[reportOptionalMemberAccess]
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


# ── Summary ───────────────────────────────────────────────────


async def generate_summary(meeting_id: str) -> str | None:
    """Generate and save summary. Returns summary text or None on error."""
    # Check if already exists
    async with AsyncSessionLocal() as db:
        existing = await db.execute(
            select(Summary).where(Summary.meeting_id == _uuid.UUID(meeting_id))
        )
        if existing.scalar_one_or_none():
            print(f"Summary already exists for {meeting_id}")
            return None

    transcript, speaker_names, duration = await _get_meeting_context(meeting_id)
    if not transcript:
        return None

    prompt = f"""Analyze this meeting transcript and return ONLY valid JSON, no markdown:

Meeting duration: {duration} minutes
Speakers: {", ".join(speaker_names)}

Transcript:
{transcript}

Return:
{{
    "summary": "3-4 sentences covering what was discussed, decided, and next steps. Mention speaker names where relevant."
}}"""

    try:
        result = await _call_groq(prompt)
        summary_text = result.get("summary", "")
        if not summary_text:
            return None

        async with AsyncSessionLocal() as db:
            db.add(
                Summary(
                    meeting_id=_uuid.UUID(meeting_id),
                    content=summary_text,
                    model_used=MODEL,
                )
            )
            await db.commit()
        print(f"Summary saved for {meeting_id}")
        return summary_text

    except Exception as e:
        print(f"Summary generation error: {e}")
        return None


# ── Flashcards ────────────────────────────────────────────────


async def generate_flashcards(meeting_id: str) -> list:
    """Generate and save flashcards. Returns list or empty on error."""
    # Check if already exist
    async with AsyncSessionLocal() as db:
        existing = await db.execute(
            select(Flashcard).where(Flashcard.meeting_id == _uuid.UUID(meeting_id))
        )
        if existing.scalars().first():
            print(f"Flashcards already exist for {meeting_id}")
            return []

    transcript, speaker_names, duration = await _get_meeting_context(meeting_id)
    if not transcript:
        return []

    prompt = f"""Analyze this meeting transcript and return ONLY valid JSON, no markdown:

Transcript:
{transcript}

Return:
{{
    "flashcards": [
        {{"question": "...", "answer": "..."}},
        {{"question": "...", "answer": "..."}}
    ]
}}

Rules:
- 5-8 flashcards covering key concepts, decisions, or facts from the meeting
- Questions should test understanding, not trivial recall
- Answers should be concise and clear"""

    try:
        result = await _call_groq(prompt)
        cards = result.get("flashcards", [])

        async with AsyncSessionLocal() as db:
            for fc in cards:
                if fc.get("question") and fc.get("answer"):
                    db.add(
                        Flashcard(
                            meeting_id=_uuid.UUID(meeting_id),
                            question=fc["question"],
                            answer=fc["answer"],
                        )
                    )
            await db.commit()
        print(f"Flashcards saved for {meeting_id}")
        return cards

    except Exception as e:
        print(f"Flashcard generation error: {e}")
        return []


# ── Tasks + Decisions ─────────────────────────────────────────


async def generate_tasks(meeting_id: str) -> list:
    """Generate and save action items + decisions. Returns list or empty on error."""
    # Check if already exist
    async with AsyncSessionLocal() as db:
        existing = await db.execute(
            select(Task).where(Task.meeting_id == _uuid.UUID(meeting_id))
        )
        if existing.scalars().first():
            print(f"Tasks already exist for {meeting_id}")
            return []

    transcript, speaker_names, duration = (
        await _call_groq.__func__ if False else (await _get_meeting_context(meeting_id))
    )
    if not transcript:
        return []

    prompt = f"""Analyze this meeting transcript and return ONLY valid JSON, no markdown:

Speakers: {", ".join(speaker_names)}

Transcript:
{transcript}

Return:
{{
    "action_items": [
        {{"task": "specific action", "owner": "speaker name or unknown", "due": null}}
    ],
    "key_decisions": [
        "decision text"
    ]
}}

Rules:
- action_items: only explicit commitments ("I will...", "Let's...", "Can you...")
- key_decisions: only clear group agreements
- owner should match speaker names: {", ".join(speaker_names)}
- Empty lists are fine if none exist"""

    try:
        result = await _call_groq(prompt)

        async with AsyncSessionLocal() as db:
            for item in result.get("action_items", []):
                if item.get("task"):
                    db.add(
                        Task(
                            meeting_id=_uuid.UUID(meeting_id),
                            type="action_item",
                            status="pending",
                            payload={
                                "task": item["task"],
                                "owner": item.get("owner", "unknown"),
                                "due": item.get("due"),
                            },
                        )
                    )
            for decision in result.get("key_decisions", []):
                if decision:
                    db.add(
                        Task(
                            meeting_id=_uuid.UUID(meeting_id),
                            type="decision",
                            status="noted",
                            payload={"decision": decision},
                        )
                    )
            await db.commit()
        print(f"Tasks saved for {meeting_id}")
        return result.get("action_items", [])

    except Exception as e:
        print(f"Tasks generation error: {e}")
        return []


# ── Keep this for backward compatibility with websocket.py ────


async def generate_meeting_insights(meeting_id: str, full_transcript: str) -> None:
    """Called after recording ends — just triggers summary silently."""
    await generate_summary(meeting_id)
