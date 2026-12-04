import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { blockWhatsApp, dialogClosed, expectSaved, isCompact, stubShareSheet, watchErrors } from "./helpers";

/* Edge cases from the directive (§20 "Also test"). Long client names are covered by trainer-workflow. */

const SEEDED_WORKOUT = "8f62b9ed-3a1b-55bd-9cad-f23b29d41e6b"; // "Ipertrofia 4 giorni" (demo seed)
const SEEDED_NUTRITION = "33ad41a3-2b3f-516a-a785-e46a3f1724a3"; // "Ipercalorico pulito" (demo seed)
const demoDb = () => JSON.parse(fs.readFileSync(".e2e-data/db.json", "utf8"));
const only = (name: string) => test.info().project.name === name;

async function newWorkout(page: Page, name: string) {
  await page.goto("/workouts/new");
  await expect(page).toHaveURL(/\?new=1/);
  await page.locator('input[placeholder="Es. Forza e tonificazione"]').fill(name);
}

async function addFoodTo(page: Page, meal: string, query: string) {
  await page.locator(`section[aria-label="${meal}"]`).getByRole("button", { name: "Aggiungi alimento", exact: true }).click();
  await page.getByLabel("Cerca alimento o ricetta").fill(query);
  await page.locator('ul[aria-label="Alimenti"] li > button').first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
  await dialogClosed(page);
}

