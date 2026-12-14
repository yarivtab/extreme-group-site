import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

// Production D1 database "extreme-group-site-db". Workers Builds deploys with
// this config, so it must name the real database, not a placeholder.
const D1_DATABASE_ID =
  process.env.D1_DATABASE_ID ?? "be033c2c-36df-4a0b-a99f-dcf352f02d27";

// Only pass variables that are set at build time. Empty values here would be
// deployed as plain vars and shadow the secrets set in the Cloudflare dashboard.
const optionalVars = Object.fromEntries(
  ["ADAM_COMPANY_TOKEN", "ADAM_SYNC_SECRET", "CORETADO_PUBLISH_SECRET"]
    .map((name) => [name, process.env[name]] as const)
    .filter(([, value]) => value),
);

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  // Keep variables already configured on the Worker in the dashboard.
  keep_vars: true,
  vars: {
    ADAM_API_BASE_URL: process.env.ADAM_API_BASE_URL ?? "https://services.adamtotal.co.il/api/Career",
    ...optionalVars,
  },
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "extreme-group-site-db",
          database_id: D1_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
