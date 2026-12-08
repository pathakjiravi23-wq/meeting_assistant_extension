import uuid
from datetime import timezone
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from app.db.session import AsyncSessionLocal
from app.db.models import Meeting, Segment, Speaker, Summary, Flashcard, Task

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


# ── Pydantic schemas ──────────────────────────────────────────


class MeetingListItem(BaseModel):
    id: str
    title: Optional[str]
    started_at: Optional[str]
    ended_at: Optional[str]
    duration_seconds: Optional[int]
    status: str
    speaker_count: int
    segment_count: int


class SegmentOut(BaseModel):
    id: str
    speaker_index: int
    speaker_name: Optional[str]
    text: str
    start_time: float


class SpeakerOut(BaseModel):
    id: str
    speaker_index: int
    name: Optional[str]


class FlashcardOut(BaseModel):
    id: str
    question: str
    answer: str


class TaskOut(BaseModel):
    id: str
    type: str
    status: str
    payload: dict


class MeetingDetail(BaseModel):
    id: str
    title: Optional[str]
    started_at: Optional[str]
    ended_at: Optional[str]
    duration_seconds: Optional[int]
    status: str
    full_transcript: Optional[str]
    summary: Optional[str]
    speakers: list[SpeakerOut]
    segments: list[SegmentOut]
    flashcards: list[FlashcardOut]
    tasks: list[TaskOut]


class RenameMeetingBody(BaseModel):
    title: str


class RenameSpeakerBody(BaseModel):
    name: str


# ── Helpers ───────────────────────────────────────────────────


def fmt_dt(dt) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        from datetime import timezone as _tz

        dt = dt.replace(tzinfo=_tz.utc)
    return dt.isoformat()


# ── GET /api/meetings ─────────────────────────────────────────


@router.get("", response_model=list[MeetingListItem])
async def list_meetings():
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Meeting)
            .where(Meeting.status == "completed")
            .order_by(Meeting.started_at.desc())
            .limit(50)
        )
        meetings = result.scalars().all()

        out = []
        for m in meetings:
            # Count speakers
            sp_result = await db.execute(
                select(func.count()).where(Speaker.meeting_id == m.id)
            )
            speaker_count = sp_result.scalar() or 0

            # Count segments
            seg_result = await db.execute(
                select(func.count()).where(Segment.meeting_id == m.id)
            )
            segment_count = seg_result.scalar() or 0

            out.append(
                MeetingListItem(
                    id=str(m.id),
                    title=m.title,
                    started_at=fmt_dt(m.started_at),
                    ended_at=fmt_dt(m.ended_at),
                    duration_seconds=m.duration_seconds,
                    status=m.status,
                    speaker_count=speaker_count,
                    segment_count=segment_count,
                )
            )

        return out


# ── GET /api/meetings/{id} ────────────────────────────────────


@router.get("/{meeting_id}", response_model=MeetingDetail)
async def get_meeting(meeting_id: str):
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Meeting)
            .options(
                selectinload(Meeting.speakers),
                selectinload(Meeting.segments),
                selectinload(Meeting.summary),
                selectinload(Meeting.flashcards),
                selectinload(Meeting.tasks),
            )
            .where(Meeting.id == uuid.UUID(meeting_id))
        )
        m = result.scalar_one_or_none()
        if not m:
            raise HTTPException(status_code=404, detail="Meeting not found")

        # Build speaker name map
        speaker_map = {s.speaker_index: s.name for s in m.speakers}

        return MeetingDetail(
            id=str(m.id),
            title=m.title,
            started_at=fmt_dt(m.started_at),
            ended_at=fmt_dt(m.ended_at),
            duration_seconds=m.duration_seconds,
            status=m.status,
            full_transcript=m.full_transcript,
            summary=m.summary.content if m.summary else None,
            speakers=[
                SpeakerOut(
                    id=str(s.id),
                    speaker_index=s.speaker_index,
                    name=s.name,
                )
                for s in sorted(m.speakers, key=lambda x: x.speaker_index)
            ],
            segments=[
                SegmentOut(
                    id=str(s.id),
                    speaker_index=s.speaker_index,
                    speaker_name=speaker_map.get(s.speaker_index),
                    text=s.text,
                    start_time=s.start_time,
                )
                for s in sorted(m.segments, key=lambda x: x.start_time)
            ],
            flashcards=[
                FlashcardOut(id=str(f.id), question=f.question, answer=f.answer)
                for f in m.flashcards
            ],
            tasks=[
                TaskOut(id=str(t.id), type=t.type, status=t.status, payload=t.payload)
                for t in m.tasks
            ],
        )


