/**
 * Domain layer entry point.
 *
 * Import this module (not `./events` directly) from any application service
 * or handler that emits facts, so that every context's policy registrations
 * are loaded before `emit` looks them up.
 *
 * Structure (docs/domain/DOMAIN_SPEC.md section 2):
 *
 *   convex/lib/domain/
 *     events.ts             emit, registry, Actor
 *     index.ts              this file: re-exports + policy registration
 *     <context>/service.ts  application service: one function per command
 *     <context>/policies.ts registerSyncPolicy / registerAsyncPolicy calls
 *
 * Contexts land as the migration plan (spec section 10) reaches them.
 */
export * from "./events";
export * from "./ordering/service";
export { deleteItemCatalogDependents, deleteOptionDependents, setItemAvailability } from "./menu/service";
export * from "./menu/margin";
export { adjustStock, applyPreferredSupplierPrice, assertUnitCost, changeIngredientCost, setSupplierLinksAvailable } from "./inventory/service";
export * as inventoryUsage from "./inventory/dailyUsage";
export * from "./payments/service";
export * from "./invoicing/service";
export * as register from "./register/service";
export * as sessions from "./sessions/service";
export * as tenancy from "./tenancy/service";
export { clientOwnerInviteLink } from "./platform/service";
export { recordClientOwnerInvited, recordSupportRequest } from "./platform/policies";
export { notifyGuestOrder } from "./platform/notifications";
export { runRetentionSweep } from "./platform/retention";

// Policy registrations, one import per context. Order does not matter.
import "./inventory/policies";
import "./invoicing/policies";
import "./menu/policies";
import "./payments/policies";
import "./platform/notifications";
import "./platform/policies";
import "./tenancy/policies";
