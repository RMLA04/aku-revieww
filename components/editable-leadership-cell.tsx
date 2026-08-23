"use client";

import { useState, useTransition } from "react";
import { setResponsiblePerson } from "@/lib/actions/workflow";

export function EditableLeadershipCell({
  reviewCycleId,
  programId,
  role,
  currentName,
  canEdit,
}: {
  reviewCycleId: string | null;
  programId: string;
  role: "PROGRAMME_DIRECTOR" | "DEAN_OR_ENTITY_HEAD";
  currentName: string | null;
  canEdit: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(currentName ?? "");
  const [email, setEmail] = useState("");

  if (!reviewCycleId) return <span className="text-ink-soft">—</span>;

  if (!canEdit) {
    return <span className="text-ink-soft">{currentName ?? "Unassigned"}</span>;
  }

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        className="text-left hover:underline decoration-dotted"
        title="Click to edit"
      >
        {currentName ?? <span className="text-ink-soft italic">Unassigned</span>}
      </button>
    );
  }

  function handleSave() {
    if (!name.trim()) return;
    startTransition(async () => {
      await setResponsiblePerson(reviewCycleId!, programId, role, {
        externalName: name.trim(),
        externalEmail: email.trim() || undefined,
      });
      setEditing(false);
    });
  }

  return (
    <div className="flex flex-col gap-1 min-w-[160px]">
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Full name"
        className="text-xs border border-line rounded-sm px-1.5 py-1"
      />
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email (optional)"
        className="text-xs border border-line rounded-sm px-1.5 py-1"
      />
      <div className="flex gap-1">
        <button
          onClick={handleSave}
          disabled={isPending || !name.trim()}
          className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-2 py-1 rounded-sm disabled:opacity-50"
        >
          Save
        </button>
        <button onClick={() => setEditing(false)} className="text-xs text-ink-soft hover:underline">
          Cancel
        </button>
      </div>
    </div>
  );
}
