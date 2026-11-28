"use client";

import { ActionCard } from "./action-card";
import { Loader2 } from "lucide-react";
import { useTranslations, useLocale } from 'next-intl';
import { useOnboardingProgress } from "@/lib/hooks/use-onboarding-progress";
import {
  useActiveCardsConvex,
  type ActionCardConvex,
} from "@/lib/hooks/use-action-cards";

export type ActionCardsSectionProps = {
  restaurantId: string;
};

export function ActionCardsSection({ restaurantId }: ActionCardsSectionProps) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'es';

  // Check if onboarding is complete
  const { progress } = useOnboardingProgress(restaurantId);

  // Fetch active action cards with translation support via Convex
  const { activeCards: cards, isLoading } = useActiveCardsConvex(
    restaurantId,
    locale
  );

  // Auto-hide when onboarding is complete
  if (progress?.isComplete) {
    return null;
  }

  // Don't render anything if there are no cards
  if (!isLoading && (!cards || cards.length === 0)) {
    return null;
  }

  // Loading state
  if (isLoading) {
    return (
      <div className="mb-6">
        <div className="flex items-center justify-center p-8 bg-gray-900/50 rounded-xl border border-gray-700/50">
          <Loader2 className="h-6 w-6 animate-spin text-gray-400 mr-2" />
          <span className="text-gray-400">{t('dashboard.actionCards.loading')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 font-satoshi">
      {/* Single card container with header */}
      <div className="bg-dark-surface rounded-xl border border-gray-700/50">
        {/* Header section */}
        <div className="px-4 sm:px-6 py-4">
          <h2 className="text-xl sm:text-3xl font-bold text-white break-words">
            {t('dashboard.actionCards.title')}
          </h2>
        </div>

        {/* Action items as rows */}
        <div className="pb-4 sm:pb-6">
          {(cards as ActionCardConvex[])?.map((card: ActionCardConvex, index: number) => (
            <div key={card.id} className="relative">
              {/* Separator line with opacity fade */}
              {index > 0 && (
                <div className="absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-px bg-gradient-to-r from-transparent via-gray-700/50 to-transparent" />
              )}

              <div className="mx-4 sm:mx-6">
                <ActionCard
                  title={card.title}
                  description={card.description}
                  actionUrl={card.actionUrl}
                  actionText={card.actionText}
                  status={card.status}
                  isRow={true}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
