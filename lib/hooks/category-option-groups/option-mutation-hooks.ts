"use client";

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useMutation } from "convex/react";
import { Id } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { categoryOptionGroupsApi } from "./core";

export function useAddOptionToGroup() {
  const addOption = useMutation(categoryOptionGroupsApi?.addOptionToGroup);

  return {
    mutate: async (input: {
      groupId: string;
      name: string;
      description?: string;
      priceAdjustment?: number;
      isDefault?: boolean;
      maxQuantity?: number;
      sortOrder?: number;
    }) => {
      try {
        const result = await addOption({
          groupId: input.groupId as Id<"item_option_groups">,
          name: input.name,
          description: input.description,
          priceAdjustment: input.priceAdjustment,
          isDefault: input.isDefault,
          maxQuantity: input.maxQuantity,
          sortOrder: input.sortOrder,
        });
        toast.success(msg("Opción añadida exitosamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al añadir opción: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      groupId: string;
      name: string;
      description?: string;
      priceAdjustment?: number;
      isDefault?: boolean;
      maxQuantity?: number;
      sortOrder?: number;
    }) => {
      return addOption({
        groupId: input.groupId as Id<"item_option_groups">,
        name: input.name,
        description: input.description,
        priceAdjustment: input.priceAdjustment,
        isDefault: input.isDefault,
        maxQuantity: input.maxQuantity,
        sortOrder: input.sortOrder,
      });
    },
  };
}

export function useUpdateOption() {
  const updateOption = useMutation(categoryOptionGroupsApi?.updateOption);

  return {
    mutate: async (input: {
      optionId: string;
      name?: string;
      description?: string;
      priceAdjustment?: number;
      isDefault?: boolean;
      isAvailable?: boolean;
      maxQuantity?: number;
      sortOrder?: number;
    }) => {
      try {
        const result = await updateOption({
          optionId: input.optionId as Id<"item_options">,
          name: input.name,
          description: input.description,
          priceAdjustment: input.priceAdjustment,
          isDefault: input.isDefault,
          isAvailable: input.isAvailable,
          maxQuantity: input.maxQuantity,
          sortOrder: input.sortOrder,
        });
        toast.success(msg("Opción actualizada"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar opción: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      optionId: string;
      name?: string;
      description?: string;
      priceAdjustment?: number;
      isDefault?: boolean;
      isAvailable?: boolean;
      maxQuantity?: number;
      sortOrder?: number;
    }) => {
      return updateOption({
        optionId: input.optionId as Id<"item_options">,
        name: input.name,
        description: input.description,
        priceAdjustment: input.priceAdjustment,
        isDefault: input.isDefault,
        isAvailable: input.isAvailable,
        maxQuantity: input.maxQuantity,
        sortOrder: input.sortOrder,
      });
    },
  };
}

export function useDeleteOption() {
  const deleteOption = useMutation(categoryOptionGroupsApi?.deleteOption);

  return {
    mutate: async (input: { optionId: string }) => {
      try {
        const result = await deleteOption({
          optionId: input.optionId as Id<"item_options">,
        });
        toast.success(msg("Opción eliminada"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al eliminar opción: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { optionId: string }) => {
      return deleteOption({
        optionId: input.optionId as Id<"item_options">,
      });
    },
  };
}
