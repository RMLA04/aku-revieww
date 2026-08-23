"use client";

import { useTransition } from "react";
import { deleteProgram } from "@/lib/actions/workflow";

export function DeleteProgramButton({ programId, programName }: { programId: string; programName: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      onClick={() => {
        if (!window.confirm(`Delete "${programName}"? This removes its entire history — every cycle, step, document, and email log. This cannot be undone.`)) {
          return;
        }
        startTransition(async () => {
          await deleteProgram(programId);
        });
      }}
      disabled={isPending}
      className="text-xs text-ink-soft hover:text-danger hover:underline disabled:opacity-50"
    >
      {isPending ? "..." : "Delete"}
    </button>
  );
}
