import Link from "next/link";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { getCommandCenterData, getMilestonesForUser, getDueYearBreakdown, getUnreadNotifications, getGlobalProgramBreakdown } from "@/lib/db/queries";
import { NotificationBanner } from "@/components/notification-banner";
import { DismissOverdueButton } from "@/components/dismiss-overdue-button";

import { formatDate } from "@/lib/utils/format";

export default async function DashboardPage() {
  const session = await auth();
  const user = session!.user as { name?: string | null; role: string; region: string | null; id: string };

  const data = await getCommandCenterData(user.role, user.region, 14, user.id);
  const { overdue, upcoming, pendingActions, activeCycles, bottlenecks, portfolio } = data;

  const myMilestones = await getMilestonesForUser(user.id);
  const milestoneOverdue = myMilestones.filter(
    (m) => m.deadline && m.status !== "completed" && new Date(m.deadline) < new Date()
  );
  const milestoneCompleted = myMilestones.filter((m) => m.status === "completed");
  const milestoneActive = myMilestones.filter((m) => m.status !== "completed" && !milestoneOverdue.includes(m));

  const dueYears = await getDueYearBreakdown(user.role, user.region);
  const notifications = await getUnreadNotifications(user.id);
  const globalBreakdown = await getGlobalProgramBreakdown();

  const dueThisWeek = upcoming.filter((u) => (u.daysUntilDue ?? 99) <= 7);
  const dueNextWeek = upcoming.filter((u) => (u.daysUntilDue ?? 0) > 7);

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />

      {/* Personal notifications ("your turn") — pinned right below the
          header, above even the overdue banner, since this is literally
          addressed to the logged-in person by name. */}
      {notifications.length > 0 && <NotificationBanner notifications={notifications} />}

      {/* Urgency-first: overdue items — sticky so it stays visible while
          scrolling through a long dashboard. Offset below the sticky
          header (and notification banner, if present) so nothing overlaps. */}
      {overdue.length > 0 && (
        <a
          href="#overdue"
          className={`sticky ${notifications.length > 0 ? "top-[104px]" : "top-16"} z-20 flex items-center justify-center gap-2 bg-danger text-white text-sm font-medium px-4 py-2.5 hover:bg-maroon-900 transition-colors`}
        >
          <span className="h-2 w-2 rounded-full bg-white pulse-dot" aria-hidden />
          {overdue.length} item{overdue.length === 1 ? "" : "s"} overdue — {overdue[0].stageTitle} ({overdue[0].programName}) and{" "}
          {overdue.length > 1 ? `${overdue.length - 1} more` : "nothing else"} — jump to overdue list ↓
        </a>
      )}

      <main className="flex-1 bg-paper-dim">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
          <div className="mb-4 flex items-start justify-between flex-wrap gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-maroon-700 font-semibold">
                {user.region ? `${user.region} region` : "All regions"}
              </p>
              <h1 className="font-display text-page-title font-semibold text-ink mt-1 tracking-tight">
                Welcome, {user.name}
              </h1>
              <p className="text-sm text-ink-soft italic mt-0.5">Here's where things stand today.</p>
            </div>
            <nav className="flex items-center gap-3 text-xs text-ink-soft pt-2" aria-label="Jump to section">
              {overdue.length > 0 && (
                <a href="#overdue" className="text-danger font-medium hover:underline">
                  Overdue ({overdue.length})
                </a>
              )}
              <a href="#pending" className="hover:underline">Pending ({pendingActions.length})</a>
              <a href="#upcoming" className="hover:underline">Upcoming ({upcoming.length})</a>
            </nav>
          </div>

          {/* Bottleneck visibility — only shown when real, i.e. 2+ programmes actually share a blocker */}
          {bottlenecks.length > 0 && (
            <div className="mb-6 bg-navy-100 border border-navy-700/20 rounded-sm px-5 py-3">
              <p className="text-xs uppercase tracking-wider text-navy-800 font-medium mb-1">
                Bottlenecks
              </p>
              <ul className="text-sm text-navy-900 space-y-0.5">
                {bottlenecks.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Portfolio overview + Due This/Next Year — moved to the top of
              the page per explicit instruction (2026-08-18): all
              operational summary info should cluster together and be
              immediately visible, not buried below the fold. */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-y border-line py-2 mb-4">
            <StatCard label="Programmes" value={portfolio.totalPrograms} />
            <StatCard label="Active cycles" value={portfolio.activeCycles} />
            <StatCard label="Pending actions" value={portfolio.pendingActions} />
            <StatCard label="Upcoming (14d)" value={portfolio.upcoming} />
            <StatCard label="Overdue" value={portfolio.overdue} tone={portfolio.overdue > 0 ? "danger" : "default"} />
            <StatCard label="Completed cycles" value={portfolio.completedCycles} />
          </div>

          {/* True global total across ALL regions, regardless of the
              viewer's own region — per explicit instruction (2026-08-21),
              shown as the same box style as every other stat, not a
              plain sentence. Separate row from the personalized stats
              above, which stay region-scoped for regular users. */}
          <p className="text-xs uppercase tracking-wider text-ink-soft mb-1">All programmes, every region</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-y border-line py-2 mb-10">
            <StatCard label="Total" value={globalBreakdown.total} />
            <StatCard label="Pakistan" value={globalBreakdown.byRegion.PK} />
            <StatCard label="East Africa" value={globalBreakdown.byRegion.EA} />
            <StatCard label="United Kingdom" value={globalBreakdown.byRegion.UK} />
            <StatCard label="Active cycle" value={globalBreakdown.active} />
            <StatCard label="Completed" value={globalBreakdown.completed} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <DueYearCard title="Programmes due this year" items={dueYears.thisYear} />
            <DueYearCard title="Programmes due next year" items={dueYears.nextYear} />
          </div>
          {dueYears.unscheduled.length > 0 && (
            <p className="text-xs text-ink-soft mb-6">
              {dueYears.unscheduled.length} programme{dueYears.unscheduled.length === 1 ? "" : "s"} with no
              review deadline set yet, so not counted above.
            </p>
          )}

          {/* LEVEL 1 — Immediate attention: Overdue */}
          <Section
            id="overdue"
            title="Overdue"
            tone="danger"
            count={overdue.length}
            emptyText="Nothing overdue right now."
          >
            {overdue.length > 0 && (
              <ul className="divide-y divide-danger/15">
                {overdue.map((item) => (
                  <li key={item.stageId}>
                    <Link
                      href={`/programs/${item.programId}`}
                      className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-maroon-100/40 transition-colors"
                    >
                      <div>
                        <p className="font-medium text-ink">{item.stageTitle}</p>
                        <p className="text-sm text-ink-soft mt-0.5">
                          {item.programName} · {item.entityShortCode} · {item.region}
                        </p>
                        {(item.responsibleName || item.ownerLabel) && (
                          <p className="text-xs text-ink-soft mt-1">
                            Responsible: {item.responsibleName ?? item.ownerLabel}
                            {item.responsibleName && item.ownerLabel ? ` (${item.ownerLabel})` : ""}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-3">
                        <div>
                          <p className="text-danger font-semibold text-sm">
                            {Math.abs(item.daysUntilDue ?? 0)} day{Math.abs(item.daysUntilDue ?? 0) === 1 ? "" : "s"} overdue
                          </p>
                          <p className="text-xs text-ink-soft mt-0.5">Was due {formatDate(item.dueAt)}</p>
                        </div>
                      </div>
                    </Link>
                    <div className="px-5 pb-3 -mt-2 flex justify-end">
                      <DismissOverdueButton stageId={item.stageId} programId={item.programId} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* LEVEL 2 — Action required: Pending actions */}
          <Section
            id="pending"
            title="Pending actions"
            count={pendingActions.length}
            emptyText="No stages currently awaiting action."
          >
            {pendingActions.length > 0 && (
              <ul className="divide-y divide-line">
                {pendingActions.map((item) => (
                  <li key={item.stageId}>
                    <Link
                      href={`/programs/${item.programId}`}
                      className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-paper-dim transition-colors hover-lift"
                    >
                      <div>
                        <p className="font-medium text-ink">{item.stageTitle}</p>
                        <p className="text-sm text-ink-soft mt-0.5">
                          {item.programName} · Step {item.sequenceNumber} of 21
                        </p>
                        {(item.responsibleName || item.ownerLabel) && (
                          <p className="text-xs text-ink-soft mt-1">
                            Responsible: {item.responsibleName ?? item.ownerLabel}
                            {item.responsibleName && item.ownerLabel ? ` (${item.ownerLabel})` : ""}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm text-navy-800">
                          {item.dueAt ? `Due ${formatDate(item.dueAt)}` : "No deadline set"}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* LEVEL 3 — Time-sensitive: Upcoming deadlines */}
          <Section
            id="upcoming"
            title="Upcoming deadlines"
            count={upcoming.length}
            emptyText="Nothing due in the next 14 days."
          >
            {upcoming.length > 0 && (
              <div className="divide-y divide-line">
                {dueThisWeek.length > 0 && (
                  <div>
                    <p className="px-5 pt-4 pb-1 text-xs uppercase tracking-wider text-ink-soft font-medium">
                      Due this week
                    </p>
                    {dueThisWeek.map((item) => (
                      <UpcomingRow key={item.stageId} item={item} />
                    ))}
                  </div>
                )}
                {dueNextWeek.length > 0 && (
                  <div>
                    <p className="px-5 pt-4 pb-1 text-xs uppercase tracking-wider text-ink-soft font-medium">
                      Due later
                    </p>
                    {dueNextWeek.map((item) => (
                      <UpcomingRow key={item.stageId} item={item} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </Section>

          {/* LEVEL 4 — Operational monitoring: Active review cycles */}
          <Section
            title="Active review cycles"
            count={activeCycles.length}
            emptyText="No active review cycles."
          >
            {activeCycles.length > 0 && (
              <ul className="divide-y divide-line">
                {activeCycles.map((c) => (
                  <li key={c.cycleId}>
                    <Link
                      href={`/programs/${c.programId}`}
                      className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-paper-dim transition-colors hover-lift"
                    >
                      <div>
                        <p className="font-medium text-ink">{c.programName}</p>
                        <p className="text-sm text-ink-soft mt-0.5">
                          {c.entityShortCode} · {c.region} · {c.currentStageTitle ?? "Not started"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm text-navy-800">
                          {c.completedStages} / {c.totalStages} stages
                        </p>
                        <div className="w-28 h-1.5 bg-line rounded-full mt-1.5 overflow-hidden">
                          <div
                            className="h-full bg-maroon-700"
                            style={{ width: `${(c.completedStages / c.totalStages) * 100}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Milestones — distinct from workflow tasks: personal annual
              goals. Moved below the operational sections, since those are
              the higher-priority institutional information. */}
          <section className="mb-6">
            <div className="bg-white rounded-sm border border-line shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-line flex items-center justify-between">
                <h2 className="font-display text-subheading text-ink">Your milestones</h2>
                <Link href="/milestones" className="text-sm text-maroon-700 hover:underline">
                  Manage
                </Link>
              </div>
              {myMilestones.length === 0 ? (
                <p className="px-5 py-6 text-sm text-ink-soft">
                  No milestones yet. Annual goals are separate from workflow tasks —{" "}
                  <Link href="/milestones" className="text-maroon-700 hover:underline">
                    add one
                  </Link>
                  .
                </p>
              ) : (
                <div className="px-5 py-4 flex flex-wrap gap-4 text-sm">
                  <span className="text-danger font-medium">{milestoneOverdue.length} overdue</span>
                  <span className="text-navy-800">{milestoneActive.length} active</span>
                  <span className="text-success">{milestoneCompleted.length} completed</span>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function DueYearCard({
  title,
  items,
}: {
  title: string;
  items: { programId: string; programName: string; dueDate: Date; reviewType: string | null; precise: boolean }[];
}) {
  return (
    <details className="bg-white rounded-sm border border-line shadow-sm group">
      <summary className="px-5 py-4 flex items-center justify-between cursor-pointer list-none">
        <span className="font-display text-subheading text-ink">{title}</span>
        <span className="font-display text-2xl text-navy-900">{items.length}</span>
      </summary>
      {items.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.programId}>
              <Link
                href={`/programs/${item.programId}`}
                className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-paper-dim transition-colors hover-lift"
              >
                <span className="text-ink">{item.programName}</span>
                <span className="text-ink-soft flex items-center gap-2">
                  {item.reviewType && (
                    <span className="text-[10px] font-medium uppercase tracking-wide bg-navy-100 text-navy-800 px-1.5 py-0.5 rounded-sm">
                      {item.reviewType}
                    </span>
                  )}
                  {item.precise ? formatDate(item.dueDate) : item.dueDate.getFullYear()}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function UpcomingRow({
  item,
}: {
  item: {
    stageId: string;
    programId: string;
    programName: string;
    entityShortCode: string | null;
    stageTitle: string;
    dueAt: Date | string | null;
    daysUntilDue: number | null;
  };
}) {
  return (
    <Link
      href={`/programs/${item.programId}`}
      className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-paper-dim transition-colors hover-lift"
    >
      <div>
        <p className="text-sm font-medium text-ink">{item.stageTitle}</p>
        <p className="text-xs text-ink-soft">{item.programName}</p>
      </div>
      <p className="text-sm text-navy-800 shrink-0">
        {item.daysUntilDue} day{item.daysUntilDue === 1 ? "" : "s"}
      </p>
    </Link>
  );
}

function Section({
  title,
  count,
  tone = "default",
  emptyText,
  children,
  id,
}: {
  title: string;
  count: number;
  tone?: "default" | "danger";
  emptyText: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section className="mb-10" id={id}>
      <div
        className={`bg-white border overflow-hidden ${
          tone === "danger" && count > 0 ? "border-danger/40" : "border-line"
        }`}
      >
        <div
          className={`px-5 py-3 border-b flex items-center justify-between ${
            tone === "danger" && count > 0 ? "border-danger/20 bg-maroon-100/50" : "border-line"
          }`}
        >
          <h2
            className={`font-display text-subheading tracking-tight ${
              tone === "danger" && count > 0 ? "text-danger font-semibold" : "text-navy-900"
            }`}
          >
            {title}
          </h2>
          <span
            className={`text-xs font-semibold px-2 py-1 rounded-full ${
              tone === "danger" && count > 0
                ? "bg-danger text-white"
                : "bg-paper-dim text-ink-soft"
            }`}
          >
            {count}
          </span>
        </div>
        {count === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-soft">{emptyText}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function StatCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "danger";
}) {
  return (
    <div className="px-4 py-2 border-l border-line first:border-l-0">
      <p
        className={`font-display text-4xl tracking-tight ${
          tone === "danger" && value > 0 ? "text-danger" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="text-xs uppercase tracking-wider text-ink-soft mt-1">{label}</p>
    </div>
  );
}
