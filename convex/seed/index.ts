/**
 * Seed Data Generator for Convex - Production Demo
 *
 * Creates a full week of realistic demo data for Tasteo platform.
 * Run via: npx convex run seed/index:runSeed
 */

import { internalAction, internalMutation } from '../lib/server';
import { v } from 'convex/values';
import { internal } from '../_generated/api';
import { Id } from '../_generated/dataModel';
import { GENESIS_HASH } from '../lib/invoiceHash';
import { updateRecipeAndItemCosts } from '../lib/itemRecipeCore';

// =============================================================================
// TYPE ALIASES (to avoid excessive type inference depth)
// =============================================================================

type SeedResult = {
  users: number;
  subscriptionPlans: number;
  restaurants: number;
  staff: number;
  preparationZones: number;
  categories: number;
  items: number;
  optionGroups: number;
  structuredMenus: number;
  sections: number;
  tables: number;
  operatingHours: number;
  tableSessions: number;
  orders: number;
  invoiceSeries: number;
  invoices: number;
  ingredients: number;
  suppliers: number;
  recipes: number;
  registerShifts: number;
};

type IdsResult = { ids: string[]; count: number };
type CountResult = { count: number };

// =============================================================================
// HELPERS
// =============================================================================

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Returns a timestamp for `daysAgo` days before `now`, with optional hour offset */
function daysAgo(now: number, days: number, hour = 12): number {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

function eurosToCents(euros: number): number {
  return Math.round(euros * 100);
}

// =============================================================================
// DEMO DATA CONSTANTS
// =============================================================================

// Owner user — clerk_id is passed as argument to runSeed
const DEMO_OWNER = {
  email: 'demo@example.com',
  first_name: 'María',
  last_name: 'García',
  role: 'restaurant_owner' as const,
  phone: '+34 600 000 001',
  language_preference: 'es' as const,
};

const DEMO_RESTAURANTS = [
  {
    name: 'La Paella Dorada',
    slug: 'la-paella-dorada',
    address: 'Calle Mayor 45',
    city: 'Valencia',
    province: 'Valencia',
    postal_code: '46001',
    country: 'España',
    phone: '+34 600 000 002',
    email: 'info@example.com',
    description: 'Auténtica cocina valenciana con los mejores arroces de la ciudad',
    currency: 'EUR',
    timezone: 'Europe/Madrid',
    default_language: 'es',
    supported_languages: ['es', 'en'],
    can_order: true,
    can_pay_cash: true,
    can_pay_card: true,
    can_pay_table: true,
    is_active: true,
    tax_rate: 10,
    service_fee: 0,
    // Fiscal data for invoicing
    nif: 'B12345674',
    legal_name: 'La Paella Dorada S.L.',
    fiscal_address: 'Calle Mayor 45',
    fiscal_city: 'Valencia',
    fiscal_postal_code: '46001',
    fiscal_province: 'Valencia',
    invoicing_enabled: true,
    default_vat_rate: 10,
    // Inventory
    inventory_enabled: true,
    inventory_auto_deduct: true,
    inventory_low_stock_alerts: true,
    inventory_auto_86: false,
  },
  {
    name: 'Tapas El Rincón',
    slug: 'tapas-el-rincon',
    address: 'Plaza España 12',
    city: 'Madrid',
    province: 'Madrid',
    postal_code: '28013',
    country: 'España',
    phone: '+34 600 000 003',
    email: 'reservas@example.com',
    description: 'Las mejores tapas tradicionales españolas en el corazón de Madrid',
    currency: 'EUR',
    timezone: 'Europe/Madrid',
    default_language: 'es',
    supported_languages: ['es', 'en'],
    can_order: true,
    can_pay_cash: true,
    can_pay_card: true,
    can_pay_table: false,
    is_active: true,
    tax_rate: 10,
    service_fee: 0,
  },
];

const DEMO_PREP_ZONES = [
  { restaurantIndex: 0, name: 'Bar', color: '#8B5CF6', icon: 'wine', sort_order: 1, is_default: true },
  { restaurantIndex: 0, name: 'Cocina', color: '#F97316', icon: 'chef-hat', sort_order: 2, is_default: true },
  { restaurantIndex: 1, name: 'Bar', color: '#8B5CF6', icon: 'wine', sort_order: 1, is_default: true },
  { restaurantIndex: 1, name: 'Cocina', color: '#F97316', icon: 'chef-hat', sort_order: 2, is_default: true },
];

const DEMO_CATEGORIES = [
  // Restaurant 1
  { restaurantIndex: 0, name: 'Entrantes', name_en: 'Starters', description: 'Deliciosos aperitivos para comenzar', description_en: 'Delicious appetizers to start', sort_order: 1, is_active: true, prepZone: 'Cocina' },
  { restaurantIndex: 0, name: 'Arroces', name_en: 'Rice Dishes', description: 'Nuestros famosos arroces valencianos', description_en: 'Our famous Valencian rice dishes', sort_order: 2, is_active: true, prepZone: 'Cocina' },
  { restaurantIndex: 0, name: 'Postres', name_en: 'Desserts', description: 'Dulces tentaciones caseras', description_en: 'Homemade sweet temptations', sort_order: 3, is_active: true, prepZone: 'Cocina' },
  { restaurantIndex: 0, name: 'Bebidas', name_en: 'Drinks', description: 'Refrescos, vinos y cervezas', description_en: 'Soft drinks, wines and beers', sort_order: 4, is_active: true, prepZone: 'Bar' },
  // Restaurant 2
  { restaurantIndex: 1, name: 'Tapas Frías', name_en: 'Cold Tapas', description: 'Tapas frías tradicionales', description_en: 'Traditional cold tapas', sort_order: 1, is_active: true, prepZone: 'Cocina' },
  { restaurantIndex: 1, name: 'Tapas Calientes', name_en: 'Hot Tapas', description: 'Tapas calientes recién hechas', description_en: 'Freshly made hot tapas', sort_order: 2, is_active: true, prepZone: 'Cocina' },
  { restaurantIndex: 1, name: 'Raciones', name_en: 'Large Portions', description: 'Raciones para compartir', description_en: 'Portions to share', sort_order: 3, is_active: true, prepZone: 'Cocina' },
];

const DEMO_ITEMS = [
  // R1 - Entrantes (cat 0)
  { categoryIndex: 0, name: 'Jamón Ibérico', name_en: 'Iberian Ham', description: 'Jamón ibérico de bellota cortado a mano', description_en: 'Hand-cut acorn-fed Iberian ham', price: 18.50, sort_order: 1, is_available: true, is_popular: true, is_menu_only: false, allergens: [] },
  { categoryIndex: 0, name: 'Ensalada Valenciana', name_en: 'Valencian Salad', description: 'Tomate, lechuga, cebolla y aceitunas', description_en: 'Tomato, lettuce, onion and olives', price: 8.00, sort_order: 2, is_available: true, is_popular: false, is_menu_only: false, allergens: [] },
  // R1 - Arroces (cat 1)
  { categoryIndex: 1, name: 'Paella Valenciana', name_en: 'Valencian Paella', description: 'Pollo, conejo, judías verdes y garrofón', description_en: 'Chicken, rabbit, green beans and lima beans', price: 16.00, sort_order: 1, is_available: true, is_popular: true, is_menu_only: false, allergens: [] },
  { categoryIndex: 1, name: 'Arroz Negro', name_en: 'Black Rice', description: 'Arroz con tinta de calamar y sepia', description_en: 'Rice with squid ink and cuttlefish', price: 17.50, sort_order: 2, is_available: true, is_popular: true, is_menu_only: false, allergens: ['crustaceans', 'molluscs'] },
  { categoryIndex: 1, name: 'Arroz a Banda', name_en: 'Rice a Banda', description: 'Arroz cocinado con caldo de pescado', description_en: 'Rice cooked with fish broth', price: 15.00, sort_order: 3, is_available: true, is_popular: false, is_menu_only: false, allergens: ['fish'] },
  // R1 - Postres (cat 2)
  { categoryIndex: 2, name: 'Flan Casero', name_en: 'Homemade Flan', description: 'Flan de huevo con caramelo', description_en: 'Egg custard with caramel', price: 5.50, sort_order: 1, is_available: true, is_popular: false, is_menu_only: false, allergens: ['eggs', 'milk'] },
  { categoryIndex: 2, name: 'Tarta de Santiago', name_en: 'Santiago Cake', description: 'Tarta tradicional de almendra', description_en: 'Traditional almond cake', price: 6.00, sort_order: 2, is_available: true, is_popular: false, is_menu_only: false, allergens: ['nuts', 'eggs'] },
  // R1 - Bebidas (cat 3)
  { categoryIndex: 3, name: 'Agua Mineral', name_en: 'Mineral Water', description: '50cl de agua mineral', description_en: '50cl mineral water', price: 2.50, sort_order: 1, is_available: true, is_popular: false, is_menu_only: false, allergens: [] },
  { categoryIndex: 3, name: 'Vino de la Casa', name_en: 'House Wine', description: 'Vino tinto o blanco (copa)', description_en: 'Red or white wine (glass)', price: 3.50, sort_order: 2, is_available: true, is_popular: false, is_menu_only: false, allergens: ['sulphites'] },
  { categoryIndex: 3, name: 'Cerveza', name_en: 'Beer', description: 'Caña de cerveza', description_en: 'Draft beer', price: 2.80, sort_order: 3, is_available: true, is_popular: true, is_menu_only: false, allergens: ['gluten'] },
  // R2 - Tapas Frías (cat 4)
  { categoryIndex: 4, name: 'Gazpacho Andaluz', name_en: 'Andalusian Gazpacho', description: 'Sopa fría de tomate', description_en: 'Cold tomato soup', price: 5.00, sort_order: 1, is_available: true, is_popular: false, is_menu_only: false, allergens: [] },
  { categoryIndex: 4, name: 'Boquerones en Vinagre', name_en: 'Anchovies in Vinegar', description: 'Boquerones marinados con ajo y perejil', description_en: 'Marinated anchovies with garlic and parsley', price: 7.00, sort_order: 2, is_available: true, is_popular: true, is_menu_only: false, allergens: ['fish'] },
  // R2 - Tapas Calientes (cat 5)
  { categoryIndex: 5, name: 'Patatas Bravas', name_en: 'Spicy Potatoes', description: 'Patatas fritas con salsa brava y alioli', description_en: 'Fried potatoes with spicy sauce and aioli', price: 5.50, sort_order: 1, is_available: true, is_popular: true, is_menu_only: false, allergens: ['eggs'] },
  { categoryIndex: 5, name: 'Gambas al Ajillo', name_en: 'Garlic Shrimp', description: 'Gambas salteadas con ajo y guindilla', description_en: 'Sautéed shrimp with garlic and chili', price: 12.00, sort_order: 2, is_available: true, is_popular: true, is_menu_only: false, allergens: ['crustaceans'] },
  { categoryIndex: 5, name: 'Croquetas de Jamón', name_en: 'Ham Croquettes', description: 'Croquetas caseras de jamón serrano', description_en: 'Homemade serrano ham croquettes', price: 8.00, sort_order: 3, is_available: true, is_popular: true, is_menu_only: false, allergens: ['gluten', 'milk', 'eggs'] },
  // R2 - Raciones (cat 6)
  { categoryIndex: 6, name: 'Pulpo a la Gallega', name_en: 'Galician Octopus', description: 'Pulpo cocido con pimentón y aceite', description_en: 'Cooked octopus with paprika and oil', price: 18.00, sort_order: 1, is_available: true, is_popular: true, is_menu_only: false, allergens: ['molluscs'] },
  { categoryIndex: 6, name: 'Tortilla Española', name_en: 'Spanish Omelette', description: 'Tortilla de patatas tradicional', description_en: 'Traditional potato omelette', price: 10.00, sort_order: 2, is_available: true, is_popular: true, is_menu_only: false, allergens: ['eggs'] },
];

const DEMO_SECTIONS = [
  { restaurantIndex: 0, name: 'Terraza', sort_order: 1 },
  { restaurantIndex: 0, name: 'Salón Principal', sort_order: 2 },
  { restaurantIndex: 0, name: 'Reservado', sort_order: 3 },
  { restaurantIndex: 1, name: 'Barra', sort_order: 1 },
  { restaurantIndex: 1, name: 'Mesas', sort_order: 2 },
];

const DEMO_TABLES = [
  // R1 - Terraza (section 0)
  { sectionIndex: 0, table_number: '1', capacity: 4, status: 'available' as const, position_x: 100, position_y: 100 },
  { sectionIndex: 0, table_number: '2', capacity: 4, status: 'available' as const, position_x: 200, position_y: 100 },
  { sectionIndex: 0, table_number: '3', capacity: 6, status: 'occupied' as const, position_x: 300, position_y: 100 },
  // R1 - Salón Principal (section 1)
  { sectionIndex: 1, table_number: '4', capacity: 4, status: 'available' as const, position_x: 100, position_y: 200 },
  { sectionIndex: 1, table_number: '5', capacity: 2, status: 'reserved' as const, position_x: 200, position_y: 200 },
  // R1 - Reservado (section 2)
  { sectionIndex: 2, table_number: '6', capacity: 8, status: 'available' as const, position_x: 100, position_y: 300 },
  // R2 - Barra (section 3)
  { sectionIndex: 3, table_number: 'B1', capacity: 2, status: 'available' as const, position_x: 100, position_y: 50 },
  { sectionIndex: 3, table_number: 'B2', capacity: 2, status: 'occupied' as const, position_x: 150, position_y: 50 },
  { sectionIndex: 3, table_number: 'B3', capacity: 2, status: 'available' as const, position_x: 200, position_y: 50 },
  // R2 - Mesas (section 4)
  { sectionIndex: 4, table_number: 'M1', capacity: 4, status: 'available' as const, position_x: 100, position_y: 150 },
  { sectionIndex: 4, table_number: 'M2', capacity: 6, status: 'available' as const, position_x: 200, position_y: 150 },
];

const DEMO_SUBSCRIPTION_PLANS = [
  { name: 'Básico', description: 'Ideal para empezar con tu carta digital', stripe_product_id: 'prod_basic_demo', stripe_price_id: 'price_basic_monthly_demo', unit_amount: 2900, currency: 'EUR', interval: 'month' as const, sort_order: 1, is_active: true, features: ['2.6% + 0.30€ fijo por transacción', 'Menú digital ilimitado', 'Hasta 50 productos por menú', 'Códigos QR personalizados', 'Gestión de pedidos básica', 'Panel de control básico', 'Soporte por email'] },
  { name: 'Básico Anual', description: 'Ideal para empezar (ahorra 2 meses)', stripe_product_id: 'prod_basic_demo', stripe_price_id: 'price_basic_yearly_demo', unit_amount: 29000, currency: 'EUR', interval: 'year' as const, sort_order: 2, is_active: true, features: ['2.6% + 0.30€ fijo por transacción', 'Menú digital ilimitado', 'Hasta 50 productos por menú', 'Códigos QR personalizados', 'Gestión de pedidos básica', 'Panel de control básico', 'Soporte por email'] },
  { name: 'Pro', description: 'Para restaurantes que buscan más funcionalidades', stripe_product_id: 'prod_pro_demo', stripe_price_id: 'price_pro_monthly_demo', unit_amount: 5900, currency: 'EUR', interval: 'month' as const, sort_order: 3, is_active: true, features: ['2.0% + 0.25€ fijo por transacción', 'Productos ilimitados', 'Analytics avanzados', 'Reportes personalizados', 'Gestión de mesas', 'Gestión de personal', 'Integraciones ilimitadas', 'Soporte prioritario 24/7'] },
  { name: 'Pro Anual', description: 'Para restaurantes pro (ahorra 2 meses)', stripe_product_id: 'prod_pro_demo', stripe_price_id: 'price_pro_yearly_demo', unit_amount: 59000, currency: 'EUR', interval: 'year' as const, sort_order: 4, is_active: true, features: ['2.0% + 0.25€ fijo por transacción', 'Productos ilimitados', 'Analytics avanzados', 'Reportes personalizados', 'Gestión de mesas', 'Gestión de personal', 'Integraciones ilimitadas', 'Soporte prioritario 24/7'] },
];

// =============================================================================
// SEED MUTATIONS
// =============================================================================

export const seedUsers = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    // Check if user already exists by clerk_id
    const existing = await ctx.db.query('users').withIndex('by_clerk_id', (q) => q.eq('clerk_id', args.clerkId)).unique();
    if (existing) return { ids: [existing._id as string], count: 1 };
    // Also check by email in case user was created via webhook
    const byEmail = await ctx.db.query('users').withIndex('by_email', (q) => q.eq('email', DEMO_OWNER.email)).unique();
    if (byEmail) {
      // Update clerk_id if needed
      if (byEmail.clerk_id !== args.clerkId) {
        await ctx.db.patch(byEmail._id, { clerk_id: args.clerkId, updated_at: now });
      }
      return { ids: [byEmail._id as string], count: 1 };
    }
    const id = await ctx.db.insert('users', {
      clerk_id: args.clerkId, email: DEMO_OWNER.email, first_name: DEMO_OWNER.first_name,
      last_name: DEMO_OWNER.last_name, role: DEMO_OWNER.role, phone: DEMO_OWNER.phone,
      language_preference: DEMO_OWNER.language_preference, theme_preference: 'light',
      is_active: true, created_at: now, updated_at: now,
    });
    return { ids: [id as string], count: 1 };
  },
});

