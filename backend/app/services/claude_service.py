import os
import json
import httpx
from dotenv import load_dotenv
from app.db.session import AsyncSessionLocal
from app.db.models import Meeting, Summary, Flashcard, Task

load_dotenv()

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = "claude-haiku-5-5"  # cheap + fast for structured output


async def generate_meeting_insights(meeting_id: str, full_transcript: str) -> None:
    """
    Single Claude API call after meeting ends.
    Generates summary, flashcards, and action items.
    Saves everything to DB.
    """
    print(f"Generating insights for meeting {meeting_id}...")

    prompt = f"""You are analyzing a meeting transcript. Extract insights in JSON format.

Transcript:
{full_transcript}

Return ONLY valid JSON with this exact structure:
{{
    "summary": "3-4 sentence overview of what was discussed",
    "key_decisions": ["decision 1", "decision 2"],
    "flashcards": [
        {{"question": "...", "answer": "..."}},
        {{"question": "...", "answer": "..."}}
    ],
    "action_items": [
        {{"task": "...", "owner": "unknown", "due": null}},
        {{"task": "...", "owner": "unknown", "due": null}}
    ]
}}

Rules:
- summary: 3-4 sentences, factual
- flashcards: 5-8 cards covering key concepts discussed
- action_items: only if explicitly mentioned, else empty list
- key_decisions: only clear decisions made, else empty list
- Return ONLY the JSON object, no markdown, no explanation"""

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": ANTHROPIC_API_KEY,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": CLAUDE_MODEL,
                    "max_tokens": 2000,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            response.raise_for_status()
            data = response.json()
            raw = data["content"][0]["text"].strip()

            # Strip markdown fences if present
            if raw.startswith("```"):
                raw = raw.split("```")[1]
                if raw.startswith("json"):
                    raw = raw[4:]
            raw = raw.strip()

            insights = json.loads(raw)

    except Exception as e:
        print(f"Claude API error: {e}")
        return

    # Save to DB
    try:
        async with AsyncSessionLocal() as db:
            import uuid as _uuid

            # Save summary
            summary_text = insights.get("summary", "")
            if summary_text:
                db.add(
                    Summary(
                        meeting_id=_uuid.UUID(meeting_id),
                        content=summary_text,
                        model_used=CLAUDE_MODEL,
                    )
                )

            # Save flashcards
            for fc in insights.get("flashcards", []):
                if fc.get("question") and fc.get("answer"):
                    db.add(
                        Flashcard(
                            meeting_id=_uuid.UUID(meeting_id),
                            question=fc["question"],
                            answer=fc["answer"],
                        )
                    )

            # Save action items as tasks
            for item in insights.get("action_items", []):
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

            # Save key decisions as tasks too
            for decision in insights.get("key_decisions", []):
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
            print(f"Insights saved for meeting {meeting_id}")

    except Exception as e:
        print(f"DB save error for insights: {e}")