# ── PATCH /api/meetings/{id} — rename title ───────────────────


@router.patch("/{meeting_id}")
async def rename_meeting(meeting_id: str, body: RenameMeetingBody):
    async with AsyncSessionLocal() as db:
        m = await db.get(Meeting, uuid.UUID(meeting_id))
        if not m:
            raise HTTPException(status_code=404, detail="Meeting not found")
        m.title = body.title.strip()
        await db.commit()
        return {"ok": True, "title": m.title}


# ── PATCH /api/speakers/{id} — rename speaker ─────────────────


@router.patch("/speakers/{speaker_id}")
async def rename_speaker(speaker_id: str, body: RenameSpeakerBody):
    async with AsyncSessionLocal() as db:
        s = await db.get(Speaker, uuid.UUID(speaker_id))
        if not s:
            raise HTTPException(status_code=404, detail="Speaker not found")
        s.name = body.name.strip()
        await db.commit()
        return {"ok": True, "name": s.name}


from app.services.llm_service import (
    generate_summary,
    generate_flashcards,
    generate_tasks,
)


# ── POST /api/meetings/{id}/summary ───────────────────────────
@router.post("/{meeting_id}/summary")
async def create_summary(meeting_id: str):
    """Generate summary on demand if it doesn't exist."""
    # Check if exists first
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Summary).where(Summary.meeting_id == uuid.UUID(meeting_id))
        )
        existing = result.scalar_one_or_none()
        if existing:
            return {"summary": existing.content}

    summary = await generate_summary(meeting_id)
    if not summary:
        raise HTTPException(status_code=500, detail="Failed to generate summary")
    return {"summary": summary}


# ── POST /api/meetings/{id}/flashcards ────────────────────────
@router.post("/{meeting_id}/flashcards")
async def create_flashcards(meeting_id: str):
    """Generate flashcards on demand if they don't exist."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Flashcard).where(Flashcard.meeting_id == uuid.UUID(meeting_id))
        )
        existing = result.scalars().all()
        if existing:
            return {
                "flashcards": [
                    {"id": str(f.id), "question": f.question, "answer": f.answer}
                    for f in existing
                ]
            }

    await generate_flashcards(meeting_id)
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Flashcard).where(Flashcard.meeting_id == uuid.UUID(meeting_id))
        )
        cards = result.scalars().all()
    return {
        "flashcards": [
            {"id": str(f.id), "question": f.question, "answer": f.answer} for f in cards
        ]
    }


# ── POST /api/meetings/{id}/tasks ─────────────────────────────
@router.post("/{meeting_id}/tasks")
async def create_tasks(meeting_id: str):
    """Generate tasks on demand if they don't exist."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Task).where(Task.meeting_id == uuid.UUID(meeting_id))
        )
        existing = result.scalars().all()
        if existing:
            return {
                "tasks": [
                    {
                        "id": str(t.id),
                        "type": t.type,
                        "status": t.status,
                        "payload": t.payload,
                    }
                    for t in existing
                ]
            }

    await generate_tasks(meeting_id)
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Task).where(Task.meeting_id == uuid.UUID(meeting_id))
        )
        tasks = result.scalars().all()
    return {
        "tasks": [
            {"id": str(t.id), "type": t.type, "status": t.status, "payload": t.payload}
            for t in tasks
        ]
    }
