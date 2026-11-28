'use client';

import { useTranslations } from 'next-intl';
import { CheckCircle, Circle, Info, LayoutList, Settings, Rocket } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { cn } from '@/lib/utils';

// Icon mapping for each workflow group - using Lucide icons for professional look
const GROUP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  restaurant_data: Info,
  build_menu: LayoutList,
  configure_services: Settings,
  go_live: Rocket
};

import type { ActionCardConvex } from '@/lib/hooks/use-action-cards';

interface OnboardingGroupSectionProps {
  groupKey: string;
  cards: ActionCardConvex[];
  onClick: (url: string) => void;
}

/**
 * Accordion section for a single onboarding workflow group
 * Displays group name, progress, and individual steps
 *
 * @param groupKey - Workflow stage identifier (get_started, build_menu, etc.)
 * @param cards - Array of action cards in this group
 * @param onClick - Callback when a step is clicked
 */
export function OnboardingGroupSection({
  groupKey,
  cards,
  onClick
}: OnboardingGroupSectionProps) {
  const t = useTranslations('onboarding.groups');

  const completedCount = cards.filter(c => c.status === 'completed').length;
  const totalCount = cards.length;
  const hasIncompleteStep = cards.some(c => c.status !== 'completed');
  const IconComponent = GROUP_ICONS[groupKey] || Info;
  const isComplete = completedCount === totalCount;

  return (
    <Accordion
      type="single"
      collapsible
      defaultValue={hasIncompleteStep ? groupKey : undefined}
    >
      <AccordionItem value={groupKey} className="border-none">
        <AccordionTrigger className="hover:no-underline py-2.5 px-1">
          <div className="flex items-center gap-3 w-full">
            <div className={cn(
              "flex items-center justify-center w-8 h-8 rounded-lg flex-shrink-0 transition-colors",
              isComplete
                ? "bg-green-100 dark:bg-green-900/20 text-green-600 dark:text-green-400"
                : "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
            )}>
              <IconComponent className="w-4 h-4" />
            </div>
            <span className="font-medium text-sm flex-1 text-left text-neutral-900 dark:text-neutral-100">
              {t(groupKey)}
            </span>
            <span className={cn(
              "text-xs font-medium px-2 py-1 rounded-full",
              isComplete
                ? "bg-green-100 dark:bg-green-900/20 text-green-700 dark:text-green-400"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
            )}>
              {completedCount}/{totalCount}
            </span>
          </div>
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-0.5 mt-1 ml-11">
            {cards.map(card => (
              <button
                key={card.id}
                onClick={() => {
                  // Don't navigate if card is completed
                  if (card.status !== 'completed' && card.actionUrl) {
                    onClick(card.actionUrl);
                  }
                }}
                disabled={!card.actionUrl || card.status === 'completed'}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md transition-all text-left group",
                  card.status === 'completed'
                    ? "opacity-60 cursor-default"
                    : "hover:bg-gray-200 dark:hover:bg-[var(--color-muted)]",
                  "disabled:opacity-50 disabled:cursor-not-allowed"
                )}
              >
                <div className="flex-shrink-0">
                  {card.status === 'completed' && (
                    <CheckCircle className="w-4 h-4 text-green-600 dark:text-green-400" />
                  )}
                  {card.status === 'in_progress' && (
                    <div className="relative">
                      <Circle className="w-4 h-4 text-blue-500" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                      </div>
                    </div>
                  )}
                  {card.status === 'pending' && (
                    <Circle className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />
                  )}
                </div>
                <span className={cn(
                  "text-sm flex-1 transition-colors",
                  card.status === 'completed'
                    ? 'text-neutral-500 dark:text-neutral-400'
                    : 'text-neutral-700 dark:text-neutral-200 group-hover:text-neutral-900 dark:group-hover:text-white'
                )}>
                  {card.title}
                </span>
              </button>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
