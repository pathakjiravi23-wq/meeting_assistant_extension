// Legacy type kept for compatibility — real data comes from API now
export type ActionItem = { task: string; owner: string; due?: string }

export type Meeting = {
    id: string
    title: string
    date: string
    durationMin: number
    summary: string
    decisions: string[]
    actionItems: ActionItem[]
    transcript: string[]
}

// Empty — Sidebar now fetches from real API
export const sampleMeetings: Meeting[] = []