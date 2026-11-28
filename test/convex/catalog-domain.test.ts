import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { computeMargin } from "../../convex/lib/domain/menu/margin";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, type Harness } from "./harness";
import { seedIngredient } from "./helpers/ordering";
import { asUser, getDoc, getDocOrNull } from "./helpers/sessions";

/**
 * Step 7 contract (docs/domain/DOMAIN_SPEC.md 6.3, 6.5, 8): margins are
 * computed on the net price; recipe costs follow ingredient costs through
 * IngredientCostChanged; item margins follow prices through ItemPriceChanged;
 * catalog deletes cascade and never orphan items.
 */

async function facts(t: Harness, aggregateType: string, aggregateId: string, fact?: string) {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("domain_events")
      .withIndex("by_aggregate", (q) => q.eq("aggregate_type", aggregateType).eq("aggregate_id", aggregateId))
      .collect()
  );
  return fact ? rows.filter((r) => r.fact === fact) : rows;
}

async function setup(t: Harness) {
  const { restaurantId, owner } = await seedRestaurant(t, { inventory: true, vatRate: 10 });
  const { itemId, categoryId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  // 1 cent per unit, no shrinkage.
  const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
  const asOwner = asUser(t, owner);
  return { restaurantId, owner, itemId, categoryId, ingredientId, asOwner };
}

describe("margin arithmetic", () => {
  it("is computed on the net price, never the gross", () => {
    // 10 € gross at 10% VAT → 9.09 € net; 3 € cost.
    expect(computeMargin({ priceCents: 1000, costCents: 300, vatRate: 10 })).toEqual({
      netPriceCents: 909,
      marginPercent: 67,
      foodCostPercent: 33,
    });
    expect(computeMargin({ priceCents: 1000, costCents: 300, vatRate: 21 })).toMatchObject({ netPriceCents: 826, marginPercent: 63.68 });
    expect(computeMargin({ priceCents: 0, costCents: 300, vatRate: 10 })).toEqual({ netPriceCents: 0, marginPercent: 0, foodCostPercent: 0 });
  });
});

describe("recipe creation", () => {
  it("persists the lines in the same mutation and stores the item's cost and net margin", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);

    const recipe = await asOwner.mutation(api.itemRecipes.create, {
      restaurantId,
      itemId,
      name: "Base",
      yieldQuantity: 1,
      yieldUnit: "portion",
      items: [{ ingredientId, quantity: 300 }],
    });

    const lines = await t.run(async (ctx) =>
      ctx.db.query("item_recipe_items").withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id)).collect()
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].total_cost).toBe(300);
    expect((await getDoc(t, recipe._id)).total_cost).toBe(300);

    const item = await getDoc(t, itemId);
    expect(item.calculated_cost).toBe(300);
    // (909 − 300) / 909, not (1000 − 300) / 1000 = 70.
    expect(item.cost_margin).toBe(67);
  });

  it("refuses the same ingredient twice", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    await expectConvexError(
      asOwner.mutation(api.itemRecipes.create, {
        restaurantId,
        itemId,
        name: "Dup",
        items: [
          { ingredientId, quantity: 1 },
          { ingredientId, quantity: 2 },
        ],
      }),
      "BAD_REQUEST"
    );
  });

  it("editing a line refreshes the recipe, bumps its version and refreshes the item", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const recipe = await asOwner.mutation(api.itemRecipes.create, {
      restaurantId,
      itemId,
      name: "Base",
      items: [{ ingredientId, quantity: 300 }],
    });
    const versionBefore = (await getDoc(t, recipe._id)).version;
    const [line] = await t.run(async (ctx) =>
      ctx.db.query("item_recipe_items").withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id)).collect()
    );

    await asOwner.mutation(api.itemRecipes.updateIngredient, { recipeItemId: line._id, restaurantId, quantity: 500 });

    const after = await getDoc(t, recipe._id);
    expect(after.total_cost).toBe(500);
    expect(after.version).toBe(versionBefore + 1);
    const item = await getDoc(t, itemId);
    expect(item.calculated_cost).toBe(500);
    expect(item.cost_margin).toBe(computeMargin({ priceCents: 1000, costCents: 500, vatRate: 10 }).marginPercent);
  });
});

