import { edgeAuth } from "@/lib/auth/edge";
import { NextResponse } from "next/server";

export default edgeAuth((req) => {
  const isLoggedIn = !!req.auth;
  const isLoginPage = req.nextUrl.pathname === "/login";
  const isChangePasswordPage = req.nextUrl.pathname === "/change-password";
  const isPasswordResetFlow =
    req.nextUrl.pathname === "/forgot-password" || req.nextUrl.pathname === "/reset-password";

  if (!isLoggedIn && !isLoginPage && !isPasswordResetFlow) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && isLoginPage) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  // Force a password change before anything else, for any account still
  // using a shared/temporary password (seeded or admin-created accounts).
  const mustChangePassword = (req.auth?.user as any)?.mustChangePassword;
  if (isLoggedIn && mustChangePassword && !isChangePasswordPage) {
    return NextResponse.redirect(new URL("/change-password", req.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
