import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import React from "react";
import { Font, StyleSheet, Text, View } from "@react-pdf/renderer";
import { STORAGE_MEDIA_PREFIX, fromLegacyPublicUrl, storageMediaFromUrl } from "@/lib/media/paths";
import { readStorageMedia } from "@/lib/media/access";

/* --------------------------------- fonts --------------------------------- */
let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  const dir = path.join(process.cwd(), "src", "lib", "pdf", "fonts");
  Font.register({
    family: "Inter",
    fonts: [
      { src: path.join(dir, "Inter_400Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "Inter_500Medium.ttf"), fontWeight: 500 },
      { src: path.join(dir, "Inter_600SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(dir, "Inter_700Bold.ttf"), fontWeight: 700 },
    ],
  });
  // No automatic hyphenation: Italian/English names should wrap on whole words.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

/* -------------------------------- palette -------------------------------- */
/** TONIA green palette (text colours checked for contrast on white). */
export const C = {
  brand: "#123E30",
  primary: "#16834B",
  forest: "#123E30",
  pale: "#F0F6EB",
  tile: "#F3F6F3",
  text: "#17221D",
  muted: "#627168",
  border: "#E8EEEA",
  warning: "#7A4A00",
};

export const BRAND_FOOTER = "Tonia – Personal Trainer";

export type PdfStyle = "simple" | "images";
/** ?style=simple → "Scheda semplice"; anything else → "Scheda con immagini". */
export const pdfStyleFrom = (request: Request): PdfStyle => (new URL(request.url).searchParams.get("style") === "simple" ? "simple" : "images");

export const base = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9.5, color: C.text, paddingTop: 30, paddingBottom: 54, paddingHorizontal: 34, backgroundColor: "#FFFFFF" },
  h2: { fontSize: 13, fontWeight: 700, color: C.text },
  muted: { color: C.muted },
  small: { fontSize: 8, color: C.muted },
  notes: { marginTop: 6, padding: 8, borderRadius: 6, backgroundColor: C.tile, fontSize: 8.5, color: C.text, lineHeight: 1.45 },
});

/* -------------------------------- header --------------------------------- */
function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#FFFFFF", fontSize: size * 0.56, fontWeight: 700, marginTop: -1 }}>t.</Text>
    </View>
  );
}

export function Wordmark({ size = 15 }: { size?: number }) {
  return (
    <Text style={{ fontSize: size, fontWeight: 700, color: C.text }}>
      tonia<Text style={{ color: C.primary }}>.</Text>
    </Text>
  );
}

/** "4 dicembre 2026" */
export const longDate = (d = new Date()) => d.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });

export function DocHeader({ kind, title, client }: { kind: string; title: string; client: string | null }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottomWidth: 0.8, borderBottomColor: C.border }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <BrandMark />
          <View>
            <Wordmark />
            <Text style={{ fontSize: 7.5, color: C.muted, marginTop: 1 }}>Personal Trainer Studio</Text>
          </View>
        </View>
        <Text style={{ fontSize: 8.5, color: C.muted }}>{longDate()}</Text>
      </View>
      <Text style={{ color: C.primary, fontSize: 8, fontWeight: 600, letterSpacing: 1, marginTop: 14, textTransform: "uppercase" }}>{kind}</Text>
      <Text style={{ color: C.text, fontSize: 20, fontWeight: 700, marginTop: 3 }}>{title}</Text>
      {client && (
        <Text style={{ color: C.muted, fontSize: 10, marginTop: 4 }}>
          Cliente: <Text style={{ color: C.text, fontWeight: 600 }}>{client}</Text>
        </Text>
      )}
    </View>
  );
}

export function DocFooter({ footer }: { footer: string | null }) {
  return (
    <View fixed style={{ position: "absolute", bottom: 20, left: 34, right: 34, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderTopWidth: 0.6, borderTopColor: C.border, paddingTop: 6 }}>
      <Text style={{ fontSize: 7.5, color: C.muted, maxWidth: 420 }}>{footer?.trim() || BRAND_FOOTER}</Text>
      <Text style={{ fontSize: 7.5, color: C.muted }} render={({ pageNumber, totalPages }) => `Pagina ${pageNumber} di ${totalPages}`} />
    </View>
  );
}

