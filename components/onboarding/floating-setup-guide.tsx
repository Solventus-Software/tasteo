'use client';

import { msg } from '@/lib/i18n/msg';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { motion, useMotionValue, animate } from 'framer-motion';
import { ChevronDown, ChevronUp, X, GripHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOnboardingProgress } from '@/lib/hooks/use-onboarding-progress';
import { useConfetti } from '@/lib/hooks/use-confetti';
import { OnboardingProgressBar } from './onboarding-progress-bar';
import { OnboardingGroupSection } from './onboarding-group-section';

type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const EDGE_PADDING = 24; // 6 in tailwind = 24px

interface FloatingSetupGuideProps {
  restaurantId: string;
  position?: 'left' | 'right';
}

/**
 * Stripe-style floating setup guide that appears in the bottom-right corner
 * Shows onboarding progress and allows users to navigate to incomplete steps
 *
 * Features:
 * - Collapsible UI (collapsed shows summary, expanded shows full step list)
 * - Progress bar with percentage
 * - Grouped workflow stages (Get Started, Build Menu, etc.)
 * - Auto-hides when onboarding is 100% complete
 * - Persists collapsed state in localStorage
 * - Multi-language support via next-intl
 *
 * @param restaurantId - The restaurant ID to track onboarding for
 */
