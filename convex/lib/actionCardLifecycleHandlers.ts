import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { requireRestaurantAccess } from "./permissions";

type ActionCardStatus = "pending" | "in_progress" | "completed";
type DbContext = Pick<MutationCtx, "db">;

async function checkAllCardsAndMarkOnboardingComplete(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<void> {
  const allCards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();

  const mainTasks = allCards.filter((c: Doc<"restaurant_action_cards">) => !c.is_sub_task);
  const allCompleted =
    mainTasks.length > 0 &&
    mainTasks.every((c: Doc<"restaurant_action_cards">) => c.status === "completed");

  if (!allCompleted) {
    return;
  }

  const restaurant = await ctx.db.get(restaurantId);
  if (restaurant && restaurant.onboarding_complete !== true) {
    await markOnboardingComplete(ctx, restaurantId);
  }
}

async function getPendingCardByType(
  ctx: DbContext,
  restaurantId: Id<"restaurants">,
  cardType: string
): Promise<Doc<"restaurant_action_cards"> | null> {
  return await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_and_status", (q) =>
      q.eq("restaurant_id", restaurantId).eq("status", "pending")
    )
    .filter((q) => q.eq(q.field("card_type"), cardType))
    .first();
}

async function markCardCompleted(
  ctx: DbContext,
  cardId: Id<"restaurant_action_cards">
): Promise<void> {
  const now = Date.now();
  await ctx.db.patch(cardId, {
    status: "completed",
    completed_at: now,
    updated_at: now,
  });
}

export async function isOnboardingComplete(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return false;
  }

  return restaurant.onboarding_complete === true;
}

export async function markOnboardingComplete(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<void> {
  await ctx.db.patch(restaurantId, {
    onboarding_complete: true,
    updated_at: Date.now(),
  });
}

export async function tryCompleteItemCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "create_first_item");
  if (!card) {
    return false;
  }

  const items = await ctx.db
    .query("items")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .take(1);

  if (items.length === 0) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteCategoryCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "create_category");
  if (!card) {
    return false;
  }

  const categories = await ctx.db
    .query("categories")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .take(1);

  if (categories.length === 0) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteTableCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "tables_setup");
  if (!card) {
    return false;
  }

  const tables = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .take(1);

  if (tables.length === 0) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteRestaurantInfoCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "restaurant_info");
  if (!card) {
    return false;
  }

  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return false;
  }

  const requiredFields = [restaurant.address, restaurant.city, restaurant.phone];
  const allFilled = requiredFields.every((f) => f !== null && f !== undefined && f !== "");

  if (!allFilled) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompletePersonalizationCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "restaurant_personalization");
  if (!card) {
    return false;
  }

  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return false;
  }

  const hasLogo = Boolean(restaurant.logo_url);
  const hasCover = Boolean(restaurant.cover_image_url);

  if (!(hasLogo && hasCover)) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteStripeCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "configure_stripe");
  if (!card) {
    return false;
  }

  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return false;
  }

  const stripeFields = [
    restaurant.stripe_connect_account_id,
    restaurant.stripe_connect_onboarding_complete,
    restaurant.stripe_connect_charges_enabled,
    restaurant.stripe_connect_payouts_enabled,
  ];
  const allConfigured = stripeFields.every(
    (f) => f !== null && f !== undefined && f !== "" && f !== false
  );

  if (!allConfigured) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteFiscalDataCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "fiscal_data");
  if (!card) {
    return false;
  }

  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return false;
  }

  const requiredFields = [
    restaurant.nif,
    restaurant.legal_name,
    restaurant.fiscal_address,
    restaurant.fiscal_city,
    restaurant.fiscal_postal_code,
  ];
  const allFilled = requiredFields.every((f) => f !== null && f !== undefined && f !== "");

  if (!allFilled) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function tryCompleteStructuredMenuCard(
  ctx: DbContext,
  restaurantId: Id<"restaurants">
): Promise<boolean> {
  if (await isOnboardingComplete(ctx, restaurantId)) {
    return false;
  }

  const card = await getPendingCardByType(ctx, restaurantId, "create_structured_menu");
  if (!card) {
    return false;
  }

  const menus = await ctx.db
    .query("structured_menus")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .take(1);

  if (menus.length === 0) {
    return false;
  }

  await markCardCompleted(ctx, card._id);
  await checkAllCardsAndMarkOnboardingComplete(ctx, restaurantId);
  return true;
}

