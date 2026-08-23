import { resetPasswordWithToken } from "@/lib/actions/users";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;

  async function handleSubmit(formData: FormData) {
    "use server";
    try {
      await resetPasswordWithToken(formData);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      const { redirect } = await import("next/navigation");
      redirect(`/reset-password?token=${formData.get("token")}&error=${encodeURIComponent(message)}`);
    }
  }

  if (!params.token) {
    return (
      <main className="flex-1 flex items-center justify-center px-4 bg-paper-dim">
        <p className="text-ink-soft">This reset link is missing its token.</p>
      </main>
    );
  }

  return (
    <main className="flex-1 flex items-center justify-center px-4 bg-paper-dim">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-maroon-700 text-maroon-700 font-display text-xl font-semibold mb-5">
            AKU
          </div>
          <h1 className="font-display text-page-title text-ink tracking-tight">Set a new password</h1>
        </div>

        <div className="bg-white border border-line border-t-2 border-t-maroon-700 p-8">
          {params.error && (
            <div className="mb-5 rounded-sm border border-danger/30 bg-maroon-100 px-4 py-3 text-sm text-danger">
              {params.error}
            </div>
          )}
          <form action={handleSubmit} className="space-y-4">
            <input type="hidden" name="token" value={params.token} />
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
              Set new password
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
