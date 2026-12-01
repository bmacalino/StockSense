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
    // Third-party component code copied in by the shadcn / Cult UI CLIs, kept as delivered:
    "components/ui/canvas-fractal-grid.tsx",
    "components/ui/texture-card.tsx",
    "hooks/use-mobile.ts",
  ]),
]);

export default eslintConfig;
