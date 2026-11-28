"use client";

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useMutation } from "convex/react";
import { Id } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { categoryOptionGroupsApi } from "./core";

export function useLinkOptionToItem() {
  const linkOption = useMutation(categoryOptionGroupsApi?.linkOptionToItem);

  return {
    mutate: async (input: {
      itemId: string;
      optionId: string;
      priceAdjustmentOverride?: number;
      isDefaultOverride?: boolean;
      maxQuantityOverride?: number;
      sortOrderOverride?: number;
    }) => {
      try {
        const result = await linkOption({
          itemId: input.itemId as Id<"items">,
          optionId: input.optionId as Id<"item_options">,
          priceAdjustmentOverride: input.priceAdjustmentOverride,
          isDefaultOverride: input.isDefaultOverride,
          maxQuantityOverride: input.maxQuantityOverride,
          sortOrderOverride: input.sortOrderOverride,
        });
        toast.success(msg("Opción vinculada al artículo"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al vincular opción: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      itemId: string;
      optionId: string;
      priceAdjustmentOverride?: number;
      isDefaultOverride?: boolean;
      maxQuantityOverride?: number;
      sortOrderOverride?: number;
    }) => {
      return linkOption({
        itemId: input.itemId as Id<"items">,
        optionId: input.optionId as Id<"item_options">,
        priceAdjustmentOverride: input.priceAdjustmentOverride,
        isDefaultOverride: input.isDefaultOverride,
        maxQuantityOverride: input.maxQuantityOverride,
        sortOrderOverride: input.sortOrderOverride,
      });
    },
  };
}

export function useUnlinkOptionFromItem() {
  const unlinkOption = useMutation(categoryOptionGroupsApi?.unlinkOptionFromItem);

  return {
    mutate: async (input: { itemId: string; optionId: string }) => {
      try {
        const result = await unlinkOption({
          itemId: input.itemId as Id<"items">,
          optionId: input.optionId as Id<"item_options">,
        });
        toast.success(msg("Opción desvinculada del artículo"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al desvincular opción: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { itemId: string; optionId: string }) => {
      return unlinkOption({
        itemId: input.itemId as Id<"items">,
        optionId: input.optionId as Id<"item_options">,
      });
    },
  };
}

export function useBulkLinkOptionsToItem() {
  const bulkLink = useMutation(categoryOptionGroupsApi?.bulkLinkOptionsToItem);

  return {
    mutate: async (input: { itemId: string; optionIds: string[] }) => {
      try {
        const result = await bulkLink({
          itemId: input.itemId as Id<"items">,
          optionIds: input.optionIds as Id<"item_options">[],
        });
        const linkedCount = result.linked?.length ?? 0;
        const skippedCount = result.skipped?.length ?? 0;
        if (linkedCount > 0) {
          toast.success(msg("{linkedCount} opciones vinculadas", { linkedCount }));
        }
        if (skippedCount > 0) {
          toast.info(msg("{skippedCount} opciones omitidas (ya vinculadas o no válidas)", { skippedCount }));
        }
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al vincular opciones: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { itemId: string; optionIds: string[] }) => {
      return bulkLink({
        itemId: input.itemId as Id<"items">,
        optionIds: input.optionIds as Id<"item_options">[],
      });
    },
  };
}

export function useUpdateLinkOverrides() {
  const updateOverrides = useMutation(categoryOptionGroupsApi?.updateLinkOverrides);

  return {
    mutate: async (input: {
      itemId: string;
      optionId: string;
      priceAdjustmentOverride?: number | null;
      isDefaultOverride?: boolean | null;
      maxQuantityOverride?: number | null;
      sortOrderOverride?: number | null;
    }) => {
      try {
        const result = await updateOverrides({
          itemId: input.itemId as Id<"items">,
          optionId: input.optionId as Id<"item_options">,
          priceAdjustmentOverride: input.priceAdjustmentOverride,
          isDefaultOverride: input.isDefaultOverride,
          maxQuantityOverride: input.maxQuantityOverride,
          sortOrderOverride: input.sortOrderOverride,
        });
        toast.success(msg("Personalización actualizada"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar personalización: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      itemId: string;
      optionId: string;
      priceAdjustmentOverride?: number | null;
      isDefaultOverride?: boolean | null;
      maxQuantityOverride?: number | null;
      sortOrderOverride?: number | null;
    }) => {
      return updateOverrides({
        itemId: input.itemId as Id<"items">,
        optionId: input.optionId as Id<"item_options">,
        priceAdjustmentOverride: input.priceAdjustmentOverride,
        isDefaultOverride: input.isDefaultOverride,
        maxQuantityOverride: input.maxQuantityOverride,
        sortOrderOverride: input.sortOrderOverride,
      });
    },
  };
}