export async function checkCardCompletionHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants"> }
) {
  await requireRestaurantAccess(ctx, args.restaurantId);

  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found",
    });
  }

  const cards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .filter((q) => q.neq(q.field("status"), "completed"))
    .collect();

  const updatedCards: Doc<"restaurant_action_cards">[] = [];
  const now = Date.now();

  for (const card of cards) {
    let newStatus: ActionCardStatus | null = null;

    switch (card.card_type) {
      case "stripe_onboarding":
      case "configure_stripe": {
        const stripeFields = [
          restaurant.stripe_connect_account_id,
          restaurant.stripe_connect_onboarding_complete,
          restaurant.stripe_connect_charges_enabled,
          restaurant.stripe_connect_payouts_enabled,
        ];

        const filledCount = stripeFields.filter(
          (f) => f !== null && f !== undefined && f !== "" && f !== false
        ).length;

        if (filledCount === stripeFields.length) {
          newStatus = "completed";
        } else if (filledCount > 0) {
          newStatus = card.status === "completed" ? "completed" : "in_progress";
        }
        break;
      }

      case "restaurant_info": {
        const requiredFields = [restaurant.address, restaurant.city, restaurant.phone];
        const requiredFilled = requiredFields.filter(
          (f) => f !== null && f !== undefined && f !== ""
        ).length;

        if (requiredFilled === requiredFields.length) {
          newStatus = "completed";
        } else if (requiredFilled > 0) {
          newStatus = card.status === "completed" ? "completed" : "in_progress";
        }
        break;
      }

      case "restaurant_personalization": {
        const hasLogo = Boolean(restaurant.logo_url);
        const hasCover = Boolean(restaurant.cover_image_url);

        if (hasLogo && hasCover) {
          newStatus = "completed";
        } else if (hasLogo || hasCover) {
          newStatus = card.status === "completed" ? "completed" : "in_progress";
        }
        break;
      }

      case "fiscal_data": {
        const fiscalFields = [
          restaurant.nif,
          restaurant.legal_name,
          restaurant.fiscal_address,
          restaurant.fiscal_city,
          restaurant.fiscal_postal_code,
        ];

        const filledCount = fiscalFields.filter(
          (f) => f !== null && f !== undefined && f !== ""
        ).length;

        if (filledCount === fiscalFields.length) {
          newStatus = "completed";
        } else if (filledCount > 0) {
          newStatus = card.status === "completed" ? "completed" : "in_progress";
        }
        break;
      }

      case "menu_items":
      case "create_first_item": {
        const items = await ctx.db
          .query("items")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .take(1);

        if (items.length > 0) {
          newStatus = "completed";
        }
        break;
      }

      case "create_category": {
        const categories = await ctx.db
          .query("categories")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .take(1);

        if (categories.length > 0) {
          newStatus = "completed";
        }
        break;
      }

      case "create_structured_menu": {
        const menus = await ctx.db
          .query("structured_menus")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .take(1);

        if (menus.length > 0) {
          newStatus = "completed";
        }
        break;
      }

      case "tables_setup": {
        const tables = await ctx.db
          .query("restaurant_tables")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .take(1);

        if (tables.length > 0) {
          newStatus = "completed";
        }
        break;
      }

      case "add_multiple_tables": {
        const tables = await ctx.db
          .query("restaurant_tables")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .take(2);

        if (tables.length > 1) {
          newStatus = "completed";
        } else if (tables.length === 1) {
          newStatus = card.status === "completed" ? "completed" : "in_progress";
        }
        break;
      }
    }

    if (newStatus && newStatus !== card.status) {
      const updateData: Partial<Doc<"restaurant_action_cards">> = {
        status: newStatus,
        updated_at: now,
      };

      if (newStatus === "completed") {
        updateData.completed_at = now;
      }

      await ctx.db.patch(card._id, updateData);
      const updated = await ctx.db.get(card._id);
      if (updated) {
        updatedCards.push(updated);
      }
    }
  }

  const allCards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();

  const parentCards = allCards.filter((c) => !c.is_sub_task && !c.parent_id);

  for (const parentCard of parentCards) {
    const subTasks = allCards.filter((c) => c.parent_id === parentCard._id);

    if (subTasks.length > 0) {
      const allSubTasksCompleted = subTasks.every((st) => st.status === "completed");

      if (allSubTasksCompleted && parentCard.status !== "completed") {
        await ctx.db.patch(parentCard._id, {
          status: "completed",
          completed_at: now,
          updated_at: now,
        });

        const updated = await ctx.db.get(parentCard._id);
        if (updated) {
          updatedCards.push(updated);
        }
      }
    }
  }

  const finalCards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();

  const mainTasks = finalCards.filter((c) => !c.is_sub_task);
  const allMainTasksCompleted =
    mainTasks.length > 0 && mainTasks.every((c) => c.status === "completed");

  if (allMainTasksCompleted && restaurant.onboarding_complete !== true) {
    await markOnboardingComplete(ctx, args.restaurantId);
  }

  return {
    message: `Checked ${cards.length} cards, updated ${updatedCards.length} cards`,
    updatedCount: updatedCards.length,
  };
}

