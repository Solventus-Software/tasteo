/**
 * Convex Action Cards Queries and Mutations
 *
 * This module provides action card operations for the Tasteo platform.
 * Handles onboarding task/checklist system with auto-completion checks.
 *
 * Features:
 * - Get active (non-completed) action cards
 * - Get all action cards including completed
 * - Get grouped cards by workflow stage
 * - Get onboarding progress
 * - Update card status
 * - Auto-complete cards based on restaurant state
 * - Multi-language translation support
 *
 * Security:
 * - All operations require authentication
 * - Access control via restaurant_staff membership
 */

import {
  query,
  mutation,
  internalMutation,
  QueryCtx,
  MutationCtx,
} from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireRestaurantAccess } from "./lib/permissions";
import { getRestaurantFeatures } from "./lib/featureGates";
import { invoicingEnabled } from "./lib/serviceConfig";
import type { Feature } from "./lib/planLimits";
import { Doc, Id } from "./_generated/dataModel";
import {
  checkCardCompletionHandler,
  initializeCardsHandler,
  initializeDefaultCardsHandler,
  isOnboardingComplete,
  markOnboardingComplete,
  migrateActionCardUrlsHandler,
  migrateStripeToFiscalCardsHandler,
  tryCompleteCategoryCard,
  tryCompleteFiscalDataCard,
  tryCompleteItemCard,
  tryCompletePersonalizationCard,
  tryCompleteRestaurantInfoCard,
  tryCompleteStripeCard,
  tryCompleteStructuredMenuCard,
  tryCompleteTableCard,
} from "./lib/actionCardLifecycleHandlers";

export {
  isOnboardingComplete,
  markOnboardingComplete,
  tryCompleteItemCard,
  tryCompleteCategoryCard,
  tryCompleteTableCard,
  tryCompleteRestaurantInfoCard,
  tryCompletePersonalizationCard,
  tryCompleteStripeCard,
  tryCompleteFiscalDataCard,
  tryCompleteStructuredMenuCard,
};

// =============================================================================
// TYPES
// =============================================================================

type ActionCardStatus = "pending" | "in_progress" | "completed";
type SupportedLanguageCode = "es" | "en" | "fr" | "it" | "de" | "pt";

type ActionCard = {
  id: string;
  restaurantId: string;
  cardType: string;
  status: ActionCardStatus;
  priority: number;
  title: string;
  description: string;
  actionUrl: string | null;
  actionText: string;
  metadata?: Record<string, unknown>;
  completedAt: number | null;
  isSubTask?: boolean;
  parentId?: string;
  stepOrder?: number;
  groupKey?: string;
  createdAt: number;
  updatedAt: number;
};

function normalizeLanguageCode(languageCode?: string): SupportedLanguageCode {
  switch (languageCode) {
    case "en":
    case "fr":
    case "it":
    case "de":
    case "pt":
      return languageCode;
    case "es":
    default:
      return "es";
  }
}

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Get translations for an action card.
 */
async function getCardTranslation(
  ctx: Pick<QueryCtx | MutationCtx, "db">,
  cardId: Id<"restaurant_action_cards">,
  languageCode: SupportedLanguageCode
): Promise<{ title?: string; description?: string; actionText?: string } | null> {
  const translation = await ctx.db
    .query("action_card_translations")
    .withIndex("by_action_card_and_language", (q) =>
      q.eq("action_card_id", cardId).eq("language_code", languageCode)
    )
    .first();

  if (!translation) {
    return null;
  }

  return {
    title: translation.title ?? undefined,
    description: translation.description ?? undefined,
    actionText: translation.action_text ?? undefined,
  };
}

/**
 * Format action card with optional translation.
 */
function formatActionCard(
  card: Doc<"restaurant_action_cards">,
  translation?: { title?: string; description?: string; actionText?: string } | null
): ActionCard {
  return {
    id: card._id,
    restaurantId: card.restaurant_id,
    cardType: card.card_type,
    status: card.status as ActionCardStatus,
    priority: card.priority,
    title: translation?.title || card.title,
    description: translation?.description || card.description,
    actionUrl: card.action_url ?? null,
    actionText: translation?.actionText || card.action_text,
    metadata: card.metadata,
    completedAt: card.completed_at ?? null,
    isSubTask: card.is_sub_task,
    parentId: card.parent_id,
    stepOrder: card.step_order,
    groupKey: card.group_key,
    createdAt: card.created_at,
    updatedAt: card.updated_at,
  };
}

// =============================================================================
// QUERIES
// =============================================================================