export const seedSubscriptionPlans = internalMutation({
  args: {},
  handler: async (ctx) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const p of DEMO_SUBSCRIPTION_PLANS) {
      const existing = await ctx.db.query('subscription_plans').withIndex('by_stripe_price_id', (q) => q.eq('stripe_price_id', p.stripe_price_id)).unique();
      if (existing) { ids.push(existing._id); continue; }
      const id = await ctx.db.insert('subscription_plans', { ...p, created_at: now, updated_at: now });
      ids.push(id);
    }
    return { ids, count: ids.length };
  },
});

export const seedRestaurants = internalMutation({
  args: { ownerUserId: v.id('users') },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const r of DEMO_RESTAURANTS) {
      const existing = await ctx.db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', r.slug)).unique();
      if (existing) { ids.push(existing._id); continue; }
      const id = await ctx.db.insert('restaurants', {
        owner_id: args.ownerUserId, name: r.name, slug: r.slug, description: r.description,
        address: r.address, city: r.city, province: r.province, postal_code: r.postal_code, country: r.country,
        phone: r.phone, email: r.email, currency: r.currency, timezone: r.timezone,
        tax_rate: r.tax_rate, service_fee: r.service_fee, default_language: r.default_language,
        supported_languages: r.supported_languages, can_order: r.can_order, can_pay_cash: r.can_pay_cash,
        can_pay_card: r.can_pay_card, can_pay_table: r.can_pay_table, is_active: r.is_active,
        // Fiscal data (only R1 has it)
        ...(r.nif ? { nif: r.nif, legal_name: r.legal_name, fiscal_address: r.fiscal_address, fiscal_city: r.fiscal_city, fiscal_postal_code: r.fiscal_postal_code, fiscal_province: r.fiscal_province, invoicing_enabled: r.invoicing_enabled, default_vat_rate: r.default_vat_rate } : {}),
        // Inventory settings
        ...(r.inventory_enabled ? { inventory_enabled: r.inventory_enabled, inventory_auto_deduct: r.inventory_auto_deduct, inventory_low_stock_alerts: r.inventory_low_stock_alerts, inventory_auto_86: r.inventory_auto_86 } : {}),
        created_at: now, updated_at: now,
      });
      ids.push(id);
    }
    return { ids, count: ids.length };
  },
});

