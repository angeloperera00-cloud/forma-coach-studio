import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";

/** Step 1 — Log in (demo store with sign-in required), and check that nothing is reachable without it. */
setup("accesso del coach", async ({ page, request }) => {
  // Without a session: pages redirect to /login, APIs answer 401.
  await page.goto("/workouts");
  await expect(page).toHaveURL(/\/login/);
  for (const url of ["/api/pdf/workout/00000000-0000-4000-8000-000000000000", "/api/export", "/api/portale/workout/00000000-0000-4000-8000-000000000000?format=pdf"]) {
    const res = await request.get(url, { maxRedirects: 0 });
    expect([401, 302, 303, 307], `${url} without session`).toContain(res.status());
  }

  await page.getByRole("button", { name: "Usa telefono / email / nome utente" }).click();
  await page.locator("#identifier").fill("coach@forma.demo");

  // Wrong password: refused, still on /login.
  await page.locator("#password").fill("password-sbagliata");
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);

  await page.locator("#password").fill("forma-demo-2026");
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  // Back to the page asked for before signing in (/workouts), then Home greets the trainer.
  await expect(page).toHaveURL(/\/workouts$/);
  await expect(page.getByRole("heading", { name: "Schede di allenamento" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Buongiorno, Tonia!|Buonasera, Tonia!/ })).toBeVisible();

  fs.mkdirSync("e2e/.auth", { recursive: true });
  await page.context().storageState({ path: "e2e/.auth/coach.json" });
});
