"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type QueryDiagnosticsEntry = {
  id: string;
  scope: string;
  queryName: string;
  argsHash: string;
  argsPreview: string;
  isLoading: boolean;
  mountedAt: number;
  lastSeenAt: number;
  lastDataChangeAt: number;
  lastLoadingChangeAt: number;
  dataChanges: number;
  staleAfterMs: number;
};

type UIFieldDiagnosticsEntry = {
  path: string;
  hash: string;
  preview: string;
  firstSeenAt: number;
  lastSeenAt: number;
  lastChangedAt: number;
  changeCount: number;
};

type UIScopeDiagnosticsEntry = {
  scope: string;
  lastSeenAt: number;
  fields: Record<string, UIFieldDiagnosticsEntry>;
};

type DiagnosticsStore = {
  queries: Record<string, QueryDiagnosticsEntry>;
  uiScopes: Record<string, UIScopeDiagnosticsEntry>;
  nextId: number;
  initializedAt: number;
};

type QuerySnapshot = {
  id: string;
  scope: string;
  queryName: string;
  isLoading: boolean;
  ageMs: number;
  unchangedForMs: number;
  dataChanges: number;
  argsPreview: string;
  isStaleCandidate: boolean;
};

type UIFieldSnapshot = {
  path: string;
  preview: string;
  unchangedForMs: number;
  changeCount: number;
  isStaleCandidate: boolean;
};

type UIScopeSnapshot = {
  scope: string;
  fieldCount: number;
  staleFieldCount: number;
  fields: UIFieldSnapshot[];
};

export type DiagnosticsSnapshot = {
  sampledAt: string;
  querySummary: {
    activeCount: number;
    staleCandidateCount: number;
    loadingCount: number;
    byQuery: Array<{ queryName: string; count: number }>;
  };
  queries: QuerySnapshot[];
  uiScopes: UIScopeSnapshot[];
};

declare global {
  interface Window {
    __tasteoDiagnosticsStore?: DiagnosticsStore;
    __tasteoDiagnostics?: {
      dump: () => DiagnosticsSnapshot | null;
      print: () => void;
      enable: () => void;
      disable: () => void;
    };
  }
}

const QUERY_STALE_DEFAULT_MS = 45_000;
const UI_FIELD_STALE_DEFAULT_MS = 60_000;
const MAX_PREVIEW_CHARS = 180;
const MAX_SERIALIZE_DEPTH = 3;
const MAX_SERIALIZE_KEYS = 40;
const MAX_SERIALIZE_ARRAY = 25;

function isDevRuntime() {
  return process.env.NODE_ENV !== "production";
}

function isDiagnosticsEnabled() {
  if (!isDevRuntime() || typeof window === "undefined") return false;
  const hasQueryFlag = new URLSearchParams(window.location.search).has("diagConvex");
  const localFlag = window.localStorage.getItem("tasteo:diag:convex");
  return hasQueryFlag || localFlag === "1";
}

function shorten(text: string, max = MAX_PREVIEW_CHARS) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function normalizeValue(value: unknown, depth = 0): unknown {
  if (depth >= MAX_SERIALIZE_DEPTH) {
    if (Array.isArray(value)) return `[array:${value.length}]`;
    if (value && typeof value === "object") return "[object]";
    return value;
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    const preview = value.slice(0, MAX_SERIALIZE_ARRAY).map((item) => normalizeValue(item, depth + 1));
    if (value.length > preview.length) {
      return [...preview, `[+${value.length - preview.length} more]`];
    }
    return preview;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const selectedKeys = keys.slice(0, MAX_SERIALIZE_KEYS);
    const normalized: Record<string, unknown> = {};
    for (const key of selectedKeys) {
      normalized[key] = normalizeValue(record[key], depth + 1);
    }
    if (keys.length > selectedKeys.length) {
      normalized.__truncatedKeys = keys.length - selectedKeys.length;
    }
    return normalized;
  }

  return String(value);
}

function stableHash(value: unknown) {
  try {
    return JSON.stringify(normalizeValue(value));
  } catch {
    return String(value);
  }
}

function toPreview(value: unknown) {
  return shorten(stableHash(value));
}

