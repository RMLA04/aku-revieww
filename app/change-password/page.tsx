import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { changeOwnPassword } from "@/lib/actions/users";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  const user = session!.user as { mustChangePassword?: boolean };
  const params = await searchParams;

  async function handleSubmit(formData: FormData) {
    "use server";
    try {
      await changeOwnPassword(formData);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      const { redirect } = await import("next/navigation");
      redirect(`/change-password?error=${encodeURIComponent(message)}`);
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-paper-dim flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          {user.mustChangePassword && (
            <div className="mb-5 rounded-sm border border-line bg-white px-4 py-3 text-sm text-ink">
              <p className="font-medium mb-0.5">Please set your own password.</p>
              <p className="text-ink-soft">
                Your account is still using a shared/temporary password. Choose one only you know
                before continuing.
              </p>
            </div>
          )}

          <div className="bg-white border border-line border-t-2 border-t-maroon-700 p-8">
            <h1 className="font-display text-subheading text-ink mb-1">Change your password</h1>
            <p className="text-sm text-ink-soft mb-6">
              Enter your current password, then choose a new one (at least 8 characters).
            </p>

            {params.error && (
              <div className="mb-5 rounded-sm border border-danger/30 bg-maroon-100 px-4 py-3 text-sm text-danger">
                {params.error}
              </div>
            )}

            <form action={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="currentPassword" className="block text-sm font-medium text-ink mb-1">
                  Current password
                </label>
                <input
                  id="currentPassword"
                  name="currentPassword"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
                />
              </div>
              <div>
                <label htmlFor="newPassword" className="block text-sm font-medium text-ink mb-1">
                  New password
                </label>
                <input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
                />
              </div>
              <div>
                <label htmlFor="confirmPassword" className="block text-sm font-medium text-ink mb-1">
                  Confirm new password
                </label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
                />
              </div>
              <button
                type="submit"
                className="hover-lift w-full rounded-sm bg-maroon-700 hover:bg-maroon-800 text-white font-medium py-2.5 transition-colors"
              >
                Change password
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
