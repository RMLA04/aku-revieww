"use client";

import { useTransition } from "react";
import { dismissOverdue } from "@/lib/actions/workflow";

export function DismissOverdueButton({ stageId, programId }: { stageId: string; programId: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.confirm("Dismiss this overdue flag? The step won't be marked complete — this just clears it from the list.")) {
          return;
        }
        startTransition(async () => {
          await dismissOverdue(stageId, programId);
        });
      }}
      disabled={isPending}
      className="text-xs text-ink-soft hover:text-maroon-700 hover:underline disabled:opacity-50 shrink-0"
    >
      {isPending ? "..." : "Dismiss"}
    </button>
  );
}
