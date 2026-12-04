import "server-only";
/* eslint-disable @next/next/no-img-element -- images here are rendered by Satori, not the browser */
import { promises as fs } from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import type { Exercise, MealEntry, WorkoutDay } from "@/lib/domain/types";
import { MUSCLE_LABELS, type MuscleGroup } from "@/lib/domain/constants";
import { advancedText, formatKg, formatRestLong, sortDays, supersetInfo, supersetKind } from "@/lib/domain/workout";
import { cellEntries, formatAmount, groupAlternatives, mealLabel, normalizeNutritionSettings, summarizeQuality, totalLabel, totalsText } from "@/lib/domain/nutrition";
import { EXERCISES_PER_IMAGE, MEALS_PER_IMAGE, chunk, workoutDayLabel } from "@/lib/export/parts";
import { BRAND_FOOTER, C, loadImage, longDate, type PdfImage } from "./shared";
import type { NutritionExport, WorkoutExport } from "./requests";

/*
 * Share-friendly images (PNG/JPG) rendered with next/og (Satori): only the sheet content,
 * never the app interface. Long sheets are split per day (and per group of exercises/meals).
 */

export type ImageFormat = "png" | "jpg";
/** Which part of the sheet: a whole day (optionally one chunk of it) or a single exercise. */
export interface ImagePartQuery {
  day: number | null;
  chunk: number | null;
  exercise: string | null;
}

export function partFrom(request: Request): ImagePartQuery {
  const sp = new URL(request.url).searchParams;
  const int = (k: string) => {
    const v = sp.get(k);
    return v !== null && /^\d{1,2}$/.test(v) ? Number(v) : null;
  };
  const ex = sp.get("exercise");
  return { day: int("day"), chunk: int("chunk"), exercise: ex && /^[0-9a-f-]{36}$/i.test(ex) ? ex : null };
}

/** The requested day or exercise is not in the sheet (it was removed meanwhile). */
export class PartNotFound extends Error {}

const WIDTH = 1080;

let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= (async () => {
    const dir = path.join(process.cwd(), "src", "lib", "pdf", "fonts");
    const read = async (file: string) => {
      const b = await fs.readFile(path.join(dir, file));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    };
    return [
      { name: "Inter", data: await read("Inter_400Regular.ttf"), weight: 400 as const, style: "normal" as const },
      { name: "Inter", data: await read("Inter_600SemiBold.ttf"), weight: 600 as const, style: "normal" as const },
      { name: "Inter", data: await read("Inter_700Bold.ttf"), weight: 700 as const, style: "normal" as const },
    ];
  })();
  return fonts;
}

const dataUri = (img: PdfImage | null | undefined) => (img ? `data:image/${img.format === "jpg" ? "jpeg" : "png"};base64,${img.data.toString("base64")}` : null);

/** Renders at a generous height, crops the empty space below the content (margins kept) and encodes to PNG or JPG. */
async function encode(node: React.ReactElement, estimatedHeight: number, format: ImageFormat): Promise<Buffer> {
  const height = Math.min(12000, Math.max(900, Math.round(estimatedHeight * 1.3 + 300)));
  const res = new ImageResponse(node, { width: WIDTH, height, fonts: await loadFonts() });
  const png = Buffer.from(await res.arrayBuffer());
  const sharp = (await import("sharp")).default;
  const { info } = await sharp(png).trim({ background: "#ffffff", threshold: 4 }).toBuffer({ resolveWithObject: true });
  const bottom = -(info.trimOffsetTop ?? 0) + info.height;
  const out = sharp(png)
    .extract({ left: 0, top: 0, width: WIDTH, height: Math.min(height, bottom + 48) })
    .flatten({ background: "#ffffff" });
  return format === "jpg" ? out.jpeg({ quality: 90, mozjpeg: true }).toBuffer() : out.png({ compressionLevel: 9 }).toBuffer();
}