export const seedStaff = internalMutation({
  args: { ownerId: v.id('users'), restaurantIds: v.array(v.id('restaurants')) },
  handler: async (ctx, args) => {
    const now = Date.now();
    let count = 0;
    const allPerms = { dashboard: true, register: true, orders: true, menu: true, tables: true, analytics: true, staff: true, settings: true, inventory: true };

    for (const restaurantId of args.restaurantIds) {
      const existing = await ctx.db.query('restaurant_staff').withIndex('by_user_and_restaurant', (q) => q.eq('user_id', args.ownerId).eq('restaurant_id', restaurantId)).unique();
      if (existing) continue;
      await ctx.db.insert('restaurant_staff', { user_id: args.ownerId, restaurant_id: restaurantId, role: 'restaurant_owner', permissions: allPerms, is_active: true, created_at: now, updated_at: now });
      count++;
    }

    return { count };
  },
});

export const seedPreparationZones = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')) },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const z of DEMO_PREP_ZONES) {
      const restaurantId = args.restaurantIds[z.restaurantIndex];
      if (!restaurantId) continue;
      const existing = await ctx.db.query('preparation_zones').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();
      if (existing.find((e) => e.name === z.name)) { ids.push(existing.find((e) => e.name === z.name)!._id); continue; }
      const id = await ctx.db.insert('preparation_zones', { restaurant_id: restaurantId, name: z.name, color: z.color, icon: z.icon, sort_order: z.sort_order, is_default: z.is_default, is_active: true, created_at: now, updated_at: now });
      ids.push(id);
    }
    return { ids, count: ids.length };
  },
});

export const seedCategories = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), prepZoneIds: v.array(v.id('preparation_zones')) },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const c of DEMO_CATEGORIES) {
      const restaurantId = args.restaurantIds[c.restaurantIndex];
      if (!restaurantId) continue;

      const existing = await ctx.db.query('categories').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();
      const found = existing.find((e) => e.name === c.name);
      if (found) { ids.push(found._id); continue; }

      // Find matching prep zone for this restaurant
      const restaurantZones = args.prepZoneIds.filter((_id, i) => DEMO_PREP_ZONES[i]?.restaurantIndex === c.restaurantIndex);
      const prepZoneId = restaurantZones.find((_id, i) => {
        const zoneData = DEMO_PREP_ZONES.filter((z) => z.restaurantIndex === c.restaurantIndex)[i];
        return zoneData?.name === c.prepZone;
      });

      const id = await ctx.db.insert('categories', {
        restaurant_id: restaurantId, name: c.name, description: c.description, sort_order: c.sort_order, is_active: c.is_active,
        preparation_type: c.prepZone === 'Bar' ? 'bar' as const : 'kitchen' as const,
        ...(prepZoneId ? { preparation_zone_id: prepZoneId } : {}),
        created_at: now, updated_at: now,
      });
      ids.push(id);

      await ctx.db.insert('categories_translations', { category_id: id, language_code: 'en', name: c.name_en, description: c.description_en, created_at: now, updated_at: now });
    }
    return { ids, count: ids.length };
  },
});

export const seedItems = internalMutation({
  args: { categoryIds: v.array(v.id('categories')) },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const item of DEMO_ITEMS) {
      const categoryId = args.categoryIds[item.categoryIndex];
      if (!categoryId) continue;
      const category = await ctx.db.get(categoryId);
      if (!category) continue;

      const existing = await ctx.db.query('items').withIndex('by_category_id', (q) => q.eq('category_id', categoryId)).collect();
      const found = existing.find((e) => e.name === item.name);
      if (found) { ids.push(found._id); continue; }

      const id = await ctx.db.insert('items', {
        category_id: categoryId, restaurant_id: category.restaurant_id,
        name: item.name, description: item.description, price: eurosToCents(item.price),
        sort_order: item.sort_order, is_available: item.is_available, is_popular: item.is_popular,
        is_menu_only: item.is_menu_only, allergens: item.allergens,
        created_at: now, updated_at: now,
      });
      ids.push(id);

      await ctx.db.insert('items_translations', { item_id: id, language_code: 'en', name: item.name_en, description: item.description_en, created_at: now, updated_at: now });
    }
    return { ids, count: ids.length };
  },
});

export const seedSections = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')) },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const s of DEMO_SECTIONS) {
      const restaurantId = args.restaurantIds[s.restaurantIndex];
      if (!restaurantId) continue;
      const existing = await ctx.db.query('restaurant_sections').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();
      const found = existing.find((e) => e.name === s.name);
      if (found) { ids.push(found._id); continue; }
      const id = await ctx.db.insert('restaurant_sections', { restaurant_id: restaurantId, name: s.name, sort_order: s.sort_order, created_at: now, updated_at: now });
      ids.push(id);
    }
    return { ids, count: ids.length };
  },
});

export const seedTables = internalMutation({
  args: { sectionIds: v.array(v.id('restaurant_sections')) },
  handler: async (ctx, args) => {
    const ids: string[] = [];
    const now = Date.now();
    for (const t of DEMO_TABLES) {
      const sectionId = args.sectionIds[t.sectionIndex];
      if (!sectionId) continue;
      const section = await ctx.db.get(sectionId);
      if (!section) continue;
      const existing = await ctx.db.query('restaurant_tables').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', section.restaurant_id)).collect();
      const found = existing.find((e) => e.table_number === t.table_number);
      if (found) { ids.push(found._id); continue; }
      const id = await ctx.db.insert('restaurant_tables', { restaurant_id: section.restaurant_id, section_id: sectionId, table_number: t.table_number, capacity: t.capacity, status: t.status, is_active: true, position_x: t.position_x, position_y: t.position_y, qr_token_uuid: generateUUID(), created_at: now, updated_at: now });
      ids.push(id);
    }
    return { ids, count: ids.length };
  },
});

export const seedOperatingHours = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')) },
  handler: async (ctx, args) => {
    const now = Date.now();
    let count = 0;
    for (const restaurantId of args.restaurantIds) {
      const existing = await ctx.db.query('restaurant_operating_hours').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();
      if (existing.length > 0) continue;
      for (let day = 0; day < 7; day++) {
        const isClosed = day === 0;
        await ctx.db.insert('restaurant_operating_hours', { restaurant_id: restaurantId, day_of_week: day, open_time: isClosed ? undefined : '12:00', close_time: isClosed ? undefined : '23:30', is_closed: isClosed, is_24_hours: false, created_at: now, updated_at: now });
        count++;
      }
    }
    return { count };
  },
});

// =============================================================================
// PHASE 2: OPTION GROUPS + STRUCTURED MENUS
// =============================================================================

