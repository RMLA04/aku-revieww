import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe auth config, used only by middleware.ts. Must not import
 * anything that touches Postgres or bcrypt — those aren't Edge-runtime
 * compatible. This config only handles route-protection logic based on
 * the already-issued JWT; it does not perform credential verification.
 */
export const authConfigEdge: NextAuthConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  providers: [],
  callbacks: {
    jwt: async ({ token }) => token,
    session: async ({ session, token }) => {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = token.role;
        (session.user as any).region = token.region;
        (session.user as any).mustChangePassword = token.mustChangePassword;
      }
      return session;
    },
  },
};

import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

/**
 * Full auth config, used in the API route handler and everywhere auth() is
 * called from Server Components/Actions (all Node runtime, not Edge).
 */
export const authConfig: NextAuthConfig = {
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        loginMode: { label: "Login mode", type: "text" },
      },
      authorize: async (credentials) => {
        const email = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;
        const loginMode = (credentials?.loginMode as string | undefined) ?? "user";
        if (!email || !password) return null;

        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email.toLowerCase().trim()))
          .limit(1);

        if (!user || !user.active) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        // Enforce that the chosen login mode matches the account's actual
        // role category. This is a UX guardrail (so people land in the
        // right portal), not an additional privilege check — the real
        // authorization still happens via persistentRole everywhere else.
        const isAdminAccount = user.persistentRole === "ADMIN";
        if (loginMode === "admin" && !isAdminAccount) return null;
        if (loginMode === "user" && isAdminAccount) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.persistentRole,
          region: user.region ?? null,
          mustChangePassword: user.mustChangePassword,
        };
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.role = (user as any).role;
        token.region = (user as any).region;
        token.id = (user as any).id;
        token.mustChangePassword = (user as any).mustChangePassword;
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = token.role;
        (session.user as any).region = token.region;
        (session.user as any).mustChangePassword = token.mustChangePassword;
      }
      return session;
    },
  },
};
