import Link from "next/link";
import { auth, signOut } from "@/lib/auth";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  QAA_REGIONAL: "Quality Assurance Associate",
  QAI_NET_DIRECTOR: "QAI_net Director",
  VP_QTL: "Vice Provost, QTL",
  ASSOC_VP_QTL: "Associate Vice Provost, QTL",
  QARC_CHAIR: "QARC Chair",
  QARC_MEMBER: "QARC Member",
  PROVOST: "Provost",
  ENTITY_USER: "Entity User",
};

export async function SiteHeader() {
  const session = await auth();
  const user = session?.user as
    | { name?: string | null; role?: string; region?: string | null }
    | undefined;

  return (
    <header className="sticky top-0 z-30 bg-white shadow-sm">
      {/* Thin institutional strip — matches the real site's green utility
          bar above the main white nav row. */}
      <div className="bg-maroon-700 h-2" aria-hidden />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 flex items-center justify-between h-20">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-full border-2 border-maroon-700 text-maroon-700 font-display font-semibold flex items-center justify-center text-sm shrink-0">
            AKU
          </div>
          <div className="leading-tight">
            <Link href="/dashboard" className="font-display text-ink text-lg tracking-tight">
              Programme Review System
            </Link>
            <p className="text-ink-soft text-[11px] italic">Academic Quality Framework — Policy 030</p>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-ink">
          <Link
            href="/dashboard"
            className="pb-1 border-b-2 border-transparent hover:border-maroon-700 hover:text-maroon-700 transition-colors"
          >
            Dashboard
          </Link>
          <Link
            href="/programs"
            className="pb-1 border-b-2 border-transparent hover:border-maroon-700 hover:text-maroon-700 transition-colors"
          >
            Programmes
          </Link>
          <Link
            href="/milestones"
            className="pb-1 border-b-2 border-transparent hover:border-maroon-700 hover:text-maroon-700 transition-colors"
          >
            Milestones
          </Link>
          {user?.role === "ADMIN" && (
            <Link
              href="/admin/users"
              className="pb-1 border-b-2 border-transparent hover:border-maroon-700 hover:text-maroon-700 transition-colors"
            >
              Users
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-4">
          {user && (
            <div className="text-right hidden sm:block">
              <p className="text-sm text-ink leading-none font-medium">{user.name}</p>
              <p className="text-[11px] text-ink-soft mt-1">
                {ROLE_LABELS[user.role ?? ""] ?? user.role}
                {user.region ? ` · ${user.region}` : ""}
              </p>
            </div>
          )}
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button
              type="submit"
              className="text-xs border border-line text-ink-soft px-3 py-1.5 hover:border-maroon-700 hover:text-maroon-700 transition-colors"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
