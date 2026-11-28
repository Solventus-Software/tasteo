/**
 * Menu Catalog application service (partial: item availability).
 *
 * `items.is_available` has one writer. Manual changes come from the menu
 * screens; automatic changes come from Inventory's auto-86 policy. The two
 * must not fight (spec 6.3 ItemAvailabilityChanged):
 * - a manual change always wins and clears any auto-disabled reason;
 * - an automatic disable only touches items that are currently available;
 * - an automatic re-enable only touches items this system disabled.
 */
import { ConvexError } from "convex/values";
import type { Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { emit, type Actor } from "../events";

export interface ItemAvailabilityChangedPayload {
  available: boolean;
  source: "manual" | "auto86";
  reason?: string;
}

export interface SetItemAvailabilityArgs {
  itemId: Id<"items">;
  available: boolean;
  source: "manual" | "auto86";
  reason?: string;
  actor: Actor;
}

export async function setItemAvailability(
  ctx: MutationCtx,
  args: SetItemAvailabilityArgs
): Promise<{ changed: boolean }> {
  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Item not found" });
  }

  const now = Date.now();

  if (args.source === "auto86") {
    if (!args.available) {
      // Never override a manual sold-out; only take available items off sale.
      if (!item.is_available) return { changed: false };
      await ctx.db.patch(item._id, {
        is_available: false,
        auto_disabled_reason: args.reason ?? "Out of stock",
        updated_at: now,
      });
    } else {
      // Only put back what this system took off.
      if (!item.auto_disabled_reason) return { changed: false };
      await ctx.db.patch(item._id, {
        is_available: true,
        auto_disabled_reason: undefined,
        updated_at: now,
      });
    }
  } else {
    if (item.is_available === args.available && !item.auto_disabled_reason) {
      return { changed: false };
    }
    await ctx.db.patch(item._id, {
      is_available: args.available,
      auto_disabled_reason: undefined,
      updated_at: now,
    });
  }

  await emit<"ItemAvailabilityChanged", ItemAvailabilityChangedPayload>(ctx, {
    aggregateType: "item",
    aggregateId: item._id,
    restaurantId: item.restaurant_id,
    actor: args.actor,
    occurredAt: now,
    fact: "ItemAvailabilityChanged",
    payload: { available: args.available, source: args.source, reason: args.reason },
  });

  return { changed: true };
}

/**
 * Everything that hangs off an option and must go with it (spec 6.3
 * OptionDeleted): option recipe lines and category-level links.
 */
export async function deleteOptionDependents(ctx: MutationCtx, optionId: Id<"item_options">): Promise<void> {
  for (const line of await ctx.db
    .query("option_recipe_items")
    .withIndex("by_item_option_id", (q) => q.eq("item_option_id", optionId))
    .collect()) {
    await ctx.db.delete(line._id);
  }
  for (const link of await ctx.db
    .query("item_option_links")
    .withIndex("by_item_option_id", (q) => q.eq("item_option_id", optionId))
    .collect()) {
    await ctx.db.delete(link._id);
  }
}

/**
 * Catalog dependents of an item (spec 6.3 ItemDeleted): category-level option
 * links, recipes with their lines, and the option recipes of the item's own
 * option groups. The caller deletes the groups, options and the item itself.
 */
export async function deleteItemCatalogDependents(
  ctx: MutationCtx,
  itemId: Id<"items">,
  optionGroupIds: Id<"item_option_groups">[]
): Promise<void> {
  for (const link of await ctx.db
    .query("item_option_links")
    .withIndex("by_item_id", (q) => q.eq("item_id", itemId))
    .collect()) {
    await ctx.db.delete(link._id);
  }
  for (const recipe of await ctx.db
    .query("item_recipes")
    .withIndex("by_item_and_active", (q) => q.eq("item_id", itemId))
    .collect()) {
    for (const line of await ctx.db
      .query("item_recipe_items")
      .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
      .collect()) {
      await ctx.db.delete(line._id);
    }
    await ctx.db.delete(recipe._id);
  }
  for (const groupId of optionGroupIds) {
    for (const option of await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", groupId))
      .collect()) {
      await deleteOptionDependents(ctx, option._id);
    }
  }
}
