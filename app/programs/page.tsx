import Link from "next/link";
import { auth, canManageProgram } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { getProgramsTableData } from "@/lib/db/queries";
import { EditableLeadershipCell } from "@/components/editable-leadership-cell";
import { AddProgramButton } from "@/components/add-program-button";
import { DeleteProgramButton } from "@/components/delete-program-button";
import { EditProgramRow } from "@/components/edit-program-row";

export default async function ProgramsPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string; q?: string; sort?: string; status?: string }>;
}) {
  const session = await auth();
  const user = session!.user as { role: string; region: string | null };
  const { region: filterRegion, q, sort, status } = await searchParams;

  // Per explicit instruction (2026-08-19): every user browses the FULL
  // programme list, regardless of region — only editing stays region-scoped.
  let allPrograms = await getProgramsTableData();

  if (filterRegion) {
    allPrograms = allPrograms.filter((p) => p.region === filterRegion);
  }
  if (status) {
    allPrograms = allPrograms.filter((p) => p.activeCycleStatus === status);
  }
  if (q) {
    const needle = q.toLowerCase();
    allPrograms = allPrograms.filter(
      (p) =>
        p.name.toLowerCase().includes(needle) ||
        p.entityName.toLowerCase().includes(needle) ||
        (p.entityShortCode ?? "").toLowerCase().includes(needle)
    );
  }

  const sortMode = sort || "name";
  allPrograms = [...allPrograms].sort((a, b) => {
    if (sortMode === "year") return (b.yearOfCommencement ?? 0) - (a.yearOfCommencement ?? 0);
    if (sortMode === "year_asc") return (a.yearOfCommencement ?? 0) - (b.yearOfCommencement ?? 0);
    if (sortMode === "recent") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (sortMode === "region") return a.region.localeCompare(b.region) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-paper-dim">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10">
          <div className="mb-4">
            <h1 className="font-display text-page-title text-ink mb-1">Programmes</h1>
            <p className="text-ink-soft">
              All 50 real programmes are visible to every account. Editing (Programme
              Director / Dean, workflow steps) is limited to your own region.
            </p>
          </div>

          {(user.role === "ADMIN" || user.role === "QAA_REGIONAL") && (
            <div className="mb-6">
              <AddProgramButton role={user.role} region={user.region} />
            </div>
          )}

          <div className="flex items-end justify-between flex-wrap gap-4 mb-8">
            <form method="get" className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                name="q"
                defaultValue={q ?? ""}
                placeholder="Search by name or entity..."
                className="text-sm border border-line rounded-sm px-3 py-1.5 bg-white min-w-[200px]"
              />
              <select
                name="region"
                defaultValue={filterRegion ?? ""}
                className="text-sm border border-line rounded-sm px-2 py-1.5 bg-white"
              >
                <option value="">All regions</option>
                <option value="PK">Pakistan</option>
                <option value="EA">East Africa</option>
                <option value="UK">United Kingdom</option>
              </select>
              <select
                name="status"
                defaultValue={status ?? ""}
                className="text-sm border border-line rounded-sm px-2 py-1.5 bg-white"
              >
                <option value="">Any cycle status</option>
                <option value="active">Active cycle</option>
                <option value="completed">Completed cycle</option>
              </select>
              <select
                name="sort"
                defaultValue={sortMode}
                className="text-sm border border-line rounded-sm px-2 py-1.5 bg-white"
              >
                <option value="name">Sort: Name (A–Z)</option>
                <option value="year">Sort: Year (newest first)</option>
                <option value="year_asc">Sort: Year (oldest first)</option>
                <option value="recent">Sort: Recently added</option>
                <option value="region">Sort: Region</option>
              </select>
              <button
                type="submit"
                className="text-sm bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm"
              >
                Apply
              </button>
              {(q || filterRegion || status) && (
                <Link href="/programs" className="text-sm text-ink-soft hover:underline">
                  Clear
                </Link>
              )}
            </form>
          </div>

          <p className="text-xs text-ink-soft mb-3">
            {allPrograms.length} programme{allPrograms.length === 1 ? "" : "s"}
          </p>

          <div className="bg-white rounded-sm border border-line shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper-dim text-ink border-b-2 border-line text-left">
                <tr>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Programme</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Entity</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Region</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Programme Director</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Entity Dean</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Commenced</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Cycle</th>
                  <th className="px-3 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft"></th>
                  {user.role === "ADMIN" && (
                    <th className="px-3 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft"></th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {allPrograms.map((p) => {
                  const canEdit = canManageProgram(user.role as any, user.region, p.region);
                  return (
                    <tr key={p.id} className="hover:bg-paper-dim transition-colors hover-lift">
                      <EditProgramRow
                        programId={p.id}
                        name={p.name}
                        entityShortCode={p.entityShortCode ?? ""}
                        region={p.region}
                        yearOfCommencement={p.yearOfCommencement}
                        canEdit={canEdit}
                      >
                        <td className="px-6 py-4">
                          <Link href={`/programs/${p.id}`} className="text-maroon-700 font-medium hover:underline">
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-6 py-4 text-ink-soft">{p.entityShortCode}</td>
                        <td className="px-6 py-4 text-ink-soft">{p.region}</td>
                        <td className="px-6 py-4">
                          <EditableLeadershipCell
                            reviewCycleId={p.activeCycleId}
                            programId={p.id}
                            role="PROGRAMME_DIRECTOR"
                            currentName={p.programDirector}
                            canEdit={canEdit}
                          />
                        </td>
                        <td className="px-6 py-4">
                          <EditableLeadershipCell
                            reviewCycleId={p.activeCycleId}
                            programId={p.id}
                            role="DEAN_OR_ENTITY_HEAD"
                            currentName={p.dean}
                            canEdit={canEdit}
                          />
                        </td>
                        <td className="px-6 py-4 text-ink-soft">{p.yearOfCommencement ?? "—"}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`text-xs px-2 py-1 rounded-full ${
                              p.activeCycleStatus === "completed"
                                ? "bg-success/10 text-success"
                                : "bg-gold-500/20 text-gold-600"
                            }`}
                          >
                            {p.activeCycleStatus ?? "—"}
                          </span>
                        </td>
                      </EditProgramRow>
                      {user.role === "ADMIN" && (
                        <td className="px-3 py-4">
                          <DeleteProgramButton programId={p.id} programName={p.name} />
                        </td>
                      )}
                    </tr>
                  );
                })}
                {allPrograms.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-6 py-10 text-center text-ink-soft">
                      No programmes match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