function ensureStore(): DiagnosticsStore | null {
  if (!isDiagnosticsEnabled() || typeof window === "undefined") return null;

  if (!window.__tasteoDiagnosticsStore) {
    window.__tasteoDiagnosticsStore = {
      queries: {},
      uiScopes: {},
      nextId: 1,
      initializedAt: Date.now(),
    };
  }

  if (!window.__tasteoDiagnostics) {
    window.__tasteoDiagnostics = {
      dump: () => readDiagnosticsSnapshot(),
      print: () => {
        const snapshot = readDiagnosticsSnapshot();
        if (!snapshot) {
          return;
        }
        console.table(
          snapshot.queries.map((entry) => ({
            query: entry.queryName,
            scope: entry.scope,
            loading: entry.isLoading,
            unchangedMs: entry.unchangedForMs,
            stale: entry.isStaleCandidate,
            changes: entry.dataChanges,
          }))
        );
        for (const scope of snapshot.uiScopes) {
          console.table(
            scope.fields.map((field) => ({
              field: field.path,
              unchangedMs: field.unchangedForMs,
              stale: field.isStaleCandidate,
              changes: field.changeCount,
              value: field.preview,
            }))
          );
        }
      },
      enable: () => {
        window.localStorage.setItem("tasteo:diag:convex", "1");
      },
      disable: () => {
        window.localStorage.removeItem("tasteo:diag:convex");
      },
    };
  }

  return window.__tasteoDiagnosticsStore;
}

function readDiagnosticsSnapshot(): DiagnosticsSnapshot | null {
  const store = ensureStore();
  if (!store) return null;

  const now = Date.now();
  const queryEntries = Object.values(store.queries);
  const queries: QuerySnapshot[] = queryEntries
    .map((entry) => {
      const unchangedForMs = now - entry.lastDataChangeAt;
      const ageMs = now - entry.mountedAt;
      const isStaleCandidate =
        !entry.isLoading &&
        ageMs > entry.staleAfterMs &&
        unchangedForMs > entry.staleAfterMs;

      return {
        id: entry.id,
        scope: entry.scope,
        queryName: entry.queryName,
        isLoading: entry.isLoading,
        ageMs,
        unchangedForMs,
        dataChanges: entry.dataChanges,
        argsPreview: entry.argsPreview,
        isStaleCandidate,
      };
    })
    .sort((a, b) => b.unchangedForMs - a.unchangedForMs);

  const byQueryMap = new Map<string, number>();
  for (const query of queries) {
    byQueryMap.set(query.queryName, (byQueryMap.get(query.queryName) ?? 0) + 1);
  }

  const uiScopes: UIScopeSnapshot[] = Object.values(store.uiScopes).map((scope) => {
    const fields = Object.values(scope.fields)
      .map((field) => {
        const unchangedForMs = now - field.lastChangedAt;
        const isStaleCandidate = unchangedForMs > UI_FIELD_STALE_DEFAULT_MS;
        return {
          path: field.path,
          preview: field.preview,
          unchangedForMs,
          changeCount: field.changeCount,
          isStaleCandidate,
        };
      })
      .sort((a, b) => b.unchangedForMs - a.unchangedForMs);

    const staleFieldCount = fields.filter((field) => field.isStaleCandidate).length;

    return {
      scope: scope.scope,
      fieldCount: fields.length,
      staleFieldCount,
      fields,
    };
  });

  return {
    sampledAt: new Date(now).toISOString(),
    querySummary: {
      activeCount: queries.length,
      staleCandidateCount: queries.filter((query) => query.isStaleCandidate).length,
      loadingCount: queries.filter((query) => query.isLoading).length,
      byQuery: Array.from(byQueryMap.entries())
        .map(([queryName, count]) => ({ queryName, count }))
        .sort((a, b) => b.count - a.count),
    },
    queries,
    uiScopes,
  };
}

type TrackQueryInput = {
  scope?: string;
  queryName: string;
  args: unknown;
  data: unknown;
  isLoading: boolean;
  isSubscribed?: boolean;
  staleAfterMs?: number;
};

