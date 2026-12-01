import { useState } from "react"
import { Check, Pencil, Plus, Loader2 } from "lucide-react"
import { Badge } from "../ui/badge"
import { Button } from "../ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card"
import { renameMeeting } from "@/lib/api"

type Props = {
    title: string
    meetingId: string | null        // ← new: DB meeting id
    onTitleChange: (title: string) => void
    onNew: () => void
    onViewMeeting: () => void       // ← new: open MeetingDetail
}

export function SavedView({ title, meetingId, onTitleChange, onNew, onViewMeeting }: Props) {
    const [editing, setEditing] = useState(false)
    const [saving, setSaving] = useState(false)

    const handleRename = async (newTitle: string) => {
        if (!meetingId || newTitle.trim() === title) {
            setEditing(false)
            return
        }
        setSaving(true)
        try {
            await renameMeeting(meetingId, newTitle.trim())
            onTitleChange(newTitle.trim())
        } catch {
            // keep old title on error
        } finally {
            setSaving(false)
            setEditing(false)
        }
    }

    return (
        <div className="flex w-full flex-col gap-4">
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        {editing ? (
                            <input
                                autoFocus
                                defaultValue={title}
                                onBlur={(e) => handleRename(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") handleRename((e.target as HTMLInputElement).value)
                                    if (e.key === "Escape") setEditing(false)
                                }}
                                className="flex-1 rounded-md border border-brand-400 bg-white px-2 py-1 text-base font-semibold outline-none ring-2 ring-brand-400/20"
                            />
                        ) : (
                            <CardTitle className="text-base">{title}</CardTitle>
                        )}
                        <button
                            onClick={() => setEditing(true)}
                            disabled={saving}
                            className="rounded-md p-1.5 text-stone-400 hover:bg-warm-200 hover:text-stone-900 disabled:opacity-50"
                        >
                            {saving ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                        </button>
                    </div>
                    <Badge tone="success" className="w-fit">
                        <Check size={12} /> Saved
                    </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                    <p className="text-sm text-stone-500">
                        Your transcript has been saved. AI insights are being generated in the background.
                    </p>
                    {/* ✅ View full meeting detail */}
                    {meetingId && (
                        <Button variant="outline" className="w-full" onClick={onViewMeeting}>
                            View transcript & insights →
                        </Button>
                    )}
                </CardContent>
            </Card>
            <div>
                <Button variant="outline" onClick={onNew}>
                    <Plus size={15} /> New recording
                </Button>
            </div>
        </div>
    )
}