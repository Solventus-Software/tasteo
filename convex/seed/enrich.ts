/**
 * Adds more categories, items, tables, a week of orders and register shifts to
 * the demo restaurant created by `seed/index:runSeed`. Safe to re-run.
 *
 *   npx convex run seed/enrich:enrichPaellaDorada
 */

import { internalMutation } from '../lib/server';
import { Id } from '../_generated/dataModel';
import { updateRecipeAndItemCosts } from '../lib/itemRecipeCore';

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
// HARDCODED IDS — Only this restaurant and user
// =============================================================================

const RESTAURANT_SLUG = 'la-paella-dorada';
const USER_EMAIL = 'demo@example.com';

// =============================================================================
// NEW DATA DEFINITIONS
// =============================================================================

const NEW_PREP_ZONES = [
  { name: 'Plancha', color: '#EF4444', icon: 'flame', sort_order: 3, is_default: false },
  { name: 'Postres', color: '#EC4899', icon: 'cake', sort_order: 4, is_default: false },
];

const NEW_CATEGORIES = [
  { name: 'Ensaladas', name_en: 'Salads', description: 'Ensaladas frescas y variadas', description_en: 'Fresh and varied salads', sort_order: 5, prepZone: 'Cocina' },
  { name: 'Carnes y Pescados', name_en: 'Meat & Fish', description: 'Platos principales de carne y pescado a la brasa', description_en: 'Main meat and fish dishes from the grill', sort_order: 6, prepZone: 'Plancha' },
  { name: 'Sopas y Cremas', name_en: 'Soups & Creams', description: 'Sopas y cremas caseras de temporada', description_en: 'Homemade seasonal soups and creams', sort_order: 7, prepZone: 'Cocina' },
  { name: 'Tapas', name_en: 'Tapas', description: 'Selección de tapas tradicionales españolas', description_en: 'Selection of traditional Spanish tapas', sort_order: 8, prepZone: 'Cocina' },
  { name: 'Vinos y Cócteles', name_en: 'Wines & Cocktails', description: 'Carta de vinos y cócteles premium', description_en: 'Premium wine and cocktail menu', sort_order: 9, prepZone: 'Bar' },
  { name: 'Cafés e Infusiones', name_en: 'Coffee & Infusions', description: 'Café de especialidad e infusiones', description_en: 'Specialty coffee and herbal teas', sort_order: 10, prepZone: 'Bar' },
];

// Items keyed by category name
const NEW_ITEMS: Record<string, Array<{ name: string; name_en: string; description: string; description_en: string; price: number; is_popular?: boolean; allergens?: string[] }>> = {
  'Ensaladas': [
    { name: 'Ensalada César', name_en: 'Caesar Salad', description: 'Lechuga romana, pollo, parmesano y croutons', description_en: 'Romaine lettuce, chicken, parmesan and croutons', price: 9.50, allergens: ['gluten', 'eggs', 'milk'] },
    { name: 'Ensalada de Queso de Cabra', name_en: 'Goat Cheese Salad', description: 'Mezclum, queso de cabra, nueces y vinagreta de miel', description_en: 'Mixed greens, goat cheese, walnuts and honey vinaigrette', price: 10.50, allergens: ['milk', 'nuts'] },
  ],
  'Carnes y Pescados': [
    { name: 'Entrecot a la Brasa', name_en: 'Grilled Rib-eye', description: 'Entrecot de ternera gallega a la brasa con patatas', description_en: 'Galician beef rib-eye grilled with potatoes', price: 22.00, is_popular: true },
    { name: 'Lubina a la Plancha', name_en: 'Grilled Sea Bass', description: 'Lubina fresca a la plancha con verduras salteadas', description_en: 'Fresh sea bass grilled with sautéed vegetables', price: 19.50, allergens: ['fish'] },
    { name: 'Pollo al Ajillo', name_en: 'Garlic Chicken', description: 'Medio pollo al ajillo con guarnición', description_en: 'Half garlic chicken with side dish', price: 14.00 },
    { name: 'Chuletas de Cordero', name_en: 'Lamb Chops', description: 'Chuletas de cordero lechal a la brasa', description_en: 'Grilled suckling lamb chops', price: 21.00, is_popular: true },
  ],
  'Sopas y Cremas': [
    { name: 'Gazpacho Andaluz', name_en: 'Andalusian Gazpacho', description: 'Sopa fría de tomate, pimiento y pepino', description_en: 'Cold soup with tomato, pepper and cucumber', price: 6.50 },
    { name: 'Crema de Calabaza', name_en: 'Pumpkin Cream Soup', description: 'Crema de calabaza con crujiente de jamón', description_en: 'Pumpkin cream soup with crispy ham', price: 7.00 },
  ],
  'Tapas': [
    { name: 'Patatas Bravas', name_en: 'Spicy Potatoes', description: 'Patatas fritas con salsa brava picante', description_en: 'Fried potatoes with spicy brava sauce', price: 5.50, is_popular: true, allergens: ['eggs'] },
    { name: 'Croquetas de Jamón', name_en: 'Ham Croquettes', description: 'Croquetas caseras de jamón ibérico', description_en: 'Homemade Iberian ham croquettes', price: 7.50, is_popular: true, allergens: ['gluten', 'milk', 'eggs'] },
    { name: 'Gambas al Ajillo', name_en: 'Garlic Shrimp', description: 'Gambas salteadas con ajo, guindilla y aceite de oliva', description_en: 'Shrimp sautéed with garlic, chili and olive oil', price: 12.00, is_popular: true, allergens: ['crustaceans'] },
    { name: 'Tortilla Española', name_en: 'Spanish Omelette', description: 'Tortilla de patatas tradicional jugosa', description_en: 'Traditional juicy potato omelette', price: 6.50, allergens: ['eggs'] },
    { name: 'Pimientos de Padrón', name_en: 'Padrón Peppers', description: 'Pimientos de Padrón fritos con sal Maldon', description_en: 'Fried Padrón peppers with Maldon salt', price: 6.00 },
  ],
  'Vinos y Cócteles': [
    { name: 'Sangría Jarra', name_en: 'Sangria Pitcher', description: 'Jarra de sangría casera con frutas', description_en: 'Homemade sangria pitcher with fruit', price: 12.00, is_popular: true, allergens: ['sulphites'] },
    { name: 'Tinto de Verano', name_en: 'Summer Red Wine', description: 'Vino tinto con gaseosa y limón', description_en: 'Red wine with soda and lemon', price: 3.50, allergens: ['sulphites'] },
    { name: 'Gin Tonic Premium', name_en: 'Premium Gin Tonic', description: 'Gin premium con tónica y botánicos', description_en: 'Premium gin with tonic and botanicals', price: 9.00 },
  ],
  'Cafés e Infusiones': [
    { name: 'Café Solo', name_en: 'Espresso', description: 'Café espresso de tueste natural', description_en: 'Natural roast espresso coffee', price: 1.50 },
    { name: 'Café con Leche', name_en: 'Latte', description: 'Café con leche cremosa', description_en: 'Coffee with creamy milk', price: 2.00, allergens: ['milk'] },
    { name: 'Infusión', name_en: 'Herbal Tea', description: 'Selección de infusiones: manzanilla, menta, tila', description_en: 'Selection of herbal teas: chamomile, mint, linden', price: 2.00 },
  ],
};

