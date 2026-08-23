"use client";

import { useState } from "react";
import Link from "next/link";

export function LoginForm({
  action,
  callbackUrl,
  hasError,
}: {
  action: (formData: FormData) => void;
  callbackUrl: string;
  hasError: boolean;
}) {
  const [mode, setMode] = useState<"user" | "admin">("user");

  return (
    <div className="bg-paper rounded-sm shadow-sm border border-line border-t-2 border-maroon-700 p-8">
      <h2 className="font-display text-xl text-maroon-800 mb-1">Sign in</h2>
      <p className="text-sm text-ink-soft mb-6">
        Choose how you'd like to sign in, then enter your account details.
      </p>

      {/* Login mode toggle — a UX guardrail, not a separate privilege grant.
          Access is still determined entirely by the account's real role. */}
      <div
        role="tablist"
        aria-label="Login mode"
        className="grid grid-cols-2 gap-1 mb-6 bg-paper-dim rounded-sm p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "user"}
          onClick={() => setMode("user")}
          className={`text-sm font-medium py-2 rounded-sm transition-colors ${
            mode === "user"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-ink-soft hover:text-ink"
          }`}
        >
          Team member
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "admin"}
          onClick={() => setMode("admin")}
          className={`text-sm font-medium py-2 rounded-sm transition-colors ${
            mode === "admin"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-ink-soft hover:text-ink"
          }`}
        >
          Administrator
        </button>
      </div>

      {hasError && (
        <div className="mb-5 rounded-sm border border-danger/30 bg-maroon-100 px-4 py-3 text-sm text-danger">
          {mode === "admin"
            ? "No administrator account matches those details."
            : "Incorrect email or password."}
        </div>
      )}

      <form action={action} className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl} />
        <input type="hidden" name="loginMode" value={mode} />
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-ink mb-1">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
            placeholder="you@aku.edu"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-ink mb-1">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            className="w-full rounded-sm border border-line bg-white px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-maroon-700"
            placeholder="••••••••"
          />
        </div>
        <button
          type="submit"
          className="hover-lift w-full rounded-sm bg-maroon-700 hover:bg-maroon-800 text-white font-medium py-2.5 transition-colors"
        >
          Sign in as {mode === "admin" ? "administrator" : "team member"}
        </button>
      </form>

      <p className="text-xs text-center mt-3">
        <Link href="/forgot-password" className="text-ink-soft hover:text-maroon-700 hover:underline">
          Forgot your password?
        </Link>
      </p>

      <p className="text-xs text-ink-soft mt-5 text-center">
        No account? Ask your administrator to add you under Users.
      </p>
    </div>
  );
}