export const seedOptionGroups = internalMutation({
  args: { itemIds: v.array(v.id('items')) },
  handler: async (ctx, args) => {
    const now = Date.now();
    let count = 0;

    // Item indices: 0=Jamón, 1=Ensalada, 2=Paella, 3=Arroz Negro, 4=Arroz a Banda,
    // 5=Flan, 6=Tarta, 7=Agua, 8=Vino, 9=Cerveza, 10=Gazpacho, 11=Boquerones,
    // 12=Bravas, 13=Gambas, 14=Croquetas, 15=Pulpo, 16=Tortilla

    const optionGroupDefs = [
      // Agua: Tamaño
      { itemIndex: 7, name: 'Tamaño', name_en: 'Size', min: 1, max: 1, sort_order: 1, options: [
        { name: '50cl', name_en: '50cl', price: 0, is_default: true },
        { name: '1L', name_en: '1L', price: 1.00, is_default: false },
      ]},
      // Agua: Tipo
      { itemIndex: 7, name: 'Tipo', name_en: 'Type', min: 1, max: 1, sort_order: 2, options: [
        { name: 'Sin gas', name_en: 'Still', price: 0, is_default: true },
        { name: 'Con gas', name_en: 'Sparkling', price: 0, is_default: false },
      ]},
      // Vino: Color
      { itemIndex: 8, name: 'Color', name_en: 'Color', min: 1, max: 1, sort_order: 1, options: [
        { name: 'Tinto', name_en: 'Red', price: 0, is_default: true },
        { name: 'Blanco', name_en: 'White', price: 0, is_default: false },
        { name: 'Rosado', name_en: 'Rosé', price: 0.50, is_default: false },
      ]},
      // Cerveza: Tamaño
      { itemIndex: 9, name: 'Tamaño', name_en: 'Size', min: 1, max: 1, sort_order: 1, options: [
        { name: 'Caña', name_en: 'Small', price: 0, is_default: true },
        { name: 'Doble', name_en: 'Large', price: 1.50, is_default: false },
        { name: 'Jarra', name_en: 'Pitcher', price: 4.00, is_default: false },
      ]},
      // Paella: Extras
      { itemIndex: 2, name: 'Extras', name_en: 'Extras', min: 0, max: 3, sort_order: 1, options: [
        { name: 'Extra de pollo', name_en: 'Extra chicken', price: 2.50, is_default: false },
        { name: 'Extra de verduras', name_en: 'Extra vegetables', price: 1.50, is_default: false },
      ]},
      // Ensalada: Extras
      { itemIndex: 1, name: 'Extras', name_en: 'Extras', min: 0, max: 3, sort_order: 1, options: [
        { name: 'Atún', name_en: 'Tuna', price: 2.00, is_default: false },
        { name: 'Queso de cabra', name_en: 'Goat cheese', price: 1.50, is_default: false },
        { name: 'Aguacate', name_en: 'Avocado', price: 2.00, is_default: false },
      ]},
      // Bravas: Salsa
      { itemIndex: 12, name: 'Salsa', name_en: 'Sauce', min: 1, max: 2, sort_order: 1, options: [
        { name: 'Brava', name_en: 'Spicy', price: 0, is_default: true },
        { name: 'Alioli', name_en: 'Aioli', price: 0, is_default: false },
        { name: 'Mixta', name_en: 'Mixed', price: 0, is_default: false },
      ]},
    ];

    const allOptionIds: string[] = [];

    for (const ogDef of optionGroupDefs) {
      const itemId = args.itemIds[ogDef.itemIndex];
      if (!itemId) continue;

      // Check if group already exists
      const existingGroups = await ctx.db.query('item_option_groups').withIndex('by_item_id', (q) => q.eq('item_id', itemId)).collect();
      const existingGroup = existingGroups.find((g) => g.name === ogDef.name);
      if (existingGroup) {
        const existingOptions = await ctx.db.query('item_options').withIndex('by_option_group_id', (q) => q.eq('option_group_id', existingGroup._id)).collect();
        for (const o of existingOptions) allOptionIds.push(o._id);
        count++;
        continue;
      }

      const groupId = await ctx.db.insert('item_option_groups', {
        item_id: itemId, name: ogDef.name, min_selections: ogDef.min, max_selections: ogDef.max, sort_order: ogDef.sort_order, is_active: true, created_at: now, updated_at: now,
      });
      await ctx.db.insert('item_option_groups_translations', { option_group_id: groupId, language_code: 'en', name: ogDef.name_en, created_at: now, updated_at: now });

      for (let oi = 0; oi < ogDef.options.length; oi++) {
        const opt = ogDef.options[oi];
        const optionId = await ctx.db.insert('item_options', {
          option_group_id: groupId, name: opt.name, price_adjustment: eurosToCents(opt.price), is_default: opt.is_default, is_available: true, max_quantity: 1, sort_order: oi + 1, created_at: now, updated_at: now,
        });
        allOptionIds.push(optionId);
        await ctx.db.insert('item_options_translations', { option_id: optionId, language_code: 'en', name: opt.name_en, created_at: now, updated_at: now });
      }
      count++;
    }
    return { ids: allOptionIds, count };
  },
});

export const seedStructuredMenus = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), itemIds: v.array(v.id('items')) },
  handler: async (ctx, args) => {
    const now = Date.now();
    let count = 0;
    const r1 = args.restaurantIds[0];
    if (!r1) return { count: 0 };

    // Check if already exists
    const existing = await ctx.db.query('structured_menus').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', r1)).collect();
    if (existing.length > 0) return { count: existing.length };

    // Menú del Día - Selection type
    const menuId = await ctx.db.insert('structured_menus', {
      restaurant_id: r1, name: 'Menú del Día', description: 'Primer plato, segundo plato, postre y bebida', price: eurosToCents(14.50), kind: 'selection', sort_order: 1, is_active: true, created_at: now, updated_at: now,
    });
    await ctx.db.insert('structured_menus_translations', { structured_menu_id: menuId, language_code: 'en', name: 'Daily Menu', description: 'First course, second course, dessert and drink', created_at: now, updated_at: now });

    // Course 1: Primer Plato (choose from entrantes)
    const course1 = await ctx.db.insert('menu_courses', { structured_menu_id: menuId, name: 'Primer Plato', course_type: 'appetizer', course_order: 1, is_required: true, min_selections: 1, max_selections: 1, created_at: now, updated_at: now });
    await ctx.db.insert('menu_courses_translations', { menu_course_id: course1, language_code: 'en', name: 'First Course', created_at: now, updated_at: now });
    // Ensalada Valenciana (index 1)
    if (args.itemIds[1]) await ctx.db.insert('menu_course_items', { course_id: course1, item_id: args.itemIds[1], sort_order: 1, created_at: now, updated_at: now });
    // Gazpacho-like option: reuse Flan index placeholder — actually use available R1 items
    // Let's use Ensalada (1) and Jamón (0) for first course
    if (args.itemIds[0]) await ctx.db.insert('menu_course_items', { course_id: course1, item_id: args.itemIds[0], sort_order: 2, created_at: now, updated_at: now });

    // Course 2: Segundo Plato (choose from arroces)
    const course2 = await ctx.db.insert('menu_courses', { structured_menu_id: menuId, name: 'Segundo Plato', course_type: 'main', course_order: 2, is_required: true, min_selections: 1, max_selections: 1, created_at: now, updated_at: now });
    await ctx.db.insert('menu_courses_translations', { menu_course_id: course2, language_code: 'en', name: 'Second Course', created_at: now, updated_at: now });
    // Paella (2), Arroz Negro (3), Arroz a Banda (4)
    for (const idx of [2, 3, 4]) {
      if (args.itemIds[idx]) await ctx.db.insert('menu_course_items', { course_id: course2, item_id: args.itemIds[idx], sort_order: idx - 1, created_at: now, updated_at: now });
    }

    // Course 3: Postre
    const course3 = await ctx.db.insert('menu_courses', { structured_menu_id: menuId, name: 'Postre', course_type: 'dessert', course_order: 3, is_required: true, min_selections: 1, max_selections: 1, created_at: now, updated_at: now });
    await ctx.db.insert('menu_courses_translations', { menu_course_id: course3, language_code: 'en', name: 'Dessert', created_at: now, updated_at: now });
    // Flan (5), Tarta (6)
    for (const idx of [5, 6]) {
      if (args.itemIds[idx]) await ctx.db.insert('menu_course_items', { course_id: course3, item_id: args.itemIds[idx], sort_order: idx - 4, created_at: now, updated_at: now });
    }

    // Course 4: Bebida
    const course4 = await ctx.db.insert('menu_courses', { structured_menu_id: menuId, name: 'Bebida', course_type: 'beverage', course_order: 4, is_required: true, min_selections: 1, max_selections: 1, created_at: now, updated_at: now });
    await ctx.db.insert('menu_courses_translations', { menu_course_id: course4, language_code: 'en', name: 'Beverage', created_at: now, updated_at: now });
    // Agua (7), Vino (8), Cerveza (9)
    for (const idx of [7, 8, 9]) {
      if (args.itemIds[idx]) await ctx.db.insert('menu_course_items', { course_id: course4, item_id: args.itemIds[idx], sort_order: idx - 6, created_at: now, updated_at: now });
    }

    count = 1;
    return { count };
  },
});

// =============================================================================
// RESTAURANT SUBSCRIPTIONS (required for app access)
// =============================================================================

export const seedSubscriptions = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), planIds: v.array(v.id('subscription_plans')) },
  handler: async (ctx, args) => {
    const now = Date.now();
    let count = 0;
    // Use Pro Monthly plan (index 2) for both restaurants
    const proMonthlyPlanId = args.planIds[2];
    if (!proMonthlyPlanId) return { count: 0 };

    for (let i = 0; i < args.restaurantIds.length; i++) {
      const restaurantId = args.restaurantIds[i];
      if (!restaurantId) continue;

      // Check if subscription already exists
      const existing = await ctx.db.query('restaurant_subscriptions').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();
      if (existing.length > 0) continue;

      // Get restaurant to find stripe_customer_id
      const restaurant = await ctx.db.get(restaurantId);
      if (!restaurant) continue;

      const stripeSubId = `sub_demo_${i + 1}_${Date.now()}`;
      const stripeCustomerId = restaurant.stripe_customer_id || `cus_demo_${i + 1}`;

      // Set stripe_customer_id on restaurant if not set
      if (!restaurant.stripe_customer_id) {
        await ctx.db.patch(restaurantId, { stripe_customer_id: stripeCustomerId, updated_at: now });
      }

      // Create active subscription (Pro Monthly)
      const periodStart = new Date(now);
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      await ctx.db.insert('restaurant_subscriptions', {
        restaurant_id: restaurantId,
        subscription_plan_id: proMonthlyPlanId,
        stripe_subscription_id: stripeSubId,
        stripe_customer_id: stripeCustomerId,
        status: 'active',
        current_period_start: periodStart.toISOString(),
        current_period_end: periodEnd.toISOString(),
        created_at: now,
        updated_at: now,
      });
      count++;
    }
    return { count };
  },
});

// =============================================================================
// PHASE 3: ORDERS & SESSIONS (1 week of data)
// =============================================================================

