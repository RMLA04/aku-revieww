import Link from "next/link";
import { requestPasswordReset } from "@/lib/actions/users";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const params = await searchParams;

  async function handleSubmit(formData: FormData) {
    "use server";
    await requestPasswordReset(formData);
    const { redirect } = await import("next/navigation");
    redirect("/forgot-password?sent=1");
  }

  return (
    <main className="flex-1 flex items-center justify-center px-4 bg-paper-dim">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-maroon-700 text-maroon-700 font-display text-xl font-semibold mb-5">
            AKU
          </div>
          <h1 className="font-display text-page-title text-ink tracking-tight">Reset your password</h1>
        </div>

        <div className="bg-white border border-line border-t-2 border-t-maroon-700 p-8">
          {params.sent ? (
            <div className="text-sm text-ink">
              <p className="font-medium mb-1">Check your email.</p>
              <p className="text-ink-soft">
                If an account exists for that address, a reset link has been sent — valid for 1 hour.
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-ink-soft mb-6">
                Enter your account email and we'll send a link to reset your password.
              </p>
              <form action={handleSubmit} className="space-y-4">
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="you@aku.edu"
                  className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
                />
                <button
                  type="submit"
                  className="hover-lift w-full rounded-sm bg-maroon-700 hover:bg-maroon-800 text-white font-medium py-2.5 transition-colors"
                >
                  Send reset link
                </button>
              </form>
            </>
          )}
          <p className="text-xs text-ink-soft mt-5 text-center">
            <Link href="/login" className="hover:underline">
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