/** Setup steps that belong to an area outside the free menu tier. */
const CARD_FEATURES: Partial<Record<string, Feature>> = {
  fiscal_data: "invoicing",
  tables_setup: "tables",
};

async function cardsInPlan(
  ctx: QueryCtx,
  restaurantId: Id<"restaurants">,
  cards: Doc<"restaurant_action_cards">[]
): Promise<Doc<"restaurant_action_cards">[]> {
  const { features } = await getRestaurantFeatures(ctx, restaurantId);
  return cards.filter((card) => {
    const feature = CARD_FEATURES[card.card_type];
    // Fiscal data is only a setup step when this installation issues invoices.
    if (feature === "invoicing" && !invoicingEnabled()) return false;
    return !feature || features.includes(feature);
  });
}

/**
 * Get active (non-completed) action cards for a restaurant.
 */
export const getActiveCards = query({
  args: {
    restaurantId: v.id("restaurants"),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const languageCode = normalizeLanguageCode(args.languageCode);

    // Get the restaurant's cards, without steps for areas its plan does not include
    const cards = await cardsInPlan(
      ctx,
      args.restaurantId,
      await ctx.db
        .query("restaurant_action_cards")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect()
    );

    // Filter to non-completed only
    const activeCards = cards.filter((card) => card.status !== "completed");

    // Sort by priority
    activeCards.sort((a, b) => a.priority - b.priority);

    // Get translations and format
    const result: ActionCard[] = [];
    for (const card of activeCards) {
      const translation = await getCardTranslation(ctx, card._id, languageCode);
      result.push(formatActionCard(card, translation));
    }

    return result;
  },
});

/**
 * Get all action cards (including completed) for a restaurant.
 */
export const getAllCards = query({
  args: {
    restaurantId: v.id("restaurants"),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const languageCode = normalizeLanguageCode(args.languageCode);

    // Get the restaurant's cards, without steps for areas its plan does not include
    const cards = await cardsInPlan(
      ctx,
      args.restaurantId,
      await ctx.db
        .query("restaurant_action_cards")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect()
    );

    // Sort by priority
    cards.sort((a, b) => a.priority - b.priority);

    // Get translations and format
    const result: ActionCard[] = [];
    for (const card of cards) {
      const translation = await getCardTranslation(ctx, card._id, languageCode);
      result.push(formatActionCard(card, translation));
    }

    return result;
  },
});

/**
 * Get cards grouped by workflow stage with translations.
 */
export const getGroupedCards = query({
  args: {
    restaurantId: v.id("restaurants"),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const languageCode = normalizeLanguageCode(args.languageCode);

    // Get the restaurant's cards, without steps for areas its plan does not include
    const cards = await cardsInPlan(
      ctx,
      args.restaurantId,
      await ctx.db
        .query("restaurant_action_cards")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect()
    );

    // Sort by group_key and step_order
    cards.sort((a, b) => {
      const groupCompare = (a.group_key ?? "").localeCompare(b.group_key ?? "");
      if (groupCompare !== 0) return groupCompare;
      return (a.step_order ?? 0) - (b.step_order ?? 0);
    });

    // Get translations and format
    const formattedCards: ActionCard[] = [];
    for (const card of cards) {
      const translation = await getCardTranslation(ctx, card._id, languageCode);
      formattedCards.push(formatActionCard(card, translation));
    }

    // Group by group_key
    const grouped: Record<string, ActionCard[]> = {};
    for (const card of formattedCards) {
      const key = card.groupKey || "other";
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(card);
    }

    return grouped;
  },
});

/**
 * Get overall onboarding progress.
 */
