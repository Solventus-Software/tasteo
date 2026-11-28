/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actionCards from "../actionCards.js";
import type * as analytics from "../analytics.js";
import type * as auth from "../auth.js";
import type * as categoryOptionGroups from "../categoryOptionGroups.js";
import type * as clerkWebhook from "../clerkWebhook.js";
import type * as crons from "../crons.js";
import type * as customers from "../customers.js";
import type * as databaseTransactions from "../databaseTransactions.js";
import type * as domain from "../domain.js";
import type * as emailSmtp from "../emailSmtp.js";
import type * as emails from "../emails.js";
import type * as guestOrders from "../guestOrders.js";
import type * as http from "../http.js";
import type * as ingredients from "../ingredients.js";
import type * as inventoryAnalytics from "../inventoryAnalytics.js";
import type * as invoices from "../invoices.js";
import type * as itemRecipes from "../itemRecipes.js";
import type * as items from "../items.js";
import type * as lib_actionCardLifecycleHandlers from "../lib/actionCardLifecycleHandlers.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_brand_palette from "../lib/brand/palette.js";
import type * as lib_categoryOptionGroupLinkHandlers from "../lib/categoryOptionGroupLinkHandlers.js";
import type * as lib_currency from "../lib/currency.js";
import type * as lib_domain_events from "../lib/domain/events.js";
import type * as lib_domain_index from "../lib/domain/index.js";
import type * as lib_domain_inventory_auto86 from "../lib/domain/inventory/auto86.js";
import type * as lib_domain_inventory_dailyUsage from "../lib/domain/inventory/dailyUsage.js";
import type * as lib_domain_inventory_policies from "../lib/domain/inventory/policies.js";
import type * as lib_domain_inventory_service from "../lib/domain/inventory/service.js";
import type * as lib_domain_inventory_stockDeduction from "../lib/domain/inventory/stockDeduction.js";
import type * as lib_domain_invoicing_policies from "../lib/domain/invoicing/policies.js";
import type * as lib_domain_invoicing_service from "../lib/domain/invoicing/service.js";
import type * as lib_domain_menu_margin from "../lib/domain/menu/margin.js";
import type * as lib_domain_menu_policies from "../lib/domain/menu/policies.js";
import type * as lib_domain_menu_service from "../lib/domain/menu/service.js";
import type * as lib_domain_ordering_menuLines from "../lib/domain/ordering/menuLines.js";
import type * as lib_domain_ordering_service from "../lib/domain/ordering/service.js";
import type * as lib_domain_payments_policies from "../lib/domain/payments/policies.js";
import type * as lib_domain_payments_service from "../lib/domain/payments/service.js";
import type * as lib_domain_platform_notifications from "../lib/domain/platform/notifications.js";
import type * as lib_domain_platform_policies from "../lib/domain/platform/policies.js";
import type * as lib_domain_platform_retention from "../lib/domain/platform/retention.js";
import type * as lib_domain_platform_service from "../lib/domain/platform/service.js";
import type * as lib_domain_register_service from "../lib/domain/register/service.js";
import type * as lib_domain_sessions_service from "../lib/domain/sessions/service.js";
import type * as lib_domain_tenancy_access from "../lib/domain/tenancy/access.js";
import type * as lib_domain_tenancy_freeTier from "../lib/domain/tenancy/freeTier.js";
import type * as lib_domain_tenancy_policies from "../lib/domain/tenancy/policies.js";
import type * as lib_domain_tenancy_service from "../lib/domain/tenancy/service.js";
import type * as lib_email_deliver from "../lib/email/deliver.js";
import type * as lib_email_resend from "../lib/email/resend.js";
import type * as lib_email_types from "../lib/email/types.js";
import type * as lib_emailTemplates from "../lib/emailTemplates.js";
import type * as lib_featureGates from "../lib/featureGates.js";
import type * as lib_guestOrderMutationHandlers from "../lib/guestOrderMutationHandlers.js";
import type * as lib_guestPayments from "../lib/guestPayments.js";
import type * as lib_guestTokens from "../lib/guestTokens.js";
import type * as lib_ingredientAdjustmentHandlers from "../lib/ingredientAdjustmentHandlers.js";
import type * as lib_inventoryAnalyticsHandlers from "../lib/inventoryAnalyticsHandlers.js";
import type * as lib_invitationTokens from "../lib/invitationTokens.js";
import type * as lib_invoiceCore from "../lib/invoiceCore.js";
import type * as lib_invoiceHandlers from "../lib/invoiceHandlers.js";
import type * as lib_invoiceHash from "../lib/invoiceHash.js";
import type * as lib_itemOptionHandlers from "../lib/itemOptionHandlers.js";
import type * as lib_itemRecipeCore from "../lib/itemRecipeCore.js";
import type * as lib_itemRecipeMutationHandlers from "../lib/itemRecipeMutationHandlers.js";
import type * as lib_menuCategoryMutationHandlers from "../lib/menuCategoryMutationHandlers.js";
import type * as lib_menuCore from "../lib/menuCore.js";
import type * as lib_menuCourseMutationHandlers from "../lib/menuCourseMutationHandlers.js";
import type * as lib_menuCourses from "../lib/menuCourses.js";
import type * as lib_menuItemMutationHandlers from "../lib/menuItemMutationHandlers.js";
import type * as lib_menuQueryHandlers from "../lib/menuQueryHandlers.js";
import type * as lib_menuStructuredMenuMutationHandlers from "../lib/menuStructuredMenuMutationHandlers.js";
import type * as lib_menuTranslationMutationHandlers from "../lib/menuTranslationMutationHandlers.js";
import type * as lib_menuWildcardHandlers from "../lib/menuWildcardHandlers.js";
import type * as lib_optionRecipeQueryHandlers from "../lib/optionRecipeQueryHandlers.js";
import type * as lib_orderCore from "../lib/orderCore.js";
import type * as lib_orderItemPaymentMutationHandlers from "../lib/orderItemPaymentMutationHandlers.js";
import type * as lib_orderLifecycleMutationHandlers from "../lib/orderLifecycleMutationHandlers.js";
import type * as lib_orderPricing from "../lib/orderPricing.js";
import type * as lib_orderQueryHandlers from "../lib/orderQueryHandlers.js";
import type * as lib_orderRevenue from "../lib/orderRevenue.js";
import type * as lib_permissions from "../lib/permissions.js";
import type * as lib_planLimits from "../lib/planLimits.js";
import type * as lib_platformAdmin from "../lib/platformAdmin.js";
import type * as lib_platformAdminActionHandlers from "../lib/platformAdminActionHandlers.js";
import type * as lib_platformAdminCore from "../lib/platformAdminCore.js";
import type * as lib_platformAdminInternalHandlers from "../lib/platformAdminInternalHandlers.js";
import type * as lib_platformAdminLifecycleMutationHandlers from "../lib/platformAdminLifecycleMutationHandlers.js";
import type * as lib_platformAdminModerationMutationHandlers from "../lib/platformAdminModerationMutationHandlers.js";
import type * as lib_platformAdminQueryHandlers from "../lib/platformAdminQueryHandlers.js";
import type * as lib_platformAdminSupportQueryHandlers from "../lib/platformAdminSupportQueryHandlers.js";
import type * as lib_publicMenuHandlers from "../lib/publicMenuHandlers.js";
import type * as lib_schemaTablesDomain from "../lib/schemaTablesDomain.js";
import type * as lib_schemaTablesPart1 from "../lib/schemaTablesPart1.js";
import type * as lib_schemaTablesPart2 from "../lib/schemaTablesPart2.js";
import type * as lib_schemaTablesPart2b from "../lib/schemaTablesPart2b.js";
import type * as lib_schemaTablesPart3 from "../lib/schemaTablesPart3.js";
import type * as lib_schemaValidators from "../lib/schemaValidators.js";
import type * as lib_securityControls from "../lib/securityControls.js";
import type * as lib_server from "../lib/server.js";
import type * as lib_serviceConfig from "../lib/serviceConfig.js";
import type * as lib_sessionCheckoutHandlers from "../lib/sessionCheckoutHandlers.js";
import type * as lib_sessionCore from "../lib/sessionCore.js";
import type * as lib_sessionLifecycleHandlers from "../lib/sessionLifecycleHandlers.js";
import type * as lib_sessionPayments from "../lib/sessionPayments.js";
import type * as lib_sessionSplitHandlers from "../lib/sessionSplitHandlers.js";
import type * as lib_sessionSummary from "../lib/sessionSummary.js";
import type * as lib_sessionTableOperations from "../lib/sessionTableOperations.js";
import type * as lib_spanishNif from "../lib/spanishNif.js";
import type * as lib_splitPeople from "../lib/splitPeople.js";
import type * as lib_staffInvitationHandlers from "../lib/staffInvitationHandlers.js";
import type * as lib_stockManagementHandlers from "../lib/stockManagementHandlers.js";
import type * as lib_stripeWebhookHelpers from "../lib/stripeWebhookHelpers.js";
import type * as lib_subscriptionActionHandlers from "../lib/subscriptionActionHandlers.js";
import type * as lib_supplierMutationHandlers from "../lib/supplierMutationHandlers.js";
import type * as lib_supplierQueryHandlers from "../lib/supplierQueryHandlers.js";
import type * as lib_telemetry from "../lib/telemetry.js";
import type * as lib_timezone from "../lib/timezone.js";
import type * as menus from "../menus.js";
import type * as notifications from "../notifications.js";
import type * as optionRecipes from "../optionRecipes.js";
import type * as orders from "../orders.js";
import type * as planAccess from "../planAccess.js";
import type * as platformAdmin from "../platformAdmin.js";
import type * as platformTechnical from "../platformTechnical.js";
import type * as preparationZones from "../preparationZones.js";
import type * as public_ from "../public.js";
import type * as registerShifts from "../registerShifts.js";
import type * as restaurantSettings from "../restaurantSettings.js";
import type * as restaurants from "../restaurants.js";
import type * as retention from "../retention.js";
import type * as sections from "../sections.js";
import type * as seed_demoData from "../seed/demoData.js";
import type * as seed_enrich from "../seed/enrich.js";
import type * as seed_index from "../seed/index.js";
import type * as services from "../services.js";
import type * as sessions from "../sessions.js";
import type * as staff from "../staff.js";
import type * as stockManagement from "../stockManagement.js";
import type * as storage from "../storage.js";
import type * as stripeConnect from "../stripeConnect.js";
import type * as stripeRefunds from "../stripeRefunds.js";
import type * as stripeWebhook from "../stripeWebhook.js";
import type * as subscriptions from "../subscriptions.js";
import type * as suppliers from "../suppliers.js";
import type * as supportRequests from "../supportRequests.js";
import type * as tables from "../tables.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  actionCards: typeof actionCards;
  analytics: typeof analytics;
  auth: typeof auth;
  categoryOptionGroups: typeof categoryOptionGroups;
  clerkWebhook: typeof clerkWebhook;
  crons: typeof crons;
  customers: typeof customers;
  databaseTransactions: typeof databaseTransactions;
  domain: typeof domain;
  emailSmtp: typeof emailSmtp;
  emails: typeof emails;
  guestOrders: typeof guestOrders;
  http: typeof http;
  ingredients: typeof ingredients;
  inventoryAnalytics: typeof inventoryAnalytics;
  invoices: typeof invoices;
  itemRecipes: typeof itemRecipes;
  items: typeof items;
  "lib/actionCardLifecycleHandlers": typeof lib_actionCardLifecycleHandlers;
  "lib/auth": typeof lib_auth;
  "lib/brand/palette": typeof lib_brand_palette;
  "lib/categoryOptionGroupLinkHandlers": typeof lib_categoryOptionGroupLinkHandlers;
  "lib/currency": typeof lib_currency;
  "lib/domain/events": typeof lib_domain_events;
  "lib/domain/index": typeof lib_domain_index;
  "lib/domain/inventory/auto86": typeof lib_domain_inventory_auto86;
  "lib/domain/inventory/dailyUsage": typeof lib_domain_inventory_dailyUsage;
  "lib/domain/inventory/policies": typeof lib_domain_inventory_policies;
  "lib/domain/inventory/service": typeof lib_domain_inventory_service;
  "lib/domain/inventory/stockDeduction": typeof lib_domain_inventory_stockDeduction;
  "lib/domain/invoicing/policies": typeof lib_domain_invoicing_policies;
  "lib/domain/invoicing/service": typeof lib_domain_invoicing_service;
  "lib/domain/menu/margin": typeof lib_domain_menu_margin;
  "lib/domain/menu/policies": typeof lib_domain_menu_policies;
  "lib/domain/menu/service": typeof lib_domain_menu_service;
  "lib/domain/ordering/menuLines": typeof lib_domain_ordering_menuLines;
  "lib/domain/ordering/service": typeof lib_domain_ordering_service;
  "lib/domain/payments/policies": typeof lib_domain_payments_policies;
  "lib/domain/payments/service": typeof lib_domain_payments_service;
  "lib/domain/platform/notifications": typeof lib_domain_platform_notifications;
  "lib/domain/platform/policies": typeof lib_domain_platform_policies;
  "lib/domain/platform/retention": typeof lib_domain_platform_retention;
  "lib/domain/platform/service": typeof lib_domain_platform_service;
  "lib/domain/register/service": typeof lib_domain_register_service;
  "lib/domain/sessions/service": typeof lib_domain_sessions_service;
  "lib/domain/tenancy/access": typeof lib_domain_tenancy_access;
  "lib/domain/tenancy/freeTier": typeof lib_domain_tenancy_freeTier;
  "lib/domain/tenancy/policies": typeof lib_domain_tenancy_policies;
  "lib/domain/tenancy/service": typeof lib_domain_tenancy_service;
  "lib/email/deliver": typeof lib_email_deliver;
  "lib/email/resend": typeof lib_email_resend;
  "lib/email/types": typeof lib_email_types;
  "lib/emailTemplates": typeof lib_emailTemplates;
  "lib/featureGates": typeof lib_featureGates;
  "lib/guestOrderMutationHandlers": typeof lib_guestOrderMutationHandlers;
  "lib/guestPayments": typeof lib_guestPayments;
  "lib/guestTokens": typeof lib_guestTokens;
  "lib/ingredientAdjustmentHandlers": typeof lib_ingredientAdjustmentHandlers;
  "lib/inventoryAnalyticsHandlers": typeof lib_inventoryAnalyticsHandlers;
  "lib/invitationTokens": typeof lib_invitationTokens;
  "lib/invoiceCore": typeof lib_invoiceCore;
  "lib/invoiceHandlers": typeof lib_invoiceHandlers;
  "lib/invoiceHash": typeof lib_invoiceHash;
  "lib/itemOptionHandlers": typeof lib_itemOptionHandlers;
  "lib/itemRecipeCore": typeof lib_itemRecipeCore;
  "lib/itemRecipeMutationHandlers": typeof lib_itemRecipeMutationHandlers;
  "lib/menuCategoryMutationHandlers": typeof lib_menuCategoryMutationHandlers;
  "lib/menuCore": typeof lib_menuCore;
  "lib/menuCourseMutationHandlers": typeof lib_menuCourseMutationHandlers;
  "lib/menuCourses": typeof lib_menuCourses;
  "lib/menuItemMutationHandlers": typeof lib_menuItemMutationHandlers;
  "lib/menuQueryHandlers": typeof lib_menuQueryHandlers;
  "lib/menuStructuredMenuMutationHandlers": typeof lib_menuStructuredMenuMutationHandlers;
  "lib/menuTranslationMutationHandlers": typeof lib_menuTranslationMutationHandlers;
  "lib/menuWildcardHandlers": typeof lib_menuWildcardHandlers;
  "lib/optionRecipeQueryHandlers": typeof lib_optionRecipeQueryHandlers;
  "lib/orderCore": typeof lib_orderCore;
  "lib/orderItemPaymentMutationHandlers": typeof lib_orderItemPaymentMutationHandlers;
  "lib/orderLifecycleMutationHandlers": typeof lib_orderLifecycleMutationHandlers;
  "lib/orderPricing": typeof lib_orderPricing;
  "lib/orderQueryHandlers": typeof lib_orderQueryHandlers;
  "lib/orderRevenue": typeof lib_orderRevenue;
  "lib/permissions": typeof lib_permissions;
  "lib/planLimits": typeof lib_planLimits;
  "lib/platformAdmin": typeof lib_platformAdmin;
  "lib/platformAdminActionHandlers": typeof lib_platformAdminActionHandlers;
  "lib/platformAdminCore": typeof lib_platformAdminCore;
  "lib/platformAdminInternalHandlers": typeof lib_platformAdminInternalHandlers;
  "lib/platformAdminLifecycleMutationHandlers": typeof lib_platformAdminLifecycleMutationHandlers;
  "lib/platformAdminModerationMutationHandlers": typeof lib_platformAdminModerationMutationHandlers;
  "lib/platformAdminQueryHandlers": typeof lib_platformAdminQueryHandlers;
  "lib/platformAdminSupportQueryHandlers": typeof lib_platformAdminSupportQueryHandlers;
  "lib/publicMenuHandlers": typeof lib_publicMenuHandlers;
  "lib/schemaTablesDomain": typeof lib_schemaTablesDomain;
  "lib/schemaTablesPart1": typeof lib_schemaTablesPart1;
  "lib/schemaTablesPart2": typeof lib_schemaTablesPart2;
  "lib/schemaTablesPart2b": typeof lib_schemaTablesPart2b;
  "lib/schemaTablesPart3": typeof lib_schemaTablesPart3;
  "lib/schemaValidators": typeof lib_schemaValidators;
  "lib/securityControls": typeof lib_securityControls;
  "lib/server": typeof lib_server;
  "lib/serviceConfig": typeof lib_serviceConfig;
  "lib/sessionCheckoutHandlers": typeof lib_sessionCheckoutHandlers;
  "lib/sessionCore": typeof lib_sessionCore;
  "lib/sessionLifecycleHandlers": typeof lib_sessionLifecycleHandlers;
  "lib/sessionPayments": typeof lib_sessionPayments;
  "lib/sessionSplitHandlers": typeof lib_sessionSplitHandlers;
  "lib/sessionSummary": typeof lib_sessionSummary;
  "lib/sessionTableOperations": typeof lib_sessionTableOperations;
  "lib/spanishNif": typeof lib_spanishNif;
  "lib/splitPeople": typeof lib_splitPeople;
  "lib/staffInvitationHandlers": typeof lib_staffInvitationHandlers;
  "lib/stockManagementHandlers": typeof lib_stockManagementHandlers;
  "lib/stripeWebhookHelpers": typeof lib_stripeWebhookHelpers;
  "lib/subscriptionActionHandlers": typeof lib_subscriptionActionHandlers;
  "lib/supplierMutationHandlers": typeof lib_supplierMutationHandlers;
  "lib/supplierQueryHandlers": typeof lib_supplierQueryHandlers;
  "lib/telemetry": typeof lib_telemetry;
  "lib/timezone": typeof lib_timezone;
  menus: typeof menus;
  notifications: typeof notifications;
  optionRecipes: typeof optionRecipes;
  orders: typeof orders;
  planAccess: typeof planAccess;
  platformAdmin: typeof platformAdmin;
  platformTechnical: typeof platformTechnical;
  preparationZones: typeof preparationZones;
  public: typeof public_;
  registerShifts: typeof registerShifts;
  restaurantSettings: typeof restaurantSettings;
  restaurants: typeof restaurants;
  retention: typeof retention;
  sections: typeof sections;
  "seed/demoData": typeof seed_demoData;
  "seed/enrich": typeof seed_enrich;
  "seed/index": typeof seed_index;
  services: typeof services;
  sessions: typeof sessions;
  staff: typeof staff;
  stockManagement: typeof stockManagement;
  storage: typeof storage;
  stripeConnect: typeof stripeConnect;
  stripeRefunds: typeof stripeRefunds;
  stripeWebhook: typeof stripeWebhook;
  subscriptions: typeof subscriptions;
  suppliers: typeof suppliers;
  supportRequests: typeof supportRequests;
  tables: typeof tables;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
