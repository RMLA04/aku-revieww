"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addNewCycle } from "@/lib/actions/workflow";

export function AddCycleButton({ programId }: { programId: string }) {
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        className="text-xs border border-maroon-700 text-maroon-700 px-3 py-1.5 rounded-sm hover:bg-maroon-100 h-fit mt-2"
      >
        + Add cycle
      </button>
    );
  }

  return (
    <div className="text-xs border border-line bg-paper-dim px-3 py-2 rounded-sm mt-2 flex items-center gap-2">
      <span className="text-ink-soft">Start a new 5-year review cycle for this programme?</span>
      <button
        onClick={() =>
          startTransition(async () => {
            const result = await addNewCycle(programId);
            setConfirming(false);
            router.push(`/programs/${programId}?cycle=${result.cycleNumber}`);
          })
        }
        disabled={isPending}
        className="bg-maroon-700 hover:bg-maroon-800 text-white px-2 py-1 rounded-sm disabled:opacity-50"
      >
        {isPending ? "Starting..." : "Yes, start it"}
      </button>
      <button onClick={() => setConfirming(false)} className="text-ink-soft hover:underline">
        Cancel
      </button>
    </div>
  );
}