const DEFAULT_ACTION_CARDS = [
  {
    card_type: "restaurant_info" as const,
    title: "Completa la información del restaurante",
    description: "Añade dirección, teléfono y descripción para tu restaurante.",
    action_text: "Completar",
    action_url: "/dashboard/settings#restaurant?section=info",
    priority: 1,
    group_key: "restaurant_data",
  },
  {
    card_type: "fiscal_data" as const,
    title: "Configura los datos fiscales",
    description: "Añade el NIF/CIF, razón social y dirección fiscal para poder emitir facturas.",
    action_text: "Configurar",
    action_url: "/dashboard/settings#restaurant?section=fiscal",
    priority: 2,
    group_key: "restaurant_data",
  },
  {
    card_type: "restaurant_personalization" as const,
    title: "Personaliza tu restaurante",
    description: "Añade el logo y la imagen de portada de tu restaurante.",
    action_text: "Personalizar",
    action_url: "/dashboard/settings#personalization",
    priority: 3,
    group_key: "restaurant_data",
  },
  {
    card_type: "create_category" as const,
    title: "Crea tu primera categoría",
    description:
      "Organiza tu menú creando categorías como Entrantes, Platos Principales, etc.",
    action_text: "Crear categoría",
    action_url: "/dashboard/categories?action=create",
    priority: 4,
    group_key: "build_menu",
  },
  {
    card_type: "create_first_item" as const,
    title: "Añade tu primer plato",
    description: "Añade un plato a tu menú con nombre, descripción y precio.",
    action_text: "Añadir plato",
    action_url: "/dashboard/items",
    priority: 5,
    group_key: "build_menu",
  },
  {
    card_type: "tables_setup" as const,
    title: "Configura tus mesas",
    description: "Añade las mesas de tu restaurante para gestionar pedidos.",
    action_text: "Configurar mesas",
    action_url: "/dashboard/tables",
    priority: 6,
    group_key: "configure_services",
  },
] as const;

const DEFAULT_ACTION_CARDS_EN: Record<
  string,
  { title: string; description: string; action_text: string }
