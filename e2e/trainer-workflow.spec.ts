import { test, expect, type Page } from "@playwright/test";
import { blockWhatsApp, checkDownload, collectDownloads, dialogClosed, expectNoHorizontalOverflow, expectSaved, isCompact, shared, stubShareSheet, watchErrors } from "./helpers";

/*
 * Mandatory trainer workflow (directive §20). Step 1 (log in) is e2e/auth.setup.ts; step 18
 * is this same file running in the "tablet" and "phone" projects.
 */

const LONG_LAST_NAME = "De Santis Bianchi della Rovere";

async function openExercisePicker(page: Page) {
  if (isCompact(page)) return page.locator("[data-editor-bar]").getByRole("button", { name: "Aggiungi esercizio" }).click();
  const first = page.getByRole("button", { name: "Aggiungi il primo esercizio" });
  if (await first.isVisible()) return first.click();
  return page.getByRole("button", { name: "Aggiungi esercizio", exact: true }).click();
}

async function addLibraryExercises(page: Page, queries: string[]) {
  await openExercisePicker(page);
  for (const q of queries) {
    await page.getByRole("searchbox", { name: "Cerca esercizio" }).fill(q);
    await page.locator('ul[aria-label="Esercizi"] li > button').first().click();
  }
  await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
  await dialogClosed(page);
}

async function openExercise(page: Page, index: number) {
  await page.locator("[data-exercise-id] > button:nth-child(2)").nth(index).click();
  await page.waitForTimeout(300);
  return isCompact(page) ? page.getByRole("dialog") : page.locator("section[aria-labelledby=det-h]");
}

async function closeExercise(page: Page) {
  if (!isCompact(page)) return;
  await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
  await dialogClosed(page);
}

async function addDay(page: Page, n: number, title: string) {
  await page.getByRole("button", { name: "Aggiungi giorno" }).filter({ visible: true }).first().click();
  const input = page.locator(`input[placeholder^="Giorno ${n} "]`);
  await expect(input).toBeVisible();
  await input.fill(title);
}

async function selectDay(page: Page, title: string) {
  if (isCompact(page)) await page.getByRole("tablist", { name: "Giorni della scheda" }).getByRole("tab", { name: new RegExp(title) }).click();
  else await page.getByRole("button", { name: new RegExp(`^${title}`) }).first().click();
}

async function openShare(page: Page) {
  await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
  const dlg = page.getByRole("dialog", { name: "Condividi su WhatsApp" });
  await expect(dlg.getByText("PDF pronto (A4)")).toBeVisible({ timeout: 60_000 });
  await expect(dlg.getByText(/immagin[ei] pront[ae]/i)).toBeVisible({ timeout: 90_000 });
  return dlg;
}

