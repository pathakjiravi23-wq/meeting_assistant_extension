import { useEffect, useState } from "react"
import { Bell, Plus, Puzzle, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"
import { NavItem } from "./SidebarItems"
import { ProfileMenu } from "./ProfileMenu"
import { fetchMeetings, formatDuration, formatDate, type MeetingListItem } from "@/lib/api"

export type Nav = "meetings" | "plugins" | "updates"

type Props = {
    width: number
    open: boolean
    nav: Nav
    selectedMeetingId: string | null
    onNew: () => void
    onNavigate: (nav: Nav) => void
    onSelectMeeting: (id: string) => void
}

export function Sidebar({
    width, open, nav, selectedMeetingId,
    onNew, onNavigate, onSelectMeeting,
}: Props) {
    const [meetings, setMeetings] = useState<MeetingListItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(false)

    const load = async () => {
        try {
            setError(false)
            const data = await fetchMeetings()
            setMeetings(data)
        } catch {
            setError(true)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        load()
    }, [])

    // ✅ Reload when window focuses — picks up new meetings after recording
    useEffect(() => {
        window.addEventListener("focus", load)
        return () => window.removeEventListener("focus", load)
    }, [])

    return (
        <aside
            style={{ width }}
            className={cn(
                "absolute inset-y-0 left-0 z-20 flex flex-col border-r border-stone-200 bg-warm-100 transition-transform duration-300 ease-out",
                open ? "translate-x-0" : "-translate-x-full"
            )}
        >
            <div className="flex items-center gap-2 px-4 py-4">
                <div className="grid h-7 w-7 place-items-center rounded-md bg-brand-500 text-white">
                    <Sparkles size={15} />
                </div>
                <span className="text-sm font-semibold tracking-tight">SyncBrief</span>
            </div>

            <div className="px-2 pb-2">
                <button
                    onClick={onNew}
                    className="flex w-full items-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm font-medium text-stone-900 shadow-soft transition hover:border-brand-400 hover:text-brand-600"
                >
                    <Plus size={15} className="text-brand-500" /> New
                </button>
            </div>

            <nav className="space-y-1 px-2">
                <NavItem icon={<Puzzle size={15} />} label="Plugins" active={nav === "plugins"} onClick={() => onNavigate("plugins")} />
                <NavItem icon={<Bell size={15} />} label="Updates" active={nav === "updates"} onClick={() => onNavigate("updates")} />
            </nav>

            <div className="mt-5 px-4 text-[11px] font-medium uppercase tracking-wider text-stone-400">
                Meetings
            </div>

            <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2">
                {loading && (
                    <p className="px-3 py-4 text-xs text-stone-400">Loading…</p>
                )}
                {error && (
                    <p className="px-3 py-4 text-xs text-red-400">Could not load meetings</p>
                )}
                {!loading && !error && meetings.length === 0 && (
                    <p className="px-3 py-4 text-xs text-stone-400">No meetings yet</p>
                )}
                {meetings.map((m) => (
                    <button
                        key={m.id}
                        onClick={() => onSelectMeeting(m.id)}
                        className={cn(
                            "flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left text-sm transition",
                            selectedMeetingId === m.id
                                ? "bg-white shadow-soft"
                                : "text-stone-600 hover:bg-warm-200"
                        )}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-stone-900">
                                {m.title ?? "Untitled meeting"}
                            </span>
                            <span className="shrink-0 text-[11px] text-stone-400">
                                {formatDuration(m.duration_seconds)}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-stone-400">
                            <span>{formatDate(m.started_at)}</span>
                            {m.speaker_count > 0 && (
                                <span>· {m.speaker_count} speaker{m.speaker_count > 1 ? "s" : ""}</span>
                            )}
                        </div>
                    </button>
                ))}
            </div>

            <ProfileMenu />
        </aside>
    )
}