export const seedOrdersWeek = internalMutation({
  args: {
    restaurantIds: v.array(v.id('restaurants')),
    tableIds: v.array(v.id('restaurant_tables')),
    itemIds: v.array(v.id('items')),
    ownerId: v.id('users'),
    prepZoneIds: v.array(v.id('preparation_zones')),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const r1 = args.restaurantIds[0];
    const r2 = args.restaurantIds[1];
    if (!r1) return { orderCount: 0, sessionCount: 0 };

    const owner = args.ownerId;

    // R1 items: 0=Jamón(1850), 1=Ensalada(800), 2=Paella(1600), 3=ArrozNegro(1750),
    // 4=ArrozABanda(1500), 5=Flan(550), 6=Tarta(600), 7=Agua(250), 8=Vino(350), 9=Cerveza(280)
    // R2 items: 10=Gazpacho(500), 11=Boquerones(700), 12=Bravas(550), 13=Gambas(1200),
    // 14=Croquetas(800), 15=Pulpo(1800), 16=Tortilla(1000)

    // R1 prep zones: 0=Bar, 1=Cocina; R2 prep zones: 2=Bar, 3=Cocina
    const r1Bar = args.prepZoneIds[0];
    const r1Cocina = args.prepZoneIds[1];
    const r2Cocina = args.prepZoneIds[3];

    // R1 tables: 0=T1, 1=T2, 2=T3(occupied), 3=T4, 4=T5(reserved), 5=T6
    // R2 tables: 6=B1, 7=B2(occupied), 8=B3, 9=M1, 10=M2

    let orderCount = 0;
    let sessionCount = 0;
    const taxRate = 10; // 10%

    // Check if orders already exist for R1
    const existingOrders = await ctx.db.query('orders').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', r1)).collect();
    if (existingOrders.length > 0) return { orderCount: existingOrders.length, sessionCount: 0 };

    // Helper to create an order with items
    async function createOrder(config: {
      restaurantId: Id<'restaurants'>;
      tableId?: Id<'restaurant_tables'>;
      sessionId?: Id<'table_sessions'>;
      orderType: 'dine_in' | 'takeaway';
      status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'completed' | 'cancelled';
      paymentStatus: 'pending' | 'paid' | 'cancelled';
      paymentMethod?: 'cash' | 'card';
      items: { itemIndex: number; qty: number; prepZone?: Id<'preparation_zones'> }[];
      createdAt: number;
      code: string;
      zoneStatuses?: { zone_id: Id<'preparation_zones'>; preparing: boolean; ready: boolean }[];
    }) {
      let subtotal = 0;
      const orderItemData: { itemId: Id<'items'>; qty: number; unitPrice: number; prepZone?: Id<'preparation_zones'> }[] = [];

      for (const oi of config.items) {
        const itemId = args.itemIds[oi.itemIndex] as Id<'items'>;
        if (!itemId) continue;
        const item = await ctx.db.get(itemId);
        if (!item) continue;
        const unitPrice = item.price; // already in cents
        orderItemData.push({ itemId, qty: oi.qty, unitPrice, prepZone: oi.prepZone });
        subtotal += unitPrice * oi.qty;
      }

      const taxAmount = Math.round(subtotal * taxRate / (100 + taxRate)); // tax included
      const totalAmount = subtotal;

      const orderId = await ctx.db.insert('orders', {
        restaurant_id: config.restaurantId,
        table_id: config.tableId,
        table_session_id: config.sessionId,
        order_type: config.orderType,
        status: config.status,
        payment_status: config.paymentStatus,
        payment_method: config.paymentMethod,
        subtotal: subtotal - taxAmount,
        tax_amount: taxAmount,
        service_fee: 0,
        discount_amount: 0,
        total_amount: totalAmount,
        code: config.code,
        created_by: owner,
        zone_statuses: config.zoneStatuses,
        created_at: config.createdAt,
        updated_at: config.createdAt,
        ...(config.paymentStatus === 'paid' ? { paid_at: config.createdAt + 3600000 } : {}),
      });

      for (const oid of orderItemData) {
        const totalPrice = oid.unitPrice * oid.qty;
        await ctx.db.insert('order_items', {
          order_id: orderId,
          menu_item_id: oid.itemId,
          quantity: oid.qty,
          unit_price: oid.unitPrice,
          total_price: totalPrice,
          ...(oid.prepZone ? { preparation_zone_id: oid.prepZone } : {}),
          ...(config.paymentStatus === 'paid' ? { payment_status: 'paid' as const, paid_quantity: oid.qty, paid_at: config.createdAt + 3600000, payment_method: config.paymentMethod } : { payment_status: 'pending' as const }),
          created_at: config.createdAt,
          updated_at: config.createdAt,
        });
      }

      // Order history
      await ctx.db.insert('order_history', {
        order_id: orderId,
        changed_by: owner,
        status: config.status,
        previous_status: 'pending',
        payment_status: config.paymentStatus,
        previous_payment_status: 'pending',
        notes: 'Pedido creado',
        changed_at: config.createdAt,
      });

      orderCount++;
      return { orderId, totalAmount, subtotal: subtotal - taxAmount, taxAmount };
    }

    // --- Create table sessions for occupied tables ---
    // R1 Table 3 (index 2) - occupied
    const r1Table3 = args.tableIds[2];
    let session1Id: Id<'table_sessions'> | undefined;
    if (r1Table3) {
      session1Id = await ctx.db.insert('table_sessions', {
        table_id: r1Table3, restaurant_id: r1, session_code: '1234', status: 'active',
        started_at: now - 3600000, last_activity_at: now - 600000, created_at: now - 3600000, updated_at: now - 600000,
      });
      sessionCount++;
    }

    // R2 Table B2 (index 7) - occupied
    const r2TableB2 = args.tableIds[7];
    let session2Id: Id<'table_sessions'> | undefined;
    if (r2TableB2 && r2) {
      session2Id = await ctx.db.insert('table_sessions', {
        table_id: r2TableB2, restaurant_id: r2, session_code: '5678', status: 'active',
        started_at: now - 2400000, last_activity_at: now - 300000, created_at: now - 2400000, updated_at: now - 300000,
      });
      sessionCount++;
    }

    // ============================================================
    // WEEK OF ORDERS - Day 7 (oldest) to Day 0 (today)
    // ============================================================

    // --- Day 7 (7 days ago) - 3 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[0], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 9, qty: 2, prepZone: r1Bar }, { itemIndex: 5, qty: 2, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 7, 13), code: '0001',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[3], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 0, qty: 1, prepZone: r1Cocina }, { itemIndex: 3, qty: 2, prepZone: r1Cocina }, { itemIndex: 8, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 7, 14), code: '0002',
    });
    await createOrder({
      restaurantId: r1, orderType: 'takeaway',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 4, qty: 1, prepZone: r1Cocina }, { itemIndex: 1, qty: 1, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 7, 20), code: '0003',
    });

    // --- Day 6 - 4 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[1], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 1, qty: 2, prepZone: r1Cocina }, { itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 7, qty: 2, prepZone: r1Bar }, { itemIndex: 6, qty: 2, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 6, 13), code: '0004',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[5], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 0, qty: 2, prepZone: r1Cocina }, { itemIndex: 4, qty: 3, prepZone: r1Cocina }, { itemIndex: 9, qty: 4, prepZone: r1Bar }],
      createdAt: daysAgo(now, 6, 14), code: '0005',
    });
    if (r2) {
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[9], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ itemIndex: 12, qty: 2, prepZone: r2Cocina }, { itemIndex: 13, qty: 1, prepZone: r2Cocina }, { itemIndex: 15, qty: 1, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 6, 21), code: '0006',
      });
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[10], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ itemIndex: 11, qty: 2, prepZone: r2Cocina }, { itemIndex: 14, qty: 2, prepZone: r2Cocina }, { itemIndex: 16, qty: 1, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 6, 22), code: '0007',
      });
    }

    // --- Day 5 - 3 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[0], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 3, qty: 2, prepZone: r1Cocina }, { itemIndex: 8, qty: 2, prepZone: r1Bar }, { itemIndex: 5, qty: 1, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 5, 13), code: '0008',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[3], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 2, qty: 3, prepZone: r1Cocina }, { itemIndex: 9, qty: 3, prepZone: r1Bar }],
      createdAt: daysAgo(now, 5, 14), code: '0009',
    });
    await createOrder({
      restaurantId: r1, orderType: 'takeaway',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 0, qty: 1, prepZone: r1Cocina }, { itemIndex: 6, qty: 1, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 5, 19), code: '0010',
    });

    // --- Day 4 - 4 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[1], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 1, qty: 1, prepZone: r1Cocina }, { itemIndex: 4, qty: 2, prepZone: r1Cocina }, { itemIndex: 7, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 4, 13), code: '0011',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[5], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 3, qty: 2, prepZone: r1Cocina }, { itemIndex: 0, qty: 1, prepZone: r1Cocina }, { itemIndex: 8, qty: 3, prepZone: r1Bar }],
      createdAt: daysAgo(now, 4, 14), code: '0012',
    });
    if (r2) {
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[6], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ itemIndex: 10, qty: 2, prepZone: r2Cocina }, { itemIndex: 14, qty: 3, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 4, 20), code: '0013',
      });
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[9], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ itemIndex: 13, qty: 2, prepZone: r2Cocina }, { itemIndex: 16, qty: 1, prepZone: r2Cocina }, { itemIndex: 12, qty: 1, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 4, 21), code: '0014',
      });
    }

    // --- Day 3 - 3 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[0], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 1, qty: 1, prepZone: r1Cocina }, { itemIndex: 9, qty: 3, prepZone: r1Bar }],
      createdAt: daysAgo(now, 3, 13), code: '0015',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[3], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 4, qty: 2, prepZone: r1Cocina }, { itemIndex: 5, qty: 2, prepZone: r1Cocina }, { itemIndex: 8, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 3, 15), code: '0016',
    });
    await createOrder({
      restaurantId: r1, orderType: 'takeaway',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 3, qty: 1, prepZone: r1Cocina }, { itemIndex: 7, qty: 1, prepZone: r1Bar }],
      createdAt: daysAgo(now, 3, 20), code: '0017',
    });

    // --- Day 2 - 4 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[1], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 0, qty: 1, prepZone: r1Cocina }, { itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 6, qty: 2, prepZone: r1Cocina }, { itemIndex: 9, qty: 4, prepZone: r1Bar }],
      createdAt: daysAgo(now, 2, 13), code: '0018',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[5], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 1, qty: 2, prepZone: r1Cocina }, { itemIndex: 3, qty: 2, prepZone: r1Cocina }, { itemIndex: 7, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 2, 14), code: '0019',
    });
    if (r2) {
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[10], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ itemIndex: 15, qty: 1, prepZone: r2Cocina }, { itemIndex: 12, qty: 2, prepZone: r2Cocina }, { itemIndex: 11, qty: 1, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 2, 21), code: '0020',
      });
      await createOrder({
        restaurantId: r2, tableId: args.tableIds[6], orderType: 'dine_in',
        status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ itemIndex: 14, qty: 2, prepZone: r2Cocina }, { itemIndex: 10, qty: 1, prepZone: r2Cocina }, { itemIndex: 16, qty: 1, prepZone: r2Cocina }],
        createdAt: daysAgo(now, 2, 22), code: '0021',
      });
    }

    // --- Day 1 (yesterday) - 3 completed orders ---
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[0], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 8, qty: 2, prepZone: r1Bar }, { itemIndex: 6, qty: 1, prepZone: r1Cocina }],
      createdAt: daysAgo(now, 1, 13), code: '0022',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[3], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
      items: [{ itemIndex: 0, qty: 2, prepZone: r1Cocina }, { itemIndex: 4, qty: 2, prepZone: r1Cocina }, { itemIndex: 9, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 1, 14), code: '0023',
    });
    await createOrder({
      restaurantId: r1, tableId: args.tableIds[1], orderType: 'dine_in',
      status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
      items: [{ itemIndex: 3, qty: 1, prepZone: r1Cocina }, { itemIndex: 1, qty: 1, prepZone: r1Cocina }, { itemIndex: 5, qty: 1, prepZone: r1Cocina }, { itemIndex: 7, qty: 2, prepZone: r1Bar }],
      createdAt: daysAgo(now, 1, 20), code: '0024',
    });

    // --- Day 0 (today) - active orders ---
    // Order currently preparing on Table 3
    if (r1Table3 && session1Id) {
      await createOrder({
        restaurantId: r1, tableId: r1Table3, sessionId: session1Id, orderType: 'dine_in',
        status: 'preparing', paymentStatus: 'pending',
        items: [{ itemIndex: 2, qty: 2, prepZone: r1Cocina }, { itemIndex: 9, qty: 3, prepZone: r1Bar }, { itemIndex: 0, qty: 1, prepZone: r1Cocina }],
        createdAt: now - 1800000, code: '0025',
        zoneStatuses: r1Bar && r1Cocina ? [{ zone_id: r1Bar, preparing: true, ready: false }, { zone_id: r1Cocina, preparing: true, ready: false }] : undefined,
      });
    }

    // Order ready on R2 Table B2
    if (r2 && r2TableB2 && session2Id) {
      await createOrder({
        restaurantId: r2, tableId: r2TableB2, sessionId: session2Id, orderType: 'dine_in',
        status: 'ready', paymentStatus: 'pending',
        items: [{ itemIndex: 12, qty: 1, prepZone: r2Cocina }, { itemIndex: 13, qty: 1, prepZone: r2Cocina }, { itemIndex: 14, qty: 1, prepZone: r2Cocina }],
        createdAt: now - 2400000, code: '0026',
        zoneStatuses: r2Cocina ? [{ zone_id: r2Cocina, preparing: false, ready: true }] : undefined,
      });
    }

    // Pending takeaway order
    await createOrder({
      restaurantId: r1, orderType: 'takeaway',
      status: 'pending', paymentStatus: 'pending',
      items: [{ itemIndex: 4, qty: 2, prepZone: r1Cocina }, { itemIndex: 7, qty: 2, prepZone: r1Bar }],
      createdAt: now - 300000, code: '0027',
    });

    return { orderCount, sessionCount };
  },
});

