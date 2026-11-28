/**
 * Ambient type for Vite's `import.meta.glob`, used by the convex-test harness
 * to load every backend module. Vitest provides the runtime; this only informs
 * `tsc --noEmit`, which does not load vite/client types for this project.
 */
interface ImportMeta {
  glob(pattern: string): Record<string, () => Promise<unknown>>;
}
