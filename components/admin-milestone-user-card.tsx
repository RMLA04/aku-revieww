"use client";

import { useState } from "react";
import { MilestoneFeedbackThread } from "@/components/milestone-feedback-thread";
import { MilestoneProgress } from "@/components/milestone-progress";

type FeedbackItem = { id: string; content: string; authorName: string; createdAt: Date | string };
type Subtask = { id: string; title: string; deadline: Date | string | null; completed: boolean };
type MilestoneItem = {
  id: string;
  title: string;
  status: string;
  deadline: Date | string | null;
  feedback: FeedbackItem[];
  subtasks: Subtask[];
};

import { formatDate as formatDateUTC } from "@/lib/utils/format";
function formatDate(d: Date | string | null) {
  if (!d) return "No deadline";
  return formatDateUTC(d);
}
function isOverdue(m: { deadline: Date | string | null; status: string }) {
  return !!m.deadline && m.status !== "completed" && new Date(m.deadline) < new Date();
}

export function AdminMilestoneUserCard({
  ownerName,
  ownerEmail,
  items,
  summary,
}: {
  ownerName: string;
  ownerEmail: string;
  items: MilestoneItem[];
  summary: { total: number; overdue: number; inProgress: number; completed: number };
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="bg-white rounded-sm border border-line shadow-sm">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3 border-b border-line flex items-center justify-between flex-wrap gap-2 text-left hover:bg-paper-dim transition-colors"
      >
        <div>
          <p className="font-medium text-ink">{ownerName}</p>
          <p className="text-xs text-ink-soft">{ownerEmail}</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {summary.overdue > 0 && (
            <span className="px-2 py-1 rounded-full bg-danger/10 text-danger font-medium">
              {summary.overdue} overdue
            </span>
          )}
          <span className="px-2 py-1 rounded-full bg-gold-500/20 text-gold-600">
            {summary.inProgress} in progress
          </span>
          <span className="px-2 py-1 rounded-full bg-success/10 text-success">{summary.completed} completed</span>
          {summary.total === 0 && (
            <span className="px-2 py-1 rounded-full bg-line/50 text-ink-soft">No milestones yet</span>
          )}
          <span className="text-ink-soft ml-1 text-xs">{expanded ? "Hide" : "Show"}</span>
        </div>
      </button>
      {expanded && items.length > 0 && (
        <ul className="divide-y divide-line">
          {items.map((m) => (
            <li key={m.id} className="px-5 py-3">
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-ink">{m.title}</p>
                <span
                  className={`text-xs px-2 py-1 rounded-full shrink-0 ${
                    isOverdue(m)
                      ? "bg-danger/10 text-danger"
                      : m.status === "completed"
                      ? "bg-success/10 text-success"
                      : m.status === "in_progress"
                      ? "bg-gold-500/20 text-gold-600"
                      : "bg-line/50 text-ink-soft"
                  }`}
                >
                  {isOverdue(m) ? "Overdue" : m.status.replace("_", " ")}
                </span>
              </div>
              <p className="text-xs text-ink-soft mt-0.5">{formatDate(m.deadline)}</p>
              <MilestoneProgress milestoneId={m.id} status={m.status} subtasks={m.subtasks} canEdit={false} />
              <MilestoneFeedbackThread milestoneId={m.id} feedback={m.feedback} canAddFeedback={true} />
            </li>
          ))}
        </ul>
      )}
      {expanded && items.length === 0 && (
        <p className="px-5 py-4 text-sm text-ink-soft">No milestones set yet for {ownerName}.</p>
      )}
    </div>
  );
}
