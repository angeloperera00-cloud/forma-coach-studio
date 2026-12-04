// Responsive audit: screenshots + horizontal overflow detection.
import { chromium } from "@playwright/test";
const [base, outDir, ...pages] = process.argv.slice(2);
const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 768 ? 800 : w < 1280 ? 1000 : 900 }, deviceScaleFactor: 1, hasTouch: w < 1024, isMobile: w < 768 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  for (const p of pages) {
    await page.goto(base + p, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const de = document.documentElement;
      const over = de.scrollWidth - de.clientWidth;
      const offenders = [];
      if (over > 0) for (const el of document.querySelectorAll("body *")) {
        const b = el.getBoundingClientRect();
        if (b.right > de.clientWidth + 1 && b.width > 0 && getComputedStyle(el).position !== "fixed") offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(b.right)}`);
      }
      return { over, offenders: offenders.slice(0, 4) };
    });
    if (r.over > 0) problems.push(`${w}px ${p}: overflow ${r.over}px ${r.offenders.join(" | ")}`);
    const name = `${p.replace(/[^a-z0-9]+/gi, "_") || "home"}-${w}.png`;
    await page.screenshot({ path: `${outDir}/${name}`, fullPage: w <= 430 ? false : false });
  }
  if (errors.length) problems.push(`${w}px console: ${[...new Set(errors)].slice(0, 3).join(" || ")}`);
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no overflow / console errors");