test("salvataggio senza rete: errore visibile, poi Riprova salva (nessuna modifica persa)", async ({ page }) => {
  test.skip(only("tablet"), "coperto da desktop e telefono");
  const errors = watchErrors(page);
  await newWorkout(page, "Scheda prova rete");
  await expectSaved(page);
  const url = page.url();

  const offline = (route: import("@playwright/test").Route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort("internetdisconnected") : route.continue();
  await page.route("**/*", offline);
  await page.locator('input[placeholder="Es. Forza e tonificazione"]').fill("Scheda prova rete — modificata offline");
  await expect(page.getByText("Impossibile salvare. Riprova.").filter({ visible: true }).first()).toBeVisible({ timeout: 90_000 });

  await page.unroute("**/*", offline);
  await page.getByRole("button", { name: "Riprova" }).filter({ visible: true }).first().click();
  await expectSaved(page);
  await page.goto(url);
  await expect(page.locator('input[placeholder="Es. Forza e tonificazione"]')).toHaveValue("Scheda prova rete — modificata offline");
  expect(errors.filter((e) => !/Failed to fetch|network|fetch failed|internetdisconnected/i.test(e))).toEqual([]);
});

test("aggiornamento immediato del browser: la bozza locale viene recuperata", async ({ page }) => {
  test.skip(only("tablet"), "coperto da desktop e telefono");
  await newWorkout(page, "Scheda bozza");
  await expectSaved(page);
  const name = page.locator('input[placeholder="Es. Forza e tonificazione"]');
  await name.fill("Scheda bozza — scritta e ricaricata subito");
  await page.reload(); // before the 1.2 s autosave delay
  await expect(name).toHaveValue("Scheda bozza — scritta e ricaricata subito");
});

test("quantità non valide e decimali nella scheda alimentare", async ({ page }) => {
  test.skip(only("tablet"), "coperto da desktop e telefono");
  await page.goto("/nutrition/new");
  await addFoodTo(page, "Colazione", "avena");
  await page.locator("[data-item-id] > button").first().click();
  const scope = isCompact(page) ? page.getByRole("dialog") : page.locator('section[aria-labelledby="ndet-h"]');
  const qty = scope.getByRole("textbox", { name: "Quantità", exact: true });
  for (const bad of ["abc", "-5", "99999"]) {
    await qty.fill(bad);
    await expect(qty, `"${bad}" rifiutato`).toHaveAttribute("aria-invalid", "true");
  }
  await qty.fill("12,5");
  await expect(qty).toHaveAttribute("aria-invalid", "false");
  if (isCompact(page)) {
    await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
    await dialogClosed(page);
  }
  await expect(page.locator("[data-item-id]").first()).toContainText("12,5 g");
  await expect(page.getByText(/NaN|undefined/)).toHaveCount(0);
});

test("ricerche senza risultati nelle librerie offrono la creazione", async ({ page }) => {
  test.skip(only("tablet"), "coperto da desktop e telefono");
  await newWorkout(page, "Scheda ricerca vuota");
  if (isCompact(page)) await page.locator("[data-editor-bar]").getByRole("button", { name: "Aggiungi esercizio" }).click();
  else await page.getByRole("button", { name: "Aggiungi il primo esercizio" }).click();
  await page.getByRole("searchbox", { name: "Cerca esercizio" }).fill("zzqxw");
  await expect(page.getByText("Nessun esercizio trovato.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Crea “zzqxw”" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/nutrition/new");
  await page.locator('section[aria-label="Colazione"]').getByRole("button", { name: "Aggiungi alimento", exact: true }).click();
  await page.getByLabel("Cerca alimento o ricetta").fill("zzqxw");
  await expect(page.getByText("Nessun alimento trovato.")).toBeVisible();
});

test("eliminare un alimento dalla libreria non modifica le schede salvate; eliminare una scheda", async ({ page }) => {
  test.skip(!only("desktop"), "solo desktop");
  const food = `Hummus da eliminare ${Date.now()}`;
  await page.goto("/nutrition/new");
  await page.locator('section[aria-label="Pranzo"]').getByRole("button", { name: "+ Aggiungi alimento personalizzato" }).click();
  await page.locator("#cf-name").fill(food);
  await page.locator("#cf-amount").fill("120");
  await page.getByLabel("Calorie (kcal)").fill("200");
  await page.getByRole("button", { name: "Aggiungi al pasto" }).click();
  await page.waitForTimeout(600);
  if (await page.getByRole("dialog").count()) {
    await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
    await dialogClosed(page);
  }
  await expectSaved(page);
  const sheetUrl = page.url().replace(/\?.*$/, "");
  await expect(page.locator('section[aria-label="Pranzo"]')).toContainText("240 kcal");

  await page.goto("/foods");
  await page.getByRole("button", { name: `Azioni per ${food}` }).click();
  await page.getByRole("menuitem", { name: "Elimina" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Elimina" }).click();
  await expect(page.getByRole("button", { name: `Azioni per ${food}` })).toHaveCount(0);

  await page.goto(sheetUrl);
  const lunch = page.locator('section[aria-label="Pranzo"]');
  await expect(lunch).toContainText(food);
  await expect(lunch).toContainText("120 g");
  await expect(lunch).toContainText("240 kcal");

  // delete a whole sheet (with confirmation)
  await newWorkout(page, "Scheda da eliminare");
  await expectSaved(page);
  await page.goto("/workouts");
  await page.getByRole("button", { name: "Azioni per Scheda da eliminare" }).click();
  await page.getByRole("menuitem", { name: "Elimina" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Elimina" }).click();
  await expect(page.getByRole("link", { name: "Scheda da eliminare" })).toHaveCount(0);
});

test("condivisione annullata dal pannello del telefono: nessun esito, nessun link WhatsApp", async ({ page }) => {
  test.skip(!only("phone"), "solo telefono");
  const wa = await blockWhatsApp(page);
  await stubShareSheet(page, "cancel");
  await page.goto(`/workouts/${SEEDED_WORKOUT}`);
  await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
  const dlg = page.getByRole("dialog", { name: "Condividi su WhatsApp" });
  await expect(dlg.getByText("PDF pronto (A4)")).toBeVisible({ timeout: 60_000 });
  await dlg.getByRole("button", { name: "Invia PDF" }).click();
  await page.waitForTimeout(500);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByText(/Pannello di condivisione completato|Ultimo passaggio/)).toHaveCount(0);
  expect(wa).toEqual([]);
});

test("navigazione da tastiera: elenco schede → apri con Invio; Esc chiude la condivisione", async ({ page }) => {
  test.skip(!only("desktop"), "solo desktop");
  await page.goto("/workouts");
  // Typed from the keyboard: the seeded sheet with exercises (other tests leave empty sheets around).
  await page.getByLabel("Cerca schede per nome o cliente").focus();
  await page.keyboard.type("Ipertrofia 4 giorni");
  let onCard = false;
  for (let i = 0; i < 40 && !onCard; i++) {
    await page.keyboard.press("Tab");
    onCard = await page.evaluate(() => document.activeElement?.matches("a[data-card-link]") ?? false);
  }
  expect(onCard, "una scheda raggiungibile con Tab").toBe(true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/workouts/${SEEDED_WORKOUT}`);
  await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await dialogClosed(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("schede molto lunghe e immagini mancanti: PDF e immagini senza errori", async ({ page }) => {
  test.skip(!only("desktop"), "solo desktop");
  const db = demoDb();
  const plan = structuredClone(db.workoutPlans.find((p: { id: string }) => p.id === SEEDED_WORKOUT));
  const pool = plan.days.flatMap((d: { exercises: unknown[] }) => d.exercises);
  const noPhoto = crypto.randomUUID();
  plan.days[0].exercises = Array.from({ length: 22 }, (_, i) => ({
    ...pool[i % pool.length],
    id: crypto.randomUUID(),
    position: i,
    exerciseId: i === 5 ? noPhoto : pool[i % pool.length].exerciseId,
    notes: i % 3 === 0 ? "Scendi in 3″, pausa in basso; schiena neutra – niente rimbalzi. Più è controllato, più è efficace (è così!)." : "",
  }));
  const body = { plan, clientName: "Niccolò D'Agostino De Santis Bianchi della Rovere", exercises: [{ id: noPhoto, name: "Esercizio senza foto", primaryMuscles: ["chest"], imageUrls: ["/exercises/non-esiste.jpg"] }] };
  for (const style of ["images", "simple"]) {
    const res = await page.request.post(`/api/pdf/workout/${plan.id}?style=${style}`, { data: body });
    expect(res.status(), `PDF ${style}`).toBe(200);
    expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }
  // 22 exercises → 4 images for day 1 (7 per image); a fifth part does not exist
  expect((await page.request.post(`/api/image/workout/${plan.id}?format=png&day=0&chunk=3`, { data: body })).status()).toBe(200);
  expect((await page.request.post(`/api/image/workout/${plan.id}?format=png&day=0&chunk=4`, { data: body })).status()).toBe(404);

  const n = structuredClone(db.nutritionPlans.find((p: { id: string }) => p.id === SEEDED_NUTRITION));
  // Longest general notes allowed (500 characters, as in the editor and the database); one more is refused.
  n.notes = "x".repeat(501);
  expect((await page.request.post(`/api/pdf/nutrition/${n.id}?style=images`, { data: { plan: n, clientName: null } })).status()).toBe(400);
  n.notes = "Note lunghe: ".repeat(40).slice(0, 500);
  const nb = { plan: n, clientName: "Niccolò D'Agostino" };
  const pdf = await page.request.post(`/api/pdf/nutrition/${n.id}?style=images`, { data: nb });
  expect(pdf.status()).toBe(200);
  expect((await page.request.post(`/api/image/nutrition/${n.id}?format=jpg&day=6&chunk=1`, { data: nb })).status()).toBe(200);
  expect((await page.request.post(`/api/image/nutrition/${n.id}?format=jpg&day=6&chunk=2`, { data: nb })).status()).toBe(404);
});

test("l'esercizio personalizzato salvato compare nella libreria", async ({ page }) => {
  test.skip(!only("desktop"), "solo desktop");
  const name = `Esercizio libreria ${Date.now()}`;
  await newWorkout(page, "Scheda esercizio in libreria");
  await page.getByRole("button", { name: "Aggiungi il primo esercizio" }).click();
  await page.getByRole("button", { name: /Aggiungi esercizio personalizzato/ }).click();
  await page.locator("#cx-name").fill(name);
  await page.getByRole("button", { name: "Aggiungi alla scheda" }).click();
  await page.waitForTimeout(600);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  await expectSaved(page);
  await page.goto("/exercises");
  await page.getByLabel("Cerca esercizi").fill(name);
  await expect(page.getByText(name).first()).toBeVisible();
});
