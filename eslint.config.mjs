import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/artifacts/**",
      "**/cache/**",
      "**/types/**",
      "**/fhevmTemp/**",
      "packages/shared/src/abi.ts",
      "packages/shared/src/ranked-abi.ts",
      "packages/shared/src/ranked-escrow-abi.ts",
      "packages/shared/src/cosmetic-shop-abi.ts",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...tseslint.configs.recommended,
);
