"use client";

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useMutation } from "convex/react";
import { Id } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { categoryOptionGroupsApi } from "./core";

export function useCreateCategoryGroup() {
  const createGroup = useMutation(categoryOptionGroupsApi?.createCategoryGroup);

  return {
    mutate: async (input: {
      categoryId: string;
      name: string;
      description?: string;
      minSelections?: number;
      maxSelections?: number;
      sortOrder?: number;
    }) => {
      try {
        const result = await createGroup({
          categoryId: input.categoryId as Id<"categories">,
          name: input.name,
          description: input.description,
          minSelections: input.minSelections,
          maxSelections: input.maxSelections,
          sortOrder: input.sortOrder,
        });
        toast.success(msg("Grupo de opciones creado exitosamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al crear grupo de opciones: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      categoryId: string;
      name: string;
      description?: string;
      minSelections?: number;
      maxSelections?: number;
      sortOrder?: number;
    }) => {
      return createGroup({
        categoryId: input.categoryId as Id<"categories">,
        name: input.name,
        description: input.description,
        minSelections: input.minSelections,
        maxSelections: input.maxSelections,
        sortOrder: input.sortOrder,
      });
    },
  };
}

export function useUpdateCategoryGroup() {
  const updateGroup = useMutation(categoryOptionGroupsApi?.updateCategoryGroup);

  return {
    mutate: async (input: {
      groupId: string;
      name?: string;
      description?: string;
      minSelections?: number;
      maxSelections?: number;
      sortOrder?: number;
      isActive?: boolean;
    }) => {
      try {
        const result = await updateGroup({
          groupId: input.groupId as Id<"item_option_groups">,
          name: input.name,
          description: input.description,
          minSelections: input.minSelections,
          maxSelections: input.maxSelections,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        });
        toast.success(msg("Grupo de opciones actualizado"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar grupo: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      groupId: string;
      name?: string;
      description?: string;
      minSelections?: number;
      maxSelections?: number;
      sortOrder?: number;
      isActive?: boolean;
    }) => {
      return updateGroup({
        groupId: input.groupId as Id<"item_option_groups">,
        name: input.name,
        description: input.description,
        minSelections: input.minSelections,
        maxSelections: input.maxSelections,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      });
    },
  };
}

export function useDeleteCategoryGroup() {
  const deleteGroup = useMutation(categoryOptionGroupsApi?.deleteCategoryGroup);

  return {
    mutate: async (input: { groupId: string }) => {
      try {
        const result = await deleteGroup({
          groupId: input.groupId as Id<"item_option_groups">,
        });
        toast.success(msg("Grupo de opciones eliminado"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al eliminar grupo: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { groupId: string }) => {
      return deleteGroup({
        groupId: input.groupId as Id<"item_option_groups">,
      });
    },
  };
}
