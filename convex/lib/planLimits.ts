/**
 * Plan Limits Configuration
 *
 * Centralized configuration for subscription tier limits. These limits are
 * enforced at the mutation level to gate features based on subscription status.
 *
 * Tier Overview:
 * - 'none': No active subscription (trial expired or never subscribed)
 * - 'basic': Entry-level paid plan with usage limits
 * - 'pro': Full-featured plan with unlimited usage
 *
 * @see convex/lib/feature-gates.ts for runtime limit enforcement helpers
 */

// =============================================================================
// Plan Tier Type
// =============================================================================

/**
 * Subscription plan tier identifier.
 *
 * Maps to the plan names in Stripe/subscription_plans table.
 */
export type PlanTier = "none" | "menu" | "basic" | "pro";

/**
 * Areas of the product a tier can lock. The free `menu` tier (and `none`)
 * only has `menu`: the menu editor, the restaurant profile and hours, the
 * public menu and its QR code. The server refuses the others with
 * FEATURE_LOCKED (convex/lib/permissions.ts → requireFeature).
 */
export type Feature =
  | "menu"
  | "ordering" // register, orders, table sessions, guest ordering, customers
  | "tables"
  | "kitchen"
  | "payments" // online card payments (Stripe Connect)
  | "invoicing"
  | "staff"
  | "inventory"
  | "analytics";

export const ALL_FEATURES: readonly Feature[] = [
  "menu", "ordering", "tables", "kitchen", "payments", "invoicing", "staff", "inventory", "analytics",
];

const MENU_ONLY: readonly Feature[] = ["menu"];

export function tierFeatures(tier: PlanTier): readonly Feature[] {
  return tier === "basic" || tier === "pro" ? ALL_FEATURES : MENU_ONLY;
}

export function tierAllows(tier: PlanTier, feature: Feature): boolean {
  return tierFeatures(tier).includes(feature);
}

// =============================================================================
// Plan Limits Interface
// =============================================================================

/**
 * Configuration for a subscription plan's limits and feature flags.
 *
 * All numeric limits use Infinity for "unlimited" to simplify comparison logic.
 */
export interface PlanLimits {
  /** Maximum number of products/menu items the restaurant can create */
  maxProducts: number;

  /** Maximum number of staff members (including owner) */
  maxStaff: number;

  /** Maximum number of tables the restaurant can create */
  maxTables: number;

  /** Maximum number of menus (not structured menus) the restaurant can have */
  maxMenus: number;

  /** Maximum number of ingredients the restaurant can create */
  maxIngredients: number;

  /** Number of days of analytics history to retain (Infinity = unlimited) */
  dataRetentionDays: number;

  /** Whether the user can access the dashboard at all */
  canAccessDashboard: boolean;

  /** Whether the user can create structured menus (menú del día, etc.) */
  canCreateStructuredMenus: boolean;

  /** Whether the user can create preparation zones for kitchen display */
  canCreatePreparationZones: boolean;

  /** Whether the user can manage inventory (ingredients, recipes, stock) */
  canManageInventory: boolean;

  /** Whether advanced analytics features are available */
  hasAdvancedAnalytics: boolean;

  /** Whether priority support is available */
  hasPrioritySupport: boolean;
}

// =============================================================================
// Plan Limits Configuration
// =============================================================================

