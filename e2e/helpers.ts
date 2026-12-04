import { expect, type Download, type Page } from "@playwright/test";
import fs from "node:fs";

/** Below 1024 px the editors use the phone layout (stacked steps, bottom bar, details in a sheet). */
export const isCompact = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024;

/** Records browser errors (WhatsApp requests are blocked on purpose and ignored). */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/ERR_FAILED|ERR_BLOCKED|ERR_INTERNET_DISCONNECTED|wa\.me|whatsapp|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  return errors;
}

/** The tests never contact WhatsApp: requests are recorded and aborted. */
export async function blockWhatsApp(page: Page) {
  const urls: string[] = [];
  await page.context().route(/https:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//, (route) => {
    urls.push(route.request().url());
    return route.abort();
  });
  return urls;
}

export async function expectSaved(page: Page) {
  await expect(page.getByText("Tutte le modifiche sono state salvate.").filter({ visible: true }).first()).toBeVisible({ timeout: 25_000 });
}

export async function expectNoHorizontalOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "horizontal overflow (px)").toBeLessThanOrEqual(0);
}

export async function dialogClosed(page: Page) {
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 8_000 }).catch(() => {});
}

/** Saves a download and checks its first bytes. */
export async function checkDownload(download: Download, path: string, kind: "pdf" | "jpg" | "png") {
  await download.saveAs(path);
  const head = fs.readFileSync(path).subarray(0, 8);
  if (kind === "pdf") expect(head.subarray(0, 5).toString()).toBe("%PDF-");
  if (kind === "jpg") expect([head[0], head[1], head[2]]).toEqual([0xff, 0xd8, 0xff]);
  if (kind === "png") expect(head.subarray(1, 4).toString()).toBe("PNG");
  return fs.statSync(path).size;
}

/** Collects every download fired while `action` runs (and for `settle` ms after). */
export async function collectDownloads(page: Page, action: () => Promise<unknown>, settle = 2500) {
  const list: Download[] = [];
  const on = (d: Download) => list.push(d);
  page.on("download", on);
  await action();
  await page.waitForTimeout(settle);
  page.off("download", on);
  return list;
}

/** Makes navigator.share available as on a phone; `mode` decides how the share panel ends. */
export async function stubShareSheet(page: Page, mode: "complete" | "cancel") {
  await page.addInitScript((m) => {
    const w = window as unknown as { __shared: unknown[] };
    w.__shared = [];
    Object.defineProperty(navigator, "canShare", { configurable: true, value: (d: ShareData) => Boolean(d?.files?.length) });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (d: ShareData) => {
        if (m === "cancel") throw new DOMException("Share canceled", "AbortError");
        w.__shared.push({ text: d.text, files: (d.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })) });
      },
    });
  }, mode);
}

export const shared = (page: Page) => page.evaluate(() => (window as unknown as { __shared: { text: string; files: { name: string; type: string; size: number }[] }[] }).__shared);
