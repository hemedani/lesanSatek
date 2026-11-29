import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { defineConfig, devices } from "@playwright/test"

/**
 * LesanSatek front-end E2E configuration.
 *
 * Prerequisites:
 *   - MongoDB reachable at MONGO_URI (default mongodb://127.0.0.1:27017)
 *   - Backend on http://localhost:1370 (`cd back && deno task bc-dev`)
 *   - Frontend on http://localhost:3000 (`cd front && pnpm dev`)
 *
 * Playwright can boot the servers itself:
 *   E2E_START_BACKEND=1 pnpm test:e2e        # boots backend + frontend
 *   pnpm test:e2e                            # reuses whatever is already running
 *
 * Browser: Playwright's bundled Chromium (`pnpm test:e2e:install`). When that
 * download is missing — a fresh checkout, or a sandbox that cannot write to the
 * browser cache — the config falls back to a locally installed Google Chrome so
 * `pnpm test:e2e` still works. Force either one with
 *   PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e    # system Chrome
 *   PLAYWRIGHT_CHANNEL=chromium pnpm test:e2e  # bundled build
 *
 * Why not a lighter engine (Lightpanda, Obscura)? Both are headless-only and
 * cannot open a window, and this suite asserts things only a real renderer can
 * answer: `toBeVisible()` on CSS layout, base-ui popovers positioned from
 * measured geometry, recharts SVGs that size themselves, and Persian RTL text.
 * Lightpanda ships no rendering engine at all ("text-only" PNG/PDF dumps), so
 * those assertions would lose their meaning. They are built for scraping and
 * agents, not for watching a UI run.
 *
 * Watching a run:
 *   pnpm test:e2e:headed            # real window, one worker
 *   E2E_SLOWMO=250 pnpm test:e2e:headed
 *   pnpm test:e2e:ui                # time-travel UI, best for debugging
 */

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000"
const backendURL = process.env.E2E_BACKEND_URL ?? "http://localhost:1370"

/** Where Playwright unpacks the browsers it downloads. */
function playwrightCacheDir(): string {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
    return process.env.PLAYWRIGHT_BROWSERS_PATH
  }

  const home = process.env.HOME ?? process.env.USERPROFILE ?? ""

  if (process.platform === "darwin") {
    return join(home, "Library", "Caches", "ms-playwright")
  }
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? join(home, "AppData", "Local")
    return join(localAppData, "ms-playwright")
  }

  return join(home, ".cache", "ms-playwright")
}

/**
 * A headless run needs `chromium_headless_shell-*`, which is a separate download
 * from `chromium-*`; scanning the cache catches both (and is version-agnostic,
 * unlike `chromium.executablePath()`).
 */
function bundledChromiumInstalled(): boolean {
  try {
    return readdirSync(playwrightCacheDir()).some((entry) =>
      entry.startsWith("chromium"),
    )
  } catch {
    return false
  }
}

const SYSTEM_CHROME = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
]

/** `channel` switches Playwright to an already-installed browser binary. */
function resolveChannel(): string | undefined {
  if (process.env.PLAYWRIGHT_CHANNEL) return process.env.PLAYWRIGHT_CHANNEL
  if (bundledChromiumInstalled()) return undefined

  if (SYSTEM_CHROME.some((path) => existsSync(path))) {
    // The config is loaded once per worker; only the runner should speak.
    if (!process.env.TEST_WORKER_INDEX) {
      console.info(
        "[e2e] Playwright's bundled Chromium is not installed — falling back " +
          "to the system Google Chrome. Run `pnpm test:e2e:install` to download it.",
      )
    }
    return "chrome"
  }

  // Neither is available: let Playwright raise its own "run playwright install".
  return undefined
}

const channel = resolveChannel()

const startBackend = process.env.E2E_START_BACKEND === "1"

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.results",

  /* Next.js dev compiles routes on first hit, so keep the budget generous. */
  timeout: 120_000,
  expect: { timeout: 20_000 },

  /* The suite drives a single shared MongoDB — keep specs deterministic. */
  fullyParallel: false,
  workers: Number(process.env.E2E_WORKERS ?? 1),
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,

  reporter: [
    ["list"],
    ["html", { outputFolder: "./e2e/.report", open: "never" }],
  ],

  use: {
    baseURL,
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    /* Video needs the ffmpeg binary — opt in with E2E_VIDEO=1. */
    video: process.env.E2E_VIDEO === "1" ? "retain-on-failure" : "off",
    /*
     * Watching a run: `pnpm test:e2e:headed` (or E2E_HEADED=1) opens a real
     * window; E2E_SLOWMO=250 pauses 250 ms between actions so the flow is
     * followable. Both need a browser that actually paints — see the note on
     * browser choice at the top of this file.
     */
    headless: process.env.E2E_HEADED !== "1",
    ...(Number(process.env.E2E_SLOWMO ?? 0) > 0
      ? { launchOptions: { slowMo: Number(process.env.E2E_SLOWMO) } }
      : {}),
  },

  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { ...(channel ? { channel } : {}) },
    },
    {
      name: "chromium",
      testIgnore: /auth\.setup\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        ...(channel ? { channel } : {}),
      },
    },
  ],

  webServer: [
    ...(startBackend
      ? [
          {
            command: "deno run --allow-all mod.ts",
            cwd: "../back",
            url: `${backendURL}/playground`,
            reuseExistingServer: true,
            timeout: 180_000,
            stdout: "pipe" as const,
            stderr: "pipe" as const,
          },
        ]
      : []),
    {
      command: "pnpm dev",
      url: baseURL,
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
})
