import { Id } from "@/convex/_generated/dataModel";

export interface LocalOption {
  _id: string;
  option_group_id: Id<"item_option_groups">;
  name: string;
  description?: string;
  price_adjustment: number;
  is_default: boolean;
  is_available: boolean;
  max_quantity: number;
  sort_order: number;
  isTemp?: boolean;
  has_recipe?: boolean;
  calculated_cost?: number;
}

export interface LocalOptionGroup {
  _id: string;
  category_id: Id<"categories">;
  restaurant_id?: Id<"restaurants">;
  name: string;
  description?: string;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  is_active: boolean;
  options: LocalOption[];
  isTemp?: boolean;
}
