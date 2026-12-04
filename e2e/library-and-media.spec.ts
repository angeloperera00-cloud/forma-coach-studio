import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { checkDownload, dialogClosed, expectSaved, isCompact, watchErrors } from "./helpers";

/*
 * Custom exercises WITH a photo (upload → sheet → library → PDF and PNG exports), upload security,
 * and custom recipes used in a nutrition sheet. Fictional data only.
 */

const only = (name: string) => test.info().project.name === name;
const MAGENTA = { r: 230, g: 0, b: 160 };

/**
 * A typical phone photo: a small JPEG (uploaded as is by the browser) with an EXIF rotation and GPS-like
 * metadata. The server must store it upright, without metadata.
 */
const photo = () =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: MAGENTA } })
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .toBuffer();

/** Share of pixels close to the test colour. */
async function magentaShare(file: Buffer) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let hits = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (Math.abs(data[i] - MAGENTA.r) < 40 && data[i + 1] < 60 && Math.abs(data[i + 2] - MAGENTA.b) < 50) hits++;
  }
  return hits / (data.length / info.channels);
}

async function newWorkout(page: Page, name: string) {
  await page.goto("/workouts/new");
  await expect(page).toHaveURL(/\?new=1/);
  await page.locator('input[placeholder="Es. Forza e tonificazione"]').fill(name);
}

test("esercizio personalizzato con foto: caricamento, scheda, libreria, PDF e immagine PNG", async ({ page }, info) => {
  test.skip(only("tablet"), "coperto da desktop e telefono");
  const errors = watchErrors(page);
  const name = `Hip thrust con elastico ${info.project.name}`;
  await newWorkout(page, `Scheda con foto ${info.project.name}`);

  if (isCompact(page)) await page.locator("[data-editor-bar]").getByRole("button", { name: "Aggiungi esercizio" }).click();
  else await page.getByRole("button", { name: "Aggiungi il primo esercizio" }).click();
  await page.getByRole("button", { name: /Aggiungi esercizio personalizzato/ }).click();
  await page.locator("#cx-name").fill(name);
  await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name: "IMG_0412.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByRole("button", { name: "Sostituisci immagine" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Aggiungi alla scheda" }).click();
  await page.waitForTimeout(600);
  if (await page.getByRole("dialog").count()) {
    await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
    await dialogClosed(page);
  }

  // The row shows the uploaded photo (stored as JPG, rotated upright: portrait 600×900).
  const row = page.locator("[data-exercise-id]", { hasText: name });
  await expect(row).toHaveCount(1);
  const img = row.locator("img").first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  const src = await img.evaluate((el: HTMLImageElement) => new URL(el.currentSrc || el.src).searchParams.get("url") ?? new URL(el.currentSrc || el.src).pathname);
  const stored = await page.request.get(src);
  expect(stored.status()).toBe(200);
  const storedBytes = await stored.body();
  const meta = await sharp(storedBytes).metadata();
  expect(meta.format).toBe("jpeg");
  expect([meta.width, meta.height], "rotazione EXIF applicata").toEqual([600, 900]);
  expect(meta.exif, "metadati rimossi").toBeUndefined();
  await expectSaved(page);

  if (only("desktop")) {
    // In the library, with the photo
    const sheetUrl = page.url().replace(/\?.*$/, "");
    await page.goto("/exercises");
    await page.getByLabel("Cerca esercizi").fill(name);
    await expect(page.getByText(name).first()).toBeVisible();

    // The exports contain the photo
    await page.goto(sheetUrl);
    await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
    const dlg = page.getByRole("dialog", { name: "Condividi su WhatsApp" });
    await expect(dlg.getByText("PDF pronto (A4)")).toBeVisible({ timeout: 60_000 });
    const [pdf] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "Scarica PDF" }).click()]);
    const pdfPath = info.outputPath("scheda-con-foto.pdf");
    await checkDownload(pdf, pdfPath, "pdf");
    const pdfText = (await import("node:fs")).readFileSync(pdfPath).toString("latin1");
    expect((pdfText.match(/\/Subtype\s*\/Image/g) ?? []).length, "foto incorporata nel PDF").toBeGreaterThanOrEqual(1);

    await dlg.getByRole("radio", { name: "PNG" }).click();
    await expect(dlg.getByText(/immagin[ei] pront[ae]/i)).toBeVisible({ timeout: 90_000 });
    const [png] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: /^Scarica immagin/ }).click()]);
    const pngPath = info.outputPath("giorno-con-foto.png");
    await checkDownload(png, pngPath, "png");
    const pngBytes = (await import("node:fs")).readFileSync(pngPath);
    expect((await sharp(pngBytes).metadata()).width, "PNG ad alta risoluzione").toBeGreaterThanOrEqual(1080);
    expect(await magentaShare(pngBytes), "foto presente nell'immagine").toBeGreaterThan(0.005);
    await page.keyboard.press("Escape");
  }
  expect(errors).toEqual([]);
});

