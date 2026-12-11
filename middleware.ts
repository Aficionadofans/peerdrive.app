import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  // Sample mode contains no live renter or booking data.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.next();

  const username = process.env.ADMIN_DASHBOARD_USER;
  const password = process.env.ADMIN_DASHBOARD_PASSWORD;
  if (!username || !password) {
    return new NextResponse("Configure dashboard access before connecting live data.", { status: 503 });
  }

  const authorization = request.headers.get("authorization");
  if (authorization !== `Basic ${btoa(`${username}:${password}`)}`) {
    return new NextResponse("Authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Peerdrive Fleet Console"' },
    });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/"] };
