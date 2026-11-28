"use client";

import { ArrowLeft } from 'lucide-react';
import { useRouter, useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

export function CheckoutSkeleton() {
  const router = useRouter();
  const params = useParams();
  const slug = params.slug as string;
  const t = useTranslations('checkout');

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push(`/${slug}/menu`)}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="font-medium">{t('backButton')}</span>
            </button>
            <div className="text-center">
              <div className="h-8 w-32 bg-gray-200 rounded animate-pulse mb-1"></div>
              <p className="text-sm text-gray-600">tasteo</p>
            </div>
            <div className="w-20"></div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto">
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Order Summary Skeleton */}
          <div className="lg:order-2">
            <div className="p-6 sticky top-8">
              {/* Items Skeleton */}
              <div className="space-y-4 mb-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-3">
                    <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gray-200 animate-pulse"></div>
                    <div className="flex-1 min-w-0">
                      <div className="h-5 bg-gray-200 rounded animate-pulse mb-2"></div>
                      <div className="h-4 bg-gray-100 rounded animate-pulse w-3/4"></div>
                    </div>
                    <div className="flex-shrink-0">
                      <div className="h-5 w-16 bg-gray-200 rounded animate-pulse"></div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Total Skeleton */}
              <div className="border-t border-gray-200 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="h-4 w-20 bg-gray-200 rounded animate-pulse"></div>
                  <div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div>
                </div>
                <div className="flex items-center justify-between mb-4">
                  <div className="h-4 w-16 bg-gray-200 rounded animate-pulse"></div>
                  <div className="h-4 w-12 bg-gray-200 rounded animate-pulse"></div>
                </div>
                <div className="flex items-center justify-between border-t border-gray-200 pt-4">
                  <div className="h-6 w-24 bg-gray-200 rounded animate-pulse"></div>
                  <div className="h-6 w-20 bg-gray-200 rounded animate-pulse"></div>
                </div>
              </div>

              {/* Button Skeleton */}
              <div className="w-full mt-6 h-14 bg-gray-200 rounded-xl animate-pulse"></div>

              {/* Stripe Badge Skeleton */}
              <div className="mt-6 px-2">
                <div className="flex items-center justify-end">
                  <div className="h-5 w-24 bg-gray-200 rounded animate-pulse"></div>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Info Skeleton */}
          <div className="lg:order-1">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
              <div className="h-8 w-48 bg-gray-200 rounded animate-pulse mb-6"></div>
              <div className="text-center py-12">
                <div className="h-4 bg-gray-200 rounded animate-pulse mb-4 mx-auto w-3/4"></div>
                <div className="h-4 bg-gray-100 rounded animate-pulse mx-auto w-1/2"></div>
              </div>
            </div>

            {/* Trust Indicators Skeleton */}
            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="bg-white rounded-xl p-4 border border-gray-200">
                <div className="h-4 w-32 bg-gray-200 rounded animate-pulse"></div>
              </div>
              <div className="bg-white rounded-xl p-4 border border-gray-200">
                <div className="h-4 w-28 bg-gray-200 rounded animate-pulse"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}