/**
 * Default limits for each plan tier.
 *
 * IMPORTANT: When updating these limits, also update:
 * - getDefaultFeatures() in convex/subscriptions.ts (user-facing feature text)
 * - Any frontend components that display limits
 */
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  /**
   * No subscription tier - trial expired or never subscribed.
   * Users cannot access the dashboard and must subscribe.
   */
  none: {
    maxProducts: 0,
    maxStaff: 0,
    maxTables: 0,
    maxMenus: 0,
    maxIngredients: 0,
    dataRetentionDays: 0,
    canAccessDashboard: false,
    canCreateStructuredMenus: false,
    canCreatePreparationZones: false,
    canManageInventory: false,
    hasAdvancedAnalytics: false,
    hasPrioritySupport: false,
  },

  /**
   * Free menu tier (FREE_TIER=menu): the digital menu only. Everything else
   * is locked and shown as early access.
   */
  menu: {
    maxProducts: 300,
    maxStaff: 1, // the owner
    maxTables: 0,
    maxMenus: 3,
    maxIngredients: 0,
    dataRetentionDays: 0,
    canAccessDashboard: true,
    canCreateStructuredMenus: true,
    canCreatePreparationZones: false,
    canManageInventory: false,
    hasAdvancedAnalytics: false,
    hasPrioritySupport: false,
  },

  /**
   * Basic tier - entry-level paid plan.
   * Suitable for small restaurants with limited needs.
   */
  basic: {
    maxProducts: 25,
    maxStaff: 2, // Owner + 1 employee
    maxTables: 8,
    maxMenus: 1, // Single menu only
    maxIngredients: 50, // Limited inventory for basic tier
    dataRetentionDays: 14, // 2 weeks of history
    canAccessDashboard: true,
    canCreateStructuredMenus: false,
    canCreatePreparationZones: false,
    canManageInventory: true,
    hasAdvancedAnalytics: false,
    hasPrioritySupport: false,
  },

  /**
   * Pro tier - full-featured plan.
   * Unlimited usage with all features enabled.
   */
  pro: {
    maxProducts: Infinity,
    maxStaff: Infinity,
    maxTables: Infinity,
    maxMenus: Infinity,
    maxIngredients: Infinity,
    dataRetentionDays: Infinity, // Unlimited history
    canAccessDashboard: true,
    canCreateStructuredMenus: true,
    canCreatePreparationZones: true,
    canManageInventory: true,
    hasAdvancedAnalytics: true,
    hasPrioritySupport: true,
  },
};

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the limits configuration for a plan tier.
 *
 * Returns 'none' tier limits for any unrecognized tier name, which safely
 * blocks access rather than accidentally granting access.
 *
 * @param tierName - The plan tier name ('none', 'basic', 'pro')
 * @returns The limits configuration for that tier
 *
 * @example
 * ```typescript
 * const limits = getPlanLimits('basic');
 * if (currentProducts >= limits.maxProducts) {
 *   throw new ConvexError({ code: 'PLAN_LIMIT_EXCEEDED', ... });
 * }
 * ```
 */
export function getPlanLimits(tierName: string): PlanLimits {
  // Normalize input and validate
  const normalizedTier = tierName.toLowerCase() as PlanTier;

  // Check if it's a valid tier
  if (normalizedTier in PLAN_LIMITS) {
    return PLAN_LIMITS[normalizedTier];
  }

  // Unknown tier - return 'none' to fail safely (closed by default)
  return PLAN_LIMITS.none;
}

/**
 * Check if a tier name is a valid PlanTier.
 *
 * @param tierName - The tier name to validate
 * @returns True if the tier name is valid
 */
export function isValidPlanTier(tierName: string): tierName is PlanTier {
  const normalizedTier = tierName.toLowerCase();
  return normalizedTier in PLAN_LIMITS;
}

/**
 * Check if a value represents "unlimited" (Infinity).
 *
 * Useful for displaying limits in the UI where you want to show
 * "Unlimited" instead of "Infinity".
 *
 * @param limit - The limit value to check
 * @returns True if the limit is unlimited
 */
export function isUnlimited(limit: number): boolean {
  return limit === Infinity;
}

/**
 * Format a limit for display in the UI.
 *
 * @param limit - The limit value to format
 * @param unlimitedText - Text to show for unlimited (default: "∞")
 * @returns The formatted limit string
 *
 * @example
 * ```typescript
 * formatLimit(25) // "25"
 * formatLimit(Infinity) // "∞"
 * formatLimit(Infinity, "Ilimitado") // "Ilimitado"
 * ```
 */
export function formatLimit(
  limit: number,
  unlimitedText: string = "∞"
): string {
  return isUnlimited(limit) ? unlimitedText : limit.toString();
}
