import { defineConfig } from "@playwright/test";

// 3000 and 3100 belong to another project on this machine; the e2e server runs on its own port.
// `next start` with withEve also starts the built agent, so eve build runs first (eve docs: guides/frontend/nextjs.mdx).
const PORT = Number(process.env.E2E_PORT ?? 3217);

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx eve build && npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