export function Stat({ label, value, width }: { label: string; value: string; width?: number | string }) {
  return (
    <View style={{ flexGrow: 1, width, backgroundColor: C.tile, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 9 }}>
      <Text style={{ fontSize: 7.5, color: C.muted }}>{label}</Text>
      <Text style={{ fontSize: 12, fontWeight: 700, marginTop: 1 }}>{value}</Text>
    </View>
  );
}

/* --------------------------------- images -------------------------------- */
export type PdfImage = { data: Buffer; format: "png" | "jpg" };
const cache = new Map<string, Promise<PdfImage | null>>();

/** Loads JPEG/PNG images for embedding (react-pdf can't decode WebP); anything else is skipped. */
/** Reads and decodes one image (JPEG/PNG; WebP is converted). Null when missing, unreadable or not allowed. */
/** Loads JPEG/PNG images for embedding (react-pdf can't decode WebP); anything else is skipped. */
/** Reads and decodes one image (JPEG/PNG; WebP is converted). Null when missing, unreadable or not allowed. */
async function readImage(url: string): Promise<PdfImage | null> {
    try {
      let bytes: Buffer;
      const stored = storageMediaFromUrl(url);
      if (stored) {
        // The sheet sent for export may name any path: only the requester's own (or their coach's) files are read.
        const data = await readStorageMedia(stored);
        if (!data) return null;
        bytes = data;
      } else if (url.startsWith(STORAGE_MEDIA_PREFIX)) {
        return null;
      } else if (url.startsWith("/api/media/")) {
        const [, , , folder, file] = url.split("/");
        if (!/^[a-z]+$/.test(folder ?? "") || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(file ?? "")) return null;
        const { demoDataDir } = await import("@/lib/data/demo/repository");
        bytes = await fs.readFile(path.join(await demoDataDir(), "media", folder, file));
      } else if (url.startsWith("/")) {
        const clean = path.normalize(url.split("?")[0]).replace(/^([/\\])+/, "");
        if (clean.startsWith("..")) return null;
        bytes = await fs.readFile(path.join(process.cwd(), "public", clean));
      } else return null; // never fetched from other hosts (no server-side requests to arbitrary URLs)
      if (bytes[0] === 0xff && bytes[1] === 0xd8) return { data: bytes, format: "jpg" };
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { data: bytes, format: "png" };
      // WebP (accepted by uploads made before they were converted on upload): the PDF cannot embed it, so convert it.
      if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") {
        const sharp = (await import("sharp")).default;
        const resized = sharp(bytes).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true });
        return (await sharp(bytes).metadata()).hasAlpha ? { data: await resized.png().toBuffer(), format: "png" } : { data: await resized.flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer(), format: "jpg" };
      }
      return null;
    } catch {
      return null;
    }
}

/** Loads JPEG/PNG images for embedding (react-pdf can't decode WebP); anything else is skipped. */
export function loadImage(raw: string | null | undefined): Promise<PdfImage | null> {
  if (!raw) return Promise.resolve(null);
  // Old public Storage links are read through the same access check as new uploads.
  const url = fromLegacyPublicUrl(raw);
  // Uploaded images depend on who is asking: read them for this request only, never through the shared cache.
  if (url.startsWith("/api/media/")) return readImage(url);
  if (!cache.has(url)) cache.set(url, readImage(url));
  return cache.get(url)!;
}

/* -------------------------------- response ------------------------------- */
export function pdfResponse(buffer: Buffer | Uint8Array, filename: string) {
  const ascii = filename.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || "tonia.pdf";
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function pdfFilename(...parts: (string | null | undefined)[]) {
  return (
    parts
      .filter(Boolean)
      .join(" - ")
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) + ".pdf"
  );
}

export function imageResponse(buffer: Buffer, format: "png" | "jpg", parts: (string | null | undefined)[]) {
  const filename = pdfFilename(...parts).replace(/\.pdf$/, `.${format}`);
  const ascii = filename.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || `tonia.${format}`;
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": format === "jpg" ? "image/jpeg" : "image/png",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
