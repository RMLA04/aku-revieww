"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { markNotificationRead } from "@/lib/actions/workflow";

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  programId: string | null;
  createdAt: Date | string;
};

export function NotificationBanner({ notifications }: { notifications: NotificationRow[] }) {
  const [isPending, startTransition] = useTransition();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState(false);

  const visible = notifications.filter((n) => !dismissed.has(n.id));
  if (visible.length === 0) return null;

  function handleDismiss(id: string) {
    setDismissed((prev) => new Set(prev).add(id));
    startTransition(async () => {
      await markNotificationRead(id);
    });
  }

  const first = visible[0];

  return (
    <div className="sticky top-16 z-30 bg-gold-100 border-b border-gold-600/40 px-4 py-2.5">
      <div className="mx-auto max-w-7xl flex items-start justify-between gap-3">
        <div className="flex-1">
          <p className="text-sm text-ink">
            <span className="font-medium">{first.title}</span> — {first.body}
          </p>
          {visible.length > 1 && !expanded && (
            <button
              onClick={() => setExpanded(true)}
              className="text-xs text-navy-800 hover:underline mt-0.5"
            >
              +{visible.length - 1} more notification{visible.length - 1 === 1 ? "" : "s"}
            </button>
          )}
          {expanded && (
            <ul className="mt-2 space-y-1.5">
              {visible.slice(1).map((n) => (
                <li key={n.id} className="text-sm text-ink flex items-start justify-between gap-3">
                  <span>
                    <span className="font-medium">{n.title}</span> — {n.body}
                  </span>
                  <button
                    onClick={() => handleDismiss(n.id)}
                    disabled={isPending}
                    className="text-xs text-ink-soft hover:text-danger shrink-0"
                  >
                    Dismiss
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {first.programId && (
            <Link href={`/programs/${first.programId}`} className="text-xs text-navy-800 hover:underline">
              Open
            </Link>
          )}
          <button
            onClick={() => handleDismiss(first.id)}
            disabled={isPending}
            className="text-xs text-ink-soft hover:text-danger"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
