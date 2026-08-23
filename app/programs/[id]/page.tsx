import { notFound } from "next/navigation";
import Link from "next/link";
import { auth, canManageProgram } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { getProgramWithActiveCycle } from "@/lib/db/queries";
import { WorkflowTimeline } from "@/components/workflow-timeline";
import { AddCycleButton } from "@/components/add-cycle-button";
import { formatDateTime } from "@/lib/utils/format";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

export default async function ProgramDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cycle?: string }>;
}) {
  const { id } = await params;
  const { cycle: cycleParam } = await searchParams;
  const session = await auth();
  const user = session!.user as { id: string; role: string; region: string | null };

  const requestedCycleNumber = cycleParam ? parseInt(cycleParam, 10) : undefined;
  const data = await getProgramWithActiveCycle(id, requestedCycleNumber);
  if (!data) notFound();

  const { program, cycle, stages, artifacts, emails, roleAssignments, stageNotes, scheduledEmails, allCycles } = data;
  const canManage = canManageProgram(user.role as any, user.region, program.region);
  const internalUsers = (await db.select().from(users)).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
  }));

  const currentStage = stages.find((s) => s.status === "in_progress");
  const completedCount = stages.filter((s) => s.status === "completed").length;

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-paper-dim">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10">
          <div className="mb-8">
            <p className="text-xs uppercase tracking-wider text-maroon-700 font-medium">
              {program.entityShortCode} · {program.region}
            </p>
            <h1 className="font-display text-page-title text-ink mt-1">{program.name}</h1>
            <p className="text-ink-soft mt-1">
              {program.entityName} · {program.level} · Commenced {program.yearOfCommencement}
            </p>
          </div>

          {/* Cycle 1 / Cycle 2 tabs — only shown when a programme genuinely
              has more than one cycle on record. Defaults to the active
              cycle; older, completed cycles stay one click away, never
              replacing the current view. */}
          {allCycles.length > 1 && (
            <div className="flex items-center justify-between gap-4 mb-6 border-b border-line">
              <div className="flex items-center gap-1">
                {allCycles.map((c) => (
                  <Link
                    key={c.id}
                    href={`/programs/${program.id}?cycle=${c.cycleNumber}`}
                    className={`px-4 py-2 text-sm border-b-2 -mb-px transition-colors ${
                      cycle?.id === c.id
                        ? "border-maroon-700 text-maroon-700 font-medium"
                        : "border-transparent text-ink-soft hover:text-ink"
                    }`}
                  >
                    Cycle {c.cycleNumber}
                    {c.status === "completed" && " (Completed)"}
                    {c.status === "active" && " (Active)"}
                  </Link>
                ))}
              </div>
              {canManage && <AddCycleButton programId={program.id} />}
            </div>
          )}
          {allCycles.length === 1 && canManage && (
            <div className="flex justify-end mb-4">
              <AddCycleButton programId={program.id} />
            </div>
          )}

          {!cycle ? (
            <div className="bg-white rounded-sm border border-line shadow-sm px-6 py-10 text-center text-ink-soft">
              No active review cycle for this programme yet.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-8">
                <SummaryBox label="Cycle" value={`#${cycle.cycleNumber}`} />
                <SummaryBox label="Status" value={cycle.status} />
                <SummaryBox label="Progress" value={`${completedCount} / ${stages.length}`} />
                <SummaryBox label="Now at" value={currentStage?.title ?? "—"} small />
              </div>

              {/* Urgent-first: the current step is surfaced here, pinned
                  above the full 21-step history, so nobody has to scroll
                  through completed steps to find what actually needs
                  attention right now. */}
              {currentStage && (
                <section className="mb-10">
                  <h2 className="font-display text-xl text-navy-900 mb-4">Right now</h2>
                  <WorkflowTimeline
                    stages={[currentStage]}
                    allStages={stages}
                    reviewCycleId={cycle.id}
                    programId={program.id}
                    canManage={canManage}
                    roleAssignments={roleAssignments}
                    internalUsers={internalUsers}
                    documents={artifacts}
                    notes={stageNotes}
                    currentUserId={user.id}
                  />
                </section>
              )}

              <section className="mb-10">
                <h2 className="font-display text-xl text-navy-900 mb-4">Full review timeline</h2>
                <p className="text-sm text-ink-soft mb-4">
                  What has happened, what is happening now, and what comes next — per Policy
                  030, Appendix 3.
                </p>
                <WorkflowTimeline
                  stages={stages}
                  reviewCycleId={cycle.id}
                  programId={program.id}
                  canManage={canManage}
                  roleAssignments={roleAssignments}
                  internalUsers={internalUsers}
                  documents={artifacts}
                  notes={stageNotes}
                  currentUserId={user.id}
                />
              </section>

              <section className="mb-10">
                <h2 className="font-display text-xl text-navy-900 mb-4">Documents & artifacts</h2>
                <div className="bg-white rounded-sm border border-line shadow-sm">
                  {artifacts.length === 0 ? (
                    <p className="px-6 py-8 text-center text-sm text-ink-soft">
                      No documents recorded yet for this cycle.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {artifacts.map((a) => {
                        const stageForDoc = stages.find((s) => s.id === a.workflowStageId);
                        return (
                          <li key={a.id} className="px-6 py-3 flex items-center justify-between text-sm">
                            <div>
                              {a.fileName ? (
                                <a
                                  href={`/api/documents/${a.id}`}
                                  className="font-medium text-maroon-700 hover:underline"
                                >
                                  {a.fileName}
                                </a>
                              ) : (
                                <span className="font-medium text-ink">
                                  {a.artifactType.replace(/_/g, " ")}
                                </span>
                              )}
                              {stageForDoc && (
                                <p className="text-xs text-ink-soft mt-0.5">{stageForDoc.title}</p>
                              )}
                            </div>
                            <span className="text-ink-soft">{a.status}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>

              <section className="mb-10">
                <h2 className="font-display text-xl text-navy-900 mb-4">Communications log</h2>
                <div className="bg-white rounded-sm border border-line shadow-sm">
                  {emails.length === 0 ? (
                    <p className="px-6 py-8 text-center text-sm text-ink-soft">
                      No emails sent yet for this cycle.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {emails.map((e) => (
                        <li key={e.id} className="px-6 py-3 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-ink">{e.subject}</span>
                            <span
                              className={
                                e.sendStatus === "sent"
                                  ? "text-success"
                                  : e.sendStatus === "failed"
                                  ? "text-danger"
                                  : "text-warning"
                              }
                            >
                              {e.sendStatus}
                            </span>
                          </div>
                          <p className="text-ink-soft text-xs mt-0.5">
                            To: {(e.recipients as string[]).join(", ")}
                            {" · "}
                            {formatDateTime(e.sentAt ?? e.createdAt)}
                          </p>
                          {e.failureReason && (
                            <p className="text-danger text-xs mt-0.5">{e.failureReason}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {scheduledEmails.length > 0 && (
                <section>
                  <h2 className="font-display text-xl text-navy-900 mb-4">Scheduled emails</h2>
                  <div className="bg-white rounded-sm border border-line shadow-sm">
                    <ul className="divide-y divide-line">
                      {scheduledEmails.map((s) => (
                        <li key={s.id} className="px-6 py-3 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-ink">{s.subject}</span>
                            <span
                              className={
                                s.status === "sent"
                                  ? "text-success"
                                  : s.status === "failed"
                                  ? "text-danger"
                                  : s.status === "cancelled"
                                  ? "text-ink-soft"
                                  : "text-warning"
                              }
                            >
                              {s.status}
                            </span>
                          </div>
                          <p className="text-ink-soft text-xs mt-0.5">
                            To: {(s.recipientTo as string[]).join(", ")} · Scheduled for{" "}
                            {formatDateTime(s.scheduledForUtc)} ({s.senderTimezone} time)
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function SummaryBox({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="bg-white rounded-sm border border-line shadow-sm px-5 py-4">
      <p className="text-xs uppercase tracking-wider text-ink-soft">{label}</p>
      <p className={`font-display text-navy-900 mt-1 capitalize ${small ? "text-sm" : "text-2xl"}`}>
        {value}
      </p>
    </div>
  );
}