export function FloatingSetupGuide({ restaurantId, position = 'right' }: FloatingSetupGuideProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);
  const [corner, setCorner] = useState<Corner>(position === 'left' ? 'bottom-left' : 'bottom-right');
  const [isDragging, setIsDragging] = useState(false);
  const [isPositioned, setIsPositioned] = useState(false);
  const justDragged = useRef(false);
  const { progress, groups } = useOnboardingProgress(restaurantId);
  const { celebrate } = useConfetti();
  const router = useRouter();
  const t = useTranslations('onboarding');
  const previousProgress = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Motion values for smooth animated positioning
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  // Calculate target position for a given corner
  const getCornerPosition = useCallback((targetCorner: Corner, elementWidth: number, elementHeight: number) => {
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    switch (targetCorner) {
      case 'top-left':
        return { x: EDGE_PADDING, y: EDGE_PADDING };
      case 'top-right':
        return { x: windowWidth - elementWidth - EDGE_PADDING, y: EDGE_PADDING };
      case 'bottom-left':
        return { x: EDGE_PADDING, y: windowHeight - elementHeight - EDGE_PADDING };
      case 'bottom-right':
      default:
        return { x: windowWidth - elementWidth - EDGE_PADDING, y: windowHeight - elementHeight - EDGE_PADDING };
    }
  }, []);

  // Calculate which corner is closest based on current position
  const calculateClosestCorner = useCallback((): Corner => {
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;
    const element = containerRef.current;

    if (!element) return corner;

    const rect = element.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const isLeft = centerX < windowWidth / 2;
    const isTop = centerY < windowHeight / 2;

    if (isTop && isLeft) return 'top-left';
    if (isTop && !isLeft) return 'top-right';
    if (!isTop && isLeft) return 'bottom-left';
    return 'bottom-right';
  }, [corner]);

  // Load states from localStorage on mount
  useEffect(() => {
    // Load collapsed state
    const collapsed = localStorage.getItem('onboarding_guide_collapsed');
    if (collapsed !== null) {
      setIsExpanded(collapsed === 'false');
    }

    // Load celebrated state
    const celebrated = localStorage.getItem(`onboarding_celebrated_${restaurantId}`);
    if (celebrated === 'true') {
      setHasCelebrated(true);
    }

    // Load saved corner position
    const savedCorner = localStorage.getItem('onboarding_guide_corner');
    if (savedCorner && ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(savedCorner)) {
      setCorner(savedCorner as Corner);
    }
  }, [restaurantId]);

  // Position element when it becomes available (after progress loads)
  useEffect(() => {
    // Don't position until element exists and we haven't positioned yet
    if (isPositioned) return;

    const positionElement = () => {
      const element = containerRef.current;
      if (!element || element.offsetWidth === 0) {
        // Element not ready, try again
        requestAnimationFrame(positionElement);
        return;
      }

      const pos = getCornerPosition(corner, element.offsetWidth, element.offsetHeight);
      x.set(pos.x);
      y.set(pos.y);
      setIsPositioned(true);
    };

    requestAnimationFrame(positionElement);
  }, [corner, getCornerPosition, x, y, isPositioned, progress]); // Include progress to re-run when it becomes available

  // Reposition on window resize and element size changes (expand/collapse)
  useEffect(() => {
    const element = containerRef.current;
    if (!element || !isPositioned) return;

    // Handle window resize
    const handleResize = () => {
      if (isDragging) return;
      const pos = getCornerPosition(corner, element.offsetWidth, element.offsetHeight);
      x.set(pos.x);
      y.set(pos.y);
    };

    // Handle element size changes (expand/collapse)
    const resizeObserver = new ResizeObserver(() => {
      if (isDragging) return;
      const pos = getCornerPosition(corner, element.offsetWidth, element.offsetHeight);
      // Update position immediately to follow the size change smoothly
      x.set(pos.x);
      y.set(pos.y);
    });

    window.addEventListener('resize', handleResize);
    resizeObserver.observe(element);

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
    };
  }, [corner, getCornerPosition, x, y, isDragging, isPositioned]);

  // Celebrate when onboarding completes (only once per restaurant)
  useEffect(() => {
    if (!progress) return;

    // Only celebrate if:
    // 1. We haven't celebrated for this restaurant yet
    // 2. Progress just reached 100%
    // 3. We have a previous progress value to compare against
    if (
      !hasCelebrated &&
      progress.progress === 100 &&
      previousProgress.current !== null &&
      previousProgress.current < 100
    ) {
      setHasCelebrated(true);
      localStorage.setItem(`onboarding_celebrated_${restaurantId}`, 'true');
      celebrate();

      // Auto-dismiss after celebration
      setTimeout(() => {
        setIsDismissed(true);
        localStorage.setItem('onboarding_guide_dismissed', 'true');
      }, 3500);
    }

    // Update previous progress
    previousProgress.current = progress.progress;
  }, [progress, hasCelebrated, celebrate, restaurantId]);

  // Save collapsed state to localStorage
  const handleToggle = () => {
    // Ignore clicks right after dragging
    if (justDragged.current) return;

    const newState = !isExpanded;
    setIsExpanded(newState);
    localStorage.setItem('onboarding_guide_collapsed', String(!newState));
  };

  // Handle dismiss (hide permanently)
  const handleDismiss = () => {
    // Ignore clicks right after dragging
    if (justDragged.current) return;

    setIsDismissed(true);
    localStorage.setItem('onboarding_guide_dismissed', 'true');
  };

  // Auto-hide when onboarding is complete or dismissed
  if (progress?.isComplete || isDismissed) {
    return null;
  }

  // Don't show if no progress data yet
  if (!progress) {
    return null;
  }

  // Handle drag end - snap to closest corner with smooth animation
  const handleDragEnd = async () => {
    setIsDragging(false);
    const newCorner = calculateClosestCorner();
    setCorner(newCorner);
    localStorage.setItem('onboarding_guide_corner', newCorner);

    // Animate to corner position
    const element = containerRef.current;
    if (element) {
      const rect = element.getBoundingClientRect();
      const pos = getCornerPosition(newCorner, rect.width, rect.height);

      // Smooth spring-like animation to corner
      await Promise.all([
        animate(x, pos.x, {
          type: 'spring',
          stiffness: 400,
          damping: 30,
        }),
        animate(y, pos.y, {
          type: 'spring',
          stiffness: 400,
          damping: 30,
        }),
      ]);
    }

    // Prevent click events from firing right after drag
    justDragged.current = true;
    setTimeout(() => {
      justDragged.current = false;
    }, 100);
  };

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{
        opacity: isPositioned ? 1 : 0,
        scale: 1
      }}
      transition={{
        opacity: { duration: 0.2 },
        scale: { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
      }}
      style={{ x, y }}
      drag
      dragMomentum={false}
      dragElastic={0.1}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={handleDragEnd}
      whileDrag={{ scale: 1.02, cursor: 'grabbing' }}
      className={cn(
        "fixed top-0 left-0 z-50 rounded-xl shadow-lg bg-neutral-100 dark:bg-[var(--color-background)] border border-neutral-200 dark:border-[var(--color-border)]",
        "w-[calc(100%-32px)] md:w-auto",
        isExpanded ? "md:w-[400px]" : "md:w-[320px]",
        isDragging && "shadow-2xl"
      )}
    >
      {/* Header - Always visible */}
      <div className="p-5 cursor-grab active:cursor-grabbing">
        {/* Drag handle indicator */}
        <div className="flex justify-center mb-2 -mt-1">
          <GripHorizontal className="w-4 h-4 text-neutral-400 dark:text-neutral-500" />
        </div>
        <div className="flex items-center justify-between mb-3">
          <h3 className={cn(
            "font-semibold text-neutral-900 dark:text-neutral-100 transition-all duration-200",
            isExpanded ? "text-base" : "text-sm"
          )}>
            {t('setupGuide.title')}
          </h3>
          <div className="flex gap-1">
            <button
              onClick={handleToggle}
              className="text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors p-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded"
              aria-label={isExpanded ? t('setupGuide.collapse') : t('setupGuide.expand')}
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
            {isExpanded && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.15 }}
                onClick={handleDismiss}
                className="text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors p-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded"
                aria-label={t('setupGuide.dismiss')}
              >
                <X className="w-4 h-4" />
              </motion.button>
            )}
          </div>
        </div>
        <OnboardingProgressBar progress={progress.progress} variant={isExpanded ? "default" : "compact"} />

        {/* Next step preview - only when collapsed */}
        {!isExpanded && progress.nextStep && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="text-xs text-neutral-600 dark:text-neutral-400 mt-3"
          >
            <span className="font-medium">{t('setupGuide.next')}:</span>{' '}
            {progress.nextStep.title}
          </motion.p>
        )}
      </div>

      {/* Expandable section */}
      <motion.div
        initial={false}
        animate={{
          height: isExpanded ? 'auto' : 0,
          opacity: isExpanded ? 1 : 0
        }}
        transition={{
          height: { duration: 0.35, ease: [0.32, 0.72, 0, 1] },
          opacity: { duration: 0.25, ease: 'easeInOut' }
        }}
        className="overflow-hidden"
      >
        <div className="border-t border-neutral-200 dark:border-[var(--color-border)]" />

        {/* Grouped steps - scrollable */}
        <div className="p-4 space-y-2 max-h-[calc(70vh-140px)] overflow-y-auto">
          {groups && Object.entries(groups).map(([groupKey, cards]) => (
            <OnboardingGroupSection
              key={groupKey}
              groupKey={groupKey}
              cards={cards}
              onClick={(url) => {
                router.push(url);
                // On mobile, collapse after navigation
                if (window.innerWidth < 768) {
                  setIsExpanded(false);
                  localStorage.setItem('onboarding_guide_collapsed', 'true');
                }
              }}
            />
          ))}
          {(!groups || Object.keys(groups).length === 0) && (
            <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-4">
              {msg("No quedan pasos pendientes")}
            </p>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
