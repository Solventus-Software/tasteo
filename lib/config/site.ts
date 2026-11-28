/** Links and names that change per deployment. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

/** When set, registration is closed and sign-up links go here instead. */
export const EARLY_ACCESS_URL = process.env.NEXT_PUBLIC_EARLY_ACCESS_URL || undefined;

export const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL || undefined;
export const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || undefined;

/** Where "powered by" links point. */
export const MARKETING_URL = process.env.NEXT_PUBLIC_MARKETING_URL || APP_URL;

/** Host shown in menu addresses, e.g. "example.com". */
export const APP_HOST = APP_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Where the self-hosting docs live (for example the repository's docs folder). */
export const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL?.replace(/\/$/, '') || undefined;
export const INVOICING_DOCS_URL = DOCS_URL ? `${DOCS_URL}/self-hosting.md#invoicing` : undefined;