const NEW_SECTION = { name: 'Barra', sort_order: 4 };

const NEW_TABLES_IN_EXISTING_SECTIONS = [
  // Terraza: tables 7, 8
  { sectionName: 'Terraza', table_number: '7', capacity: 4, position_x: 400, position_y: 100 },
  { sectionName: 'Terraza', table_number: '8', capacity: 2, position_x: 500, position_y: 100 },
  // Salón Principal: tables 9, 10, 11
  { sectionName: 'Salón Principal', table_number: '9', capacity: 4, position_x: 300, position_y: 200 },
  { sectionName: 'Salón Principal', table_number: '10', capacity: 6, position_x: 400, position_y: 200 },
  { sectionName: 'Salón Principal', table_number: '11', capacity: 2, position_x: 500, position_y: 200 },
];

const NEW_BAR_TABLES = [
  { table_number: '12', capacity: 1, position_x: 100, position_y: 400 },
  { table_number: '13', capacity: 1, position_x: 150, position_y: 400 },
  { table_number: '14', capacity: 1, position_x: 200, position_y: 400 },
];

// =============================================================================
// MAIN ENRICHMENT MUTATION
// =============================================================================

export const enrichPaellaDorada = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    // --- Look up restaurant by slug and user by email ---
    const restaurant = await ctx.db.query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', RESTAURANT_SLUG)).unique();
    if (!restaurant) throw new Error('Restaurant not found by slug: ' + RESTAURANT_SLUG);
    const restaurantId = restaurant._id;

    const user = await ctx.db.query('users')
      .withIndex('by_email', (q) => q.eq('email', USER_EMAIL)).unique();
    if (!user) throw new Error('User not found by email: ' + USER_EMAIL);
    const userId = user._id;

    console.log(`Enriching "${restaurant.name}"...`);

    // =========================================================================
    // 1. PREPARATION ZONES
    // =========================================================================
    const existingZones = await ctx.db.query('preparation_zones')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    // Build a name -> id map for all zones (existing + new)
    const zoneMap: Record<string, Id<'preparation_zones'>> = {};
    for (const z of existingZones) {
      zoneMap[z.name] = z._id;
    }

    for (const z of NEW_PREP_ZONES) {
      if (zoneMap[z.name]) continue; // already exists
      const id = await ctx.db.insert('preparation_zones', {
        restaurant_id: restaurantId, name: z.name, color: z.color, icon: z.icon,
        sort_order: z.sort_order, is_default: z.is_default, is_active: true,
        created_at: now, updated_at: now,
      });
      zoneMap[z.name] = id;
    }
    console.log(`  Prep zones: ${Object.keys(zoneMap).length}`);

    // =========================================================================
    // 2. CATEGORIES
    // =========================================================================
    const existingCategories = await ctx.db.query('categories')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    const categoryMap: Record<string, Id<'categories'>> = {};
    for (const c of existingCategories) {
      categoryMap[c.name] = c._id;
    }

    for (const c of NEW_CATEGORIES) {
      if (categoryMap[c.name]) continue;
      const prepZoneId = zoneMap[c.prepZone];
      const id = await ctx.db.insert('categories', {
        restaurant_id: restaurantId, name: c.name, description: c.description,
        sort_order: c.sort_order, is_active: true,
        preparation_type: (c.prepZone === 'Bar' ? 'bar' : 'kitchen') as 'bar' | 'kitchen',
        ...(prepZoneId ? { preparation_zone_id: prepZoneId } : {}),
        created_at: now, updated_at: now,
      });
      categoryMap[c.name] = id;

      await ctx.db.insert('categories_translations', {
        category_id: id, language_code: 'en', name: c.name_en, description: c.description_en,
        created_at: now, updated_at: now,
      });
    }
    console.log(`  Categories: ${Object.keys(categoryMap).length}`);

    // =========================================================================
    // 3. ITEMS
    // =========================================================================
    const existingItems = await ctx.db.query('items')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    const itemMap: Record<string, Id<'items'>> = {};
    for (const item of existingItems) {
      itemMap[item.name] = item._id;
    }

    let newItemCount = 0;
    for (const [catName, items] of Object.entries(NEW_ITEMS)) {
      const categoryId = categoryMap[catName];
      if (!categoryId) continue;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (itemMap[item.name]) continue;

        const id = await ctx.db.insert('items', {
          category_id: categoryId, restaurant_id: restaurantId,
          name: item.name, description: item.description,
          price: eurosToCents(item.price),
          sort_order: i + 1, is_available: true, is_popular: item.is_popular ?? false,
          is_menu_only: false, allergens: item.allergens ?? [],
          created_at: now, updated_at: now,
        });
        itemMap[item.name] = id;
        newItemCount++;

        await ctx.db.insert('items_translations', {
          item_id: id, language_code: 'en', name: item.name_en, description: item.description_en,
          created_at: now, updated_at: now,
        });
      }
    }
    console.log(`  Items: ${Object.keys(itemMap).length} total (${newItemCount} new)`);

    // =========================================================================
    // 4. SECTIONS & TABLES
    // =========================================================================
    const existingSections = await ctx.db.query('restaurant_sections')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    const sectionMap: Record<string, Id<'restaurant_sections'>> = {};
    for (const s of existingSections) {
      sectionMap[s.name] = s._id;
    }

    // Add new Barra section
    if (!sectionMap[NEW_SECTION.name]) {
      const id = await ctx.db.insert('restaurant_sections', {
        restaurant_id: restaurantId, name: NEW_SECTION.name, sort_order: NEW_SECTION.sort_order,
        created_at: now, updated_at: now,
      });
      sectionMap[NEW_SECTION.name] = id;
    }

    // Get existing tables to check by table_number
    const existingTables = await ctx.db.query('restaurant_tables')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    const tableNumSet = new Set(existingTables.map((t) => t.table_number));
    const allTableIds: Id<'restaurant_tables'>[] = existingTables.map((t) => t._id);
    const tableNumberToId: Record<string, Id<'restaurant_tables'>> = {};
    for (const t of existingTables) {
      tableNumberToId[t.table_number] = t._id;
    }

    // Add tables to existing sections
    for (const t of NEW_TABLES_IN_EXISTING_SECTIONS) {
      if (tableNumSet.has(t.table_number)) continue;
      const sectionId = sectionMap[t.sectionName];
      if (!sectionId) continue;
      const id = await ctx.db.insert('restaurant_tables', {
        restaurant_id: restaurantId, section_id: sectionId,
        table_number: t.table_number, capacity: t.capacity,
        status: 'available', is_active: true,
        position_x: t.position_x, position_y: t.position_y,
        qr_token_uuid: generateUUID(),
        created_at: now, updated_at: now,
      });
      allTableIds.push(id);
      tableNumberToId[t.table_number] = id;
      tableNumSet.add(t.table_number);
    }

    // Add bar tables
    const barSectionId = sectionMap['Barra'];
    if (barSectionId) {
      for (const t of NEW_BAR_TABLES) {
        if (tableNumSet.has(t.table_number)) continue;
        const id = await ctx.db.insert('restaurant_tables', {
          restaurant_id: restaurantId, section_id: barSectionId,
          table_number: t.table_number, capacity: t.capacity,
          status: 'available', is_active: true,
          position_x: t.position_x, position_y: t.position_y,
          qr_token_uuid: generateUUID(),
          created_at: now, updated_at: now,
        });
        allTableIds.push(id);
        tableNumberToId[t.table_number] = id;
        tableNumSet.add(t.table_number);
      }
    }
    console.log(`  Tables: ${tableNumSet.size} total`);

    // =========================================================================
    // 5. ORDERS (Full week)
    // =========================================================================
    // Check if enrichment orders already exist (we use codes starting at '0100')
    const existingOrders = await ctx.db.query('orders')
      .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

    const existingOrderCodes = new Set(existingOrders.map((o) => o.code));

    // If our first enrichment code exists, skip order creation
    if (existingOrderCodes.has('0100')) {
      console.log('  Orders: already enriched, skipping');
    } else {
      // Build item lookup arrays for order generation
      // All items we can use in orders (both old + new)
      const allItems = await ctx.db.query('items')
        .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

      // Map item name to {id, price, zone}
      type ItemInfo = { id: Id<'items'>; price: number; zone?: Id<'preparation_zones'> };
      const itemLookup: Record<string, ItemInfo> = {};
      for (const item of allItems) {
        const cat = await ctx.db.get(item.category_id);
        const zone = cat?.preparation_zone_id ?? undefined;
        itemLookup[item.name] = { id: item._id, price: item.price, zone };
      }

      const taxRate = 10;
      let orderCode = 100; // Start at 0100

      // Helper: create order
      const createOrder = async (config: {
        tableId?: Id<'restaurant_tables'>;
        sessionId?: Id<'table_sessions'>;
        orderType: 'dine_in' | 'takeaway';
        status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'completed' | 'cancelled';
        paymentStatus: 'pending' | 'paid' | 'cancelled';
        paymentMethod?: 'cash' | 'card';
        items: { name: string; qty: number }[];
        createdAt: number;
        zoneStatuses?: { zone_id: Id<'preparation_zones'>; preparing: boolean; ready: boolean }[];
      }) => {
        const code = String(orderCode++).padStart(4, '0');
        let subtotal = 0;
        const orderItemData: { itemId: Id<'items'>; qty: number; unitPrice: number; prepZone?: Id<'preparation_zones'> }[] = [];

        for (const oi of config.items) {
          const info = itemLookup[oi.name];
          if (!info) continue;
          orderItemData.push({ itemId: info.id, qty: oi.qty, unitPrice: info.price, prepZone: info.zone });
          subtotal += info.price * oi.qty;
        }

        const taxAmount = Math.round(subtotal * taxRate / (100 + taxRate));
        const totalAmount = subtotal;

        const orderId = await ctx.db.insert('orders', {
          restaurant_id: restaurantId,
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
          code,
          created_by: userId,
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
            ...(config.paymentStatus === 'paid'
              ? { payment_status: 'paid' as const, paid_quantity: oid.qty, paid_at: config.createdAt + 3600000, payment_method: config.paymentMethod }
              : { payment_status: 'pending' as const }),
            created_at: config.createdAt,
            updated_at: config.createdAt,
          });
        }

        await ctx.db.insert('order_history', {
          order_id: orderId,
          changed_by: userId,
          status: config.status,
          previous_status: 'pending',
          payment_status: config.paymentStatus,
          previous_payment_status: 'pending',
          notes: 'Pedido creado',
          changed_at: config.createdAt,
        });

        return { orderId, totalAmount, subtotal: subtotal - taxAmount, taxAmount };
      };

      // Table references
      const t = (num: string) => tableNumberToId[num];

      // Collect daily totals for register shifts
      const dailyTotals: Record<number, { total: number; cash: number; card: number; orders: number; tax: number; subtotal: number }> = {};
      const trackSale = (day: number, result: { totalAmount: number; subtotal: number; taxAmount: number }, method: 'cash' | 'card') => {
        if (!dailyTotals[day]) dailyTotals[day] = { total: 0, cash: 0, card: 0, orders: 0, tax: 0, subtotal: 0 };
        dailyTotals[day].total += result.totalAmount;
        dailyTotals[day].subtotal += result.subtotal;
        dailyTotals[day].tax += result.taxAmount;
        dailyTotals[day].orders++;
        if (method === 'cash') dailyTotals[day].cash += result.totalAmount;
        else dailyTotals[day].card += result.totalAmount;
      };

      // ===== Day 7 (7 days ago) — 6 completed orders =====
      let r: Awaited<ReturnType<typeof createOrder>>;

      r = await createOrder({ tableId: t('1'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Paella Valenciana', qty: 2 }, { name: 'Cerveza', qty: 2 }, { name: 'Flan Casero', qty: 2 }],
        createdAt: daysAgo(now, 7, 13) });
      trackSale(7, r, 'card');

      r = await createOrder({ tableId: t('4'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Jamón Ibérico', qty: 1 }, { name: 'Arroz Negro', qty: 2 }, { name: 'Vino de la Casa', qty: 2 }],
        createdAt: daysAgo(now, 7, 14) });
      trackSale(7, r, 'cash');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Arroz a Banda', qty: 1 }, { name: 'Ensalada Valenciana', qty: 1 }],
        createdAt: daysAgo(now, 7, 15) });
      trackSale(7, r, 'card');

      r = await createOrder({ tableId: t('9'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Entrecot a la Brasa', qty: 2 }, { name: 'Ensalada César', qty: 2 }, { name: 'Vino de la Casa', qty: 4 }],
        createdAt: daysAgo(now, 7, 20) });
      trackSale(7, r, 'card');

      r = await createOrder({ tableId: t('7'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Patatas Bravas', qty: 2 }, { name: 'Croquetas de Jamón', qty: 2 }, { name: 'Gambas al Ajillo', qty: 1 }, { name: 'Cerveza', qty: 4 }],
        createdAt: daysAgo(now, 7, 21) });
      trackSale(7, r, 'cash');

      r = await createOrder({ tableId: t('10'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Lubina a la Plancha', qty: 2 }, { name: 'Crema de Calabaza', qty: 2 }, { name: 'Café con Leche', qty: 2 }],
        createdAt: daysAgo(now, 7, 22) });
      trackSale(7, r, 'card');

      // ===== Day 6 — 7 completed orders =====
      r = await createOrder({ tableId: t('2'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Ensalada Valenciana', qty: 2 }, { name: 'Paella Valenciana', qty: 2 }, { name: 'Agua Mineral', qty: 2 }, { name: 'Tarta de Santiago', qty: 2 }],
        createdAt: daysAgo(now, 6, 13) });
      trackSale(6, r, 'card');

      r = await createOrder({ tableId: t('6'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Jamón Ibérico', qty: 2 }, { name: 'Arroz a Banda', qty: 3 }, { name: 'Cerveza', qty: 4 }],
        createdAt: daysAgo(now, 6, 14) });
      trackSale(6, r, 'cash');

      r = await createOrder({ tableId: t('11'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Gazpacho Andaluz', qty: 2 }, { name: 'Pollo al Ajillo', qty: 2 }, { name: 'Tinto de Verano', qty: 2 }],
        createdAt: daysAgo(now, 6, 14) });
      trackSale(6, r, 'card');

      r = await createOrder({ tableId: t('5'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Tortilla Española', qty: 1 }, { name: 'Pimientos de Padrón', qty: 1 }, { name: 'Sangría Jarra', qty: 1 }],
        createdAt: daysAgo(now, 6, 15) });
      trackSale(6, r, 'cash');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Croquetas de Jamón', qty: 3 }, { name: 'Patatas Bravas', qty: 2 }],
        createdAt: daysAgo(now, 6, 19) });
      trackSale(6, r, 'card');

      r = await createOrder({ tableId: t('8'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Chuletas de Cordero', qty: 2 }, { name: 'Ensalada de Queso de Cabra', qty: 1 }, { name: 'Gin Tonic Premium', qty: 2 }],
        createdAt: daysAgo(now, 6, 21) });
      trackSale(6, r, 'card');

      r = await createOrder({ tableId: t('4'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Arroz Negro', qty: 2 }, { name: 'Flan Casero', qty: 2 }, { name: 'Café Solo', qty: 2 }],
        createdAt: daysAgo(now, 6, 22) });
      trackSale(6, r, 'cash');

      // ===== Day 5 — 6 completed orders =====
      r = await createOrder({ tableId: t('1'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Arroz Negro', qty: 2 }, { name: 'Vino de la Casa', qty: 2 }, { name: 'Flan Casero', qty: 1 }],
        createdAt: daysAgo(now, 5, 13) });
      trackSale(5, r, 'card');

      r = await createOrder({ tableId: t('4'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Paella Valenciana', qty: 3 }, { name: 'Cerveza', qty: 3 }],
        createdAt: daysAgo(now, 5, 14) });
      trackSale(5, r, 'cash');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Jamón Ibérico', qty: 1 }, { name: 'Tarta de Santiago', qty: 1 }],
        createdAt: daysAgo(now, 5, 19) });
      trackSale(5, r, 'card');

      r = await createOrder({ tableId: t('9'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Entrecot a la Brasa', qty: 1 }, { name: 'Lubina a la Plancha', qty: 1 }, { name: 'Crema de Calabaza', qty: 2 }, { name: 'Gin Tonic Premium', qty: 2 }],
        createdAt: daysAgo(now, 5, 20) });
      trackSale(5, r, 'card');

      r = await createOrder({ tableId: t('7'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Gambas al Ajillo', qty: 2 }, { name: 'Patatas Bravas', qty: 2 }, { name: 'Tinto de Verano', qty: 3 }],
        createdAt: daysAgo(now, 5, 21) });
      trackSale(5, r, 'cash');

      r = await createOrder({ tableId: t('10'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Pollo al Ajillo', qty: 2 }, { name: 'Ensalada César', qty: 2 }, { name: 'Café con Leche', qty: 2 }],
        createdAt: daysAgo(now, 5, 22) });
      trackSale(5, r, 'card');

      // ===== Day 4 — 7 completed orders =====
      r = await createOrder({ tableId: t('2'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Ensalada Valenciana', qty: 1 }, { name: 'Arroz a Banda', qty: 2 }, { name: 'Agua Mineral', qty: 2 }],
        createdAt: daysAgo(now, 4, 13) });
      trackSale(4, r, 'card');

      r = await createOrder({ tableId: t('6'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Arroz Negro', qty: 2 }, { name: 'Jamón Ibérico', qty: 1 }, { name: 'Vino de la Casa', qty: 3 }],
        createdAt: daysAgo(now, 4, 14) });
      trackSale(4, r, 'cash');

      r = await createOrder({ tableId: t('11'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Chuletas de Cordero', qty: 2 }, { name: 'Ensalada de Queso de Cabra', qty: 2 }, { name: 'Sangría Jarra', qty: 1 }],
        createdAt: daysAgo(now, 4, 15) });
      trackSale(4, r, 'card');

      r = await createOrder({ tableId: t('5'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Gazpacho Andaluz', qty: 1 }, { name: 'Tortilla Española', qty: 1 }, { name: 'Cerveza', qty: 2 }],
        createdAt: daysAgo(now, 4, 15) });
      trackSale(4, r, 'cash');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Croquetas de Jamón', qty: 4 }, { name: 'Gambas al Ajillo', qty: 1 }],
        createdAt: daysAgo(now, 4, 18) });
      trackSale(4, r, 'card');

      r = await createOrder({ tableId: t('8'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Lubina a la Plancha', qty: 1 }, { name: 'Entrecot a la Brasa', qty: 1 }, { name: 'Tinto de Verano', qty: 2 }],
        createdAt: daysAgo(now, 4, 21) });
      trackSale(4, r, 'card');

      r = await createOrder({ tableId: t('9'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Pimientos de Padrón', qty: 2 }, { name: 'Patatas Bravas', qty: 2 }, { name: 'Sangría Jarra', qty: 1 }, { name: 'Café Solo', qty: 2 }],
        createdAt: daysAgo(now, 4, 22) });
      trackSale(4, r, 'cash');

      // ===== Day 3 — 6 completed orders =====
      r = await createOrder({ tableId: t('1'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Paella Valenciana', qty: 2 }, { name: 'Ensalada Valenciana', qty: 1 }, { name: 'Cerveza', qty: 3 }],
        createdAt: daysAgo(now, 3, 13) });
      trackSale(3, r, 'cash');

      r = await createOrder({ tableId: t('4'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Arroz a Banda', qty: 2 }, { name: 'Flan Casero', qty: 2 }, { name: 'Vino de la Casa', qty: 2 }],
        createdAt: daysAgo(now, 3, 15) });
      trackSale(3, r, 'card');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Arroz Negro', qty: 1 }, { name: 'Agua Mineral', qty: 1 }],
        createdAt: daysAgo(now, 3, 16) });
      trackSale(3, r, 'card');

      r = await createOrder({ tableId: t('10'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Pollo al Ajillo', qty: 2 }, { name: 'Crema de Calabaza', qty: 2 }, { name: 'Tinto de Verano', qty: 2 }],
        createdAt: daysAgo(now, 3, 20) });
      trackSale(3, r, 'cash');

      r = await createOrder({ tableId: t('7'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Chuletas de Cordero', qty: 2 }, { name: 'Ensalada César', qty: 1 }, { name: 'Gin Tonic Premium', qty: 2 }],
        createdAt: daysAgo(now, 3, 21) });
      trackSale(3, r, 'card');

      r = await createOrder({ tableId: t('11'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Tortilla Española', qty: 1 }, { name: 'Croquetas de Jamón', qty: 2 }, { name: 'Cerveza', qty: 2 }],
        createdAt: daysAgo(now, 3, 22) });
      trackSale(3, r, 'card');

      // ===== Day 2 — 7 completed orders =====
      r = await createOrder({ tableId: t('2'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Jamón Ibérico', qty: 1 }, { name: 'Paella Valenciana', qty: 2 }, { name: 'Tarta de Santiago', qty: 2 }, { name: 'Cerveza', qty: 4 }],
        createdAt: daysAgo(now, 2, 13) });
      trackSale(2, r, 'card');

      r = await createOrder({ tableId: t('6'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Ensalada Valenciana', qty: 2 }, { name: 'Arroz Negro', qty: 2 }, { name: 'Agua Mineral', qty: 2 }],
        createdAt: daysAgo(now, 2, 14) });
      trackSale(2, r, 'cash');

      r = await createOrder({ tableId: t('9'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Entrecot a la Brasa', qty: 2 }, { name: 'Gazpacho Andaluz', qty: 2 }, { name: 'Sangría Jarra', qty: 1 }],
        createdAt: daysAgo(now, 2, 15) });
      trackSale(2, r, 'card');

      r = await createOrder({ tableId: t('5'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Patatas Bravas', qty: 1 }, { name: 'Gambas al Ajillo', qty: 1 }, { name: 'Pimientos de Padrón', qty: 1 }, { name: 'Tinto de Verano', qty: 2 }],
        createdAt: daysAgo(now, 2, 20) });
      trackSale(2, r, 'cash');

      r = await createOrder({ orderType: 'takeaway', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Croquetas de Jamón', qty: 3 }, { name: 'Tortilla Española', qty: 1 }],
        createdAt: daysAgo(now, 2, 18) });
      trackSale(2, r, 'card');

      r = await createOrder({ tableId: t('8'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Lubina a la Plancha', qty: 2 }, { name: 'Crema de Calabaza', qty: 1 }, { name: 'Café con Leche', qty: 2 }],
        createdAt: daysAgo(now, 2, 21) });
      trackSale(2, r, 'card');

      r = await createOrder({ tableId: t('10'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Pollo al Ajillo', qty: 3 }, { name: 'Ensalada de Queso de Cabra', qty: 2 }, { name: 'Café Solo', qty: 3 }],
        createdAt: daysAgo(now, 2, 22) });
      trackSale(2, r, 'cash');

      // ===== Day 1 (yesterday) — 6 orders (4 completed, 1 delivered, 1 completed) =====
      r = await createOrder({ tableId: t('1'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Paella Valenciana', qty: 2 }, { name: 'Vino de la Casa', qty: 2 }, { name: 'Tarta de Santiago', qty: 1 }],
        createdAt: daysAgo(now, 1, 13) });
      trackSale(1, r, 'card');

      r = await createOrder({ tableId: t('4'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Jamón Ibérico', qty: 2 }, { name: 'Arroz a Banda', qty: 2 }, { name: 'Cerveza', qty: 2 }],
        createdAt: daysAgo(now, 1, 14) });
      trackSale(1, r, 'cash');

      r = await createOrder({ tableId: t('9'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Chuletas de Cordero', qty: 2 }, { name: 'Ensalada César', qty: 2 }, { name: 'Sangría Jarra', qty: 1 }],
        createdAt: daysAgo(now, 1, 15) });
      trackSale(1, r, 'card');

      r = await createOrder({ tableId: t('7'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
        items: [{ name: 'Tortilla Española', qty: 2 }, { name: 'Gambas al Ajillo', qty: 1 }, { name: 'Patatas Bravas', qty: 2 }, { name: 'Tinto de Verano', qty: 3 }],
        createdAt: daysAgo(now, 1, 20) });
      trackSale(1, r, 'cash');

      r = await createOrder({ tableId: t('10'), orderType: 'dine_in', status: 'delivered', paymentStatus: 'pending',
        items: [{ name: 'Lubina a la Plancha', qty: 1 }, { name: 'Entrecot a la Brasa', qty: 1 }, { name: 'Gin Tonic Premium', qty: 2 }],
        createdAt: daysAgo(now, 1, 21) });
      // Not paid, so don't track

      r = await createOrder({ tableId: t('11'), orderType: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'card',
        items: [{ name: 'Gazpacho Andaluz', qty: 2 }, { name: 'Pollo al Ajillo', qty: 1 }, { name: 'Café Solo', qty: 2 }],
        createdAt: daysAgo(now, 1, 22) });
      trackSale(1, r, 'card');

      // ===== Day 0 (today) — 4 active orders =====
      // Set up table sessions for occupied tables
      // Table 3 — pending order
      const table3Id = t('3');
      let session3Id: Id<'table_sessions'> | undefined;
      if (table3Id) {
        // Check if session already exists
        const existingSessions = await ctx.db.query('table_sessions')
          .withIndex('by_table_and_status', (q) => q.eq('table_id', table3Id).eq('status', 'active')).collect();
        if (existingSessions.length > 0) {
          session3Id = existingSessions[0]._id;
        } else {
          session3Id = await ctx.db.insert('table_sessions', {
            table_id: table3Id, restaurant_id: restaurantId, session_code: '2345', status: 'active',
            started_at: now - 1200000, last_activity_at: now - 300000,
            created_at: now - 1200000, updated_at: now - 300000,
          });
        }
        // Mark table as occupied
        await ctx.db.patch(table3Id, { status: 'occupied', updated_at: now });
      }

      // Table 7 — preparing order
      const table7Id = t('7');
      let session7Id: Id<'table_sessions'> | undefined;
      if (table7Id) {
        const existingSessions = await ctx.db.query('table_sessions')
          .withIndex('by_table_and_status', (q) => q.eq('table_id', table7Id).eq('status', 'active')).collect();
        if (existingSessions.length > 0) {
          session7Id = existingSessions[0]._id;
        } else {
          session7Id = await ctx.db.insert('table_sessions', {
            table_id: table7Id, restaurant_id: restaurantId, session_code: '3456', status: 'active',
            started_at: now - 2400000, last_activity_at: now - 600000,
            created_at: now - 2400000, updated_at: now - 600000,
          });
        }
        await ctx.db.patch(table7Id, { status: 'occupied', updated_at: now });
      }

      // Table 9 — ready order
      const table9Id = t('9');
      let session9Id: Id<'table_sessions'> | undefined;
      if (table9Id) {
        const existingSessions = await ctx.db.query('table_sessions')
          .withIndex('by_table_and_status', (q) => q.eq('table_id', table9Id).eq('status', 'active')).collect();
        if (existingSessions.length > 0) {
          session9Id = existingSessions[0]._id;
        } else {
          session9Id = await ctx.db.insert('table_sessions', {
            table_id: table9Id, restaurant_id: restaurantId, session_code: '4567', status: 'active',
            started_at: now - 3000000, last_activity_at: now - 900000,
            created_at: now - 3000000, updated_at: now - 900000,
          });
        }
        await ctx.db.patch(table9Id, { status: 'occupied', updated_at: now });
      }

      // Table 10 — delivered order
      const table10Id = t('10');
      let session10Id: Id<'table_sessions'> | undefined;
      if (table10Id) {
        const existingSessions = await ctx.db.query('table_sessions')
          .withIndex('by_table_and_status', (q) => q.eq('table_id', table10Id).eq('status', 'active')).collect();
        if (existingSessions.length > 0) {
          session10Id = existingSessions[0]._id;
        } else {
          session10Id = await ctx.db.insert('table_sessions', {
            table_id: table10Id, restaurant_id: restaurantId, session_code: '5678', status: 'active',
            started_at: now - 3600000, last_activity_at: now - 1200000,
            created_at: now - 3600000, updated_at: now - 1200000,
          });
        }
        await ctx.db.patch(table10Id, { status: 'occupied', updated_at: now });
      }

      // Active order 1: pending (just placed) on Table 3
      const barZone = zoneMap['Bar'];
      const cocinaZone = zoneMap['Cocina'];
      const planchaZone = zoneMap['Plancha'];

      await createOrder({
        tableId: table3Id, sessionId: session3Id, orderType: 'dine_in',
        status: 'pending', paymentStatus: 'pending',
        items: [{ name: 'Ensalada César', qty: 1 }, { name: 'Paella Valenciana', qty: 2 }, { name: 'Cerveza', qty: 2 }],
        createdAt: now - 300000,
      });

      // Active order 2: preparing on Table 7
      await createOrder({
        tableId: table7Id, sessionId: session7Id, orderType: 'dine_in',
        status: 'preparing', paymentStatus: 'pending',
        items: [{ name: 'Entrecot a la Brasa', qty: 2 }, { name: 'Gambas al Ajillo', qty: 1 }, { name: 'Sangría Jarra', qty: 1 }],
        createdAt: now - 1800000,
        zoneStatuses: [
          ...(barZone ? [{ zone_id: barZone, preparing: true, ready: false }] : []),
          ...(cocinaZone ? [{ zone_id: cocinaZone, preparing: true, ready: false }] : []),
          ...(planchaZone ? [{ zone_id: planchaZone, preparing: true, ready: false }] : []),
        ],
      });

      // Active order 3: ready on Table 9
      await createOrder({
        tableId: table9Id, sessionId: session9Id, orderType: 'dine_in',
        status: 'ready', paymentStatus: 'pending',
        items: [{ name: 'Chuletas de Cordero', qty: 2 }, { name: 'Crema de Calabaza', qty: 2 }, { name: 'Vino de la Casa', qty: 2 }],
        createdAt: now - 2700000,
        zoneStatuses: [
          ...(cocinaZone ? [{ zone_id: cocinaZone, preparing: false, ready: true }] : []),
          ...(planchaZone ? [{ zone_id: planchaZone, preparing: false, ready: true }] : []),
        ],
      });

      // Active order 4: delivered (waiting for payment) on Table 10
      await createOrder({
        tableId: table10Id, sessionId: session10Id, orderType: 'dine_in',
        status: 'delivered', paymentStatus: 'pending',
        items: [{ name: 'Lubina a la Plancha', qty: 2 }, { name: 'Ensalada de Queso de Cabra', qty: 1 }, { name: 'Gin Tonic Premium', qty: 2 }],
        createdAt: now - 3300000,
      });

      console.log(`  Orders: ${orderCode - 100} new orders created`);

      // =========================================================================
      // 6. REGISTER SHIFTS
      // =========================================================================
      const existingShifts = await ctx.db.query('register_shifts')
        .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

      // Only create shifts if we haven't enriched yet (check for shift_number >= 10)
      const hasEnrichedShifts = existingShifts.some((s) => s.shift_number >= 10);

      if (!hasEnrichedShifts) {
        let shiftNum = 10; // Start at 10 to avoid conflict with existing seeds

        // Closed shifts for days 7-2
        for (let day = 7; day >= 2; day--) {
          const dt = dailyTotals[day];
          if (!dt) continue;

          const openAt = daysAgo(now, day, 11);
          const closeAt = daysAgo(now, day, 23);

          // Small random cash discrepancy for realism
          const cashDiff = day % 2 === 0 ? eurosToCents(-2.30) : eurosToCents(1.50);

          const shiftId = await ctx.db.insert('register_shifts', {
            restaurant_id: restaurantId,
            shift_number: shiftNum,
            status: 'closed',
            opening_cash: eurosToCents(200),
            opened_by: userId,
            opened_at: openAt,
            closing_cash_counted: eurosToCents(200) + dt.cash + cashDiff,
            closing_cash_expected: eurosToCents(200) + dt.cash,
            closing_difference: cashDiff,
            closed_by: userId,
            closed_at: closeAt,
            subtotal: dt.subtotal,
            total_sales: dt.total,
            total_orders: dt.orders,
            sales_cash: dt.cash,
            sales_card: dt.card,
            sales_digital: 0,
            refunds_total: 0,
            refunds_cash: 0,
            discount_total: 0,
            discount_cash: 0,
            discount_card: 0,
            total_tax: dt.tax,
            notes: `Turno día ${day}`,
          });

          // Z report
          await ctx.db.insert('register_reports', {
            restaurant_id: restaurantId,
            shift_id: shiftId,
            report_type: 'z',
            generated_by: userId,
            generated_at: closeAt,
            subtotal: dt.subtotal,
            total_sales: dt.total,
            total_orders: dt.orders,
            sales_cash: dt.cash,
            sales_card: dt.card,
            sales_digital: 0,
            refunds_total: 0,
            refunds_cash: 0,
            discount_total: 0,
            discount_cash: 0,
            discount_card: 0,
            total_tax: dt.tax,
            opening_cash: eurosToCents(200),
            expected_cash: eurosToCents(200) + dt.cash,
            counted_cash: eurosToCents(200) + dt.cash + cashDiff,
            difference: cashDiff,
            average_ticket: dt.orders > 0 ? Math.round(dt.total / dt.orders) : 0,
          });

          shiftNum++;
        }

        // Day 1 shift (yesterday) — closed
        const dt1 = dailyTotals[1];
        if (dt1) {
          const openAt = daysAgo(now, 1, 11);
          const closeAt = daysAgo(now, 1, 23);
          const cashDiff1 = eurosToCents(-1.20);

          const shift1Id = await ctx.db.insert('register_shifts', {
            restaurant_id: restaurantId,
            shift_number: shiftNum,
            status: 'closed',
            opening_cash: eurosToCents(200),
            opened_by: userId,
            opened_at: openAt,
            closing_cash_counted: eurosToCents(200) + dt1.cash + cashDiff1,
            closing_cash_expected: eurosToCents(200) + dt1.cash,
            closing_difference: cashDiff1,
            closed_by: userId,
            closed_at: closeAt,
            subtotal: dt1.subtotal,
            total_sales: dt1.total,
            total_orders: dt1.orders,
            sales_cash: dt1.cash,
            sales_card: dt1.card,
            sales_digital: 0,
            refunds_total: 0,
            refunds_cash: 0,
            discount_total: 0,
            discount_cash: 0,
            discount_card: 0,
            total_tax: dt1.tax,
            notes: 'Turno ayer',
          });

          await ctx.db.insert('register_reports', {
            restaurant_id: restaurantId,
            shift_id: shift1Id,
            report_type: 'z',
            generated_by: userId,
            generated_at: closeAt,
            subtotal: dt1.subtotal,
            total_sales: dt1.total,
            total_orders: dt1.orders,
            sales_cash: dt1.cash,
            sales_card: dt1.card,
            sales_digital: 0,
            refunds_total: 0,
            refunds_cash: 0,
            discount_total: 0,
            discount_cash: 0,
            discount_card: 0,
            total_tax: dt1.tax,
            opening_cash: eurosToCents(200),
            expected_cash: eurosToCents(200) + dt1.cash,
            counted_cash: eurosToCents(200) + dt1.cash + cashDiff1,
            difference: cashDiff1,
            average_ticket: dt1.orders > 0 ? Math.round(dt1.total / dt1.orders) : 0,
          });
          shiftNum++;
        }

        // Today's open shift. runSeed already opens one; a restaurant has at
        // most one open shift, so reuse it instead of opening a second.
        const todayOpen = daysAgo(now, 0, 11);
        const alreadyOpen = await ctx.db
          .query('register_shifts')
          .withIndex('by_restaurant_and_status', (q) => q.eq('restaurant_id', restaurantId).eq('status', 'open'))
          .first();
        const openShiftId =
          alreadyOpen?._id ??
          (await ctx.db.insert('register_shifts', {
            restaurant_id: restaurantId,
            shift_number: shiftNum,
            status: 'open',
            opening_cash: eurosToCents(200),
            opened_by: userId,
            opened_at: todayOpen,
          }));

        // X report for today
        await ctx.db.insert('register_reports', {
          restaurant_id: restaurantId,
          shift_id: openShiftId,
          report_type: 'x',
          generated_by: userId,
          generated_at: now - 600000,
          total_sales: 0,
          total_orders: 0,
          sales_cash: 0,
          sales_card: 0,
          sales_digital: 0,
          refunds_total: 0,
          refunds_cash: 0,
          discount_total: 0,
          total_tax: 0,
          opening_cash: eurosToCents(200),
          expected_cash: eurosToCents(200),
          average_ticket: 0,
        });

        console.log(`  Register shifts: ${shiftNum - 10 + 1} (${shiftNum - 10} closed + 1 open)`);
      } else {
        console.log('  Register shifts: already enriched, skipping');
      }
    }

    // =========================================================================
    // 7. RECIPE FOR ARROZ A BANDA
    // =========================================================================
    const arrozABandaId = itemMap['Arroz a Banda'];
    if (arrozABandaId) {
      // Check if recipe already exists
      const existingRecipe = await ctx.db.query('item_recipes')
        .withIndex('by_item_and_active', (q) => q.eq('item_id', arrozABandaId).eq('is_active', true)).collect();

      if (existingRecipe.length > 0) {
        console.log('  Arroz a Banda recipe: already exists, skipping');
      } else {
        // Get existing ingredients for this restaurant
        const ingredients = await ctx.db.query('ingredients')
          .withIndex('by_restaurant_id', (q) => q.eq('restaurant_id', restaurantId)).collect();

        const ingredientByName: Record<string, { id: Id<'ingredients'>; cost: number }> = {};
        for (const ing of ingredients) {
          ingredientByName[ing.name] = { id: ing._id, cost: ing.current_cost_per_unit };
        }

        // Arroz a Banda: rice cooked in fish broth with seafood
        // Ingredients: arroz bomba, sepia (as seafood), aceite de oliva, tomates, cebolla
        const recipeIngredients = [
          { name: 'Arroz bomba', qty: 0.12, shrinkageRate: 0.02 },    // 120g rice
          { name: 'Sepia', qty: 0.10, shrinkageRate: 0.08 },          // 100g cuttlefish
          { name: 'Aceite de oliva', qty: 0.04, shrinkageRate: 0.01 }, // 40ml olive oil
          { name: 'Tomates', qty: 0.06, shrinkageRate: 0.10 },        // 60g tomato
          { name: 'Cebolla', qty: 0.04, shrinkageRate: 0.08 },        // 40g onion
        ];

        // Calculate costs
        let baseCost = 0;
        let shrinkageCost = 0;
        const recipeItemData: Array<{ ingredientId: Id<'ingredients'>; qty: number; costPerUnit: number; ingredientCost: number; shrinkCost: number }> = [];

        for (const ri of recipeIngredients) {
          const ing = ingredientByName[ri.name];
          if (!ing) continue;
          const ingredientCost = Math.round(ing.cost * ri.qty);
          const shrinkCost = Math.round(ingredientCost * ri.shrinkageRate);
          baseCost += ingredientCost;
          shrinkageCost += shrinkCost;
          recipeItemData.push({ ingredientId: ing.id, qty: ri.qty, costPerUnit: ing.cost, ingredientCost, shrinkCost });
        }

        const totalCost = baseCost + shrinkageCost;

        const recipeId = await ctx.db.insert('item_recipes', {
          restaurant_id: restaurantId, item_id: arrozABandaId,
          name: 'Arroz a Banda',
          yield_quantity: 1, yield_unit: 'portion',
          base_cost: baseCost, shrinkage_cost: shrinkageCost, total_cost: totalCost,
          version: 1, is_active: true,
          created_at: now, updated_at: now,
        });

        for (let ri = 0; ri < recipeItemData.length; ri++) {
          const r = recipeItemData[ri];
          await ctx.db.insert('item_recipe_items', {
            recipe_id: recipeId, ingredient_id: r.ingredientId,
            quantity: r.qty, cost_at_time: r.costPerUnit,
            ingredient_cost: r.ingredientCost, shrinkage_cost: r.shrinkCost,
            total_cost: r.ingredientCost + r.shrinkCost,
            sort_order: ri + 1,
            created_at: now, updated_at: now,
          });
        }

        // Update item with recipe flag
        await ctx.db.patch(arrozABandaId, { has_recipe: true });
        await updateRecipeAndItemCosts(ctx, recipeId);

        console.log(`  Arroz a Banda recipe: cost €${(totalCost / 100).toFixed(2)} (${recipeItemData.length} ingredients)`);
      }
    }

    console.log('Enrichment complete!');
    return { success: true };
  },
});
