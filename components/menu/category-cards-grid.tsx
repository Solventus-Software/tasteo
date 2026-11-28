"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ImageIcon, ChevronLeft, FolderOpen, Plus } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"

type CategoryWithItems = Doc<"categories"> & {
  items?: Doc<"items">[]
  translations?: Doc<"categories_translations">[]
  subcategories?: CategoryWithItems[]
}

interface CategoryCardsGridProps {
  categories: CategoryWithItems[]
  onSelectCategory: (categoryId: string) => void
  expandedParentId?: string | null
  onExpandedParentChange?: (parentId: string | null) => void
}

function CategoryPlaceholder() {
  const t = useTranslations("menu.items")
  return (
    <div className="flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-[var(--color-muted)] dark:to-[var(--color-muted)] w-full h-full">
      <div className="flex flex-col items-center text-gray-400 dark:text-muted-foreground gap-3">
        <ImageIcon className="h-12 w-12" />
        <span className="text-sm font-medium">{t("noImage")}</span>
      </div>
    </div>
  )
}

function CategoryCard({
  category,
  itemCount,
  subcategoryCount,
  onClick,
  t,
}: {
  category: CategoryWithItems
  itemCount: number
  subcategoryCount: number
  onClick: () => void
  t: ReturnType<typeof useTranslations>
}) {
  return (
    <Card
      className={`group overflow-hidden rounded-2xl transition-all duration-300 hover:shadow-2xl relative p-3 gap-0 cursor-pointer ${
        !category.is_active ? "opacity-60" : ""
      }`}
      onClick={onClick}
    >
      {/* Image Section */}
      <div className="relative aspect-[4/3] overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] rounded-xl">
        {category.image_url ? (
          <Image
            src={category.image_url}
            alt={category.name}
            className="object-cover w-full h-full"
            width={400}
            height={300}
          />
        ) : (
          <CategoryPlaceholder />
        )}

        {/* Item count badge */}
        <div className="absolute top-3 right-3">
          <Badge className="bg-black/60 text-white hover:bg-black/60 backdrop-blur-sm">
            {itemCount} {itemCount === 1 ? t("categories.product") : t("categories.products")}
          </Badge>
        </div>

        {/* Subcategory indicator */}
        {subcategoryCount > 0 && (
          <div className="absolute bottom-3 left-3">
            <Badge className="bg-white/80 dark:bg-black/60 text-gray-700 dark:text-white hover:bg-white/80 dark:hover:bg-black/60 backdrop-blur-sm gap-1">
              <FolderOpen className="h-3 w-3" />
              {subcategoryCount} {subcategoryCount === 1 ? t("categories.subcategory") : t("categories.subcategories")}
            </Badge>
          </div>
        )}

        {/* Inactive badge */}
        {!category.is_active && (
          <div className="absolute top-3 left-3">
            <Badge className="bg-red-500/90 text-white hover:bg-red-500/90 backdrop-blur-sm">
              {t("categories.status.inactive")}
            </Badge>
          </div>
        )}
      </div>

      {/* Name and Description */}
      <div className="px-1 py-3">
        <h3 className="font-semibold text-lg text-gray-900 dark:text-foreground mb-1 truncate">
          {category.name}
        </h3>
        {category.description && (
          <p className="text-sm text-gray-500 dark:text-muted-foreground line-clamp-2">
            {category.description}
          </p>
        )}
      </div>
    </Card>
  )
}

export function CategoryCardsGrid({ categories, onSelectCategory, expandedParentId, onExpandedParentChange }: CategoryCardsGridProps) {
  const t = useTranslations("menu")
  const [internalExpandedId, setInternalExpandedId] = useState<string | null>(null)

  // Use controlled state if provided, otherwise use internal state
  const activeExpandedId = expandedParentId !== undefined ? expandedParentId : internalExpandedId
  const expandedParent = activeExpandedId ? categories.find(c => c._id === activeExpandedId) ?? null : null

  const setExpandedParent = (cat: CategoryWithItems | null) => {
    const newId = cat?._id ?? null
    if (onExpandedParentChange) {
      onExpandedParentChange(newId)
    } else {
      setInternalExpandedId(newId)
    }
  }

  if (categories.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-gray-600 dark:text-muted-foreground mb-2">{t("categories.noCategories")}</p>
          <p className="text-gray-500 dark:text-muted-foreground text-sm">{t("categories.createFirst")}</p>
          <Button asChild className="mt-5">
            <Link href="/dashboard/categories?action=create">
              <Plus className="mr-2 h-4 w-4" />
              {t("categories.add")}
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  // Subcategory drill-down view
  if (expandedParent) {
    const directItemCount = expandedParent.items?.length ?? 0
    const subcategories = expandedParent.subcategories ?? []

    return (
      <div className="space-y-4">
        {/* Back header */}
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setExpandedParent(null)}
            className="rounded-full"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-foreground">
              {expandedParent.name}
            </h2>
            <button
              onClick={() => setExpandedParent(null)}
              className="text-sm text-gray-500 dark:text-muted-foreground hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
            >
              {t("items.backToCategories")}
            </button>
          </div>
        </div>

        {/* Show "All items" card if parent has direct items */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {directItemCount > 0 && (
            <Card
              className="group overflow-hidden rounded-2xl transition-all duration-300 hover:shadow-2xl relative p-3 gap-0 cursor-pointer border-primary/30 bg-primary/[0.02]"
              onClick={() => onSelectCategory(expandedParent._id)}
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] rounded-xl">
                {expandedParent.image_url ? (
                  <Image
                    src={expandedParent.image_url}
                    alt={expandedParent.name}
                    className="object-cover w-full h-full"
                    width={400}
                    height={300}
                  />
                ) : (
                  <CategoryPlaceholder />
                )}
                <div className="absolute top-3 right-3">
                  <Badge className="bg-black/60 text-white hover:bg-black/60 backdrop-blur-sm">
                    {directItemCount} {directItemCount === 1 ? t("categories.product") : t("categories.products")}
                  </Badge>
                </div>
              </div>
              <div className="px-1 py-3">
                <h3 className="font-semibold text-lg text-gray-900 dark:text-foreground mb-1 truncate">
                  {expandedParent.name}
                </h3>
              </div>
            </Card>
          )}

          {/* Subcategory cards */}
          {subcategories.map((sub) => {
            const subItemCount = sub.items?.length ?? 0
            return (
              <CategoryCard
                key={sub._id}
                category={sub}
                itemCount={subItemCount}
                subcategoryCount={0}
                onClick={() => onSelectCategory(sub._id)}
                t={t}
              />
            )
          })}
        </div>
      </div>
    )
  }

  // Top-level categories view
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {categories.map((category) => {
        const directItemCount = category.items?.length ?? 0
        const subcategoryItemCount = (category.subcategories || []).reduce((sum, sub) => sum + (sub.items?.length ?? 0), 0)
        const itemCount = directItemCount + subcategoryItemCount
        const subcategoryCount = category.subcategories?.length ?? 0
        const hasSubcategories = subcategoryCount > 0

        return (
          <CategoryCard
            key={category._id}
            category={category}
            itemCount={itemCount}
            subcategoryCount={subcategoryCount}
            onClick={() => {
              if (hasSubcategories) {
                setExpandedParent(category)
              } else {
                onSelectCategory(category._id)
              }
            }}
            t={t}
          />
        )
      })}
    </div>
  )
}
