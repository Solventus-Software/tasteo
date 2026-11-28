"use client";

import { useMemo, useState } from "react";
import { useDiagnosticsSnapshot } from "@/lib/diagnostics/convex-query-diagnostics";

interface ConvexDiagnosticsPanelProps {
  scope?: string;
}

function formatMs(value: number) {
  if (!Number.isFinite(value)) return "n/a";
  if (value < 1000) return `${Math.round(value)}ms`;
  const seconds = value / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = seconds / 60;
  return `${minutes.toFixed(1)}m`;
}

export function ConvexDiagnosticsPanel({ scope = "register" }: ConvexDiagnosticsPanelProps) {
  const { snapshot, enabled } = useDiagnosticsSnapshot(1000);
  const [expanded, setExpanded] = useState(false);

  const scopeState = useMemo(() => {
    if (!snapshot) return null;
    return snapshot.uiScopes.find((entry) => entry.scope === scope) ?? null;
  }, [scope, snapshot]);

  const topQueries = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.queries.slice(0, 8);
  }, [snapshot]);

  const topStateFields = useMemo(() => {
    if (!scopeState) return [];
    return scopeState.fields.slice(0, 10);
  }, [scopeState]);

  if (!enabled || !snapshot) return null;

  return (
    <div className="fixed bottom-3 right-3 z-[120] w-[340px] max-w-[92vw] rounded-lg border border-gray-300 bg-white/95 p-3 text-xs shadow-xl backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-100">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="font-semibold text-left hover:opacity-80"
        >
          Convex Diagnostics
        </button>
        <button
          type="button"
          onClick={() => window.__tasteoDiagnostics?.print()}
          className="rounded border border-gray-300 px-2 py-0.5 text-[11px] hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
        >
          Print
        </button>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
        <div className="rounded bg-gray-100 px-2 py-1 dark:bg-gray-800">
          <div className="opacity-70">Active</div>
          <div className="font-semibold">{snapshot.querySummary.activeCount}</div>
        </div>
        <div className="rounded bg-gray-100 px-2 py-1 dark:bg-gray-800">
          <div className="opacity-70">Loading</div>
          <div className="font-semibold">{snapshot.querySummary.loadingCount}</div>
        </div>
        <div className="rounded bg-gray-100 px-2 py-1 dark:bg-gray-800">
          <div className="opacity-70">Stale?</div>
          <div className="font-semibold">{snapshot.querySummary.staleCandidateCount}</div>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-3">
          <div>
            <div className="mb-1 font-semibold">Top Active Queries</div>
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {topQueries.length === 0 ? (
                <div className="opacity-70">No active queries</div>
              ) : (
                topQueries.map((query) => (
                  <div
                    key={query.id}
                    className="rounded border border-gray-200 p-1.5 dark:border-gray-700"
                  >
                    <div className="font-medium">{query.queryName}</div>
                    <div className="mt-0.5 flex items-center gap-2 opacity-80">
                      <span>{query.isLoading ? "loading" : "ready"}</span>
                      <span>unchanged {formatMs(query.unchangedForMs)}</span>
                      {query.isStaleCandidate && <span className="text-amber-500">stale?</span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <div className="mb-1 font-semibold">
              UI State ({scopeState ? `${scopeState.fieldCount}` : "0"})
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {topStateFields.length === 0 ? (
                <div className="opacity-70">No state snapshot</div>
              ) : (
                topStateFields.map((field) => (
                  <div
                    key={field.path}
                    className="rounded border border-gray-200 p-1.5 dark:border-gray-700"
                  >
                    <div className="font-medium">{field.path}</div>
                    <div className="mt-0.5 flex items-center gap-2 opacity-80">
                      <span>unchanged {formatMs(field.unchangedForMs)}</span>
                      {field.isStaleCandidate && <span className="text-amber-500">stale?</span>}
                    </div>
                    <div className="mt-0.5 truncate opacity-70">{field.preview}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
