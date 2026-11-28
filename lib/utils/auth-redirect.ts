/**
 * Where to go after signing in or up. Only paths of this site: anything else
 * in `redirect_url` (other hosts, `//host`, `/\host`) is ignored.
 */
export function authRedirect(redirectUrl: string | null | undefined): string | undefined {
  return redirectUrl && /^\/(?![/\\])/.test(redirectUrl) ? redirectUrl : undefined;
}

/** Keep the destination when moving between sign-in and sign-up. */
export function withAuthRedirect(path: string, redirect: string | undefined): string {
  return redirect ? `${path}?redirect_url=${encodeURIComponent(redirect)}` : path;
}

/** Invited people may create an account while sign-up is closed (early access). */
export function isInvitation(redirect: string | undefined): boolean {
  return redirect?.startsWith('/invite/') ?? false;
}
