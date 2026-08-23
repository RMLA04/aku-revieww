"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { users, passwordResetTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { auth, signIn, signOut } from "@/lib/auth";
import { AuthError } from "next-auth";
import { sendTrackedEmail } from "@/lib/email/send";
import { buildGreeting } from "@/lib/utils/greeting";

/**
 * First-run setup only. Creates the very first administrator account, but
 * ONLY if the users table is completely empty — this is not a general
 * sign-up path. Once any account exists, this function refuses.
 */
export async function createFirstAdmin(formData: FormData) {
  const existingUsers = await db.select().from(users).limit(1);
  if (existingUsers.length > 0) {
    throw new Error("An account already exists — first-run setup is no longer available.");
  }

  const name = formData.get("name") as string;
  const email = (formData.get("email") as string).toLowerCase().trim();
  const password = formData.get("password") as string;

  const passwordHash = await bcrypt.hash(password, 10);

  await db.insert(users).values({
    name,
    email,
    passwordHash,
    persistentRole: "ADMIN",
    region: null,
    mustChangePassword: false, // they just chose their own password — no need to force a change
  });

  try {
    await signIn("credentials", {
      email,
      password,
      loginMode: "admin",
      redirectTo: "/dashboard",
    });
  } catch (err) {
    if (err instanceof AuthError) {
      redirect("/login");
    }
    throw err;
  }
}

export async function createUser(formData: FormData) {
  const session = await auth();
  const actor = session?.user as { role: string } | undefined;
  if (!actor || actor.role !== "ADMIN") {
    throw new Error("Only administrators can add users.");
  }

  const name = formData.get("name") as string;
  const email = (formData.get("email") as string).toLowerCase().trim();
  const persistentRole = formData.get("persistentRole") as any;
  const region = (formData.get("region") as string) || null;
  const password = formData.get("password") as string;

  const passwordHash = await bcrypt.hash(password, 10);

  await db.insert(users).values({
    name,
    email,
    passwordHash,
    persistentRole,
    region: region as any,
  });

  revalidatePath("/admin/users");
}

/**
 * Change-your-own-password, requires the current password for
 * verification. Clears mustChangePassword so this only interrupts login
 * once. Signs the user out afterward and asks them to log back in with
 * the new password — simpler and more reliable than trying to refresh a
 * live JWT mid-session.
 */
export async function changeOwnPassword(formData: FormData) {
  const session = await auth();
  const actor = session?.user as { id: string; email: string } | undefined;
  if (!actor) throw new Error("Not authenticated.");

  const currentPassword = formData.get("currentPassword") as string;
  const newPassword = formData.get("newPassword") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (newPassword.length < 8) throw new Error("New password must be at least 8 characters.");
  if (newPassword !== confirmPassword) throw new Error("New passwords do not match.");

  const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  if (!user) throw new Error("Account not found.");

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new Error("Current password is incorrect.");

  const newHash = await bcrypt.hash(newPassword, 10);
  await db
    .update(users)
    .set({ passwordHash: newHash, mustChangePassword: false })
    .where(eq(users.id, actor.id));

  await signOut({ redirectTo: "/login?passwordChanged=1" });
}

/**
 * Requests a password reset email. Always behaves the same way whether or
 * not the email exists, so this can't be used to probe which emails are
 * registered. Real link, real token, honestly logged/sent via the same
 * email pipeline as everything else — no fake "email sent" confirmation
 * if it actually failed.
 */
export async function requestPasswordReset(formData: FormData) {
  const email = (formData.get("email") as string).toLowerCase().trim();

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (user) {
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await db.insert(passwordResetTokens).values({
      userId: user.id,
      token,
      expiresAt,
    });

    const baseUrl = process.env.NEXTAUTH_URL || process.env.AUTH_URL || "http://localhost:3000";
    const resetLink = `${baseUrl}/reset-password?token=${token}`;

    await sendTrackedEmail({
      to: [user.email],
      subject: "Reset your AKU Programme Review System password",
      body: `${buildGreeting(user.email)}\n\nA password reset was requested for your account. If this was you, click the link below (valid for 1 hour):\n\n${resetLink}\n\nIf you didn't request this, you can safely ignore this email — your password will not change.\n\n— AKU Programme Review System`,
    });
  }
  // Always the same outcome regardless of whether the email exists — the
  // page tells the user to check their inbox either way.
}

export async function resetPasswordWithToken(formData: FormData) {
  const token = formData.get("token") as string;
  const newPassword = formData.get("newPassword") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (newPassword.length < 8) throw new Error("New password must be at least 8 characters.");
  if (newPassword !== confirmPassword) throw new Error("New passwords do not match.");

  const [resetRow] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.token, token)).limit(1);
  if (!resetRow) throw new Error("This reset link is invalid.");
  if (resetRow.used) throw new Error("This reset link has already been used.");
  if (new Date(resetRow.expiresAt) < new Date()) throw new Error("This reset link has expired — request a new one.");

  const newHash = await bcrypt.hash(newPassword, 10);
  await db
    .update(users)
    .set({ passwordHash: newHash, mustChangePassword: false })
    .where(eq(users.id, resetRow.userId));

  await db.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.id, resetRow.id));

  redirect("/login?passwordReset=1");
}