> = {
  restaurant_info: {
    title: "Complete restaurant information",
    description: "Add address, phone, and description for your restaurant.",
    action_text: "Complete",
  },
  fiscal_data: {
    title: "Configure fiscal data",
    description: "Add your Tax ID, legal name, and fiscal address to issue invoices.",
    action_text: "Configure",
  },
  restaurant_personalization: {
    title: "Personalize your restaurant",
    description: "Add your restaurant logo and cover image.",
    action_text: "Personalize",
  },
  create_category: {
    title: "Create your first category",
    description:
      "Organize your menu by creating categories like Starters, Main Courses, etc.",
    action_text: "Create category",
  },
  create_first_item: {
    title: "Add your first dish",
    description: "Add a dish to your menu with name, description, and price.",
    action_text: "Add dish",
  },
  tables_setup: {
    title: "Set up your tables",
    description: "Add your restaurant tables to manage orders.",
    action_text: "Set up tables",
  },
};

export async function initializeCardsHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants"> }
) {
  await requireRestaurantAccess(ctx, args.restaurantId);

  const now = Date.now();
  const createdCards: Id<"restaurant_action_cards">[] = [];

  const existingCards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .take(1);

  if (existingCards.length > 0) {
    return {
      success: false,
      message: "Action cards already exist for this restaurant",
      createdCount: 0,
      cardIds: [],
    };
  }

  for (const cardData of DEFAULT_ACTION_CARDS) {
    const cardId = await ctx.db.insert("restaurant_action_cards", {
      restaurant_id: args.restaurantId,
      card_type: cardData.card_type,
      title: cardData.title,
      description: cardData.description,
      action_text: cardData.action_text,
      action_url: cardData.action_url,
      priority: cardData.priority,
      group_key: cardData.group_key,
      status: "pending",
      created_at: now,
      updated_at: now,
    });
    createdCards.push(cardId);

    const enTranslation = DEFAULT_ACTION_CARDS_EN[cardData.card_type];
    if (enTranslation) {
      await ctx.db.insert("action_card_translations", {
        action_card_id: cardId,
        language_code: "en",
        title: enTranslation.title,
        description: enTranslation.description,
        action_text: enTranslation.action_text,
        created_at: now,
        updated_at: now,
      });
    }
  }

  return {
    success: true,
    message: `Created ${createdCards.length} action cards`,
    createdCount: createdCards.length,
    cardIds: createdCards,
  };
}

export async function initializeDefaultCardsHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants"> }
) {
  const now = Date.now();
  const createdCards: Id<"restaurant_action_cards">[] = [];

  const existingCards = await ctx.db
    .query("restaurant_action_cards")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .take(1);

  if (existingCards.length > 0) {
    return { createdCount: 0, cardIds: [] };
  }

  for (const cardData of DEFAULT_ACTION_CARDS) {
    const cardId = await ctx.db.insert("restaurant_action_cards", {
      restaurant_id: args.restaurantId,
      card_type: cardData.card_type,
      title: cardData.title,
      description: cardData.description,
      action_text: cardData.action_text,
      action_url: cardData.action_url,
      priority: cardData.priority,
      group_key: cardData.group_key,
      status: "pending",
      created_at: now,
      updated_at: now,
    });
    createdCards.push(cardId);

    const enTranslation = DEFAULT_ACTION_CARDS_EN[cardData.card_type];
    if (enTranslation) {
      await ctx.db.insert("action_card_translations", {
        action_card_id: cardId,
        language_code: "en",
        title: enTranslation.title,
        description: enTranslation.description,
        action_text: enTranslation.action_text,
        created_at: now,
        updated_at: now,
      });
    }
  }

  return {
    createdCount: createdCards.length,
    cardIds: createdCards,
  };
}

export async function migrateActionCardUrlsHandler(ctx: MutationCtx) {
  const now = Date.now();
  let updatedCount = 0;

  const cardsToUpdate = await ctx.db
    .query("restaurant_action_cards")
    .filter((q) =>
      q.and(
        q.or(
          q.eq(q.field("card_type"), "restaurant_info"),
          q.eq(q.field("card_type"), "restaurant_personalization")
        ),
        q.or(
          q.eq(q.field("action_url"), "/dashboard/settings"),
          q.eq(q.field("action_url"), "/dashboard/settings#restaurant#section-info"),
          q.eq(q.field("action_url"), "/dashboard/settings#restaurant/info")
        )
      )
    )
    .collect();

  const newUrl = "/dashboard/settings#restaurant?section=info";

  for (const card of cardsToUpdate) {
    await ctx.db.patch(card._id, {
      action_url: newUrl,
      updated_at: now,
    });
    updatedCount++;
  }

  return {
    updatedCount,
  };
}

