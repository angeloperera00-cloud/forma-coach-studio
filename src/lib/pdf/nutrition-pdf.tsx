import "server-only";
/* eslint-disable jsx-a11y/alt-text -- react-pdf <Image> is not an HTML img */
import React from "react";
import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { CoachProfile, MealEntry, NutritionPlan } from "@/lib/domain/types";
import type { FoodSource } from "@/lib/domain/constants";
import { cellEntries, formatAmount, groupAlternatives, mealLabel, normalizeNutritionSettings, summarizeQuality, totalLabel, totalsText } from "@/lib/domain/nutrition";
import { C, DocFooter, DocHeader, base, loadImage, registerFonts, type PdfImage, type PdfStyle } from "./shared";

interface Input {
  plan: NutritionPlan;
  clientName: string | null;
  coach: CoachProfile;
  sourceOf?: (foodId: string) => FoodSource | undefined;
  style?: PdfStyle;
}

export async function renderNutritionPdf({ plan, clientName, coach, sourceOf = () => undefined, style = "images" }: Input): Promise<Buffer> {
  registerFonts();
  const settings = normalizeNutritionSettings(plan.settings, plan.meals);
  const urls = style === "images" ? [...new Set([...plan.meals.map((m) => m.imageUrl), ...settings.meals.map((m) => m.imageUrl)].filter((u): u is string => Boolean(u)))] : [];
  const images = new Map<string, PdfImage | null>(await Promise.all(urls.map(async (u) => [u, await loadImage(u)] as const)));
  return renderToBuffer(<NutritionDocument plan={{ ...plan, settings }} clientName={clientName} coach={coach} images={images} sourceOf={sourceOf} style={style} />);
}

const COL = { amount: 70, notes: 160 };

function FoodGroup({ g, img, withImages }: { g: { main: MealEntry; alternatives: MealEntry[] }; img: (url: string | null | undefined) => PdfImage | null; withImages: boolean }) {
  return (
    <View>
      <FoodRow m={g.main} pic={img(g.main.imageUrl)} withImages={withImages} />
      {g.alternatives.map((a) => (
        <FoodRow key={a.id} m={a} pic={img(a.imageUrl)} withImages={withImages} alternative />
      ))}
    </View>
  );
}

function FoodRow({ m, pic, withImages, alternative }: { m: MealEntry; pic: PdfImage | null; withImages: boolean; alternative?: boolean }) {
  return (
    <View wrap={false} style={{ flexDirection: "row", alignItems: "center", paddingVertical: withImages ? 4 : 3.5, paddingRight: 2, paddingLeft: alternative ? 18 : 2, borderBottomWidth: 0.5, borderBottomColor: C.border }}>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingRight: 6 }}>
        {withImages && (pic ? <Image src={pic} style={{ width: 22, height: 22, objectFit: "contain" }} /> : <View style={{ width: 22, height: 22, borderRadius: 4, backgroundColor: C.tile }} />)}
        <Text style={{ fontSize: 9.5, flexShrink: 1 }}>
          {alternative ? <Text style={{ fontSize: 7.5, fontWeight: 700, color: C.primary }}>{"OPPURE  "}</Text> : null}
          <Text style={{ fontWeight: 600 }}>{m.name}</Text>
        </Text>
      </View>
      <Text style={{ width: COL.amount, textAlign: "right", fontWeight: 600 }}>{formatAmount(m.amount, m.unit) || "—"}</Text>
      <Text style={{ width: COL.notes, paddingLeft: 10, fontSize: 8, color: C.text, lineHeight: 1.35 }}>{m.notes || ""}</Text>
    </View>
  );
}

function NutritionDocument({ plan, clientName, coach, images, sourceOf, style }: Required<Omit<Input, "style">> & { images: Map<string, PdfImage | null>; style: PdfStyle }) {
  const withImages = style === "images";
  const days = plan.settings.days.filter((d) => plan.meals.some((m) => m.day === d.index));
  const img = (url: string | null | undefined) => (url ? (images.get(url) ?? null) : null);

  return (
    <Document title={plan.name} author={coach.fullName} creator="tonia." producer="tonia." language="it">
      <Page size="A4" style={base.page}>
        <DocHeader kind="Scheda alimentare" title={plan.name || "Scheda alimentare"} client={clientName} />

        {days.length === 0 && <Text style={{ marginTop: 18, color: C.muted }}>Nessun alimento in questa scheda.</Text>}

        {days.map((day, k) => {
          const summary = summarizeQuality(
            plan.meals.filter((m) => m.day === day.index),
            sourceOf,
          );
          return (
            <View key={day.index} style={{ marginTop: k === 0 ? 4 : 18 }}>
              <View minPresenceAhead={70} style={{ backgroundColor: C.pale, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: 700, color: C.forest }}>{day.name}</Text>
              </View>

              {plan.settings.meals.map((meal) => {
                const items = cellEntries(plan.meals, day.index, meal.slot);
                if (items.length === 0) return null;
                const mealPic = withImages ? img(meal.imageUrl) : null;
                const groups = groupAlternatives(items);
                return (
                  <View key={meal.slot} style={{ marginTop: 10 }}>
                    {/* Meal title never stays alone at the bottom of a page: it travels with its first food. */}
                    <View wrap={false}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 4, borderBottomWidth: 0.8, borderBottomColor: C.border }}>
                        {mealPic && <Image src={mealPic} style={{ width: 30, height: 30, borderRadius: 5, objectFit: "cover" }} />}
                        <Text style={{ flex: 1, fontSize: 10.5, fontWeight: 700 }}>{mealLabel(meal)}</Text>
                        {meal.time && <Text style={{ fontSize: 8.5, color: C.muted }}>{`ore ${meal.time}`}</Text>}
                      </View>
                      <FoodGroup g={groups[0]} img={img} withImages={withImages} />
                    </View>
                    {groups.slice(1).map((g) => (
                      <FoodGroup key={g.main.id} g={g} img={img} withImages={withImages} />
                    ))}
                    {meal.notes && (
                      <Text wrap={false} style={{ ...base.notes, marginTop: 4 }}>
                        {meal.notes}
                      </Text>
                    )}
                    {meal.preparation && (
                      <Text wrap={false} style={{ ...base.notes, marginTop: 4 }}>
                        <Text style={{ fontWeight: 700 }}>Preparazione: </Text>
                        {meal.preparation}
                      </Text>
                    )}
                  </View>
                );
              })}

              {summary.entries > 0 && (
                <Text wrap={false} style={{ marginTop: 8, fontSize: 8.5, color: C.muted }}>
                  <Text style={{ fontWeight: 700, color: C.text }}>{`${totalLabel(summary)} del giorno: `}</Text>
                  {totalsText(summary)}
                  {summary.unknown > 0 ? ` · ${summary.unknown === 1 ? "1 alimento" : `${summary.unknown} alimenti`} senza valori (esclusi)` : ""}
                </Text>
              )}
            </View>
          );
        })}

        {days.length > 0 && <Text style={{ ...base.small, marginTop: 14 }}>Le alternative (“oppure”) sostituiscono l&apos;alimento sopra e non sono sommate nei totali. I valori nutrizionali sono indicativi.</Text>}

        {plan.notes && (
          <View wrap={false} style={{ marginTop: 14 }}>
            <Text style={{ fontSize: 9.5, fontWeight: 700 }}>Note</Text>
            <Text style={base.notes}>{plan.notes}</Text>
          </View>
        )}
        <DocFooter footer={coach.pdfFooter} />
      </Page>
    </Document>
  );
}
