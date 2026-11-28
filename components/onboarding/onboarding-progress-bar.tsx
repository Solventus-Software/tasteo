'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface OnboardingProgressBarProps {
  progress: number;
  variant?: 'default' | 'compact';
}

/**
 * Animated progress bar component for displaying onboarding completion percentage
 *
 * @param progress - Completion percentage (0-100)
 * @param variant - Display variant ('default' shows percentage text, 'compact' is minimal)
 */
export function OnboardingProgressBar({
  progress,
  variant = 'default'
}: OnboardingProgressBarProps) {
  return (
    <div className="w-full">
      <div className={cn(
        "bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden",
        variant === 'compact' ? 'h-1.5' : 'h-2'
      )}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="h-full bg-gradient-to-r from-blue-500 to-blue-600 rounded-full"
        />
      </div>
      {variant === 'default' && (
        <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
          {progress}% {progress === 100 ? '🎉' : 'complete'}
        </p>
      )}
    </div>
  );
}
