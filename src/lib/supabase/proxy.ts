import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/manpower-registration", "/api/manpower-registration"];

/**
 * Refreshes the Supabase session cookie and redirects unauthenticated visitors to /login.
 * This is a first line of defence only: every page and server action re-checks authorisation
 * server-side (src/lib/auth.ts) and the database enforces RLS regardless.
 */
export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return new NextResponse("Supabase environment variables are missing. See README.md → Local setup.", { status: 500 });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims() verifies the token's signature and expiry locally (and refreshes it when expired): no network round trip to the
  // Auth server on every request. Server actions re-verify with getUser(); the database enforces RLS from the same JWT.
  const { data: claimsData } = await supabase.auth.getClaims();
  const data = { user: claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null };
  // /unsubscribe/* is the public opt-out page (needs an unguessable token). /api/cron/* is called by the scheduler without a session; each handler authenticates with CRON_SECRET itself.
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname === p) || request.nextUrl.pathname.startsWith("/api/cron/")
    || request.nextUrl.pathname.startsWith("/unsubscribe/") || request.nextUrl.pathname.startsWith("/api/unsubscribe/") || request.nextUrl.pathname === "/api/webhooks/resend";

  if (!data.user && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    // Distinguish "session expired" from a first visit.
    const hadCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
    if (hadCookie) loginUrl.searchParams.set("reason", "expired");
    else if (request.nextUrl.pathname !== "/") loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    const redirect = NextResponse.redirect(loginUrl);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  if (data.user && request.nextUrl.pathname === "/login") {
    const home = request.nextUrl.clone();
    home.pathname = "/";
    home.search = "";
    return NextResponse.redirect(home);
  }
  return response;
}
