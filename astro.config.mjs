// @ts-check
import { defineConfig, envField } from "astro/config";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";

// https://astro.build/config
export default defineConfig({
  output: "server",
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
    environments: {
      ssr: {
        optimizeDeps: {
          // The adapter doesn't pre-bundle these. Found late, they trigger a re-bundle during startup that
          // crashes workerd on a cold cache ("The file does not exist at … deps_ssr/…").
          include: ["astro/assets/services/noop", "astro/logger/console"],
        },
      },
    },
  },
  // Passthrough avoids an IMAGES (Cloudflare Images) binding; no astro:assets transforms are used.
  adapter: cloudflare({ imageService: "passthrough" }),
  // Auth uses Supabase cookies; disabling sessions stops the adapter from provisioning a SESSION KV binding.
  session: false,
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
