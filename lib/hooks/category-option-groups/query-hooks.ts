"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { Doc, Id } from "@/convex/_generated/dataModel";
import {
  AvailableOption,
  CategoryOptionGroup,
  CategoryOptionGroupWithOptions,
  categoryOptionGroupsApi,
  ItemOptionLink,
  LinkedOption,
} from "./core";

export function useCategoryOptionGroups(
  categoryId: string | undefined,
  includeInactive?: boolean
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    categoryOptionGroupsApi?.getByCategoryId,
    isAuthenticated && categoryId && categoryOptionGroupsApi
      ? {
          categoryId: categoryId as Id<"categories">,
          includeInactive,
        }
      : "skip"
  );

  return {
    groups: (data ?? []) as CategoryOptionGroup[],
    isLoading: data === undefined && !!categoryId && isAuthenticated,
    error: null,
  };
}

export function useCategoryGroupWithOptions(
  groupId: string | undefined,
  includeUnavailable?: boolean
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    categoryOptionGroupsApi?.getGroupWithOptions,
    isAuthenticated && groupId && categoryOptionGroupsApi
      ? {
          groupId: groupId as Id<"item_option_groups">,
          includeUnavailable,
        }
      : "skip"
  );

  return {
    group: (data ?? null) as CategoryOptionGroupWithOptions | null,
    isLoading: data === undefined && !!groupId && isAuthenticated,
    error: null,
  };
}

export function useLinkedOptionsForItem(itemId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    categoryOptionGroupsApi?.getLinkedOptionsForItem,
    isAuthenticated && itemId && categoryOptionGroupsApi
      ? {
          itemId: itemId as Id<"items">,
        }
      : "skip"
  );

  return {
    linkedOptions: (data ?? []) as LinkedOption[],
    isLoading: data === undefined && !!itemId && isAuthenticated,
    error: null,
  };
}

export function useAvailableOptionsForItem(itemId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    categoryOptionGroupsApi?.getAvailableOptionsForItem,
    isAuthenticated && itemId && categoryOptionGroupsApi
      ? {
          itemId: itemId as Id<"items">,
        }
      : "skip"
  );

  return {
    availableOptions: (data ?? []) as AvailableOption[],
    isLoading: data === undefined && !!itemId && isAuthenticated,
    error: null,
  };
}

export function useItemsLinkedToOption(optionId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    categoryOptionGroupsApi?.getItemsLinkedToOption,
    isAuthenticated && optionId && categoryOptionGroupsApi
      ? {
          optionId: optionId as Id<"item_options">,
        }
      : "skip"
  );

  return {
    items: (data ?? []) as Array<Doc<"items"> & { link: ItemOptionLink }>,
    isLoading: data === undefined && !!optionId && isAuthenticated,
    error: null,
  };
}
