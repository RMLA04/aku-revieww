"use client";

import { useState, useTransition } from "react";
import { createProgram } from "@/lib/actions/workflow";

const ENTITY_OPTIONS = [
  { code: "FAS", name: "Faculty of Arts and Sciences" },
  { code: "GSMC", name: "Graduate School of Media and Communications" },
  { code: "IED", name: "Institute for Educational Development" },
  { code: "ISMC", name: "Institute for the Study of Muslim Civilisations" },
  { code: "MC", name: "Medical College" },
  { code: "SONAM", name: "School of Nursing and Midwifery" },
];

export function AddProgramButton({ role, region }: { role: string; region: string | null }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const regionLocked = role !== "ADMIN" && !!region;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="hover-lift text-sm bg-maroon-700 hover:bg-maroon-800 text-white px-3 py-1.5 rounded-sm"
      >
        + Add programme
      </button>
    );
  }

  return (
    <div className="w-full bg-white border border-line border-t-2 border-t-maroon-700 p-5 mb-4">
      <h2 className="font-display text-subheading text-ink mb-3">Add a programme</h2>
      {error && <p className="text-sm text-danger mb-3">{error}</p>}
      <form
        action={(formData) => {
          setError(null);
          startTransition(async () => {
            try {
              await createProgram(formData);
              setOpen(false);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Something went wrong.");
            }
          });
        }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        <div>
          <label className="block text-xs text-ink-soft mb-1">Programme name</label>
          <input name="name" required className="w-full text-sm border border-line rounded-sm px-2 py-1.5" />
        </div>
        <div>
          <label className="block text-xs text-ink-soft mb-1">Entity</label>
          <select name="entityShortCode" required className="w-full text-sm border border-line rounded-sm px-2 py-1.5 bg-white">
            {ENTITY_OPTIONS.map((e) => (
              <option key={e.code} value={e.code}>{e.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-ink-soft mb-1">Region</label>
          <select
            name="region"
            required
            defaultValue={regionLocked ? region! : ""}
            disabled={regionLocked}
            className="w-full text-sm border border-line rounded-sm px-2 py-1.5 bg-white disabled:bg-paper-dim"
          >
            {!regionLocked && <option value="">Select region</option>}
            <option value="PK">Pakistan</option>
            <option value="EA">East Africa</option>
            <option value="UK">United Kingdom</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-ink-soft mb-1">Year commenced (optional)</label>
          <input name="yearOfCommencement" type="number" min="1950" max="2100" className="w-full text-sm border border-line rounded-sm px-2 py-1.5" />
        </div>
        <div>
          <label className="block text-xs text-ink-soft mb-1">Programme Director (optional)</label>
          <input name="programDirectorName" className="w-full text-sm border border-line rounded-sm px-2 py-1.5" />
        </div>
        <div>
          <label className="block text-xs text-ink-soft mb-1">Entity Dean (optional)</label>
          <input name="deanName" className="w-full text-sm border border-line rounded-sm px-2 py-1.5" />
        </div>
        <div className="sm:col-span-2 flex gap-2 mt-1">
          <button
            type="submit"
            disabled={isPending}
            className="text-sm bg-maroon-700 hover:bg-maroon-800 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
          >
            {isPending ? "Adding..." : "Add programme"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-soft hover:underline">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
