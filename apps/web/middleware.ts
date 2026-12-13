import { NextResponse, type NextRequest } from 'next/server';
import { UNLOCK_COOKIE, verifyUnlock } from './lib/unlock-cookie';

/** Every page and server action needs the signed "unlocked" cookie; otherwise go to /unlock. */
export async function middleware(req: NextRequest) {
  if (await verifyUnlock(req.cookies.get(UNLOCK_COOKIE)?.value)) return NextResponse.next();
  if (req.method !== 'GET') return new NextResponse('Locked', { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/unlock';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  runtime: 'nodejs',
  // Everything except the unlock page and static files the browser needs before unlocking.
  matcher: ['/((?!unlock|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/).*)'],
};