// =============================================================================
// PHASE 4: INVOICING
// =============================================================================

export const seedInvoicing = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), ownerId: v.id('users') },
  handler: async (ctx, args) => {
    const now = Date.now();
    const r1 = args.restaurantIds[0];
    if (!r1) return { seriesCount: 0, invoiceCount: 0 };

    // Check if series already exist
    const existingSeries = await ctx.db.query('invoice_series').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', r1)).collect();
    if (existingSeries.length > 0) return { seriesCount: existingSeries.length, invoiceCount: 0 };

    // Create invoice series
    const fsSeriesId = await ctx.db.insert('invoice_series', {
      restaurant_id: r1, series_code: 'FS', series_name: 'Factura Simplificada', series_type: 'simplified',
      last_number: 0, number_padding: 6, is_active: true, created_at: now, updated_at: now,
    });
    await ctx.db.insert('invoice_series', {
      restaurant_id: r1, series_code: 'FR', series_name: 'Factura Rectificativa', series_type: 'rectificative',
      last_number: 0, number_padding: 6, is_active: true, created_at: now, updated_at: now,
    });

    // Get completed+paid orders for R1 to create invoices
    const paidOrders = await ctx.db.query('orders').withIndex('by_restaurant_and_status', (q) => q.eq('restaurant_id', r1).eq('status', 'completed')).collect();
    const paidOrdersSorted = paidOrders.filter((o) => o.payment_status === 'paid').sort((a, b) => a.created_at - b.created_at);

    let invoiceCount = 0;
    let lastHash = GENESIS_HASH;
    const restaurant = await ctx.db.get(r1);
    if (!restaurant || !restaurant.nif || !restaurant.legal_name) return { seriesCount: 2, invoiceCount: 0 };

    for (const order of paidOrdersSorted) {
      invoiceCount++;
      const seqNum = invoiceCount;
      const invoiceNumber = `FS2026-${String(seqNum).padStart(6, '0')}`;
      const issueDate = new Date(order.created_at);
      const issueDateStr = issueDate.toISOString().split('T')[0];
      const issueTimeStr = issueDate.toTimeString().split(' ')[0];

      // We can't use async calculateInvoiceHash in mutation, so use a deterministic placeholder
      // The hash is: invoice_number|date|time|nif|total|previous_hash  -> sha256
      // For seed, we'll use a simple deterministic hash
      const hashInput = `${invoiceNumber}|${issueDateStr}|${issueTimeStr}|${restaurant.nif}|${order.total_amount}|${lastHash}`;
      // Simple hash simulation for seed (not crypto, just deterministic)
      let simHash = '';
      for (let i = 0; i < 64; i++) {
        simHash += ((hashInput.charCodeAt(i % hashInput.length) * (i + 1)) % 16).toString(16);
      }
      lastHash = simHash;

      const invoiceId = await ctx.db.insert('invoices', {
        restaurant_id: r1, series_id: fsSeriesId, order_id: order._id,
        invoice_number: invoiceNumber, series_code: 'FS', sequence_number: seqNum, fiscal_year: 2026,
        document_type: 'simplified',
        issue_date: order.created_at, issue_date_string: issueDateStr, issue_time_string: issueTimeStr,
        issuer_nif: restaurant.nif!, issuer_name: restaurant.legal_name!, issuer_address: restaurant.fiscal_address || restaurant.address || '',
        issuer_city: restaurant.fiscal_city || restaurant.city || '', issuer_postal_code: restaurant.fiscal_postal_code || restaurant.postal_code || '',
        issuer_province: restaurant.fiscal_province || restaurant.province || '',
        subtotal: order.subtotal, tax_rate: 10, tax_amount: order.tax_amount, total_amount: order.total_amount,
        payment_method: order.payment_method,
        previous_invoice_hash: invoiceCount === 1 ? GENESIS_HASH : lastHash, invoice_hash: simHash, hash_algorithm: 'SHA-256',
        created_by: args.ownerId, created_at: order.created_at,
      });

      // Get order items for invoice items
      const orderItems = await ctx.db.query('order_items').withIndex('by_order_id', (q) => q.eq('order_id', order._id)).collect();
      for (let ii = 0; ii < orderItems.length; ii++) {
        const oi = orderItems[ii];
        const menuItem = await ctx.db.get(oi.menu_item_id);
        const itemTax = Math.round(oi.total_price * 10 / 110);
        await ctx.db.insert('invoice_items', {
          invoice_id: invoiceId, order_item_id: oi._id,
          description: menuItem?.name || 'Artículo', quantity: oi.quantity, unit: 'ud',
          unit_price: oi.unit_price, subtotal: oi.total_price - itemTax, tax_rate: 10, tax_amount: itemTax, total: oi.total_price,
          sort_order: ii + 1, created_at: order.created_at,
        });
      }

      // Audit log
      await ctx.db.insert('invoice_audit_log', {
        restaurant_id: r1, invoice_id: invoiceId, user_id: args.ownerId,
        event_type: 'invoice_created', description: `Factura ${invoiceNumber} creada`, created_at: order.created_at,
      });
    }

    // Update series last_number
    await ctx.db.patch(fsSeriesId, { last_number: invoiceCount, last_invoice_hash: lastHash, updated_at: now });

    return { seriesCount: 2, invoiceCount };
  },
});

