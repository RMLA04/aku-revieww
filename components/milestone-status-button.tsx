"use client";

import { useTransition } from "react";
import { updateMilestoneStatus } from "@/lib/actions/milestones";

const NEXT_STATUS: Record<string, "not_started" | "in_progress" | "completed"> = {
  not_started: "in_progress",
  in_progress: "completed",
  completed: "not_started",
};

const LABELS: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

export function MilestoneStatusButton({
  milestoneId,
  status,
}: {
  milestoneId: string;
  status: string;
}) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      await updateMilestoneStatus(milestoneId, NEXT_STATUS[status]);
    });
  }

  return (
    <button
      onClick={handleClick}
      disabled={isPending}
      className={`text-xs px-3 py-1.5 rounded-sm shrink-0 disabled:opacity-50 ${
        status === "completed"
          ? "bg-success/10 text-success"
          : status === "in_progress"
          ? "bg-gold-500/20 text-gold-600"
          : "bg-line/50 text-ink-soft"
      }`}
    >
      {LABELS[status]} · click to advance
    </button>
  );
}