function Frame({ kind, title, client, section, footer, children }: { kind: string; title: string; client: string | null; section: string | null; footer: string | null; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: "#FFFFFF", fontFamily: "Inter", padding: "48px 56px 0", color: C.text }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 24, borderBottom: `2px solid ${C.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", width: 60, height: 60, borderRadius: 17, backgroundColor: C.brand, alignItems: "center", justifyContent: "center", color: "#FFFFFF", fontSize: 34, fontWeight: 700 }}>t.</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 700, lineHeight: 1 }}>
              tonia<span style={{ color: C.primary }}>.</span>
            </div>
            <div style={{ display: "flex", fontSize: 17, color: C.muted, marginTop: 4 }}>Personal Trainer Studio</div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 18, color: C.muted }}>{longDate()}</div>
      </div>
      <div style={{ display: "flex", fontSize: 17, fontWeight: 600, letterSpacing: 2, color: C.primary, marginTop: 28 }}>{kind.toUpperCase()}</div>
      <div style={{ display: "flex", fontSize: 44, fontWeight: 700, lineHeight: 1.12, marginTop: 6 }}>{title}</div>
      {client && <div style={{ display: "flex", fontSize: 22, color: C.muted, marginTop: 10 }}>{`Cliente: ${client}`}</div>}
      {section && <div style={{ display: "flex", marginTop: 26, backgroundColor: C.pale, color: C.forest, borderRadius: 16, padding: "14px 22px", fontSize: 28, fontWeight: 700 }}>{section}</div>}
      <div style={{ display: "flex", flexDirection: "column" }}>{children}</div>
      <div style={{ display: "flex", color: C.muted, fontSize: 17, marginTop: 30, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>{footer?.trim() || BRAND_FOOTER}</div>
    </div>
  );
}

function Chip({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return <div style={{ display: "flex", fontSize: 19, fontWeight: 600, color: strong ? "#FFFFFF" : C.forest, backgroundColor: strong ? C.primary : C.pale, borderRadius: 999, padding: "5px 14px" }}>{children}</div>;
}

const muscles = (ex: Exercise | undefined) => (ex ? ex.primaryMuscles.map((m) => MUSCLE_LABELS[m as MuscleGroup] ?? m).join(", ") : "");

/* ------------------------------------ workout ------------------------------------ */

export async function renderWorkoutImage({ plan, clientName, coach, exercises }: WorkoutExport, format: ImageFormat, part: ImagePartQuery = { day: null, chunk: null, exercise: null }) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const days = sortDays(plan.days).map((day, position) => ({ day, position }));
  const kind = "Scheda di allenamento";
  const title = plan.name || "Scheda di allenamento";

  // Single exercise
  if (part.exercise) {
    const found = days.find(({ day }) => day.exercises.some((x) => x.id === part.exercise));
    const x = found?.day.exercises.find((e) => e.id === part.exercise);
    if (!found || !x) throw new PartNotFound("exercise");
    const ex = byId.get(x.exerciseId);
    const pics = (await Promise.all((ex?.imageUrls ?? []).slice(0, 2).map(async (u) => dataUri(await loadImage(u))))).filter((u): u is string => Boolean(u));
    const adv = advancedText(x);
    const node = (
      <Frame kind={kind} title={title} client={clientName} section={workoutDayLabel(found.day, found.position)} footer={coach.pdfFooter}>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 26 }}>
          <div style={{ display: "flex", fontSize: 38, fontWeight: 700 }}>{ex?.name ?? "Esercizio"}</div>
          {ex && <div style={{ display: "flex", fontSize: 21, color: C.muted, marginTop: 4 }}>{muscles(ex)}</div>}
          {pics.length > 0 && (
            <div style={{ display: "flex", gap: 16, marginTop: 22 }}>
              {pics.map((src, i) => (
                <img key={i} src={src} width={pics.length > 1 ? 476 : 968} height={pics.length > 1 ? 320 : 560} style={{ borderRadius: 20, objectFit: "cover" }} alt="" />
              ))}
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 22 }}>
            <Chip strong>{`${x.sets} serie × ${x.reps}`}</Chip>
            {x.weightKg !== null && <Chip>{`Carico ${formatKg(x.weightKg)}`}</Chip>}
            <Chip>{`Recupero ${formatRestLong(x.restSeconds)}`}</Chip>
          </div>
          {adv && <div style={{ display: "flex", fontSize: 20, color: C.muted, marginTop: 12 }}>{adv}</div>}
          {x.notes && <div style={{ display: "flex", marginTop: 18, backgroundColor: C.tile, borderRadius: 16, padding: "16px 20px", fontSize: 22, lineHeight: 1.45 }}>{x.notes}</div>}
          {ex && ex.instructions.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 20, gap: 8 }}>
              <div style={{ display: "flex", fontSize: 21, fontWeight: 700 }}>Come si esegue</div>
              {ex.instructions.slice(0, 8).map((line, i) => (
                <div key={i} style={{ display: "flex", gap: 10, fontSize: 20, lineHeight: 1.4 }}>
                  <div style={{ display: "flex", color: C.primary, fontWeight: 700, width: 26 }}>{`${i + 1}.`}</div>
                  <div style={{ display: "flex", flexShrink: 1 }}>{line}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Frame>
    );
    return encode(node, 700 + (pics.length ? 600 : 0) + (x.notes ? 140 : 0) + (ex?.instructions.length ?? 0) * 60, format);
  }

  // A day (or one chunk of it), or the whole sheet
  const selected = part.day !== null ? days.filter(({ position }) => position === part.day) : days;
  if (part.day !== null && selected.length === 0) throw new PartNotFound("day");
  const blocks: { day: WorkoutDay; position: number; items: WorkoutDay["exercises"]; offset: number; label: string; showNotes: boolean }[] = [];
  for (const { day, position } of selected) {
    if (day.exercises.length === 0) continue;
    const chunks = chunk(day.exercises, EXERCISES_PER_IMAGE);
    chunks.forEach((items, k) => {
      if (part.chunk !== null && part.day !== null && k !== part.chunk) return;
      blocks.push({ day, position, items, offset: k * EXERCISES_PER_IMAGE, label: `${workoutDayLabel(day, position)}${chunks.length > 1 ? ` (${k + 1} di ${chunks.length})` : ""}`, showNotes: k === 0 });
    });
  }
  if (part.day !== null && part.chunk !== null && blocks.length === 0) throw new PartNotFound("chunk");
  const used = [...new Set(blocks.flatMap((b) => b.items.map((x) => x.exerciseId)))];
  const thumbs = new Map(await Promise.all(used.map(async (id) => [id, dataUri(await loadImage(byId.get(id)?.imageUrls[0]))] as const)));
  const single = part.day !== null && blocks.length === 1;

  const node = (
    <Frame kind={kind} title={title} client={clientName} section={single ? blocks[0].label : null} footer={coach.pdfFooter}>
      {blocks.map((b, bi) => {
        const ss = supersetInfo(b.day.exercises);
        return (
          <div key={`${b.day.id}-${b.offset}`} style={{ display: "flex", flexDirection: "column", marginTop: single ? 8 : bi === 0 ? 26 : 34 }}>
            {!single && <div style={{ display: "flex", backgroundColor: C.pale, color: C.forest, borderRadius: 16, padding: "12px 20px", fontSize: 26, fontWeight: 700 }}>{b.label}</div>}
            {b.showNotes && b.day.notes && <div style={{ display: "flex", fontSize: 19, color: C.muted, marginTop: 12, lineHeight: 1.4 }}>{b.day.notes}</div>}
            {b.items.map((x, i) => {
              const ex = byId.get(x.exerciseId);
              const thumb = thumbs.get(x.exerciseId);
              const info = ss.get(x.id);
              const adv = advancedText(x);
              return (
                <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 20, padding: "18px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", width: 40, fontSize: 24, fontWeight: 700, color: info ? C.primary : C.muted }}>{info ? `${info.label}${info.index}` : String(b.offset + i + 1)}</div>
                  {thumb ? <img src={thumb} width={150} height={100} style={{ borderRadius: 14, objectFit: "cover" }} alt="" /> : <div style={{ display: "flex", width: 150, height: 100, borderRadius: 14, backgroundColor: C.tile }} />}
                  <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>{ex?.name ?? "Esercizio"}</div>
                    {ex && <div style={{ display: "flex", fontSize: 17, color: C.muted, marginTop: 2 }}>{muscles(ex)}</div>}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                      <Chip strong>{`${x.sets} × ${x.reps}`}</Chip>
                      {x.weightKg !== null && <Chip>{formatKg(x.weightKg)}</Chip>}
                      <Chip>{`Rec. ${formatRestLong(x.restSeconds)}`}</Chip>
                    </div>
                    {info?.isFirst && <div style={{ display: "flex", fontSize: 17, fontWeight: 600, color: C.primary, marginTop: 8 }}>{`${supersetKind(info.size)} ${info.label}: senza pausa tra gli esercizi`}</div>}
                    {adv && <div style={{ display: "flex", fontSize: 17, color: C.muted, marginTop: 6 }}>{adv}</div>}
                    {x.notes && <div style={{ display: "flex", fontSize: 19, marginTop: 8, lineHeight: 1.4 }}>{x.notes}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
      {blocks.length === 0 && <div style={{ display: "flex", marginTop: 30, fontSize: 22, color: C.muted }}>Nessun esercizio in questa scheda.</div>}
      {part.day === null && plan.notes && <div style={{ display: "flex", marginTop: 24, backgroundColor: C.tile, borderRadius: 16, padding: "16px 20px", fontSize: 19, lineHeight: 1.45 }}>{plan.notes}</div>}
    </Frame>
  );

  const rows = blocks.reduce((n, b) => n + b.items.length, 0);
  const notes = blocks.reduce((n, b) => n + b.items.filter((x) => x.notes || advancedText(x)).length, 0);
  return encode(node, 520 + blocks.length * 90 + rows * 150 + notes * 40 + (plan.notes ? 140 : 0), format);
}

/* ----------------------------------- nutrition ----------------------------------- */

function FoodLine({ m, pics, alternative }: { m: MealEntry; pics: Map<string, string | null>; alternative?: boolean }) {
  const icon = m.imageUrl ? pics.get(m.imageUrl) : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, paddingLeft: alternative ? 36 : 0 }}>
      {icon ? <img src={icon} width={46} height={46} style={{ objectFit: "contain" }} alt="" /> : <div style={{ display: "flex", width: 46, height: 46, borderRadius: 12, backgroundColor: C.tile }} />}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
        {alternative && <div style={{ display: "flex", fontSize: 14, fontWeight: 700, letterSpacing: 1.5, color: C.primary }}>OPPURE</div>}
        <div style={{ display: "flex", fontSize: 23, fontWeight: 600 }}>{m.name}</div>
        {m.notes && <div style={{ display: "flex", fontSize: 17, color: C.muted, marginTop: 2 }}>{m.notes}</div>}
      </div>
      <div style={{ display: "flex", fontSize: 22, fontWeight: 700 }}>{formatAmount(m.amount, m.unit)}</div>
    </div>
  );
}

export async function renderNutritionImage({ plan, clientName, coach, sourceOf }: NutritionExport, format: ImageFormat, part: ImagePartQuery = { day: null, chunk: null, exercise: null }) {
  const settings = normalizeNutritionSettings(plan.settings, plan.meals);
  const days = settings.days.filter((d) => (part.day === null ? true : d.index === part.day));
  if (part.day !== null && days.length === 0) throw new PartNotFound("day");

  const blocks: { dayIndex: number; label: string; meals: typeof settings.meals; last: boolean }[] = [];
  for (const d of days) {
    const meals = settings.meals.filter((m) => cellEntries(plan.meals, d.index, m.slot).length > 0);
    if (meals.length === 0) continue;
    const chunks = chunk(meals, MEALS_PER_IMAGE);
    chunks.forEach((list, k) => {
      if (part.chunk !== null && part.day !== null && k !== part.chunk) return;
      blocks.push({ dayIndex: d.index, label: `${d.name}${chunks.length > 1 ? ` (${k + 1} di ${chunks.length})` : ""}`, meals: list, last: k === chunks.length - 1 });
    });
  }
  if (part.day !== null && part.chunk !== null && blocks.length === 0) throw new PartNotFound("chunk");
  const shownEntries: MealEntry[] = blocks.flatMap((b) => b.meals.flatMap((m) => cellEntries(plan.meals, b.dayIndex, m.slot)));
  const urls = [...new Set([...shownEntries.map((m) => m.imageUrl), ...blocks.flatMap((b) => b.meals.map((m) => m.imageUrl))].filter((u): u is string => Boolean(u)))];
  const pics = new Map(await Promise.all(urls.map(async (u) => [u, dataUri(await loadImage(u))] as const)));
  const single = part.day !== null && blocks.length === 1;

  const node = (
    <Frame kind="Scheda alimentare" title={plan.name || "Scheda alimentare"} client={clientName} section={single ? blocks[0].label : null} footer={coach.pdfFooter}>
      {blocks.map((b, bi) => {
        const summary = summarizeQuality(
          plan.meals.filter((m) => m.day === b.dayIndex),
          sourceOf,
        );
        return (
          <div key={`${b.dayIndex}-${bi}`} style={{ display: "flex", flexDirection: "column", marginTop: single ? 8 : bi === 0 ? 26 : 34 }}>
            {!single && <div style={{ display: "flex", backgroundColor: C.pale, color: C.forest, borderRadius: 16, padding: "12px 20px", fontSize: 26, fontWeight: 700 }}>{b.label}</div>}
            {b.meals.map((meal) => {
              const items = cellEntries(plan.meals, b.dayIndex, meal.slot);
              const mealPic = meal.imageUrl ? pics.get(meal.imageUrl) : null;
              return (
                <div key={meal.slot} style={{ display: "flex", flexDirection: "column", gap: 12, padding: "20px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    {mealPic && <img src={mealPic} width={64} height={64} style={{ borderRadius: 14, objectFit: "cover" }} alt="" />}
                    <div style={{ display: "flex", flexGrow: 1, fontSize: 27, fontWeight: 700 }}>{mealLabel(meal)}</div>
                    {meal.time && <div style={{ display: "flex", fontSize: 20, color: C.muted }}>{`ore ${meal.time}`}</div>}
                  </div>
                  {groupAlternatives(items).map(({ main, alternatives }) => (
                    <div key={main.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <FoodLine m={main} pics={pics} />
                      {alternatives.map((a) => (
                        <FoodLine key={a.id} m={a} pics={pics} alternative />
                      ))}
                    </div>
                  ))}
                  {meal.notes && <div style={{ display: "flex", fontSize: 18, color: C.muted, lineHeight: 1.4 }}>{meal.notes}</div>}
                  {meal.preparation && <div style={{ display: "flex", backgroundColor: C.tile, borderRadius: 14, padding: "12px 16px", fontSize: 18, lineHeight: 1.45 }}>{`Preparazione: ${meal.preparation}`}</div>}
                </div>
              );
            })}
            {b.last && summary.entries > 0 && (
              <div style={{ display: "flex", marginTop: 16, fontSize: 18, color: C.muted }}>
                {`${totalLabel(summary)} del giorno: ${totalsText(summary)}${summary.unknown > 0 ? ` · ${summary.unknown} senza valori (esclusi)` : ""}`}
              </div>
            )}
          </div>
        );
      })}
      {blocks.length === 0 && <div style={{ display: "flex", marginTop: 30, fontSize: 22, color: C.muted }}>Nessun alimento in questa scheda.</div>}
      {part.day === null && plan.notes && <div style={{ display: "flex", marginTop: 24, backgroundColor: C.tile, borderRadius: 16, padding: "16px 20px", fontSize: 19, lineHeight: 1.45 }}>{plan.notes}</div>}
    </Frame>
  );

  const meals = blocks.reduce((n, b) => n + b.meals.length, 0);
  const extras = blocks.reduce((n, b) => n + b.meals.filter((m) => m.notes || m.preparation).length, 0);
  return encode(node, 520 + blocks.length * 110 + meals * 110 + shownEntries.length * 70 + extras * 80 + (plan.notes ? 140 : 0), format);
}
