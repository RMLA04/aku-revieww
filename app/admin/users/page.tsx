import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { getUserOperationalSummaries } from "@/lib/db/queries";
import { createUser } from "@/lib/actions/users";

export default async function AdminUsersPage() {
  const session = await auth();
  const user = session!.user as { role: string };
  if (user.role !== "ADMIN") redirect("/dashboard");

  const summaries = (await getUserOperationalSummaries()).sort((a, b) =>
    a.user.name.localeCompare(b.user.name)
  );

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-paper-dim">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10">
          <h1 className="font-display text-page-title text-ink mb-1">Users</h1>
          <p className="text-ink-soft mb-8">
            Manage who has access and what role they hold, and see each person's operational
            load — programmes they're responsible for and their milestone status.
          </p>

          <div className="bg-white rounded-sm border border-line shadow-sm mb-10 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper-dim text-ink border-b-2 border-line text-left">
                <tr>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Name</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Role</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Region</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Programmes</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Milestones</th>
                  <th className="px-6 py-3 font-medium text-xs uppercase tracking-wider text-ink-soft">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {summaries.map(({ user: u, programCount, milestoneSummary }) => (
                  <tr key={u.id}>
                    <td className="px-6 py-3">
                      <p className="text-ink">{u.name}</p>
                      <p className="text-xs text-ink-soft">{u.email}</p>
                    </td>
                    <td className="px-6 py-3 text-ink-soft">{u.persistentRole}</td>
                    <td className="px-6 py-3 text-ink-soft">{u.region ?? "—"}</td>
                    <td className="px-6 py-3 text-ink-soft">
                      {programCount > 0 ? programCount : "—"}
                    </td>
                    <td className="px-6 py-3">
                      {milestoneSummary.total === 0 ? (
                        <span className="text-ink-soft">None set</span>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {milestoneSummary.overdue > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded-full bg-danger/10 text-danger">
                              {milestoneSummary.overdue} overdue
                            </span>
                          )}
                          {milestoneSummary.inProgress > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded-full bg-gold-500/20 text-gold-600">
                              {milestoneSummary.inProgress} active
                            </span>
                          )}
                          {milestoneSummary.completed > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded-full bg-success/10 text-success">
                              {milestoneSummary.completed} done
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3">{u.active ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-sm text-ink-soft mb-6">
            For the full milestone detail and to give feedback, see{" "}
            <Link href="/milestones" className="text-maroon-700 hover:underline">
              Milestones
            </Link>
            .
          </p>

          <div className="bg-white rounded-sm border border-line shadow-sm p-6">
            <h2 className="font-display text-lg text-navy-900 mb-4">Add a user</h2>
            <form action={createUser} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input name="name" placeholder="Full name" required className="border border-line rounded-sm px-3 py-2 text-sm" />
              <input name="email" type="email" placeholder="Email" required className="border border-line rounded-sm px-3 py-2 text-sm" />
              <select name="persistentRole" required className="border border-line rounded-sm px-3 py-2 text-sm">
                <option value="ADMIN">Administrator</option>
                <option value="QAA_REGIONAL">Quality Assurance Associate (regional)</option>
                <option value="QAI_NET_DIRECTOR">QAI_net Director</option>
                <option value="VP_QTL">Vice Provost, QTL</option>
                <option value="ASSOC_VP_QTL">Associate Vice Provost, QTL</option>
                <option value="QARC_CHAIR">QARC Chair</option>
                <option value="QARC_MEMBER">QARC Member</option>
                <option value="PROVOST">Provost</option>
                <option value="ENTITY_USER">Entity User</option>
              </select>
              <select name="region" className="border border-line rounded-sm px-3 py-2 text-sm">
                <option value="">No region (university-wide)</option>
                <option value="PK">Pakistan</option>
                <option value="EA">East Africa</option>
                <option value="UK">United Kingdom</option>
              </select>
              <input
                name="password"
                type="password"
                placeholder="Temporary password"
                required
                className="border border-line rounded-sm px-3 py-2 text-sm sm:col-span-2"
              />
              <button
                type="submit"
                className="sm:col-span-2 bg-maroon-700 hover:bg-maroon-800 text-white text-sm font-medium rounded-sm py-2"
              >
                Add user
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