// =============================================================================
// PHASE 5: INVENTORY
// =============================================================================

export const seedInventory = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), itemIds: v.array(v.id('items')), ownerId: v.id('users') },
  handler: async (ctx, args) => {
    const now = Date.now();
    const r1 = args.restaurantIds[0];
    if (!r1) return { ingredients: 0, suppliers: 0, recipes: 0 };

    // Check if ingredients already exist
    const existingIngredients = await ctx.db.query('ingredients').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', r1)).collect();
    if (existingIngredients.length > 0) return { ingredients: existingIngredients.length, suppliers: 0, recipes: 0 };

    const ingredientDefs = [
      { name: 'Arroz bomba', category: 'dry_goods', base_unit: 'kg' as const, cost: 3.50, stock: 25, min: 5, shrinkage: 0.02 },
      { name: 'Pollo', category: 'meat', base_unit: 'kg' as const, cost: 6.00, stock: 10, min: 3, shrinkage: 0.05 },
      { name: 'Aceite de oliva', category: 'sauces', base_unit: 'l' as const, cost: 8.00, stock: 15, min: 5, shrinkage: 0.01 },
      { name: 'Tomates', category: 'produce', base_unit: 'kg' as const, cost: 2.50, stock: 8, min: 3, shrinkage: 0.10 },
      { name: 'Lechuga', category: 'produce', base_unit: 'unit' as const, cost: 1.20, stock: 12, min: 4, shrinkage: 0.15 },
      { name: 'Cebolla', category: 'produce', base_unit: 'kg' as const, cost: 1.50, stock: 6, min: 2, shrinkage: 0.08 },
      { name: 'Huevos', category: 'dairy', base_unit: 'unit' as const, cost: 0.25, stock: 60, min: 24, shrinkage: 0.03 },
      { name: 'Leche', category: 'dairy', base_unit: 'l' as const, cost: 1.10, stock: 10, min: 4, shrinkage: 0.05 },
      { name: 'Azúcar', category: 'dry_goods', base_unit: 'kg' as const, cost: 1.00, stock: 5, min: 2, shrinkage: 0.01 },
      { name: 'Almendras', category: 'dry_goods', base_unit: 'kg' as const, cost: 12.00, stock: 3, min: 1, shrinkage: 0.02 },
      { name: 'Sepia', category: 'seafood', base_unit: 'kg' as const, cost: 14.00, stock: 4, min: 2, shrinkage: 0.08 },
      { name: 'Tinta de calamar', category: 'seafood', base_unit: 'ml' as const, cost: 0.15, stock: 500, min: 100, shrinkage: 0.02 },
    ];

    const ingredientIds: Id<'ingredients'>[] = [];
    for (const ing of ingredientDefs) {
      const id = await ctx.db.insert('ingredients', {
        restaurant_id: r1, name: ing.name, category: ing.category, base_unit: ing.base_unit,
        current_cost_per_unit: eurosToCents(ing.cost), current_stock_quantity: ing.stock,
        minimum_stock_quantity: ing.min, default_shrinkage_rate: ing.shrinkage, is_active: true,
        created_at: now, updated_at: now,
      });
      ingredientIds.push(id);

      // Cost history - initial creation
      await ctx.db.insert('ingredient_cost_history', {
        restaurant_id: r1, ingredient_id: id,
        old_cost_per_unit: 0, new_cost_per_unit: eurosToCents(ing.cost), cost_change_percent: 100,
        change_reason: 'initial_creation', changed_by: args.ownerId, effective_date: now, created_at: now,
      });
    }

    // Suppliers
    const supplier1 = await ctx.db.insert('suppliers', {
      restaurant_id: r1, name: 'Distribuciones García', contact_name: 'Pedro García',
      email: 'pedidos@example.com', phone: '+34 600 000 004', is_active: true, is_preferred: true,
      notes: 'Proveedor principal de productos frescos', created_at: now, updated_at: now,
    });
    const supplier2 = await ctx.db.insert('suppliers', {
      restaurant_id: r1, name: 'Mariscos del Mediterráneo', contact_name: 'Luis Martínez',
      email: 'info@example.com', phone: '+34 600 000 005', is_active: true, is_preferred: false,
      notes: 'Especialistas en pescado y marisco fresco', created_at: now, updated_at: now,
    });

    // Ingredient-supplier links (first 8 from supplier1, seafood from supplier2)
    for (let i = 0; i < ingredientIds.length; i++) {
      const supplierId = i >= 10 ? supplier2 : supplier1; // seafood from supplier2
      await ctx.db.insert('ingredient_suppliers', {
        ingredient_id: ingredientIds[i], supplier_id: supplierId,
        cost_per_unit: eurosToCents(ingredientDefs[i].cost), is_preferred: true, is_available: true,
        created_at: now, updated_at: now,
      });
    }

    // Recipe for Paella Valenciana (item index 2)
    const paellaId = args.itemIds[2];
    if (paellaId) {
      const recipeId = await ctx.db.insert('item_recipes', {
        restaurant_id: r1, item_id: paellaId, name: 'Paella Valenciana', yield_quantity: 1, yield_unit: 'portion',
        base_cost: eurosToCents(4.80), shrinkage_cost: eurosToCents(0.30), total_cost: eurosToCents(5.10),
        version: 1, is_active: true, created_at: now, updated_at: now,
      });

      // Recipe items: arroz(0), pollo(1), aceite(2), tomates(3)
      const recipeIngredients = [
        { ingredientIdx: 0, qty: 0.1, cost: 3.50, shrinkageRate: 0.02 },   // 100g arroz
        { ingredientIdx: 1, qty: 0.15, cost: 6.00, shrinkageRate: 0.05 },  // 150g pollo
        { ingredientIdx: 2, qty: 0.03, cost: 8.00, shrinkageRate: 0.01 },  // 30ml aceite
        { ingredientIdx: 3, qty: 0.05, cost: 2.50, shrinkageRate: 0.10 },  // 50g tomate
      ];

      for (let ri = 0; ri < recipeIngredients.length; ri++) {
        const r = recipeIngredients[ri];
        const costPerUnit = eurosToCents(r.cost);
        const ingredientCost = Math.round(costPerUnit * r.qty);
        const shrinkageCost = Math.round(ingredientCost * r.shrinkageRate);
        await ctx.db.insert('item_recipe_items', {
          recipe_id: recipeId, ingredient_id: ingredientIds[r.ingredientIdx],
          quantity: r.qty, cost_at_time: costPerUnit,
          ingredient_cost: ingredientCost, shrinkage_cost: shrinkageCost, total_cost: ingredientCost + shrinkageCost,
          sort_order: ri + 1, created_at: now, updated_at: now,
        });
      }

      // Totals, item cost and margin from the recipe lines, as the app computes them.
      await ctx.db.patch(paellaId, { has_recipe: true });
      await updateRecipeAndItemCosts(ctx, recipeId);
    }

    // Recipe for Arroz Negro (item index 3)
    const arrozNegroId = args.itemIds[3];
    if (arrozNegroId) {
      const recipeId = await ctx.db.insert('item_recipes', {
        restaurant_id: r1, item_id: arrozNegroId, name: 'Arroz Negro', yield_quantity: 1, yield_unit: 'portion',
        base_cost: eurosToCents(5.50), shrinkage_cost: eurosToCents(0.40), total_cost: eurosToCents(5.90),
        version: 1, is_active: true, created_at: now, updated_at: now,
      });

      const recipeIngredients = [
        { ingredientIdx: 0, qty: 0.1, cost: 3.50, shrinkageRate: 0.02 },   // arroz
        { ingredientIdx: 10, qty: 0.12, cost: 14.00, shrinkageRate: 0.08 }, // sepia
        { ingredientIdx: 11, qty: 5, cost: 0.15, shrinkageRate: 0.02 },     // tinta
        { ingredientIdx: 2, qty: 0.03, cost: 8.00, shrinkageRate: 0.01 },  // aceite
      ];

      for (let ri = 0; ri < recipeIngredients.length; ri++) {
        const r = recipeIngredients[ri];
        const costPerUnit = eurosToCents(r.cost);
        const ingredientCost = Math.round(costPerUnit * r.qty);
        const shrinkageCost = Math.round(ingredientCost * r.shrinkageRate);
        await ctx.db.insert('item_recipe_items', {
          recipe_id: recipeId, ingredient_id: ingredientIds[r.ingredientIdx],
          quantity: r.qty, cost_at_time: costPerUnit,
          ingredient_cost: ingredientCost, shrinkage_cost: shrinkageCost, total_cost: ingredientCost + shrinkageCost,
          sort_order: ri + 1, created_at: now, updated_at: now,
        });
      }

      await ctx.db.patch(arrozNegroId, { has_recipe: true });
      await updateRecipeAndItemCosts(ctx, recipeId);
    }

    return { ingredients: ingredientIds.length, suppliers: 2, recipes: 2 };
  },
});