describe("IngredientCostChanged", () => {
  it("refreshes every recipe and option recipe that uses the ingredient", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const recipe = await asOwner.mutation(api.itemRecipes.create, {
      restaurantId,
      itemId,
      name: "Base",
      items: [{ ingredientId, quantity: 300 }],
    });
    const group = await asOwner.mutation(api.items.createOptionGroup, { itemId, name: "Extras" });
    const option = await asOwner.mutation(api.items.createOption, { groupId: group._id, name: "Extra", priceAdjustment: 150 });
    await asOwner.mutation(api.optionRecipes.addIngredient, {
      itemOptionId: option._id,
      restaurantId,
      operation: "add",
      ingredientId,
      quantity: 50,
    });

    await asOwner.mutation(api.ingredients.update, {
      ingredientId,
      restaurantId,
      currentCostPerUnit: 2,
      costChangeReason: "manual_update",
    });

    const costFacts = await facts(t, "ingredient", ingredientId, "IngredientCostChanged");
    expect(costFacts).toHaveLength(1);
    expect(costFacts[0].payload).toMatchObject({ previousCostCents: 1, newCostCents: 2 });

    const refreshedRecipe = await getDoc(t, recipe._id);
    expect(refreshedRecipe.total_cost).toBe(600);
    expect(refreshedRecipe.version).toBe(recipe.version + 1);
    const item = await getDoc(t, itemId);
    expect(item.calculated_cost).toBe(600);
    expect(item.cost_margin).toBe(computeMargin({ priceCents: 1000, costCents: 600, vatRate: 10 }).marginPercent);

    const optionLines = await t.run(async (ctx) =>
      ctx.db.query("option_recipe_items").withIndex("by_item_option_id", (q) => q.eq("item_option_id", option._id)).collect()
    );
    expect(optionLines).toHaveLength(1);
    expect(optionLines[0].cost_at_time).toBe(2);
    expect(optionLines[0].total_cost).toBe(100);
  });

  it("a name-only update emits nothing", async () => {
    const t = createConvexTest();
    const { restaurantId, ingredientId, asOwner } = await setup(t);
    await asOwner.mutation(api.ingredients.update, { ingredientId, restaurantId, name: "Renamed" });
    expect(await facts(t, "ingredient", ingredientId)).toHaveLength(0);
  });
});

describe("ItemPriceChanged", () => {
  it("recomputes the stored margin when the price or the VAT rate changes", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    await asOwner.mutation(api.itemRecipes.create, { restaurantId, itemId, name: "Base", items: [{ ingredientId, quantity: 300 }] });

    // Screens send euros.
    await asOwner.mutation(api.menus.updateItem, { restaurantId, id: itemId, price: 20 });
    let item = await getDoc(t, itemId);
    expect(item.price).toBe(2000);
    expect(item.cost_margin).toBe(computeMargin({ priceCents: 2000, costCents: 300, vatRate: 10 }).marginPercent);

    await asOwner.mutation(api.menus.updateItem, { restaurantId, id: itemId, vatRate: 21 });
    item = await getDoc(t, itemId);
    expect(item.cost_margin).toBe(computeMargin({ priceCents: 2000, costCents: 300, vatRate: 21 }).marginPercent);

    const priceFacts = await facts(t, "item", itemId, "ItemPriceChanged");
    expect(priceFacts).toHaveLength(2);
    expect(priceFacts[0].payload).toMatchObject({ previousPriceCents: 1000, newPriceCents: 2000 });
    expect(priceFacts[1].payload).toMatchObject({ newVatRate: 21 });

    // Same price again: no fact.
    await asOwner.mutation(api.menus.updateItem, { restaurantId, id: itemId, price: 20 });
    expect(await facts(t, "item", itemId, "ItemPriceChanged")).toHaveLength(2);
  });
});

describe("ingredient invariants", () => {
  it("the base unit is frozen once the ingredient is referenced or stocked", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    // Stocked (1000 g) → refused.
    await expectConvexError(asOwner.mutation(api.ingredients.update, { ingredientId, restaurantId, baseUnit: "kg" }), "INVALID_OPERATION");

    const fresh = await seedIngredient(t, restaurantId, { stock: 0, name: "Fresh" });
    await asOwner.mutation(api.ingredients.update, { ingredientId: fresh, restaurantId, baseUnit: "kg" });
    expect((await getDoc(t, fresh)).base_unit).toBe("kg");

    await asOwner.mutation(api.itemRecipes.create, { restaurantId, itemId, name: "Base", items: [{ ingredientId: fresh, quantity: 1 }] });
    await expectConvexError(asOwner.mutation(api.ingredients.update, { ingredientId: fresh, restaurantId, baseUnit: "g" }), "INVALID_OPERATION");
  });

  it("an ingredient used by an active recipe cannot be deleted", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    await asOwner.mutation(api.itemRecipes.create, { restaurantId, itemId, name: "Base", items: [{ ingredientId, quantity: 1 }] });
    await expectConvexError(asOwner.mutation(api.ingredients.deleteIngredient, { ingredientId, restaurantId }), "INVALID_OPERATION");
  });
});

