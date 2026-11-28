import type { NextConfig } from "next";

type RemotePattern = { protocol: "http" | "https"; hostname: string; port: string; pathname: string };

/**
 * Uploaded photos are served by the Convex backend itself. *.convex.cloud
 * covers Convex Cloud; this adds the backend the app actually points at, so a
 * local (http://127.0.0.1:3210) or self-hosted backend shows photos too.
 */
function convexImagePattern(): RemotePattern[] {
    const raw = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!raw) return [];
    try {
        const url = new URL(raw);
        if (url.hostname.endsWith(".convex.cloud")) return [];
        return [
            {
                protocol: url.protocol === "http:" ? "http" : "https",
                hostname: url.hostname,
                port: url.port,
                pathname: "/api/storage/**",
            },
        ];
    } catch {
        return [];
    }
}

const nextConfig: NextConfig = {
    experimental: {
        // ppr: true, // Disabled: PPR only available in canary versions. Re-enable when upgrading to canary or when PPR becomes stable.
        clientSegmentCache: true,
    },
    // Lint and typecheck are enforced in CI (.github/workflows/ci.yaml) and
    // locally; running them again inside the Vercel build container doubles
    // build time and has hung builds on the Hobby builder (2026-08-24:
    // "Linting and checking validity of types" stalled 35+ min → 45-min kill).
    eslint: {
        ignoreDuringBuilds: true,
    },
    typescript: {
        ignoreBuildErrors: true,
    },
    async rewrites() {
        return {
            beforeFiles: [
                // Block common bot probes for Next.js fingerprinting.
                // Rewrite to a non-existent internal path so Next.js returns 404
                // without processing the request through the app.
                {
                    source: "/_next/static/not-found.txt",
                    destination: "/404",
                },
            ],
        };
    },
    async headers() {
        return [
            {
                // Cache 404 responses for bot probe paths so CDNs/clients stop retrying
                source: "/_next/static/not-found.txt",
                headers: [
                    {
                        key: "Cache-Control",
                        value: "public, max-age=86400, s-maxage=86400",
                    },
                ],
            },
            {
                source: "/(.*)",
                headers: [
                    {
                        key: "X-Frame-Options",
                        value: "DENY",
                    },
                    {
                        key: "X-Content-Type-Options",
                        value: "nosniff",
                    },
                    {
                        key: "Referrer-Policy",
                        value: "strict-origin-when-cross-origin",
                    },
                    {
                        key: "X-DNS-Prefetch-Control",
                        value: "on",
                    },
                    {
                        key: "Strict-Transport-Security",
                        value: "max-age=31536000; includeSubDomains",
                    },
                    {
                        key: "Permissions-Policy",
                        value: "camera=(), microphone=(), geolocation=()",
                    },
                ],
            },
        ];
    },
    images: {
        remotePatterns: [
            {
                protocol: "https",
                hostname: "images.unsplash.com",
                port: "",
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "unsplash.com",
                port: "",
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "*.convex.cloud",
                port: "",
                pathname: "/**",
            },
            ...convexImagePattern(),
        ],
        qualities: [60, 75, 85, 90, 100],
    },
};

export default nextConfig;
