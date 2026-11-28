import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";
import { requireFeature } from "./permissions";

export async function getSuppliersByIngredientHandler(
  ctx: QueryCtx,
  args: {
    ingredientId: Id<"ingredients">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requireFeature(ctx, args.restaurantId, "inventory");

  const ingredient = await ctx.db.get(args.ingredientId);
  if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }

  const links = await ctx.db
    .query("ingredient_suppliers")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
    .collect();

  const suppliersWithPricing = await Promise.all(
    links.map(async (link) => {
      const supplier = await ctx.db.get(link.supplier_id);
      return {
        link,
        supplier,
      };
    })
  );

  const validSuppliers = suppliersWithPricing.filter(
    (supplierWithPricing) =>
      supplierWithPricing.supplier !== null &&
      supplierWithPricing.supplier.restaurant_id === args.restaurantId
  );

  validSuppliers.sort((a, b) => {
    if (a.link.is_preferred !== b.link.is_preferred) {
      return a.link.is_preferred ? -1 : 1;
    }
    return a.supplier!.name.localeCompare(b.supplier!.name);
  });

  return validSuppliers.map((supplierWithPricing) => ({
    supplier: {
      _id: supplierWithPricing.supplier!._id,
      name: supplierWithPricing.supplier!.name,
      contact_name: supplierWithPricing.supplier!.contact_name,
      email: supplierWithPricing.supplier!.email,
      phone: supplierWithPricing.supplier!.phone,
      is_active: supplierWithPricing.supplier!.is_active,
      is_preferred: supplierWithPricing.supplier!.is_preferred,
    },
    cost_per_unit: supplierWithPricing.link.cost_per_unit,
    package_size: supplierWithPricing.link.package_size,
    package_unit: supplierWithPricing.link.package_unit,
    package_cost: supplierWithPricing.link.package_cost,
    supplier_sku: supplierWithPricing.link.supplier_sku,
    supplier_product_name: supplierWithPricing.link.supplier_product_name,
    is_preferred: supplierWithPricing.link.is_preferred,
    is_available: supplierWithPricing.link.is_available,
    lead_time_days: supplierWithPricing.link.lead_time_days,
    minimum_order_quantity: supplierWithPricing.link.minimum_order_quantity,
    notes: supplierWithPricing.link.notes,
    last_ordered_at: supplierWithPricing.link.last_ordered_at,
    link_id: supplierWithPricing.link._id,
    linkId: supplierWithPricing.link._id,
    supplierId: supplierWithPricing.link.supplier_id,
    supplierName: supplierWithPricing.supplier!.name,
    supplierIsActive: supplierWithPricing.supplier!.is_active,
    costPerUnit: supplierWithPricing.link.cost_per_unit,
    packageSize: supplierWithPricing.link.package_size ?? null,
    packageUnit: supplierWithPricing.link.package_unit ?? null,
    packageCost: supplierWithPricing.link.package_cost ?? null,
    supplierSku: supplierWithPricing.link.supplier_sku ?? null,
    supplierProductName: supplierWithPricing.link.supplier_product_name ?? null,
    isPreferred: supplierWithPricing.link.is_preferred,
    isAvailable: supplierWithPricing.link.is_available,
    leadTimeDays: supplierWithPricing.link.lead_time_days ?? null,
    minimumOrderQuantity: supplierWithPricing.link.minimum_order_quantity ?? null,
    lastOrderedAt: supplierWithPricing.link.last_ordered_at ?? null,
  }));
}
