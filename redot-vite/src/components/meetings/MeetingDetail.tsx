import { useEffect, useState, useCallback } from "react"
import { CheckSquare, FileText, Lightbulb, MessageSquare, Loader2, User, RefreshCw } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
    fetchMeeting, renameSpeaker, formatDuration, formatDate,
    generateSummary, generateFlashcards, generateTasks,
    type MeetingDetail as MeetingDetailType,
    type Speaker,
} from "@/lib/api"

type Tab = "summary" | "transcript" | "flashcards" | "tasks"

const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "summary", label: "Summary", icon: <FileText size={13} /> },
    { id: "transcript", label: "Transcript", icon: <MessageSquare size={13} /> },
    { id: "flashcards", label: "Flashcards", icon: <Lightbulb size={13} /> },
    { id: "tasks", label: "Tasks", icon: <CheckSquare size={13} /> },
]

const SPEAKER_COLORS = [
    "bg-blue-50 border-blue-200 text-blue-800",
    "bg-green-50 border-green-200 text-green-800",
    "bg-purple-50 border-purple-200 text-purple-800",
    "bg-orange-50 border-orange-200 text-orange-800",
    "bg-pink-50 border-pink-200 text-pink-800",
]

export function MeetingDetail({ meetingId }: { meetingId: string }) {
    const [meeting, setMeeting] = useState<MeetingDetailType | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(false)
    const [tab, setTab] = useState<Tab>("summary")
    const [generating, setGenerating] = useState<Tab | null>(null)

    const load = useCallback(async () => {
        try {
            setError(false)
            setLoading(true)
            const data = await fetchMeeting(meetingId)
            setMeeting(data)
        } catch {
            setError(true)
        } finally {
            setLoading(false)
        }
    }, [meetingId])

    useEffect(() => {
        load()
        setTab("summary")
        setGenerating(null)
    }, [meetingId])

    // Auto-generate summary when meeting first loads and has no summary
    useEffect(() => {
        if (meeting && !meeting.summary && tab === "summary" && !generating) {
            handleTabClick("summary")
        }
    }, [meeting?.id])

    const handleTabClick = async (t: Tab) => {
        setTab(t)
        if (!meeting) return

        if (t === "summary" && !meeting.summary) {
            setGenerating("summary")
            try {
                const summary = await generateSummary(meeting.id)
                if (summary) setMeeting((m) => m ? { ...m, summary } : m)
            } catch {
                // silent fail — user can retry manually
            } finally {
                setGenerating(null)
            }
        }

        if (t === "flashcards" && meeting.flashcards.length === 0) {
            setGenerating("flashcards")
            try {
                const cards = await generateFlashcards(meeting.id)
                if (cards.length) setMeeting((m) => m ? { ...m, flashcards: cards } : m)
            } catch {
                // silent fail
            } finally {
                setGenerating(null)
            }
        }

        if (t === "tasks" && meeting.tasks.length === 0) {
            setGenerating("tasks")
            try {
                const tasks = await generateTasks(meeting.id)
                if (tasks.length) setMeeting((m) => m ? { ...m, tasks } : m)
            } catch {
                // silent fail
            } finally {
                setGenerating(null)
            }
        }
    }

    // Manual regenerate — clears cache and re-fetches
    const handleRegenerate = async (t: Tab) => {
        if (!meeting || generating) return
        setGenerating(t)
        try {
            if (t === "summary") {
                const summary = await generateSummary(meeting.id)
                if (summary) setMeeting((m) => m ? { ...m, summary } : m)
            }
            if (t === "flashcards") {
                const cards = await generateFlashcards(meeting.id)
                if (cards.length) setMeeting((m) => m ? { ...m, flashcards: cards } : m)
            }
            if (t === "tasks") {
                const tasks = await generateTasks(meeting.id)
                if (tasks.length) setMeeting((m) => m ? { ...m, tasks } : m)
            }
        } catch {
            // silent fail
        } finally {
            setGenerating(null)
        }
    }

    const handleSpeakerRename = async (speaker: Speaker, name: string) => {
        if (!name.trim() || name === speaker.name) return
        await renameSpeaker(speaker.id, name.trim())
        setMeeting((m) => m ? {
            ...m,
            speakers: m.speakers.map((s) =>
                s.id === speaker.id ? { ...s, name: name.trim() } : s
            ),
            segments: m.segments.map((s) =>
                s.speaker_index === speaker.speaker_index
                    ? { ...s, speaker_name: name.trim() }
                    : s
            ),
        } : m)
    }

    const speakerLabel = (index: number) => {
        const s = meeting?.speakers.find((sp) => sp.speaker_index === index)
        return s?.name ?? `Speaker ${index}`
    }

    if (loading) return (
        <div className="flex h-40 items-center justify-center">
            <Loader2 size={20} className="animate-spin text-stone-400" />
        </div>
    )

    if (error || !meeting) return (
        <div className="py-10 text-center text-sm text-stone-400">
            Could not load meeting.
            <button onClick={load} className="ml-2 text-brand-500 underline">
                Retry
            </button>
        </div>
    )

    return (
        <div className="flex w-full flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">
                        {meeting.title ?? "Untitled meeting"}
                    </CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                        <CardDescription>
                            {formatDate(meeting.started_at)}
                            {meeting.duration_seconds
                                ? ` · ${formatDuration(meeting.duration_seconds)}`
                                : ""}
                        </CardDescription>
                        <Badge tone="success">Saved</Badge>
                        {meeting.speakers.length > 0 && (
                            <Badge>
                                {meeting.speakers.length} speaker{meeting.speakers.length > 1 ? "s" : ""}
                            </Badge>
                        )}
                    </div>
                </CardHeader>

                <CardContent className="space-y-4">
                    {/* Tab bar */}
                    <div className="flex gap-1 rounded-md bg-warm-100 p-1">
                        {tabs.map((t) => (
                            <button
                                key={t.id}
                                onClick={() => handleTabClick(t.id)}
                                disabled={generating !== null}
                                className={cn(
                                    "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition disabled:opacity-60",
                                    tab === t.id
                                        ? "bg-white text-stone-900 shadow-soft"
                                        : "text-stone-500 hover:text-stone-900"
                                )}
                            >
                                {generating === t.id
                                    ? <Loader2 size={12} className="animate-spin" />
                                    : t.icon
                                }
                                {t.label}
                            </button>
                        ))}
                    </div>

                    {/* ── Summary tab ── */}
                    {tab === "summary" && (
                        <div className="space-y-4">
                            {generating === "summary" && (
                                <GeneratingState text="Generating summary…" />
                            )}
                            {!generating && meeting.summary && (
                                <div className="space-y-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="text-sm leading-relaxed text-stone-700">
                                            {meeting.summary}
                                        </p>
                                        <button
                                            onClick={() => handleRegenerate("summary")}
                                            title="Regenerate"
                                            className="mt-0.5 shrink-0 rounded p-1 text-stone-400 hover:bg-warm-200 hover:text-stone-700"
                                        >
                                            <RefreshCw size={12} />
                                        </button>
                                    </div>
                                </div>
                            )}
                            {!generating && !meeting.summary && (
                                <Empty text="Could not generate summary." />
                            )}

                            {/* Speakers */}
                            {meeting.speakers.length > 0 && (
                                <div>
                                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-400">
                                        Speakers
                                    </p>
                                    <div className="space-y-1.5">
                                        {meeting.speakers.map((s) => (
                                            <SpeakerRow
                                                key={s.id}
                                                speaker={s}
                                                onRename={handleSpeakerRename}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Transcript tab ── */}
                    {tab === "transcript" && (
                        <div className="max-h-96 space-y-2 overflow-y-auto">
                            {meeting.segments.length === 0 && (
                                <Empty text="No transcript segments." />
                            )}
                            {meeting.segments.map((s) => (
                                <div
                                    key={s.id}
                                    className={cn(
                                        "rounded-md border px-3.5 py-2.5 text-sm leading-relaxed",
                                        SPEAKER_COLORS[s.speaker_index % SPEAKER_COLORS.length]
                                    )}
                                >
                                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide opacity-60">
                                        {s.speaker_name ?? speakerLabel(s.speaker_index)}
                                    </span>
                                    {s.text}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* ── Flashcards tab ── */}
                    {tab === "flashcards" && (
                        <div className="space-y-2">
                            {generating === "flashcards" && (
                                <GeneratingState text="Generating flashcards…" />
                            )}
                            {!generating && meeting.flashcards.length === 0 && (
                                <div className="py-6 text-center">
                                    <p className="mb-3 text-sm text-stone-400">No flashcards yet.</p>
                                    <button
                                        onClick={() => handleRegenerate("flashcards")}
                                        className="rounded-md border border-stone-200 px-3 py-1.5 text-xs text-stone-600 hover:bg-warm-100"
                                    >
                                        Generate flashcards
                                    </button>
                                </div>
                            )}
                            {!generating && meeting.flashcards.length > 0 && (
                                <>
                                    <p className="text-xs text-stone-400">
                                        {meeting.flashcards.length} cards · tap to flip
                                    </p>
                                    {meeting.flashcards.map((f) => (
                                        <FlipCard key={f.id} question={f.question} answer={f.answer} />
                                    ))}
                                </>
                            )}
                        </div>
                    )}

                    {/* ── Tasks tab ── */}
                    {tab === "tasks" && (
                        <div className="space-y-2">
                            {generating === "tasks" && (
                                <GeneratingState text="Extracting action items…" />
                            )}
                            {!generating && meeting.tasks.length === 0 && (
                                <div className="py-6 text-center">
                                    <p className="mb-3 text-sm text-stone-400">No tasks found yet.</p>
                                    <button
                                        onClick={() => handleRegenerate("tasks")}
                                        className="rounded-md border border-stone-200 px-3 py-1.5 text-xs text-stone-600 hover:bg-warm-100"
                                    >
                                        Extract action items
                                    </button>
                                </div>
                            )}
                            {!generating && meeting.tasks.filter((t) => t.type === "action_item").length > 0 && (
                                <>
                                    <p className="text-xs font-medium uppercase tracking-wide text-stone-400">
                                        Action items
                                    </p>
                                    {meeting.tasks
                                        .filter((t) => t.type === "action_item")
                                        .map((t) => (
                                            <div
                                                key={t.id}
                                                className="flex items-start justify-between gap-3 rounded-md border border-stone-200 bg-white px-3 py-2.5"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm text-stone-900">{t.payload.task}</p>
                                                    {t.payload.owner && t.payload.owner !== "unknown" && (
                                                        <p className="text-[11px] text-stone-400">
                                                            Owner: {t.payload.owner}
                                                        </p>
                                                    )}
                                                </div>
                                                {t.payload.due && (
                                                    <Badge tone="brand">{t.payload.due}</Badge>
                                                )}
                                            </div>
                                        ))}
                                </>
                            )}
                            {!generating && meeting.tasks.filter((t) => t.type === "decision").length > 0 && (
                                <>
                                    <p className="pt-2 text-xs font-medium uppercase tracking-wide text-stone-400">
                                        Key decisions
                                    </p>
                                    {meeting.tasks
                                        .filter((t) => t.type === "decision")
                                        .map((t) => (
                                            <div
                                                key={t.id}
                                                className="rounded-md bg-warm-100 px-3 py-2 text-sm text-stone-800"
                                            >
                                                {t.payload.decision}
                                            </div>
                                        ))}
                                </>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}

// ── Helpers ───────────────────────────────────────────────────

function GeneratingState({ text }: { text: string }) {
    return (
        <div className="flex items-center justify-center gap-2 rounded-md bg-warm-100 py-6 text-sm text-stone-400">
            <Loader2 size={15} className="animate-spin" />
            {text}
        </div>
    )
}

function SpeakerRow({
    speaker,
    onRename,
}: {
    speaker: Speaker
    onRename: (speaker: Speaker, name: string) => void
}) {
    const [editing, setEditing] = useState(false)

    return (
        <div className="flex items-center gap-2 rounded-md bg-warm-100 px-3 py-1.5">
            <User size={13} className="shrink-0 text-stone-400" />
            {editing ? (
                <input
                    autoFocus
                    defaultValue={speaker.name ?? `Speaker ${speaker.speaker_index}`}
                    onBlur={(e) => {
                        onRename(speaker, e.target.value)
                        setEditing(false)
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            onRename(speaker, (e.target as HTMLInputElement).value)
                            setEditing(false)
                        }
                        if (e.key === "Escape") setEditing(false)
                    }}
                    className="flex-1 rounded border border-brand-400 bg-white px-2 py-0.5 text-sm outline-none"
                />
            ) : (
                <button
                    onClick={() => setEditing(true)}
                    className="flex-1 text-left text-sm text-stone-700 hover:text-brand-600"
                >
                    {speaker.name ?? `Speaker ${speaker.speaker_index}`}
                    <span className="ml-2 text-[10px] text-stone-400">tap to rename</span>
                </button>
            )}
        </div>
    )
}

function FlipCard({ question, answer }: { question: string; answer: string }) {
    const [flipped, setFlipped] = useState(false)
    return (
        <button
            onClick={() => setFlipped((f) => !f)}
            className={cn(
                "w-full rounded-md border px-3.5 py-3 text-left text-sm transition-colors",
                flipped
                    ? "border-brand-200 bg-brand-50 text-brand-900"
                    : "border-stone-200 bg-white text-stone-900"
            )}
        >
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                {flipped ? "Answer" : "Question"}
            </span>
            {flipped ? answer : question}
        </button>
    )
}

function Empty({ text }: { text: string }) {
    return <p className="py-6 text-center text-sm text-stone-400">{text}</p>
}