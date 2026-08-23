"use client";

import { useState, useTransition } from "react";
import { addMilestoneFeedback } from "@/lib/actions/milestones";

type FeedbackItem = { id: string; content: string; authorName: string; createdAt: Date | string };

export function MilestoneFeedbackThread({
  milestoneId,
  feedback,
  canAddFeedback,
}: {
  milestoneId: string;
  feedback: FeedbackItem[];
  canAddFeedback: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [content, setContent] = useState("");

  function handleSubmit() {
    if (!content.trim()) return;
    startTransition(async () => {
      await addMilestoneFeedback(milestoneId, content);
      setContent("");
      setShowForm(false);
    });
  }

  if (feedback.length === 0 && !canAddFeedback) return null;

  return (
    <div className="mt-2 pt-2 border-t border-line/60">
      {feedback.map((f) => (
        <div key={f.id} className="text-xs text-ink-soft mb-1">
          <span className="font-medium text-navy-800">{f.authorName}:</span> {f.content}
        </div>
      ))}
      {canAddFeedback && !showForm && (
        <button onClick={() => setShowForm(true)} className="text-xs text-maroon-700 hover:underline">
          + Add feedback
        </button>
      )}
      {canAddFeedback && showForm && (
        <div className="flex flex-wrap gap-2 mt-1">
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Feedback for this milestone..."
            className="text-xs border border-line rounded-sm px-2 py-1 flex-1 min-w-[160px]"
          />
          <button
            onClick={handleSubmit}
            disabled={isPending || !content.trim()}
            className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-2 py-1 rounded-sm disabled:opacity-50"
          >
            Save
          </button>
        </div>
      )}
    </div>
  );
}
