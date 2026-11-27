import { expect, test, type Page } from "@playwright/test"

import { activeRoleIdFor, callAs, storageStateFor } from "../support/api"
import { watchPageHealth } from "../support/page-health"

/**
 * The signed-out half of the product: the marketing pages, the docs, and the
 * registration form.
 *
 * These routes are the only ones an anonymous visitor ever sees, and they are
 * the only ones no persona-based suite touches. Two classes of regression are
 * worth catching here:
 *
 *   - a public route that starts requiring a session (or throws), which makes
 *     the product unreachable to a prospect;
 *   - a registration form that either lets bad input through or cannot create
 *     an account at all, which makes the product unreachable to everyone.
 */

const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"

/** Every anonymous route, including the ones that are still placeholders. */
const PUBLIC_ROUTES = [
  "/",
  "/pricing",
  "/faq",
  "/about",
  "/contact",
  "/blog",
  "/changelog",
  "/terms",
  "/privacy",
  "/doc",
  "/login",
  "/register",
]

/** The guides the docs hub advertises. */
const DOC_ROUTES = [
  "/doc/getting-started",
  "/doc/video-tutorials",
  "/doc/faq",
  "/doc/purchasing-workflow",
  "/doc/inventory",
  "/doc/finance",
  "/doc/processes",
  "/doc/user-roles",
]

/** Signs the context out so the run starts from a genuinely anonymous state. */
test.use({ storageState: { cookies: [], origins: [] } })

test.describe("Public pages", () => {
  test("the landing page presents the product and its calls to action", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/", { waitUntil: "domcontentloaded" })

    const main = page.getByRole("main")
    await expect(main).toBeVisible()

    // Exactly one h1: the hero claim. More than one means two competing page
    // titles, which also breaks the metadata assertions below.
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)

    const text = (await main.innerText()).replace(/\s+/g, " ")
    expect(text.length, "the landing page should carry real copy").toBeGreaterThan(
      500,
    )
    expect(text).toContain("فرآیندهای خرید سازمانی")

    // Both entry points must be reachable without scrolling a maze of links.
    // The marketing nav lives in the site header, outside `<main>`.
    const links = page.locator("a[href]")
    const hrefs = await links.evaluateAll((anchors) =>
      anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
    )

    expect(hrefs, "the hero should offer a sign-in link").toContain("/login")
    expect(hrefs, "the hero should offer a sign-up link").toContain("/register")

    // The marketing nav has to reach every other public page, otherwise those
    // pages are only reachable by typing the URL.
    for (const route of ["/pricing", "/faq", "/about", "/contact", "/doc"]) {
      expect(hrefs, `the nav should link to ${route}`).toContain(route)
    }

    await expect(page.getByRole("button", { name: "تلاش مجدد" })).toHaveCount(0)
    health.stop()
  })

  test("every public route renders content without signing in", async ({
    page,
  }) => {
    const failures: string[] = []

    for (const route of PUBLIC_ROUTES) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" })
      const status = response?.status() ?? 0

      const main = page.getByRole("main")
      await expect(main).toBeVisible({ timeout: 30_000 })

      const text = (await main.innerText().catch(() => "")).trim()
      const pathname = new URL(page.url()).pathname
      const h1Count = await page.getByRole("heading", { level: 1 }).count()
      const errorBoundary = await page
        .getByRole("button", { name: "تلاش مجدد", exact: true })
        .count()

      const problems: string[] = []
      if (status >= 400) problems.push(`HTTP ${status}`)
      if (pathname !== route) problems.push(`redirected to ${pathname}`)
      if (text.length < 80) problems.push(`only ${text.length} chars of content`)
      if (h1Count !== 1) problems.push(`${h1Count} h1 headings`)
      if (errorBoundary > 0) problems.push("error boundary rendered")

      if (problems.length > 0) failures.push(`${route} → ${problems.join("; ")}`)
    }

    expect(failures, `public routes that failed:\n${failures.join("\n")}`).toEqual(
      [],
    )
  })

  test("every public page carries a title and a description", async ({ page }) => {
    const missing: string[] = []
    const titles = new Map<string, string[]>()

    for (const route of PUBLIC_ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded" })

      const meta = await page.evaluate(() => ({
        title: document.title.trim(),
        description:
          document
            .querySelector('meta[name="description"]')
            ?.getAttribute("content")
            ?.trim() ?? "",
      }))

      if (isMetadataBlank(meta)) missing.push(`${route} → ${JSON.stringify(meta)}`)

      const seen = titles.get(meta.title) ?? []
      seen.push(route)
      titles.set(meta.title, seen)
    }

    expect(missing, `pages without metadata:\n${missing.join("\n")}`).toEqual([])

    // Each route must be distinguishable in a browser tab and in a search
    // result. Every public page used to inherit the layout's single «ساتک»
    // title; the assertion is inverted now that each page exports metadata.
    expect(
      titles.size,
      `duplicate <title> across public pages: ${JSON.stringify([...titles])}`,
    ).toBe(PUBLIC_ROUTES.length)
  })

  test("the docs hub links every guide and each guide renders", async ({
    page,
  }) => {
    await page.goto("/doc", { waitUntil: "domcontentloaded" })

    const hrefs = await page
      .getByRole("main")
      .locator("a[href]")
      .evaluateAll((anchors) =>
        anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
      )

    for (const route of DOC_ROUTES) {
      expect(hrefs, `the docs hub does not link ${route}`).toContain(route)
    }

    const failures: string[] = []

    for (const route of DOC_ROUTES) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" })
      const status = response?.status() ?? 0

      const h1 = page.getByRole("heading", { level: 1 })
      await expect(h1).toHaveCount(1, { timeout: 30_000 })

      const text = (await page.getByRole("main").innerText()).trim()
      const heading = (await h1.innerText()).trim()

      if (status >= 400) failures.push(`${route} → HTTP ${status}`)
      if (heading.length === 0) failures.push(`${route} → empty heading`)
      if (text.length < 400) {
        failures.push(`${route} → only ${text.length} chars, looks like a stub`)
      }
    }

    expect(failures, `broken docs:\n${failures.join("\n")}`).toEqual([])
  })
})