export async function migrateStripeToFiscalCardsHandler(ctx: MutationCtx) {
  const now = Date.now();
  let deletedStripeCards = 0;
  let createdFiscalCards = 0;
  let updatedPriorities = 0;

  const restaurants = await ctx.db.query("restaurants").collect();

  for (const restaurant of restaurants) {
    const stripeCards = await ctx.db
      .query("restaurant_action_cards")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .filter((q) =>
        q.or(
          q.eq(q.field("card_type"), "configure_stripe"),
          q.eq(q.field("card_type"), "stripe_onboarding")
        )
      )
      .collect();

    for (const card of stripeCards) {
      const translations = await ctx.db
        .query("action_card_translations")
        .withIndex("by_action_card_id", (q) => q.eq("action_card_id", card._id))
        .collect();

      for (const translation of translations) {
        await ctx.db.delete(translation._id);
      }

      await ctx.db.delete(card._id);
      deletedStripeCards++;
    }

    const existingFiscalCard = await ctx.db
      .query("restaurant_action_cards")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .filter((q) => q.eq(q.field("card_type"), "fiscal_data"))
      .first();

    if (!existingFiscalCard) {
      const cardId = await ctx.db.insert("restaurant_action_cards", {
        restaurant_id: restaurant._id,
        card_type: "fiscal_data",
        title: "Configura los datos fiscales",
        description:
          "Añade el NIF/CIF, razón social y dirección fiscal para poder emitir facturas.",
        action_text: "Configurar",
        action_url: "/dashboard/settings#restaurant?section=fiscal",
        priority: 2,
        group_key: "restaurant_data",
        status: "pending",
        created_at: now,
        updated_at: now,
      });

      await ctx.db.insert("action_card_translations", {
        action_card_id: cardId,
        language_code: "en",
        title: "Configure fiscal data",
        description: "Add your Tax ID, legal name, and fiscal address to issue invoices.",
        action_text: "Configure",
        created_at: now,
        updated_at: now,
      });

      createdFiscalCards++;

      const fiscalFields = [
        restaurant.nif,
        restaurant.legal_name,
        restaurant.fiscal_address,
        restaurant.fiscal_city,
        restaurant.fiscal_postal_code,
      ];
      const allFilled = fiscalFields.every((f) => f !== null && f !== undefined && f !== "");

      if (allFilled) {
        await ctx.db.patch(cardId, {
          status: "completed",
          completed_at: now,
          updated_at: now,
        });
      }
    }

    const allCards = await ctx.db
      .query("restaurant_action_cards")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .collect();

    const cardConfig: Record<string, { priority: number; action_url: string }> = {
      restaurant_info: {
        priority: 1,
        action_url: "/dashboard/settings#restaurant?section=info",
      },
      fiscal_data: {
        priority: 2,
        action_url: "/dashboard/settings#restaurant?section=fiscal",
      },
      restaurant_personalization: {
        priority: 3,
        action_url: "/dashboard/settings#personalization",
      },
      create_category: { priority: 4, action_url: "/dashboard/categories?action=create" },
      create_first_item: { priority: 5, action_url: "/dashboard/items" },
      tables_setup: { priority: 6, action_url: "/dashboard/tables" },
    };

    for (const card of allCards) {
      const config = cardConfig[card.card_type];
      if (!config) {
        continue;
      }

      const needsUpdate =
        card.priority !== config.priority || card.action_url !== config.action_url;
      if (needsUpdate) {
        await ctx.db.patch(card._id, {
          priority: config.priority,
          action_url: config.action_url,
          updated_at: now,
        });
        updatedPriorities++;
      }
    }
  }

  return {
    deletedStripeCards,
    createdFiscalCards,
    updatedPriorities,
    restaurantsProcessed: restaurants.length,
  };
}
