import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    exclude: [...configDefaults.exclude, "e2e/**"],
    env: {
      NEXT_PUBLIC_API_BASE_URL: "http://localhost:3000/api/v1",
    },
    passWithNoTests: true,
  },
});
