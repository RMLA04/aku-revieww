import NextAuth from "next-auth";
import { authConfigEdge } from "./config";

// Lightweight, Edge-runtime-safe auth instance for middleware only.
export const { auth: edgeAuth } = NextAuth(authConfigEdge);
