import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // eve build output (`eve build` before `next start`, as the e2e runs it).
    ".output/**",
    ".eve/**",
    // Throwaway Phase 0 probe scripts, kept for the record.
    "scripts/phase0/**",
  ]),
]);

export default eslintConfig;