/** True when either metadata field is blank. Kept tiny so the loop stays flat. */
function isMetadataBlank(meta: { title: string; description: string }): boolean {
  return meta.title.length === 0 || meta.description.length === 0
}

test.describe("Registration", () => {
  /**
   * Waits for the register form to hydrate.
   *
   * `fill()` writes straight into the DOM, so filling before React attaches
   * leaves react-hook-form's state empty and the submit validates nothing —
   * the test then waits forever for a backend message that was never
   * requested. Clicking the still-empty form is the cheapest proof that the
   * handlers are live, and it costs one request that is rejected locally.
   */
  async function waitForRegisterForm(page: Page): Promise<void> {
    const required = page.getByText("نام را وارد کنید")
    const submit = page.getByRole("button", {
      name: "ایجاد حساب کاربری",
      exact: true,
    })

    // A single click races hydration: on a cold route the handler is not
    // attached yet, so the click is either swallowed or triggers a native
    // submission. Retry until the validation message proves React is live.
    await expect(async () => {
      await submit.click()
      await expect(required).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 45_000 })
  }

  test("an empty submission is refused field by field", async ({ page }) => {
    await page.goto("/register", { waitUntil: "domcontentloaded" })

    await expect(
      page.getByRole("heading", { level: 1, name: "ایجاد حساب کاربری" }),
    ).toBeVisible()

    await waitForRegisterForm(page)

    // Every field names itself — a generic "form invalid" toast would leave the
    // user guessing which box to fix.
    for (const message of [
      "نام خانوادگی را وارد کنید",
      "ایمیل را وارد کنید",
      "شماره موبایل را وارد کنید",
      "رمز عبور باید حداقل ۶ کاراکتر باشد",
    ]) {
      await expect(page.getByText(message)).toBeVisible()
    }

    await expect(page).toHaveURL(/\/register/)
  })

  test("a malformed e-mail and a short password are refused", async ({ page }) => {
    await page.goto("/register", { waitUntil: "domcontentloaded" })
    await waitForRegisterForm(page)

    const inputs = page.getByRole("main").locator("input")
    await inputs.nth(0).fill("تست")
    await inputs.nth(1).fill("کاربر")
    await inputs.nth(2).fill("not-an-email")
    await inputs.nth(3).fill("09120000000")
    await inputs.nth(4).fill("123")

    // After the first submit the resolver re-validates on every change, which
    // is the path a real user hits while typing.
    await expect(page.getByText("ایمیل نامعتبر است")).toBeVisible()
    await expect(page.getByText("رمز عبور باید حداقل ۶ کاراکتر باشد")).toBeVisible()

    // The valid fields must not be re-flagged.
    await expect(page.getByText("نام را وارد کنید")).toHaveCount(0)

    await expect(page).toHaveURL(/\/register/)
  })

  test("registering an address that already exists is refused", async ({
    page,
  }) => {
    await page.goto("/register", { waitUntil: "domcontentloaded" })
    await waitForRegisterForm(page)

    const inputs = page.getByRole("main").locator("input")
    await inputs.nth(0).fill("تست")
    await inputs.nth(1).fill("کاربر")
    // A seeded account — the backend must reject the duplicate rather than
    // silently overwrite the real user's credentials.
    await inputs.nth(2).fill("lab.a@lesansatek.com")
    await inputs.nth(3).fill("09129999999")
    await inputs.nth(4).fill("password123")

    await page
      .getByRole("button", { name: "ایجاد حساب کاربری", exact: true })
      .click()

    await expect(page.getByText("این کاربر قبلا ثبت نام کرده است")).toBeVisible()

    // Nothing was created, so the success banner must not appear.
    await expect(
      page.getByText("ثبت‌نام با موفقیت انجام شد"),
    ).toHaveCount(0)
    await expect(page).toHaveURL(/\/register/)
  })

  test("a new account is created and sent to the login page", async ({ page }) => {
    test.skip(!mutationsEnabled, "creates a user — run with E2E_ALLOW_MUTATIONS=1")
    test.setTimeout(120_000)

    const email = `e2e-register-${Date.now()}@lesansatek.com`

    await page.goto("/register", { waitUntil: "domcontentloaded" })
    await waitForRegisterForm(page)

    const inputs = page.getByRole("main").locator("input")
    await inputs.nth(0).fill("آزمون")
    await inputs.nth(1).fill("ثبت‌نام")
    await inputs.nth(2).fill(email)
    await inputs.nth(3).fill("09129990000")
    await inputs.nth(4).fill("password123")

    await page
      .getByRole("button", { name: "ایجاد حساب کاربری", exact: true })
      .click()

    // The form swaps to a confirmation banner and then routes to `/login`
    // after two seconds.
    await expect(page.getByText("ثبت‌نام با موفقیت انجام شد")).toBeVisible({
      timeout: 20_000,
    })
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })

    // The account really exists in the backend — the banner alone would also
    // show if the request had been dropped after the response.
    const found = await callAs<{ _id?: string; email?: string }[]>("manager", {
      service: "main",
      model: "user",
      act: "getUsers",
      details: {
        set: {
          page: 1,
          limit: 5,
          search: email,
          activeRoleId: activeRoleIdFor("manager"),
        },
        get: { _id: 1, email: 1 },
      },
    })

    const created = Array.isArray(found.body)
      ? found.body.find((user) => user.email === email)
      : undefined

    expect(created, `${email} was not persisted`).toBeTruthy()

    // Clean up so the mutating suite is re-runnable.
    const removed = await callAs<boolean>("manager", {
      service: "main",
      model: "user",
      act: "removeUser",
      details: {
        set: { _id: created?._id, activeRoleId: activeRoleIdFor("manager") },
        get: { success: 1 },
      },
    })

    expect(removed.success, "cleanup should remove the test account").toBe(true)
  })
})

test.describe("Already signed in", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("visiting the register page lands on the panel, not a second account", async ({
    page,
  }) => {
    // `SessionBootstrap` sees the existing token and replaces the route with
    // the persona's default panel. Without it a signed-in user could create a
    // duplicate account from a stale tab.
    //
    // Which panel is not asserted on purpose: the landing panel depends on the
    // highest role the account holds, and this fixture holds both Employee and
    // UnitHead.
    await page.goto("/register", { waitUntil: "domcontentloaded" })

    await expect(page).not.toHaveURL(/\/register/, { timeout: 30_000 })
    await expect(
      page.getByRole("heading", { level: 1, name: "ایجاد حساب کاربری" }),
    ).toHaveCount(0)
  })

  test("visiting the login page lands on the panel", async ({ page }) => {
    await page.goto("/login", { waitUntil: "domcontentloaded" })

    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 })
    await expect(
      page.getByRole("button", { name: "ورود به سامانه" }),
    ).toHaveCount(0)
  })
})
