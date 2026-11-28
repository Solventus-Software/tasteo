import type { FunctionReturnType } from "convex/server"
import type { api } from "@/convex/_generated/api"
import type { MenuItem } from "@/components/menu/types"

/** Set menu as the register sells it */
export type RegisterMenu = FunctionReturnType<typeof api.menus.getRegisterMenus>[number]

/** Dish chosen for one course of a set menu */
export interface MenuChoice {
  courseId: string
  itemId: string
  name: string
  selectedOptions: { [optionGroupId: string]: string[] }
  optionNames: string[]
}

export interface CartItem {
  menuItem: MenuItem
  quantity: number
  notes?: string
  selectedOptions?: { [optionGroupId: string]: string[] }
  /** Unit price including base item price plus all selected option adjustments */
  unitPrice: number
  /** Custom price in cents for wildcard items */
  customPrice?: number
  /** Preparation zone ID for wildcard items */
  preparationZoneId?: string
  /** Set when the line is a set menu; `menuItem` then only carries its name and price */
  menu?: { definition: RegisterMenu; choices: MenuChoice[] }
}

export type ViewState =
  | "tables"
  | "categories"
  | "items"
  | "item-config"
  | "edit-item"
  | "menus"
  | "menu-config"
