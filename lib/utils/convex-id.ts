import type { Id, TableNames } from "@/convex/_generated/dataModel";
import type { SystemTableNames } from "convex/server";

const CONVEX_ID_PATTERN = /^[a-z0-9]{32}$/;

function normalizeConvexId(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return CONVEX_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

export function toConvexId<TableName extends TableNames | SystemTableNames>(
  value: string | null | undefined
): Id<TableName> | undefined {
  const normalized = normalizeConvexId(value);
  return normalized ? (normalized as Id<TableName>) : undefined;
}
