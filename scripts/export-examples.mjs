// Usage: node deliverables.mjs <baseURL> <outDir>
// Signs in with the demo account (fictional data), takes screenshots, downloads example exports.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const [base, out] = process.argv.slice(2);
const shots = path.join(out, "screenshots");
const exportsDir = path.join(out, "exports");
fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(exportsDir, { recursive: true });

const WORKOUT = "8f62b9ed-3a1b-55bd-9cad-f23b29d41e6b";
const NUTRITION = "33ad41a3-2b3f-516a-a785-e46a3f1724a3";
const pages = [
  ["home", "/"],
  ["clienti", "/clients"],
  ["schede", "/workouts"],
  ["scheda-editor", `/workouts/${WORKOUT}`],
  ["alimentazione", "/nutrition"],
  ["alimentazione-editor", `/nutrition/${NUTRITION}`],
  ["esercizi", "/exercises"],
  ["altro", "/altro"],
];
const sizes = [
  ["telefono-390", { width: 390, height: 844 }, true],
  ["tablet-820", { width: 820, height: 1180 }, true],
  ["macbook-1440", { width: 1440, height: 900 }, false],
  ["desktop-1920", { width: 1920, height: 1080 }, false],
];

const browser = await chromium.launch({ channel: "chrome" });
const login = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const lp = await login.newPage();
await lp.goto(base + "/login");
const alt = lp.getByRole("button", { name: "Usa telefono / email / nome utente" });
if (await alt.isVisible().catch(() => false)) {
  await alt.click();
  await lp.locator("#identifier").fill("coach@forma.demo");
  await lp.locator("#password").fill("forma-demo-2026");
  await lp.getByRole("button", { name: "Accedi", exact: true }).click();
  await lp.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const state = await login.storageState();
await lp.screenshot({ path: path.join(shots, "accesso.png") });

for (const [label, viewport, mobile] of sizes) {
  const ctx = await browser.newContext({ viewport, storageState: state, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, locale: "it-IT" });
  const page = await ctx.newPage();
  for (const [name, url] of pages) {
    await page.goto(base + url, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, `${label}_${name}.png`) });
  }
  // Share dialog
  await page.goto(base + `/workouts/${WORKOUT}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
  await page.getByRole("dialog").getByText("PDF pronto (A4)").waitFor({ timeout: 60000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(shots, `${label}_condivisione-whatsapp.png`) });
  await ctx.close();
}

// Example exports through the share dialog, exactly as the trainer downloads them.
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state, acceptDownloads: true, locale: "it-IT" });
const page = await ctx.newPage();
const save = async (button, prefix) => {
  const files = [];
  const on = (d) => files.push(d);
  page.on("download", on);
  await button.click();
  await page.waitForTimeout(3000);
  page.off("download", on);
  for (const [i, d] of files.entries()) await d.saveAs(path.join(exportsDir, `${prefix}${files.length > 1 ? `-${i + 1}` : ""}${path.extname(d.suggestedFilename())}`));
};
for (const [kind, url] of [["allenamento", `/workouts/${WORKOUT}`], ["alimentare", `/nutrition/${NUTRITION}`]]) {
  await page.goto(base + url, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click();
  const dlg = page.getByRole("dialog", { name: "Condividi su WhatsApp" });
  for (const [style, suffix] of [["Scheda con immagini", ""], ["Scheda semplice", "-semplice"]]) {
    await dlg.getByRole("radio", { name: style }).click();
    await dlg.getByText("PDF pronto (A4)").waitFor({ timeout: 90000 });
    await save(dlg.getByRole("button", { name: "Scarica PDF" }), `esempio-scheda-${kind}${suffix}`);
  }
  for (const fmt of ["PNG", "JPG"]) {
    await dlg.getByRole("radio", { name: fmt }).click();
    await dlg.getByText(/immagin[ei] pront[ae]/i).waitFor({ timeout: 120000 });
    await save(dlg.getByRole("button", { name: /^Scarica immagin/ }), `esempio-${kind}-${fmt.toLowerCase()}`);
  }
  await page.keyboard.press("Escape");
}
await browser.close();
console.log("done", out);
