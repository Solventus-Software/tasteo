import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedItem, seedRestaurant, seedTable } from "./harness";

/**
 * Smoke test for the backend harness: real schema, real functions, real auth
 * resolution through `ctx.auth.getUserIdentity()`.
 */
describe("convex-test harness", () => {
  it("seeds a restaurant the owner can read through a real query", async () => {
    const t = createConvexTest();
    const { restaurantId, owner, slug } = await seedRestaurant(t);
    await seedItem(t, restaurantId, { priceCents: 1250 });
    await seedTable(t, restaurantId);

    const asOwner = t.withIdentity(owner.identity);
    const restaurant = await asOwner.query(api.restaurants.getBySlug, { slug });

    expect(restaurant).not.toBeNull();
    expect(restaurant?._id).toBe(restaurantId);
  });

  it("rejects an unauthenticated caller on a staff-only query", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    await expect(
      t.query(api.registerShifts.getCurrentShift, { restaurantId })
    ).rejects.toThrow();
  });
});
