"use client";

import { useState, useTransition } from "react";
import { editProgram } from "@/lib/actions/workflow";

const ENTITY_OPTIONS = [
  { code: "FAS", name: "Faculty of Arts and Sciences" },
  { code: "GSMC", name: "Graduate School of Media and Communications" },
  { code: "IED", name: "Institute for Educational Development" },
  { code: "ISMC", name: "Institute for the Study of Muslim Civilisations" },
  { code: "MC", name: "Medical College" },
  { code: "SONAM", name: "School of Nursing and Midwifery" },
];

export function EditProgramRow({
  programId,
  name,
  entityShortCode,
  region,
  yearOfCommencement,
  canEdit,
  children,
}: {
  programId: string;
  name: string;
  entityShortCode: string;
  region: string;
  yearOfCommencement: number | null;
  canEdit: boolean;
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!canEdit || !editing) {
    return (
      <>
        {children}
        {canEdit && (
          <td className="px-3 py-4">
            <button onClick={() => setEditing(true)} className="text-xs text-ink-soft hover:text-maroon-700 hover:underline">
              Edit
            </button>
          </td>
        )}
      </>
    );
  }

  return (
    <td colSpan={8} className="px-6 py-4 bg-paper-dim">
      {error && <p className="text-xs text-danger mb-2">{error}</p>}
      <form
        action={(formData) => {
          setError(null);
          formData.set("programId", programId);
          startTransition(async () => {
            try {
              await editProgram(formData);
              setEditing(false);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Something went wrong.");
            }
          });
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <div>
          <label className="block text-[10px] text-ink-soft mb-0.5">Name</label>
          <input name="name" defaultValue={name} required className="text-xs border border-line rounded-sm px-2 py-1 w-56" />
        </div>
        <div>
          <label className="block text-[10px] text-ink-soft mb-0.5">Entity</label>
          <select name="entityShortCode" defaultValue={entityShortCode} className="text-xs border border-line rounded-sm px-2 py-1 bg-white">
            {ENTITY_OPTIONS.map((e) => (
              <option key={e.code} value={e.code}>{e.code}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] text-ink-soft mb-0.5">Region</label>
          <select name="region" defaultValue={region} className="text-xs border border-line rounded-sm px-2 py-1 bg-white">
            <option value="PK">PK</option>
            <option value="EA">EA</option>
            <option value="UK">UK</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] text-ink-soft mb-0.5">Year</label>
          <input name="yearOfCommencement" type="number" defaultValue={yearOfCommencement ?? ""} className="text-xs border border-line rounded-sm px-2 py-1 w-20" />
        </div>
        <button type="submit" disabled={isPending} className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50">
          {isPending ? "Saving..." : "Save"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-xs text-ink-soft hover:underline">
          Cancel
        </button>
      </form>
    </td>
  );
}
