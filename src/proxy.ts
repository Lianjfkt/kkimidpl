import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const VALID_ROLES = new Set(['owner', 'pelatih', 'ortu']);
const SESSION_COOKIE = 'sb_access_token';

async function verifySessionAndRole(token: string): Promise<'owner' | 'pelatih' | 'ortu' | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey || !token) return null;

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    if (!userRes.ok) return null;
    const userData = await userRes.json();
    const userId = userData?.id;
    if (!userId) return null;

    const profileKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;
    const profileRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=role`,
      {
        headers: {
          apikey: profileKey,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ? profileKey : token}`,
        },
        cache: 'no-store',
      }
    );
    if (!profileRes.ok) return null;
    const profiles = await profileRes.json();
    const role = profiles?.[0]?.role;
    return VALID_ROLES.has(role) ? role : null;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const path = url.pathname;

  const isOwnerPath = path.startsWith('/owner');
  const isPelatihPath = path.startsWith('/pelatih');
  const isOrtuPath = path.startsWith('/ortu');
  const isSettingsPath = path.startsWith('/settings');
  const isLoginPath = path === '/login';
  const isProtectedPath = isOwnerPath || isPelatihPath || isOrtuPath || isSettingsPath;

  const token = request.cookies.get(SESSION_COOKIE)?.value || null;
  const role = token ? await verifySessionAndRole(token) : null;

  if (!role && isProtectedPath) {
    url.pathname = '/login';
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (role) {
    if (isLoginPath) {
      url.pathname = `/${role}`;
      return NextResponse.redirect(url);
    }

    if (isOwnerPath && role !== 'owner') {
      url.pathname = `/${role}`;
      return NextResponse.redirect(url);
    }
    if (isPelatihPath && role !== 'pelatih' && role !== 'owner') {
      url.pathname = `/${role}`;
      return NextResponse.redirect(url);
    }
    if (isOrtuPath && role !== 'ortu' && role !== 'owner') {
      url.pathname = `/${role}`;
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/login', '/owner/:path*', '/pelatih/:path*', '/ortu/:path*', '/settings', '/settings/:path*'],
};
