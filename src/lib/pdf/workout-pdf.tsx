import "server-only";
/* eslint-disable jsx-a11y/alt-text -- react-pdf <Image> is not an HTML img */
import React from "react";
import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { CoachProfile, Exercise, WorkoutPlan } from "@/lib/domain/types";
import { MUSCLE_LABELS } from "@/lib/domain/constants";
import { advancedText, formatKg, formatRestLong, sortDays, supersetInfo, supersetKind } from "@/lib/domain/workout";
import { workoutDayLabel } from "@/lib/export/parts";
import { C, DocFooter, DocHeader, base, loadImage, registerFonts, type PdfImage, type PdfStyle } from "./shared";

interface Input {
  plan: WorkoutPlan;
  clientName: string | null;
  coach: CoachProfile;
  exercises: Exercise[];
  style?: PdfStyle;
}

export async function renderWorkoutPdf({ plan, clientName, coach, exercises, style = "images" }: Input): Promise<Buffer> {
  registerFonts();
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const used = [...new Set(plan.days.flatMap((d) => d.exercises.map((x) => x.exerciseId)))];
  const images = style === "images" ? new Map<string, PdfImage | null>(await Promise.all(used.map(async (id) => [id, await loadImage(byId.get(id)?.imageUrls[0])] as const))) : new Map<string, PdfImage | null>();
  return renderToBuffer(<WorkoutDocument plan={plan} clientName={clientName} coach={coach} byId={byId} images={images} style={style} />);
}

/** Column widths (pt) of the exercise table; "Esercizio" takes the rest. */
const COL = { n: 18, sets: 34, reps: 56, load: 50, rest: 62, notes: 112 };
const head = { fontSize: 7.5, fontWeight: 600, color: C.forest } as const;

function WorkoutDocument({ plan, clientName, coach, byId, images, style }: Omit<Input, "exercises"> & { byId: Map<string, Exercise>; images: Map<string, PdfImage | null>; style: PdfStyle }) {
  const days = sortDays(plan.days)
    .map((d, position) => ({ day: d, position }))
    .filter(({ day }) => day.exercises.length > 0);
  const withImages = style === "images";
  return (
    <Document title={plan.name} author={coach.fullName} creator="tonia." producer="tonia." language="it">
      <Page size="A4" style={base.page}>
        <DocHeader kind="Scheda di allenamento" title={plan.name || "Scheda di allenamento"} client={clientName} />

        {days.length === 0 && <Text style={{ marginTop: 18, color: C.muted }}>Nessun esercizio in questa scheda.</Text>}

        {days.map(({ day, position }, k) => {
          const supersets = supersetInfo(day.exercises);
          const renderRow = (x: (typeof day.exercises)[number], i: number) => {
            const ex = byId.get(x.exerciseId);
            const img = images.get(x.exerciseId);
            const ss = supersets.get(x.id);
            const adv = advancedText(x);
            return (
              <View key={x.id} wrap={false} style={{ flexDirection: "row", alignItems: "center", paddingVertical: withImages ? 6 : 5, paddingHorizontal: 2, borderBottomWidth: 0.6, borderBottomColor: C.border }}>
                <Text style={{ width: COL.n, fontSize: 9, fontWeight: 700, color: ss ? C.primary : C.muted }}>{ss ? `${ss.label}${ss.index}` : i + 1}</Text>
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingRight: 6 }}>
                  {withImages &&
                    (img ? (
                      <Image src={img} style={{ width: 50, height: 34, borderRadius: 4, objectFit: "cover" }} />
                    ) : (
                      <View style={{ width: 50, height: 34, borderRadius: 4, backgroundColor: C.tile }} />
                    ))}
                  <View style={{ flexShrink: 1 }}>
                    <Text style={{ fontSize: 9.5, fontWeight: 600 }}>{ex?.name ?? "Esercizio"}</Text>
                    {ex && ex.primaryMuscles.length > 0 && <Text style={{ fontSize: 7.5, color: C.muted, marginTop: 1 }}>{ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(", ")}</Text>}
                    {ss?.isFirst && <Text style={{ fontSize: 7.5, color: C.primary, marginTop: 1, fontWeight: 600 }}>{`${supersetKind(ss.size)} ${ss.label}: senza pausa tra gli esercizi`}</Text>}
                    {adv ? <Text style={{ fontSize: 7.5, color: C.muted, marginTop: 1 }}>{adv}</Text> : null}
                  </View>
                </View>
                <Text style={{ width: COL.sets, textAlign: "center", fontWeight: 700 }}>{x.sets}</Text>
                <Text style={{ width: COL.reps, textAlign: "center", fontWeight: 700 }}>{x.reps}</Text>
                <Text style={{ width: COL.load, textAlign: "center" }}>{formatKg(x.weightKg)}</Text>
                <Text style={{ width: COL.rest, textAlign: "center" }}>{formatRestLong(x.restSeconds)}</Text>
                <Text style={{ width: COL.notes, paddingLeft: 6, fontSize: 8, color: C.text, lineHeight: 1.35 }}>{x.notes || "—"}</Text>
              </View>
            );
          };
          return (
            <View key={day.id} style={{ marginTop: k === 0 ? 4 : 18 }}>
              {/* Day title and table header never stay alone at the bottom of a page: they travel with the first exercise. */}
              <View wrap={false}>
                <View style={{ backgroundColor: C.pale, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: 700, color: C.forest }}>{workoutDayLabel(day, position)}</Text>
                </View>
                {day.notes && <Text style={base.notes}>{day.notes}</Text>}

                <View style={{ flexDirection: "row", paddingTop: 7, paddingBottom: 4, paddingHorizontal: 2, borderBottomWidth: 0.8, borderBottomColor: C.border }} fixed={false}>
                  <Text style={{ ...head, width: COL.n }}>#</Text>
                  <Text style={{ ...head, flex: 1 }}>Esercizio</Text>
                  <Text style={{ ...head, width: COL.sets, textAlign: "center" }}>Serie</Text>
                  <Text style={{ ...head, width: COL.reps, textAlign: "center" }}>Ripetizioni</Text>
                  <Text style={{ ...head, width: COL.load, textAlign: "center" }}>Carico</Text>
                  <Text style={{ ...head, width: COL.rest, textAlign: "center" }}>Recupero</Text>
                  <Text style={{ ...head, width: COL.notes, paddingLeft: 6 }}>Note</Text>
                </View>
                {renderRow(day.exercises[0], 0)}
              </View>
              {day.exercises.slice(1).map((x, i) => renderRow(x, i + 1))}
            </View>
          );
        })}

        {plan.notes && (
          <View wrap={false} style={{ marginTop: 18 }}>
            <Text style={{ fontSize: 9.5, fontWeight: 700, color: C.text }}>Note</Text>
            <Text style={base.notes}>{plan.notes}</Text>
          </View>
        )}
        <DocFooter footer={coach.pdfFooter} />
      </Page>
    </Document>
  );
}
