import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            GATEWAY_INTERNAL_SECRET: "test-gateway-internal-secret-32-bytes",
            WAKEUP_API_URL: "https://wakeup.kavi.live",
          },
        },
      },
    },
  },
});