export function useTrackConvexQueryDiagnostics({
  scope = "global",
  queryName,
  args,
  data,
  isLoading,
  isSubscribed = true,
  staleAfterMs = QUERY_STALE_DEFAULT_MS,
}: TrackQueryInput) {
  const enabled = isDiagnosticsEnabled();
  const entryIdRef = useRef<string | null>(null);
  const prevDataRef = useRef<unknown>(data);
  const prevLoadingRef = useRef<boolean>(isLoading);
  const argsHash = useMemo(
    () => (enabled ? stableHash(args) : "disabled"),
    [enabled, args]
  );
  const argsPreview = useMemo(
    () => (enabled ? toPreview(args) : "disabled"),
    [enabled, args]
  );

  if (enabled && !entryIdRef.current) {
    const store = ensureStore();
    if (store) {
      entryIdRef.current = `q-${store.nextId++}`;
    }
  }

  useEffect(() => {
    if (!enabled || !entryIdRef.current || !isSubscribed) {
      const id = entryIdRef.current;
      if (id) {
        const cleanupStore = ensureStore();
        if (cleanupStore) {
          delete cleanupStore.queries[id];
        }
      }
      return;
    }
    const store = ensureStore();
    if (!store) return;

    const now = Date.now();
    const id = entryIdRef.current;
    const existing = store.queries[id];

    store.queries[id] = {
      id,
      scope,
      queryName,
      argsHash,
      argsPreview,
      isLoading,
      mountedAt: existing?.mountedAt ?? now,
      lastSeenAt: now,
      lastDataChangeAt: existing?.lastDataChangeAt ?? now,
      lastLoadingChangeAt: existing?.lastLoadingChangeAt ?? now,
      dataChanges: existing?.dataChanges ?? 0,
      staleAfterMs,
    };

    return () => {
      const cleanupStore = ensureStore();
      if (!cleanupStore) return;
      delete cleanupStore.queries[id];
    };
  }, [enabled, scope, queryName, argsHash, argsPreview, isLoading, isSubscribed, staleAfterMs]);

  useEffect(() => {
    if (!enabled || !entryIdRef.current || !isSubscribed) return;
    const store = ensureStore();
    if (!store) return;

    const entry = store.queries[entryIdRef.current];
    if (!entry) return;

    const now = Date.now();
    entry.lastSeenAt = now;
    entry.isLoading = isLoading;

    if (prevLoadingRef.current !== isLoading) {
      entry.lastLoadingChangeAt = now;
      prevLoadingRef.current = isLoading;
    }

    if (!Object.is(prevDataRef.current, data)) {
      entry.lastDataChangeAt = now;
      entry.dataChanges += 1;
      prevDataRef.current = data;
    }
  }, [enabled, data, isLoading, isSubscribed]);
}

function flattenState(
  value: unknown,
  prefix = "",
  depth = 0,
  maxDepth = 2,
  target: Record<string, unknown> = {}
) {
  if (
    depth >= maxDepth ||
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    target[prefix || "value"] = Array.isArray(value)
      ? { type: "array", length: value.length }
      : value;
    return target;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record).sort()) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    flattenState(record[key], nextPrefix, depth + 1, maxDepth, target);
  }
  return target;
}

export function useTrackUIStateDiagnostics(scope: string, snapshot: unknown) {
  const enabled = isDiagnosticsEnabled();
  const flattened = useMemo(
    () => (enabled ? flattenState(snapshot) : null),
    [enabled, snapshot]
  );

  useEffect(() => {
    if (!enabled || !flattened) return;
    const store = ensureStore();
    if (!store) return;

    const now = Date.now();
    const scopeState =
      store.uiScopes[scope] ??
      ({
        scope,
        lastSeenAt: now,
        fields: {},
      } satisfies UIScopeDiagnosticsEntry);

    scopeState.lastSeenAt = now;
    const seenPaths = new Set<string>();

    for (const [path, value] of Object.entries(flattened)) {
      seenPaths.add(path);
      const hash = stableHash(value);
      const preview = toPreview(value);
      const existing = scopeState.fields[path];

      if (!existing) {
        scopeState.fields[path] = {
          path,
          hash,
          preview,
          firstSeenAt: now,
          lastSeenAt: now,
          lastChangedAt: now,
          changeCount: 0,
        };
        continue;
      }

      existing.lastSeenAt = now;
      existing.preview = preview;
      if (existing.hash !== hash) {
        existing.hash = hash;
        existing.lastChangedAt = now;
        existing.changeCount += 1;
      }
    }

    for (const path of Object.keys(scopeState.fields)) {
      if (!seenPaths.has(path)) {
        delete scopeState.fields[path];
      }
    }

    store.uiScopes[scope] = scopeState;
  }, [enabled, flattened, scope]);
}

export function useDiagnosticsSnapshot(pollMs = 1000) {
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const enabled = isDiagnosticsEnabled();

  useEffect(() => {
    if (!enabled) {
      setSnapshot(null);
      return;
    }

    setSnapshot(readDiagnosticsSnapshot());
    const timer = window.setInterval(() => {
      setSnapshot(readDiagnosticsSnapshot());
    }, pollMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [enabled, pollMs]);

  return { snapshot, enabled };
}
