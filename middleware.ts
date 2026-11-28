// middleware.ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

// Define protected routes more specifically
const isProtectedRoute = createRouteMatcher([
  '/admin(.*)',
  '/dashboard(.*)',
  '/post-auth(.*)',
  '/onboarding(.*)',
  '/user-onboarding(.*)',
  '/account-inactive(.*)',
  // Note: We're NOT including /api/clerk/webhook here since it's a public webhook endpoint
]);

// Public routes that should bypass auth completely
const isPublicRoute = createRouteMatcher([
  '/',
  '/sign-in(.*)', // Sign-in page
  '/sign-up(.*)', // Sign-up page
  '/invite/accept(.*)', // Public invitation acceptance page
  '/invite/client/accept(.*)', // Public client-owner invitation acceptance page
  '/pricing',
  '/menu(.*)', // Public menu viewing
  '/api/clerk/webhook(.*)', // Clerk webhooks need to be public
  '/api/stripe(.*)', // Stripe API routes for guest checkout
]);

export default clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;
  // Skip auth for public routes
  if (isPublicRoute(req)) {
    // Add performance headers for public routes
    const response = NextResponse.next();

    // Cache static assets
    if (pathname.match(/\.(ico|png|jpg|jpeg|svg|gif|webp)$/)) {
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }

    return response;
  }

  // Protect specific routes with custom sign-in URL
  if (isProtectedRoute(req)) {
    const signInUrl = new URL('/sign-in', req.url);
    await auth.protect({
      unauthenticatedUrl: signInUrl.toString(),
      unauthorizedUrl: signInUrl.toString(),
    });
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    // Run middleware only on app routes:
    // - skip Next internals and Vercel internals
    // - skip any request that targets a file (contains a dot extension)
    '/((?!_next|_vercel|.*\\..*).*)',
    // Always run for API/TRPC routes
    '/(api|trpc)(.*)',
  ],
};
