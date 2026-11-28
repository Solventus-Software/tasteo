import {
  action as generatedAction,
  httpAction as generatedHttpAction,
  internalAction as generatedInternalAction,
  internalMutation as generatedInternalMutation,
  internalQuery as generatedInternalQuery,
  mutation as generatedMutation,
  query as generatedQuery,
  type MutationCtx as GeneratedMutationCtx,
} from "../_generated/server";
import type { Id } from "../_generated/dataModel";

type MutationSource = "public" | "internal";
type MutationOperation = "insert" | "patch" | "replace" | "delete";
type AnyRecord = Record<string, unknown>;

const DB_TRANSACTION_LOG_TABLE = "restaurant_db_transaction_logs";
const DB_TRANSACTION_LOGGING_FLAG = "db_transaction_logging_enabled";
const UNKNOWN_TABLE_NAME = "unknown";
const MAX_RESTAURANT_RESOLUTION_DEPTH = 4;

const REFERENCE_FIELD_TABLE_HINTS: Record<string, string> = {
  action_card_id: "restaurant_action_cards",
  category_id: "categories",
  course_id: "menu_courses",
  ingredient_id: "ingredients",
  invitation_id: "staff_invitations",
  invoice_id: "invoices",
  item_id: "items",
  item_option_id: "item_options",
  menu_course_id: "menu_courses",
  menu_item_id: "items",
  option_group_id: "item_option_groups",
  option_id: "item_options",
  order_id: "orders",
  order_item_id: "order_items",
  order_structured_menu_id: "order_structured_menus",
  payment_transaction_id: "session_payment_transactions",
  policy_id: "retention_policies",
  primary_session_id: "table_sessions",
  request_id: "data_subject_requests",
  restaurant_id: "restaurants",
  section_id: "restaurant_sections",
  session_id: "table_sessions",
  split_plan_id: "session_split_plans",
  structured_menu_id: "structured_menus",
  supplier_id: "suppliers",
  table_id: "restaurant_tables",
  table_session_id: "table_sessions",
  transaction_id: "session_payment_transactions",
  user_id: "users",
};

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toIdString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeReferenceFieldName(field: string): string {
  if (field === "_id") {
    return field;
  }

  return field.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function sanitizeForAudit(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function annotateDocument(
  tableName: string,
  doc: unknown,
  idToTable: Map<string, string>,
  idToRestaurant: Map<string, Id<"restaurants">>
) {
  if (!isRecord(doc)) return;

  const id = toIdString(doc._id);
  if (id) {
    idToTable.set(id, tableName);
    if (tableName === "restaurants") {
      idToRestaurant.set(id, id as Id<"restaurants">);
    }
  }

  const restaurantId = toIdString(doc.restaurant_id);
  if (id && restaurantId) {
    idToRestaurant.set(id, restaurantId as Id<"restaurants">);
  }
}

function annotateResult(
  tableName: string,
  result: unknown,
  idToTable: Map<string, string>,
  idToRestaurant: Map<string, Id<"restaurants">>
) {
  if (Array.isArray(result)) {
    for (const item of result) {
      annotateDocument(tableName, item, idToTable, idToRestaurant);
    }
    return;
  }

  if (isRecord(result) && Array.isArray(result.page)) {
    for (const item of result.page) {
      annotateDocument(tableName, item, idToTable, idToRestaurant);
    }
    return;
  }

  annotateDocument(tableName, result, idToTable, idToRestaurant);
}

function wrapQueryBuilder(
  queryBuilder: unknown,
  tableName: string,
  idToTable: Map<string, string>,
  idToRestaurant: Map<string, Id<"restaurants">>
): unknown {
  if (!queryBuilder || typeof queryBuilder !== "object") {
    return queryBuilder;
  }

  return new Proxy(queryBuilder as AnyRecord, {
    get(target, prop, receiver) {
      const rawValue = Reflect.get(target, prop, receiver);
      if (typeof rawValue !== "function") {
        return rawValue;
      }

      return (...args: unknown[]) => {
        const result = rawValue.apply(target, args);

        if (result && typeof (result as Promise<unknown>).then === "function") {
          return (result as Promise<unknown>).then((resolved) => {
            annotateResult(tableName, resolved, idToTable, idToRestaurant);
            return resolved;
          });
        }

        if (result && typeof result === "object") {
          return wrapQueryBuilder(result, tableName, idToTable, idToRestaurant);
        }

        return result;
      };
    },
  });
}

function collectIdsFromArgs(
  value: unknown,
  validator: unknown,
  idToTable: Map<string, string>
) {
  if (!validator || !isRecord(validator)) return;
  if (validator.isConvexValidator !== true) return;

  const kind = validator.kind;

  if (kind === "id") {
    const idValue = toIdString(value);
    const tableName = toIdString(validator.tableName);
    if (idValue && tableName) {
      idToTable.set(idValue, tableName);
    }
    return;
  }

  if (kind === "object" && isRecord(validator.fields) && isRecord(value)) {
    for (const [fieldName, fieldValidator] of Object.entries(validator.fields)) {
      collectIdsFromArgs(value[fieldName], fieldValidator, idToTable);
    }
    return;
  }

  if (kind === "array" && Array.isArray(value)) {
    for (const item of value) {
      collectIdsFromArgs(item, validator.element, idToTable);
    }
    return;
  }

  if (kind === "union" && Array.isArray(validator.members)) {
    for (const member of validator.members) {
      collectIdsFromArgs(value, member, idToTable);
    }
    return;
  }

  if (kind === "record" && isRecord(value)) {
    for (const item of Object.values(value)) {
      collectIdsFromArgs(item, validator.values, idToTable);
    }
  }
}

function extractForeignIdCandidates(value: unknown): Array<{ field: string; id: string }> {
  if (!isRecord(value)) return [];

  const candidates: Array<{ field: string; id: string }> = [];
  for (const [field, fieldValue] of Object.entries(value)) {
    const id = toIdString(fieldValue);
    if (!id) continue;
    const normalizedField = normalizeReferenceFieldName(field);

    if (normalizedField === "_id" || normalizedField in REFERENCE_FIELD_TABLE_HINTS) {
      candidates.push({ field: normalizedField, id });
    }
  }
  return candidates;
}

function normalizeKnownId(
  db: GeneratedMutationCtx["db"],
  table: string | undefined,
  id: string
): Id<any> | null {
  if (table) return db.normalizeId(table as any, id);
  for (const candidate of new Set(Object.values(REFERENCE_FIELD_TABLE_HINTS))) {
    const normalized = db.normalizeId(candidate as any, id);
    if (normalized) return normalized;
  }
  return null;
}

async function resolveRestaurantIdForValue(
  db: GeneratedMutationCtx["db"],
  value: unknown,
  idToTable: Map<string, string>,
  idToRestaurant: Map<string, Id<"restaurants">>,
  depth: number,
  visitedIds: Set<string>
): Promise<Id<"restaurants"> | null> {
  if (depth > MAX_RESTAURANT_RESOLUTION_DEPTH) {
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = await resolveRestaurantIdForValue(
        db,
        item,
        idToTable,
        idToRestaurant,
        depth + 1,
        visitedIds
      );
      if (nested) return nested;
    }
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const directRestaurantId = toIdString(value.restaurant_id);
  if (directRestaurantId) {
    const restaurantId = db.normalizeId("restaurants", directRestaurantId);
    if (restaurantId) return restaurantId;
  }

  for (const { field, id } of extractForeignIdCandidates(value)) {
    if (visitedIds.has(id)) continue;

    const cachedRestaurant = idToRestaurant.get(id);
    if (cachedRestaurant) {
      return cachedRestaurant;
    }

    const knownTable = idToTable.get(id) ?? REFERENCE_FIELD_TABLE_HINTS[field];
    // Stripe, Clerk and Svix ids travel under the same field names ("invoiceId",
    // "sessionId"): only an id of the expected table may reach `db.get`.
    const documentId = normalizeKnownId(db, knownTable, id);
    visitedIds.add(id);
    if (!documentId) continue;

    if (knownTable === "restaurants") {
      const restaurantId = documentId as Id<"restaurants">;
      idToRestaurant.set(id, restaurantId);
      return restaurantId;
    }

    const relatedDoc = await db.get(documentId);
    if (!relatedDoc) {
      continue;
    }

    if (knownTable) {
      annotateDocument(knownTable, relatedDoc, idToTable, idToRestaurant);
    }

    const nested = await resolveRestaurantIdForValue(
      db,
      relatedDoc,
      idToTable,
      idToRestaurant,
      depth + 1,
      visitedIds
    );
    if (nested) {
      idToRestaurant.set(id, nested);
      return nested;
    }
  }

  return null;
}

async function resolveActor(
  ctx: GeneratedMutationCtx
): Promise<{ subject?: string; userId?: Id<"users"> }> {
  try {
    const identity = await ctx.auth.getUserIdentity();
    const subject = toIdString(identity?.subject ?? null) ?? undefined;
    if (!subject) {
      return {};
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", subject))
      .unique();

    return {
      subject,
      userId: user?._id,
    };
  } catch {
    return {};
  }
}

function createAuditedMutationHandler(
  originalHandler: (ctx: GeneratedMutationCtx, args: unknown) => Promise<unknown>,
  source: MutationSource,
  argsValidator: unknown
) {
  return async (ctx: GeneratedMutationCtx, args: unknown) => {
    const rawDb = ctx.db;
    const idToTable = new Map<string, string>();
    const idToRestaurant = new Map<string, Id<"restaurants">>();
    collectIdsFromArgs(args, argsValidator, idToTable);
    for (const [id, tableName] of idToTable.entries()) {
      if (tableName === "restaurants") {
        idToRestaurant.set(id, id as Id<"restaurants">);
      }
    }

    const scopedRestaurantId = await resolveRestaurantIdForValue(
      rawDb,
      args,
      idToTable,
      idToRestaurant,
      0,
      new Set<string>()
    );

    if (!scopedRestaurantId) {
      return originalHandler(ctx, args);
    }

    const restaurantDoc = await rawDb.get(scopedRestaurantId);
    if (!(restaurantDoc as AnyRecord | null)?.[DB_TRANSACTION_LOGGING_FLAG]) {
      return originalHandler(ctx, args);
    }

    const { subject, userId } = await resolveActor(ctx);

    const transactionId = `${source}:${Date.now()}:${subject ?? "system"}`;
    let operationIndex = 0;

    const writeAuditLog = async (input: {
      operation: MutationOperation;
      tableName: string;
      documentId?: string | null;
      payload?: unknown;
      before?: unknown;
      after?: unknown;
    }) => {
      if (input.tableName === DB_TRANSACTION_LOG_TABLE) {
        return;
      }

      const operationRestaurantId =
        (input.documentId ? idToRestaurant.get(input.documentId) ?? null : null) ??
        scopedRestaurantId ??
        null;

      if (!operationRestaurantId) {
        return;
      }

      operationIndex += 1;

      await rawDb.insert(DB_TRANSACTION_LOG_TABLE as any, {
        restaurant_id: operationRestaurantId,
        mutation_source: source,
        transaction_id: transactionId,
        operation_index: operationIndex,
        operation: input.operation,
        table_name: input.tableName,
        document_id: input.documentId ?? undefined,
        actor_user_id: userId,
        actor_subject: subject,
        payload: sanitizeForAudit(input.payload),
        before: sanitizeForAudit(input.before),
        after: sanitizeForAudit(input.after),
        created_at: Date.now(),
      });
    };

    const auditedDb = new Proxy(rawDb as unknown as AnyRecord, {
      get(target, prop, receiver) {
        if (prop === "query") {
          return (tableName: string) => {
            const rawQuery = (target.query as (table: string) => unknown).call(target, tableName);
            return wrapQueryBuilder(rawQuery, tableName, idToTable, idToRestaurant);
          };
        }

        if (prop === "get") {
          return async (id: Id<any>) => {
            const doc = await (target.get as (id: Id<any>) => Promise<unknown>).call(target, id);
            const idString = String(id);
            const knownTable = idToTable.get(idString);
            if (knownTable) {
              annotateDocument(knownTable, doc, idToTable, idToRestaurant);
            }
            return doc;
          };
        }

        if (prop === "insert") {
          return async (tableName: string, value: unknown) => {
            const insertedId = await (target.insert as (table: string, value: unknown) => Promise<Id<any>>).call(
              target,
              tableName,
              value
            );

            const idString = String(insertedId);
            idToTable.set(idString, tableName);
            if (tableName === "restaurants") {
              idToRestaurant.set(idString, insertedId as Id<"restaurants">);
            }

            const afterDoc = await rawDb.get(insertedId);
            annotateDocument(tableName, afterDoc, idToTable, idToRestaurant);

            await writeAuditLog({
              operation: "insert",
              tableName,
              documentId: idString,
              payload: value,
              after: afterDoc ?? value,
            });

            return insertedId;
          };
        }

        if (prop === "patch") {
          return async (id: Id<any>, value: unknown) => {
            const documentId = String(id);
            const tableName = idToTable.get(documentId) ?? UNKNOWN_TABLE_NAME;
            const beforeDoc = await rawDb.get(id);

            await (target.patch as (id: Id<any>, value: unknown) => Promise<void>).call(
              target,
              id,
              value
            );

            const afterDoc = await rawDb.get(id);
            await writeAuditLog({
              operation: "patch",
              tableName,
              documentId,
              payload: value,
              before: beforeDoc,
              after: afterDoc,
            });
          };
        }

        if (prop === "replace") {
          return async (id: Id<any>, value: unknown) => {
            const documentId = String(id);
            const tableName = idToTable.get(documentId) ?? UNKNOWN_TABLE_NAME;
            const beforeDoc = await rawDb.get(id);

            await (target.replace as (id: Id<any>, value: unknown) => Promise<void>).call(
              target,
              id,
              value
            );

            const afterDoc = await rawDb.get(id);
            await writeAuditLog({
              operation: "replace",
              tableName,
              documentId,
              payload: value,
              before: beforeDoc,
              after: afterDoc,
            });
          };
        }

        if (prop === "delete") {
          return async (id: Id<any>) => {
            const documentId = String(id);
            const tableName = idToTable.get(documentId) ?? UNKNOWN_TABLE_NAME;
            const beforeDoc = await rawDb.get(id);

            await (target.delete as (id: Id<any>) => Promise<void>).call(target, id);

            await writeAuditLog({
              operation: "delete",
              tableName,
              documentId,
              before: beforeDoc,
            });
          };
        }

        return Reflect.get(target, prop, receiver);
      },
    });

    const auditedCtx = { ...ctx, db: auditedDb } as unknown as GeneratedMutationCtx;
    return originalHandler(auditedCtx, args);
  };
}

function wrapMutationDefinition(definition: unknown, source: MutationSource): unknown {
  if (typeof definition === "function") {
    return createAuditedMutationHandler(
      definition as (ctx: GeneratedMutationCtx, args: unknown) => Promise<unknown>,
      source,
      undefined
    );
  }

  if (!isRecord(definition) || typeof definition.handler !== "function") {
    return definition;
  }

  return {
    ...definition,
    handler: createAuditedMutationHandler(
      definition.handler as (ctx: GeneratedMutationCtx, args: unknown) => Promise<unknown>,
      source,
      definition.args
    ),
  };
}

export const mutation = ((definition: unknown) =>
  generatedMutation(wrapMutationDefinition(definition, "public") as any)) as typeof generatedMutation;

export const internalMutation = ((definition: unknown) =>
  generatedInternalMutation(
    wrapMutationDefinition(definition, "internal") as any
  )) as typeof generatedInternalMutation;

export const query = generatedQuery;
export const internalQuery = generatedInternalQuery;
export const action = generatedAction;
export const internalAction = generatedInternalAction;
export const httpAction = generatedHttpAction;

export type {
  ActionCtx,
  DatabaseReader,
  DatabaseWriter,
  MutationCtx,
  QueryCtx,
} from "../_generated/server";
