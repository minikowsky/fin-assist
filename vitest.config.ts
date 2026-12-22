import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// A plain config on purpose: Astro's getViteConfig would load the Cloudflare adapter and its workerd environment into
// the test run. The modules under test are framework-free and need only the `@` alias.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