// =============================================================================
// PHASE 6: REGISTER SHIFTS & REPORTS
// =============================================================================

export const seedRegister = internalMutation({
  args: { restaurantIds: v.array(v.id('restaurants')), ownerId: v.id('users') },
  handler: async (ctx, args) => {
    const now = Date.now();
    const r1 = args.restaurantIds[0];
    const owner = args.ownerId;
    if (!r1 || !owner) return { shifts: 0, reports: 0 };

    const existing = await ctx.db.query('register_shifts').withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', r1)).collect();
    if (existing.length > 0) return { shifts: existing.length, reports: 0 };

    // Closed shift from yesterday
    const yesterdayOpen = daysAgo(now, 1, 11);
    const yesterdayClose = daysAgo(now, 1, 23);

    const closedShift = await ctx.db.insert('register_shifts', {
      restaurant_id: r1, shift_number: 1, status: 'closed',
      opening_cash: eurosToCents(200), opened_by: owner, opened_at: yesterdayOpen,
      closing_cash_counted: eurosToCents(487.50), closing_cash_expected: eurosToCents(492.30),
      closing_difference: eurosToCents(-4.80), closed_by: owner, closed_at: yesterdayClose,
      subtotal: eurosToCents(850.00),
      total_sales: eurosToCents(850.00), total_orders: 3,
      sales_cash: eurosToCents(292.30), sales_card: eurosToCents(557.70), sales_digital: 0,
      refunds_total: 0, refunds_cash: 0, discount_total: 0, discount_cash: 0, discount_card: 0,
      total_tax: eurosToCents(77.27),
      notes: 'Turno normal',
    });

    // Z report for closed shift
    await ctx.db.insert('register_reports', {
      restaurant_id: r1, shift_id: closedShift, report_type: 'z',
      generated_by: owner, generated_at: yesterdayClose,
      subtotal: eurosToCents(850.00),
      total_sales: eurosToCents(850.00), total_orders: 3,
      sales_cash: eurosToCents(292.30), sales_card: eurosToCents(557.70), sales_digital: 0,
      refunds_total: 0, refunds_cash: 0, discount_total: 0, discount_cash: 0, discount_card: 0,
      total_tax: eurosToCents(77.27),
      opening_cash: eurosToCents(200), expected_cash: eurosToCents(492.30),
      counted_cash: eurosToCents(487.50), difference: eurosToCents(-4.80),
      average_ticket: eurosToCents(283.33),
    });

    // Open shift for today
    const todayOpen = daysAgo(now, 0, 11);
    const openShift = await ctx.db.insert('register_shifts', {
      restaurant_id: r1, shift_number: 2, status: 'open',
      opening_cash: eurosToCents(200), opened_by: owner, opened_at: todayOpen,
    });

    // X report snapshot for today
    await ctx.db.insert('register_reports', {
      restaurant_id: r1, shift_id: openShift, report_type: 'x',
      generated_by: owner, generated_at: now - 600000,
      total_sales: 0, total_orders: 0,
      sales_cash: 0, sales_card: 0, sales_digital: 0,
      refunds_total: 0, refunds_cash: 0, discount_total: 0,
      total_tax: 0,
      opening_cash: eurosToCents(200), expected_cash: eurosToCents(200),
      average_ticket: 0,
    });

    return { shifts: 2, reports: 2 };
  },
});

// =============================================================================
// MAIN SEED ORCHESTRATOR
// =============================================================================

export const runSeed = internalAction({
  args: {
    clerkId: v.string(), // The Clerk user that will own the demo restaurant
  },
  handler: async (ctx, args): Promise<SeedResult> => {
    const { clerkId } = args;

    console.log('='.repeat(60));
    console.log('Starting Tasteo production demo seed...');
    console.log(`Owner Clerk ID: ${clerkId}`);
    console.log('='.repeat(60));

    // 1. User (single owner: demo@example.com)
    const userResult: IdsResult = await ctx.runMutation(internal.seed.index.seedUsers, { clerkId });
    const ownerId = userResult.ids[0] as Id<'users'>;
    console.log(`✓ 1 user (owner)`);

    // 2. Subscription plans
    const planResult: IdsResult = await ctx.runMutation(internal.seed.index.seedSubscriptionPlans);
    console.log(`✓ ${planResult.count} subscription plans`);

    // 3. Restaurants
    const restResult: IdsResult = await ctx.runMutation(internal.seed.index.seedRestaurants, { ownerUserId: ownerId });
    const restaurantIds = restResult.ids as Id<'restaurants'>[];
    console.log(`✓ ${restaurantIds.length} restaurants`);

    // 4. Staff (owner for both restaurants)
    const staffResult: CountResult = await ctx.runMutation(internal.seed.index.seedStaff, { ownerId, restaurantIds });
    console.log(`✓ ${staffResult.count} staff members`);

    // 5. Preparation zones
    const zoneResult: IdsResult = await ctx.runMutation(internal.seed.index.seedPreparationZones, { restaurantIds });
    const prepZoneIds = zoneResult.ids as Id<'preparation_zones'>[];
    console.log(`✓ ${prepZoneIds.length} preparation zones`);

    // 6. Categories
    const catResult: IdsResult = await ctx.runMutation(internal.seed.index.seedCategories, { restaurantIds, prepZoneIds });
    const categoryIds = catResult.ids as Id<'categories'>[];
    console.log(`✓ ${categoryIds.length} categories`);

    // 7. Items
    const itemResult: IdsResult = await ctx.runMutation(internal.seed.index.seedItems, { categoryIds });
    const itemIds = itemResult.ids as Id<'items'>[];
    console.log(`✓ ${itemIds.length} items`);

    // 8. Option groups + options
    const ogResult: IdsResult = await ctx.runMutation(internal.seed.index.seedOptionGroups, { itemIds });
    console.log(`✓ ${ogResult.count} option groups`);

    // 9. Structured menus
    const smResult: CountResult = await ctx.runMutation(internal.seed.index.seedStructuredMenus, { restaurantIds, itemIds });
    console.log(`✓ ${smResult.count} structured menus`);

    // 10. Sections
    const secResult: IdsResult = await ctx.runMutation(internal.seed.index.seedSections, { restaurantIds });
    const sectionIds = secResult.ids as Id<'restaurant_sections'>[];
    console.log(`✓ ${sectionIds.length} sections`);

    // 11. Tables
    const tableResult: IdsResult = await ctx.runMutation(internal.seed.index.seedTables, { sectionIds });
    const tableIds = tableResult.ids as Id<'restaurant_tables'>[];
    console.log(`✓ ${tableIds.length} tables`);

    // 12. Operating hours
    const hoursResult: CountResult = await ctx.runMutation(internal.seed.index.seedOperatingHours, { restaurantIds });
    console.log(`✓ ${hoursResult.count} operating hours`);

    // 12b. Restaurant subscriptions (required for app access)
    const planIds = planResult.ids as Id<'subscription_plans'>[];
    const subResult: CountResult = await ctx.runMutation(internal.seed.index.seedSubscriptions, { restaurantIds, planIds });
    console.log(`✓ ${subResult.count} restaurant subscriptions (Pro Monthly)`);

    // 13. Orders (1 week) + table sessions
    const orderResult = await ctx.runMutation(internal.seed.index.seedOrdersWeek, { restaurantIds, tableIds, itemIds, ownerId, prepZoneIds }) as { orderCount: number; sessionCount: number };
    console.log(`✓ ${orderResult.orderCount} orders, ${orderResult.sessionCount} table sessions`);

    // 14. Invoicing
    const invResult = await ctx.runMutation(internal.seed.index.seedInvoicing, { restaurantIds, ownerId }) as { seriesCount: number; invoiceCount: number };
    console.log(`✓ ${invResult.seriesCount} invoice series, ${invResult.invoiceCount} invoices`);

    // 15. Inventory
    const inventoryResult = await ctx.runMutation(internal.seed.index.seedInventory, { restaurantIds, itemIds, ownerId }) as { ingredients: number; suppliers: number; recipes: number };
    console.log(`✓ ${inventoryResult.ingredients} ingredients, ${inventoryResult.suppliers} suppliers, ${inventoryResult.recipes} recipes`);

    // 16. Register
    const regResult = await ctx.runMutation(internal.seed.index.seedRegister, { restaurantIds, ownerId }) as { shifts: number; reports: number };
    console.log(`✓ ${regResult.shifts} register shifts, ${regResult.reports} reports`);

    console.log('='.repeat(60));
    console.log('Seed completed successfully!');
    console.log('='.repeat(60));

    return {
      users: 1,
      subscriptionPlans: planResult.count,
      restaurants: restaurantIds.length,
      staff: staffResult.count,
      preparationZones: prepZoneIds.length,
      categories: categoryIds.length,
      items: itemIds.length,
      optionGroups: ogResult.count,
      structuredMenus: smResult.count,
      sections: sectionIds.length,
      tables: tableIds.length,
      operatingHours: hoursResult.count,
      tableSessions: orderResult.sessionCount,
      orders: orderResult.orderCount,
      invoiceSeries: invResult.seriesCount,
      invoices: invResult.invoiceCount,
      ingredients: inventoryResult.ingredients,
      suppliers: inventoryResult.suppliers,
      recipes: inventoryResult.recipes,
      registerShifts: regResult.shifts,
    };
  },
});

// fixUserLink and clearSeedData removed — one-time migration already completed
