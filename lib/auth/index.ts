import NextAuth from "next-auth";
import { authConfig } from "./config";

export const { handlers, signIn, signOut, auth } = NextAuth(authConfig);

// Role helpers -----------------------------------------------------------

export const ADMIN_ROLES = ["ADMIN"] as const;
export const OPERATIONS_ROLES = [
  "ADMIN",
  "QAA_REGIONAL",
  "QAI_NET_DIRECTOR",
] as const;

export type PersistentRole =
  | "ADMIN"
  | "PROVOST"
  | "VP_QTL"
  | "ASSOC_VP_QTL"
  | "QARC_CHAIR"
  | "QAI_NET_DIRECTOR"
  | "QAA_REGIONAL"
  | "QARC_MEMBER"
  | "ENTITY_USER";

export function canManageProgram(
  role: PersistentRole,
  userRegion: string | null,
  programRegion: string
) {
  if (role === "ADMIN") return true;
  if (role === "QAA_REGIONAL") return userRegion === programRegion;
  return false;
}

export function isAdmin(role: PersistentRole) {
  return role === "ADMIN";
}
