import { NextResponse, type NextRequest } from "next/server";

/** Basic-auth gate for the /admin dashboard pages. (Runs on the Edge runtime,
 * so Node crypto is unavailable — API routes do their own key checks.) */
export function middleware(req: NextRequest) {
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const expectedPass = process.env.ADMIN_PASSWORD;

  const deny = () =>
    new NextResponse("Authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Hemp Voice Admin"' },
    });

  // Locked unless a password is configured.
  if (!expectedPass) {
    return new NextResponse("Admin dashboard is not configured", { status: 503 });
  }

  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return deny();

  let decoded: string;
  try {
    decoded = atob(auth.slice(6));
  } catch {
    return deny();
  }
  const sep = decoded.indexOf(":");
  if (sep < 0) return deny();
  if (
    !constantTimeEqual(decoded.slice(0, sep), expectedUser) ||
    !constantTimeEqual(decoded.slice(sep + 1), expectedPass)
  ) {
    return deny();
  }
  return NextResponse.next();
}

function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export const config = {
  matcher: ["/admin/:path*", "/admin"],
};