describe("catalog deletes", () => {
  it("option prices are cents end to end: the editor converts once", async () => {
    const t = createConvexTest();
    const { itemId, asOwner } = await setup(t);
    const group = await asOwner.mutation(api.items.createOptionGroup, { itemId, name: "Extras" });
    const option = await asOwner.mutation(api.items.createOption, { groupId: group._id, name: "Extra", priceAdjustment: 150 });
    expect((await getDoc(t, option._id)).price_adjustment).toBe(150);
    await asOwner.mutation(api.items.updateOption, { id: option._id, priceAdjustment: 200 });
    expect((await getDoc(t, option._id)).price_adjustment).toBe(200);
    await expect(
      asOwner.mutation(api.items.updateOption, { id: option._id, priceAdjustment: 1.5 })
    ).rejects.toThrow(/cents/);
  });

  it("deleting an item removes its recipes, option recipes and category option links", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const recipe = await asOwner.mutation(api.itemRecipes.create, { restaurantId, itemId, name: "Base", items: [{ ingredientId, quantity: 1 }] });
    const group = await asOwner.mutation(api.items.createOptionGroup, { itemId, name: "Extras" });
    const option = await asOwner.mutation(api.items.createOption, { groupId: group._id, name: "Extra" });
    await asOwner.mutation(api.optionRecipes.addIngredient, { itemOptionId: option._id, restaurantId, operation: "add", ingredientId, quantity: 5 });
    // A category-level option linked to this item (the option itself belongs to another group).
    const { itemId: otherItem } = await seedItem(t, restaurantId, { name: "Other" });
    const otherGroup = await asOwner.mutation(api.items.createOptionGroup, { itemId: otherItem, name: "Shared" });
    const sharedOption = await asOwner.mutation(api.items.createOption, { groupId: otherGroup._id, name: "Shared" });
    const linkId = await t.run(async (ctx) =>
      ctx.db.insert("item_option_links", { item_id: itemId, item_option_id: sharedOption._id, created_at: Date.now() })
    );

    await asOwner.mutation(api.menus.deleteItem, { restaurantId, id: itemId });

    expect(await getDocOrNull(t, itemId)).toBeNull();
    expect(await getDocOrNull(t, recipe._id)).toBeNull();
    expect(await getDocOrNull(t, group._id)).toBeNull();
    expect(await getDocOrNull(t, option._id)).toBeNull();
    expect(await getDocOrNull(t, linkId)).toBeNull();
    const orphans = await t.run(async (ctx) => ({
      recipeLines: await ctx.db.query("item_recipe_items").withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id)).collect(),
      optionLines: await ctx.db.query("option_recipe_items").withIndex("by_item_option_id", (q) => q.eq("item_option_id", option._id)).collect(),
    }));
    expect(orphans).toEqual({ recipeLines: [], optionLines: [] });
    // The shared option survives; only the link went.
    expect(await getDocOrNull(t, sharedOption._id)).not.toBeNull();
  });

  it("deleting an option or its group removes the option recipe lines", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const group = await asOwner.mutation(api.items.createOptionGroup, { itemId, name: "Extras" });
    const a = await asOwner.mutation(api.items.createOption, { groupId: group._id, name: "A" });
    const b = await asOwner.mutation(api.items.createOption, { groupId: group._id, name: "B" });
    for (const option of [a, b]) {
      await asOwner.mutation(api.optionRecipes.addIngredient, { itemOptionId: option._id, restaurantId, operation: "add", ingredientId, quantity: 5 });
    }
    const linesFor = (optionId: Id<"item_options">) =>
      t.run(async (ctx) => ctx.db.query("option_recipe_items").withIndex("by_item_option_id", (q) => q.eq("item_option_id", optionId)).collect());

    await asOwner.mutation(api.items.deleteOption, { id: a._id });
    expect(await linesFor(a._id)).toEqual([]);
    expect(await linesFor(b._id)).toHaveLength(1);

    await asOwner.mutation(api.items.deleteOptionGroup, { id: group._id });
    expect(await linesFor(b._id)).toEqual([]);
    expect(await getDocOrNull(t, b._id)).toBeNull();
  });

  it("a category with items is refused unless the items are moved", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, categoryId, asOwner } = await setup(t);
    const { categoryId: target } = await seedItem(t, restaurantId, { categoryName: "Target", name: "Elsewhere" });

    await expectConvexError(asOwner.mutation(api.menus.deleteCategory, { restaurantId, id: categoryId }), "INVALID_ARGUMENT");
    expect(await getDocOrNull(t, categoryId)).not.toBeNull();

    await asOwner.mutation(api.menus.deleteCategory, { restaurantId, id: categoryId, moveItemsToCategoryId: target });
    expect(await getDocOrNull(t, categoryId)).toBeNull();
    expect((await getDoc(t, itemId)).category_id).toBe(target);
  });
});