async function saveNow(page: Page) {
  await page.getByRole("button", { name: "Altre azioni" }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Salva ora" }).click();
  await expectSaved(page);
}

test("flusso completo della trainer: cliente, scheda di 3 giorni, alimentazione, PDF, immagini e WhatsApp", async ({ page }, info) => {
  test.setTimeout(600_000);
  const tag = info.project.name;
  const compact = isCompact(page);
  const errors = watchErrors(page);
  const waUrls = await blockWhatsApp(page);
  if (compact) await stubShareSheet(page, "complete");
  const firstName = `Giulia ${tag}`;
  const clientName = `${firstName} ${LONG_LAST_NAME}`;
  const customExercise = `Ponte gluteo ${tag}`;
  const customFood = `Crema di ceci ${tag}`;

  await test.step("2. Crea un cliente (nome lungo, numero WhatsApp)", async () => {
    await page.goto("/clients");
    await page.getByRole("button", { name: "Nuovo cliente" }).first().click();
    await page.locator("#firstName").fill(firstName);
    await page.locator("#lastName").fill(LONG_LAST_NAME);
    await page.locator("#phone").fill("333 123 4567");
    await page.locator("#goalDetails").fill("Tonificare gambe e glutei, 3 allenamenti a settimana.");
    await page.getByRole("button", { name: "Aggiungi cliente" }).click();
    await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: clientName }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
  const clientUrl = page.url();

  await test.step("3–6. Scheda di 3 giorni con esercizi, esercizio personalizzato, serie/ripetizioni/recupero", async () => {
    await page.getByRole("link", { name: "Nuova scheda", exact: true }).first().click();
    await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}\?new=1/);
    await expect(page.getByText(clientName).first()).toBeVisible();
    await page.locator('input[placeholder^="Giorno 1 "]').fill("Gambe");

    await addLibraryExercises(page, ["squat", "affondi"]);
    await expect(page.locator("[data-exercise-id]")).toHaveCount(2);

    // 5. Custom exercise, saved to the library
    await openExercisePicker(page);
    await page.getByRole("button", { name: /Aggiungi esercizio personalizzato/ }).click();
    await page.locator("#cx-name").fill(customExercise);
    await page.getByRole("button", { name: "Aggiungi alla scheda" }).click();
    await page.waitForTimeout(600);
    if (await page.getByRole("dialog").count()) {
      await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
      await dialogClosed(page);
    }
    await expect(page.locator("[data-exercise-id]", { hasText: customExercise })).toHaveCount(1);

    // 6. Sets, reps (range), load (decimal), rest
    const details = await openExercise(page, 0);
    const sets = Number(await details.getByLabel("Serie", { exact: true }).inputValue());
    await details.getByRole("button", { name: "Una serie in più" }).click();
    await details.getByLabel("Ripetizioni", { exact: true }).fill("8-10");
    await details.getByLabel("Carico", { exact: true }).fill("42,5");
    await details.getByLabel("Carico", { exact: true }).press("Tab");
    await details.getByRole("radio", { name: "secondi" }).click();
    await details.getByLabel("Recupero", { exact: true }).fill("75");
    await details.getByLabel("Recupero", { exact: true }).press("Tab");
    await closeExercise(page);
    const row = page.locator("[data-exercise-id]").first();
    await expect(row).toContainText("8-10");
    await expect(row).toContainText("42,5 kg");
    await expect(row).toContainText(`${sets + 1} ×`);

    await addDay(page, 2, "Petto e spalle");
    await addLibraryExercises(page, ["panca", "lento"]);
    await addDay(page, 3, "Schiena");
    await addLibraryExercises(page, ["rematore", "lat machine"]);
    await expect(page.locator("[data-exercise-id]")).toHaveCount(2);
  });

  let workoutUrl = "";
  await test.step("7. Salva la scheda", async () => {
    await saveNow(page);
    await expect(page).not.toHaveURL(/new=1/);
    workoutUrl = page.url();
  });

  await test.step("8–9. Aggiorna il browser e verifica la scheda salvata", async () => {
    await page.reload();
    for (const title of ["Gambe", "Petto e spalle", "Schiena"]) await expect(compact ? page.getByRole("tab", { name: new RegExp(title) }) : page.getByRole("button", { name: new RegExp(`^${title}`) }).first()).toBeVisible();
    await selectDay(page, "Gambe");
    await expect(page.locator("[data-exercise-id]")).toHaveCount(3);
    await expect(page.locator("[data-exercise-id]", { hasText: customExercise })).toHaveCount(1);
    const details = await openExercise(page, 0);
    await expect(details.getByLabel("Ripetizioni", { exact: true })).toHaveValue("8-10");
    await expect(details.getByLabel("Carico", { exact: true })).toHaveValue("42,5");
    await expect(details.getByLabel("Recupero", { exact: true })).toHaveValue("75");
    await closeExercise(page);
  });

  await test.step("10–12. PDF con immagini, immagini per giorno, condivisione WhatsApp", async () => {
    const dlg = await openShare(page);
    await expect(dlg.locator("#share-img")).toHaveText(/Immagini \(3\)/);
    const [pdf] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "Scarica PDF" }).click()]);
    expect(pdf.suggestedFilename()).toContain(LONG_LAST_NAME);
    const size = await checkDownload(pdf, info.outputPath("scheda-allenamento.pdf"), "pdf");
    expect(size, "PDF con immagini").toBeGreaterThan(50_000);

    const images = await collectDownloads(page, () => dlg.getByRole("button", { name: "Scarica immagini" }).click());
    expect(images.map((d) => d.suggestedFilename())).toHaveLength(3);
    for (const [i, d] of images.entries()) await checkDownload(d, info.outputPath(`giorno-${i + 1}.jpg`), "jpg");
    expect(images[0].suggestedFilename()).toContain("Giorno 1 – Gambe");

    await dlg.locator("textarea").fill(`Ciao ${firstName}! Ecco la tua scheda.`);
    if (compact) {
      await dlg.getByRole("button", { name: "Invia immagini" }).click();
      await expect(dlg.getByText("Pannello di condivisione completato.")).toBeVisible();
      const s = await shared(page);
      expect(s).toHaveLength(1);
      expect(s[0].files).toHaveLength(3);
      expect(s[0].text).toBe(`Ciao ${firstName}! Ecco la tua scheda.`);
      expect(waUrls).toHaveLength(0);
    } else {
      const fallback = await collectDownloads(page, () => dlg.getByRole("button", { name: "Invia immagini" }).click());
      expect(fallback).toHaveLength(3);
      await expect(dlg.getByText("Ultimo passaggio in WhatsApp:")).toBeVisible();
      expect(waUrls.some((u) => u.startsWith("https://wa.me/393331234567?text="))).toBe(true);
    }
    await expect(page.getByText(/\bInviat[oa]\b/)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await dialogClosed(page);
  });

  await test.step("13–15. Scheda alimentare: alimento dalla libreria, alimento personalizzato, pasto personalizzato", async () => {
    await page.goto(clientUrl);
    await page.getByRole("link", { name: "Nuova scheda alimentare" }).first().click();
    await expect(page).toHaveURL(/\/nutrition\/[0-9a-f-]{36}\?new=1/);
    await page.getByRole("button", { name: /Allenamento \/ Riposo/ }).click();

    // library food
    const breakfast = page.locator('section[aria-label="Colazione"]');
    await breakfast.getByRole("button", { name: "Aggiungi alimento", exact: true }).click();
    await page.getByLabel("Cerca alimento o ricetta").fill("avena");
    await page.locator('ul[aria-label="Alimenti"] li > button').first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
    await dialogClosed(page);
    await expect(breakfast.locator("[data-item-id]")).toHaveCount(1);

    // 14. missing food: only the values that are known (carbs and fat left empty)
    const lunch = page.locator('section[aria-label="Pranzo"]');
    await lunch.getByRole("button", { name: "+ Aggiungi alimento personalizzato" }).click();
    await page.locator("#cf-name").fill(customFood);
    await page.locator("#cf-amount").fill("120");
    await page.getByLabel("Calorie (kcal)").fill("180");
    await page.getByLabel("Proteine (g)").fill("7,5");
    await page.locator("#cf-source").fill("Etichetta del prodotto");
    await page.getByRole("button", { name: "Aggiungi al pasto" }).click();
    await page.waitForTimeout(600);
    if (await page.getByRole("dialog").count()) {
      await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
      await dialogClosed(page);
    }
    await expect(lunch).toContainText(customFood);
    await expect(lunch).toContainText("120 g");
    await expect(lunch).not.toContainText("Totale verificato");

    // 15. custom meal with time, notes and preparation
    await page.getByRole("button", { name: "Crea nuovo pasto" }).filter({ visible: true }).first().click();
    await page.locator("#meal-name").fill("Pre-allenamento");
    await page.locator("#meal-time").fill("17:30");
    await page.locator("#meal-notes").fill("Almeno 60 minuti prima dell'allenamento.");
    await page.locator("#meal-prep").fill("Frulla tutto con ghiaccio.");
    await page.getByRole("button", { name: "Crea pasto" }).click();
    await dialogClosed(page);
    const pre = page.locator('section[aria-label="Pre-allenamento"]');
    await expect(pre).toHaveAttribute("data-meal", /^custom_/);
    await pre.getByRole("button", { name: "Aggiungi alimento", exact: true }).click();
    await page.getByLabel("Cerca alimento o ricetta").fill("banana");
    await page.locator('ul[aria-label="Alimenti"] li > button').first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
    await dialogClosed(page);
    await expect(pre.locator("[data-item-id]")).toHaveCount(1);
  });

  await test.step("16. Salva e riapri la scheda alimentare", async () => {
    await saveNow(page);
    await expect(page).not.toHaveURL(/new=1/);
    await page.reload();
    await expect(page.locator('section[aria-label="Colazione"] [data-item-id]')).toHaveCount(1);
    await expect(page.locator('section[aria-label="Pranzo"]')).toContainText(customFood);
    const pre = page.locator('section[aria-label="Pre-allenamento"]');
    await expect(pre.getByLabel("Orario di Pre-allenamento")).toHaveValue("17:30");
    await expect(pre).toContainText("Frulla tutto con ghiaccio.");
    await expect(pre.locator("[data-item-id]")).toHaveCount(1);
  });

  await test.step("17. Esporta PDF e immagini della scheda alimentare", async () => {
    const dlg = await openShare(page);
    const [pdf] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "Scarica PDF" }).click()]);
    expect(pdf.suggestedFilename()).toMatch(/^Scheda alimentare - /);
    await checkDownload(pdf, info.outputPath("scheda-alimentare.pdf"), "pdf");
    await dlg.getByRole("radio", { name: "PNG" }).click();
    await expect(dlg.getByText(/immagin[ei] pront[ae]/i)).toBeVisible({ timeout: 90_000 });
    const label = (await dlg.locator("#share-img").textContent())?.trim() ?? "";
    const expected = Number(label.match(/\((\d+)\)/)?.[1] ?? 1);
    const images = await collectDownloads(page, () => dlg.getByRole("button", { name: /^Scarica immagin/ }).click());
    expect(images).toHaveLength(expected);
    for (const [i, d] of images.entries()) await checkDownload(d, info.outputPath(`alimentazione-${i + 1}.png`), "png");
    await page.keyboard.press("Escape");
    await dialogClosed(page);
  });

  await test.step("Storico schede del cliente", async () => {
    await page.goto(clientUrl);
    await expect(page.getByRole("heading", { name: "Storico schede" })).toBeVisible();
    const history = page.getByRole("list", { name: "Storico schede" });
    await expect(history.getByRole("link", { name: /Alimentazione/ })).toHaveCount(1);
    await expect(history.getByRole("link", { name: /Allenamento/ })).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: info.outputPath("cliente.png"), fullPage: true });
  });

  expect(workoutUrl).toMatch(/\/workouts\/[0-9a-f-]{36}$/);
  expect(errors, "errori nel browser").toEqual([]);
});