export const getOnboardingProgress = query({
  args: {
    restaurantId: v.id("restaurants"),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const languageCode = normalizeLanguageCode(args.languageCode);

    // Get the restaurant's cards, without steps for areas its plan does not include
    const cards = await cardsInPlan(
      ctx,
      args.restaurantId,
      await ctx.db
        .query("restaurant_action_cards")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect()
    );

    // Sort by group_key and step_order
    cards.sort((a, b) => {
      const groupCompare = (a.group_key ?? "").localeCompare(b.group_key ?? "");
      if (groupCompare !== 0) return groupCompare;
      return (a.step_order ?? 0) - (b.step_order ?? 0);
    });

    // Calculate progress (only count main tasks, not sub-tasks)
    const mainTasks = cards.filter((c) => !c.is_sub_task);
    const totalCards = mainTasks.length;
    const completedCards = mainTasks.filter(
      (c) => c.status === "completed"
    ).length;
    // If no cards exist, check restaurant.onboarding_complete as fallback
    const restaurant = await ctx.db.get(args.restaurantId);
    const progress =
      totalCards > 0
        ? Math.round((completedCards / totalCards) * 100)
        : restaurant?.onboarding_complete
          ? 100
          : 0;

    // Find next incomplete step
    const nextStep = cards.find((c) => c.status !== "completed");

    let nextStepInfo = null;
    if (nextStep) {
      const translation = await getCardTranslation(
        ctx,
        nextStep._id,
        languageCode
      );
      nextStepInfo = {
        id: nextStep._id,
        title: translation?.title || nextStep.title,
        actionUrl: nextStep.action_url,
        groupKey: nextStep.group_key,
      };
    }

    return {
      progress,
      totalCards,
      completedCards,
      isComplete: progress === 100,
      nextStep: nextStepInfo,
    };
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Update action card status.
 */
export const updateCardStatus = mutation({
  args: {
    cardId: v.id("restaurant_action_cards"),
    status: v.union(
      v.literal("pending"),
      v.literal("in_progress"),
      v.literal("completed")
    ),
  },
  handler: async (ctx, args) => {
    const card = await ctx.db.get(args.cardId);
    if (!card) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Action card not found",
      });
    }

    await requireRestaurantAccess(ctx, card.restaurant_id);

    const now = Date.now();
    const updateData: Partial<Doc<"restaurant_action_cards">> = {
      status: args.status,
      updated_at: now,
    };

    // Set completed_at if marking as completed
    if (args.status === "completed") {
      updateData.completed_at = now;
    }

    await ctx.db.patch(args.cardId, updateData);

    return await ctx.db.get(args.cardId);
  },
});

/**
 * Check and auto-complete action cards based on restaurant state.
 */
export const checkCardCompletion = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => checkCardCompletionHandler(ctx, args),
});

/**
 * Create a custom action card.
 */
export const createCustomCard = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    title: v.string(),
    description: v.string(),
    actionUrl: v.optional(v.string()),
    actionText: v.optional(v.string()),
    priority: v.optional(v.number()),
    metadata: v.optional(v.any()),
    groupKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const now = Date.now();

    const cardId = await ctx.db.insert("restaurant_action_cards", {
      restaurant_id: args.restaurantId,
      card_type: "custom",
      status: "pending",
      priority: args.priority ?? 99,
      title: args.title,
      description: args.description,
      action_url: args.actionUrl,
      action_text: args.actionText ?? "Iniciar",
      metadata: args.metadata,
      group_key: args.groupKey,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(cardId);
  },
});

/**
 * Delete a custom action card.
 */
export const deleteCustomCard = mutation({
  args: {
    cardId: v.id("restaurant_action_cards"),
  },
  handler: async (ctx, args) => {
    const card = await ctx.db.get(args.cardId);
    if (!card) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Action card not found",
      });
    }

    if (card.card_type !== "custom") {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only custom action cards can be deleted",
      });
    }

    await requireRestaurantAccess(ctx, card.restaurant_id);

    // Delete translations first
    const translations = await ctx.db
      .query("action_card_translations")
      .withIndex("by_action_card_id", (q) => q.eq("action_card_id", args.cardId))
      .collect();

    for (const translation of translations) {
      await ctx.db.delete(translation._id);
    }

    // Delete the card
    await ctx.db.delete(args.cardId);

    return { success: true };
  },
});

// =============================================================================
// INTERNAL MUTATIONS
// =============================================================================

/**
 * Default action cards for new restaurants.
 * These guide the user through the initial setup process.
 * Using `as const` to ensure card_type is inferred as literal types.
 */
export const initializeCards = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => initializeCardsHandler(ctx, args),
});

export const initializeDefaultCards = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => initializeDefaultCardsHandler(ctx, args),
});

/**
 * Migration: Update action card URLs to use query parameter format.
 * This updates existing restaurant_info and restaurant_personalization cards
 * to use the new URL format with query parameter routing (#restaurant?section=info).
 * Handles all old formats:
 * - /dashboard/settings
 * - /dashboard/settings#restaurant#section-info (legacy)
 * - /dashboard/settings#restaurant/info (deprecated slash format)
 */
export const migrateActionCardUrls = internalMutation({
  args: {},
  handler: async (ctx) => migrateActionCardUrlsHandler(ctx),
});

/**
 * Migration: Replace Stripe action cards with fiscal data cards.
 * This migration:
 * 1. Deletes all configure_stripe and stripe_onboarding cards
 * 2. Adds fiscal_data card for restaurants that don't have one
 * 3. Updates priorities to maintain correct ordering
 */
export const migrateStripeToFiscalCards = internalMutation({
  args: {},
  handler: async (ctx) => migrateStripeToFiscalCardsHandler(ctx),
});
