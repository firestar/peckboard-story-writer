// Component entry (peckboard:plugin@1.0.0, built by `peck-plugin-build`).
// `handle` receives the hook name and its JSON payload and returns the
// verdict JSON string; the hook dispatch lives in lib.ts. The manifest is
// the static manifest.json at the repository root (generated from
// src/manifest.ts by esbuild.mjs), embedded by `peck-plugin pack`.

import { dispatch } from "./lib";

export function handle(hook: string, payload: string): string {
  let parsed: unknown = {};
  if (payload) {
    try {
      parsed = JSON.parse(payload);
    } catch (_e) {
      parsed = null;
    }
  }
  return dispatch(hook, parsed ?? {});
}
