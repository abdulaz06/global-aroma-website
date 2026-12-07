/**
 * Environment for production builds in tests. Workstream B replaces this with
 * a local mock Store API; until then production builds use the snapshot.
 */
export function productionBuildEnv(): Record<string, string> {
  return {};
}