test("caricamenti: file non immagine rifiutato, accesso richiesto", async ({ page, browser }) => {
  test.skip(!only("desktop"), "solo desktop");
  const fake = await page.request.post("/api/upload", {
    multipart: { folder: "exercises", file: { name: "virus.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") } },
  });
  expect(fake.status()).toBe(415);
  const badFolder = await page.request.post("/api/upload", {
    multipart: { folder: "../../etc", file: { name: "a.png", mimeType: "image/png", buffer: await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer() } },
  });
  expect(badFolder.status()).toBe(400);

  // WebP sent directly is stored as JPG (the PDF cannot embed WebP).
  const webp = await page.request.post("/api/upload", {
    multipart: { folder: "exercises", file: { name: "a.webp", mimeType: "image/webp", buffer: await sharp({ create: { width: 40, height: 30, channels: 3, background: "#e600a0" } }).webp().toBuffer() } },
  });
  expect(webp.status()).toBe(200);
  const { url } = (await webp.json()) as { url: string };
  expect((await sharp(await (await page.request.get(url)).body()).metadata()).format).toBe("jpeg");

  const anon = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: { cookies: [], origins: [] } });
  const res = await anon.request.post("/api/upload", {
    multipart: { folder: "exercises", file: { name: "a.png", mimeType: "image/png", buffer: await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer() } },
  });
  expect(res.status()).toBe(401);
  await anon.close();
});

test("ricetta personalizzata: creata in libreria, usata in un pasto, salvata e riaperta", async ({ page }) => {
  test.skip(!only("desktop"), "solo desktop");
  const recipe = `Bowl pollo e riso ${Date.now()}`;
  await page.goto("/foods");
  await page.getByRole("button", { name: "Nuova ricetta" }).first().click();
  await page.locator("#r-name").fill(recipe);
  await page.locator("#r-servings").fill("2");
  for (const q of ["riso", "pollo"]) {
    await page.getByLabel("Cerca ingrediente").fill(q);
    await page.getByRole("dialog").locator("ul li > button").first().click();
  }
  await expect(page.getByRole("button", { name: "Rimuovi ingrediente" })).toHaveCount(2);
  await page.getByRole("button", { name: "Crea ricetta" }).click();
  await dialogClosed(page);
  await expect(page.getByText(recipe).first()).toBeVisible();

  await page.goto("/nutrition/new");
  const lunch = page.locator('section[aria-label="Pranzo"]');
  await lunch.getByRole("button", { name: "Aggiungi alimento", exact: true }).click();
  await page.getByLabel("Cerca alimento o ricetta").fill(recipe);
  await page.locator('ul[aria-label="Alimenti"] li > button').first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Fatto" }).click();
  await dialogClosed(page);
  await expect(lunch).toContainText(recipe);
  await expectSaved(page);
  await page.goto(page.url().replace(/\?.*$/, ""));
  await expect(page.locator('section[aria-label="Pranzo"]')).toContainText(recipe);
  await expect(page.getByText(/NaN|undefined/)).toHaveCount(0);
});
