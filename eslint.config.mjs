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
    // Generated base64 logo data (1,300+ string-concat lines):
    // linting it is meaningless and its deep AST overflows the
    // parser stack once the repo grows past a threshold.
    "lib/logo-image.ts",
  ]),
]);

export default eslintConfig;
