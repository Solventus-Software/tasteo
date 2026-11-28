"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";

interface PaymentStatusProps {
    type: "success" | "canceled";
    slug: string;
    sessionId?: string;
}

export function PaymentStatus({ type, slug, sessionId }: PaymentStatusProps) {
    const t = useTranslations("payment");

    if (type === "success") {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center max-w-md mx-auto p-6">
                    <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path>
                        </svg>
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900 mb-2">
                        {t("success.title")}
                    </h1>
                    <p className="text-gray-600 mb-4">
                        {t("success.description")}
                    </p>
                    {sessionId && (
                        <p className="text-sm text-gray-500 mb-6">
                            {t("success.sessionNumber")} {sessionId.slice(-8)}
                        </p>
                    )}
                    <Link
                        href={`/${slug}/menu`}
                        className="inline-block bg-brand-gradient text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all"
                    >
                        {t("success.backToMenu")}
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="text-center max-w-md mx-auto p-6">
                <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <svg className="w-8 h-8 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 15.5c-.77.833.192 2.5 1.732 2.5z"></path>
                    </svg>
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">
                    {t("canceled.title")}
                </h1>
                <p className="text-gray-600 mb-6">
                    {t("canceled.description")}
                </p>
                <Link
                    href={`/${slug}/menu`}
                    className="inline-block bg-brand-gradient text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all"
                >
                    {t("canceled.backToMenu")}
                </Link>
            </div>
        </div>
    );
}