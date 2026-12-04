// Opens the main dialogs/menus at several widths and checks they fit the screen without horizontal overflow.
import { chromium } from "@playwright/test";
const base = process.argv[2];
const out = process.argv[3];
const W = "/workouts/8f62b9ed-3a1b-55bd-9cad-f23b29d41e6b";
const N = "/nutrition/33ad41a3-2b3f-516a-a785-e46a3f1724a3";
const cases = [
  ["condivisione", W, async (p) => p.getByRole("button", { name: "Condividi su WhatsApp" }).filter({ visible: true }).first().click()],
  ["altre-azioni", W, async (p) => p.getByRole("button", { name: "Altre azioni" }).filter({ visible: true }).first().click()],
  ["libreria-esercizi", "/workouts/new", async (p, w) => (w < 1024 ? p.locator("[data-editor-bar]").getByRole("button", { name: "Aggiungi esercizio" }).click() : p.getByRole("button", { name: "Aggiungi il primo esercizio" }).click())],
  ["esercizio-personalizzato", "/workouts/new", async (p, w) => {
    await (w < 1024 ? p.locator("[data-editor-bar]").getByRole("button", { name: "Aggiungi esercizio" }).click() : p.getByRole("button", { name: "Aggiungi il primo esercizio" }).click());
    await p.getByRole("button", { name: /Aggiungi esercizio personalizzato/ }).click();
  }],
  ["dettagli-esercizio", W, async (p) => p.locator("[data-exercise-id] > button:nth-child(2)").first().click()],
  ["alimento", "/nutrition/new", async (p) => p.locator('section[aria-label="Colazione"]').getByRole("button", { name: "Aggiungi alimento", exact: true }).click()],
  ["alimento-personalizzato", "/nutrition/new", async (p) => p.locator('section[aria-label="Pranzo"]').getByRole("button", { name: "+ Aggiungi alimento personalizzato" }).click()],
  ["nuovo-pasto", N, async (p) => p.getByRole("button", { name: "Crea nuovo pasto" }).filter({ visible: true }).first().click()],
  ["nuovo-cliente", "/clients", async (p) => p.getByRole("button", { name: "Nuovo cliente" }).first().click()],
  ["ricerca", "/", async (p) => p.getByRole("button", { name: "Cerca" }).filter({ visible: true }).first().click()],
  ["nuova-ricetta", "/foods", async (p) => p.getByRole("button", { name: "Nuova ricetta" }).first().click()],
];
const widths = [[320, 640], [375, 667], [390, 844], [820, 1180], [1440, 900]];
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
for (const [w, h] of widths) {
  const mobile = w < 1024;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, locale: "it-IT" });
  const p = await ctx.newPage();
  for (const [name, url, open] of cases) {
    try {
      await p.goto(base + url, { waitUntil: "networkidle" });
      await open(p, w);
      await p.waitForTimeout(700);
      const r = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth, vh = window.innerHeight;
        const els = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[cmdk-root]')].filter((e) => e.getBoundingClientRect().width > 0);
        const bad = [];
        for (const e of els) {
          const b = e.getBoundingClientRect();
          if (b.left < -1 || b.right > vw + 1) bad.push(`outside x: ${Math.round(b.left)}..${Math.round(b.right)} vw=${vw}`);
          if (b.top < -1 || b.bottom > vh + 1) bad.push(`outside y: ${Math.round(b.top)}..${Math.round(b.bottom)} vh=${vh}`);
          for (const c of e.querySelectorAll("*")) {
            if (c.scrollWidth > c.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(c).overflowX) === false && getComputedStyle(c).overflowX !== "hidden" && c.clientWidth > 0 && getComputedStyle(c).display !== "inline") {
              const cb = c.getBoundingClientRect();
              if (cb.right > b.right + 1) bad.push(`content wider than dialog: ${c.tagName.toLowerCase()}.${String(c.className).slice(0, 40)}`);
            }
          }
        }
        return { n: els.length, bad: [...new Set(bad)].slice(0, 3), doc: document.documentElement.scrollWidth - vw };
      });
      if (!r.n) problems.push(`${w}px ${name}: dialog not found`);
      if (r.bad.length) problems.push(`${w}px ${name}: ${r.bad.join(" | ")}`);
      if (r.doc > 0) problems.push(`${w}px ${name}: page overflow ${r.doc}px`);
      if (w === 320 || w === 390 || w === 1440) await p.screenshot({ path: `${out}/${name}-${w}.png` });
      await p.keyboard.press("Escape");
    } catch (e) {
      problems.push(`${w}px ${name}: ${String(e.message).split("\n")[0]}`);
    }
  }
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "all dialogs fit");
