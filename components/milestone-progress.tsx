"use client";

import { useState, useTransition } from "react";
import { addMilestoneSubtask, toggleMilestoneSubtask } from "@/lib/actions/milestones";

type Subtask = {
  id: string;
  title: string;
  deadline: Date | string | null;
  completed: boolean;
};

import { formatDate } from "@/lib/utils/format";

export function MilestoneProgress({
  milestoneId,
  status,
  subtasks,
  canEdit,
}: {
  milestoneId: string;
  status: string;
  subtasks: Subtask[];
  canEdit: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");

  const progress =
    subtasks.length > 0
      ? Math.round((subtasks.filter((s) => s.completed).length / subtasks.length) * 100)
      : status === "completed"
      ? 100
      : status === "in_progress"
      ? 50
      : 0;

  function handleToggle(subtaskId: string) {
    startTransition(async () => {
      await toggleMilestoneSubtask(subtaskId, milestoneId);
    });
  }

  function handleAdd() {
    if (!title.trim()) return;
    startTransition(async () => {
      await addMilestoneSubtask(milestoneId, title, deadline || undefined);
      setTitle("");
      setDeadline("");
      setShowAdd(false);
    });
  }

  const sorted = [...subtasks].sort((a, b) => {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });

  return (
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-line rounded-full overflow-hidden">
          <div className="h-full bg-maroon-700 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <span className="text-xs text-ink-soft w-9 text-right">{progress}%</span>
      </div>

      {sorted.length > 0 && (
        <ul className="mt-2 space-y-1">
          {sorted.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={s.completed}
                disabled={!canEdit || isPending}
                onChange={() => handleToggle(s.id)}
              />
              <span className={s.completed ? "line-through text-ink-soft" : "text-ink"}>{s.title}</span>
              {s.deadline && <span className="text-ink-soft">— {formatDate(s.deadline)}</span>}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="mt-1.5">
          {!showAdd ? (
            <button onClick={() => setShowAdd(true)} className="text-xs text-maroon-700 hover:underline">
              + Add subtask
            </button>
          ) : (
            <div className="flex flex-wrap gap-1.5 mt-1">
              <input
                type="text"
                placeholder="Subtask title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="text-xs border border-line rounded-sm px-2 py-1 flex-1 min-w-[140px]"
              />
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                title="Optional deadline"
                className="text-xs border border-line rounded-sm px-2 py-1"
              />
              <button
                onClick={handleAdd}
                disabled={isPending || !title.trim()}
                className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-2 py-1 rounded-sm disabled:opacity-50"
              >
                Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
