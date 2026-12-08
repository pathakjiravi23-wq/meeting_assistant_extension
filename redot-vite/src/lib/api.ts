const BASE = "http://127.0.0.1:8000"

export type MeetingListItem = {
    id: string
    title: string | null
    started_at: string | null
    ended_at: string | null
    duration_seconds: number | null
    status: string
    speaker_count: number
    segment_count: number
}

export type Speaker = {
    id: string
    speaker_index: number
    name: string | null
}

export type Segment = {
    id: string
    speaker_index: number
    speaker_name: string | null
    text: string
    start_time: number
}

export type Flashcard = {
    id: string
    question: string
    answer: string
}

export type Task = {
    id: string
    type: string
    status: string
    payload: Record<string, any>
}

export type MeetingDetail = {
    id: string
    title: string | null
    started_at: string | null
    ended_at: string | null
    duration_seconds: number | null
    status: string
    full_transcript: string | null
    summary: string | null
    speakers: Speaker[]
    segments: Segment[]
    flashcards: Flashcard[]
    tasks: Task[]
}

export async function fetchMeetings(): Promise<MeetingListItem[]> {
    const r = await fetch(`${BASE}/api/meetings`)
    if (!r.ok) throw new Error("Failed to fetch meetings")
    return r.json()
}

export async function fetchMeeting(id: string): Promise<MeetingDetail> {
    const r = await fetch(`${BASE}/api/meetings/${id}`)
    if (!r.ok) throw new Error("Failed to fetch meeting")
    return r.json()
}

export async function renameMeeting(id: string, title: string): Promise<void> {
    await fetch(`${BASE}/api/meetings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
    })
}

export async function renameSpeaker(id: string, name: string): Promise<void> {
    await fetch(`${BASE}/api/meetings/speakers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
    })
}

export function formatDuration(seconds: number | null): string {
    if (!seconds) return "0m"
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return m > 0 ? `${m}m ${s > 0 ? s + "s" : ""}`.trim() : `${s}s`
}

export function formatDate(iso: string | null): string {
    if (!iso) return ""
    return new Date(iso).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "2-digit",
    })
}
export async function generateSummary(meetingId: string): Promise<string | null> {
    const r = await fetch(`${BASE}/api/meetings/${meetingId}/summary`, { method: "POST" })
    if (!r.ok) return null
    const data = await r.json()
    return data.summary ?? null
}

export async function generateFlashcards(meetingId: string): Promise<Flashcard[]> {
    const r = await fetch(`${BASE}/api/meetings/${meetingId}/flashcards`, { method: "POST" })
    if (!r.ok) return []
    const data = await r.json()
    return data.flashcards ?? []
}

export async function generateTasks(meetingId: string): Promise<Task[]> {
    const r = await fetch(`${BASE}/api/meetings/${meetingId}/tasks`, { method: "POST" })
    if (!r.ok) return []
    const data = await r.json()
    return data.tasks ?? []
}