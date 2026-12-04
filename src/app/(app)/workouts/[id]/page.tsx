import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRepository } from "@/lib/data";
import { getClientOptions } from "@/lib/data/queries";
import { idSchema } from "@/lib/domain/schemas";
import type { WorkoutPlan } from "@/lib/domain/types";
import { emptyDay, reindexDays, sortDays } from "@/lib/domain/workout";
import { uuid } from "@/lib/id";
import { WorkoutEditor, type TemplateOption } from "@/components/workouts/workout-editor";

export async function generateMetadata({ params, searchParams }: PageProps<"/workouts/[id]">): Promise<Metadata> {
  const { id } = await params;
  const sp = await searchParams;
  if (!idSchema.safeParse(id).success) return { title: "Scheda" };
  const plan = await getRepository().getWorkoutPlan(id);
  return { title: plan?.name ?? (sp.new ? "Nuova scheda" : "Scheda") };
}

/** Deep copy with new ids (used when a saved sheet is the starting point of a new one). */
function copyOf(source: WorkoutPlan, id: string, clientId: string | null): WorkoutPlan {
  const now = new Date().toISOString();
  return {
    ...source,
    id,
    clientId,
    status: "draft",
    publishedAt: null,
    createdAt: now,
    updatedAt: now,
    days: reindexDays(sortDays(source.days)).map((d) => {
      const groups = new Map<string, string>();
      return {
        ...d,
        id: uuid(),
        exercises: d.exercises.map((e) => {
          let supersetId: string | null = null;
          if (e.supersetId) {
            if (!groups.has(e.supersetId)) groups.set(e.supersetId, uuid());
            supersetId = groups.get(e.supersetId)!;
          }
          return { ...e, id: uuid(), supersetId };
        }),
      };
    }),
  };
}

export default async function WorkoutPage({ params, searchParams }: PageProps<"/workouts/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!idSchema.safeParse(id).success) notFound();
  const repo = getRepository();
  const [stored, exercises, clients, coach] = await Promise.all([repo.getWorkoutPlan(id), repo.listExercises({ includeHidden: true }), getClientOptions(), repo.getCoach()]);

  let plan = stored;
  let templates: TemplateOption[] = [];
  const isNew = !stored;
  if (!plan) {
    if (sp.new !== "1") notFound();
    const requested = typeof sp.client === "string" ? clients.find((c) => c.id === sp.client) : undefined;
    const from = typeof sp.from === "string" && idSchema.safeParse(sp.from).success ? await repo.getWorkoutPlan(sp.from) : null;
    const now = new Date().toISOString();
    plan = from
      ? copyOf(from, id, requested?.id ?? null)
      : { id, clientId: requested?.id ?? null, name: requested ? `Scheda ${requested.firstName}` : "Nuova scheda", status: "draft", notes: null, publishedAt: null, createdAt: now, updatedAt: now, days: [{ ...emptyDay(0), title: null }] };
    if (from && requested) plan.name = `${from.name}`;
    if (!from) {
      const names = new Map(clients.map((c) => [c.id, `${c.firstName} ${c.lastName}`]));
      templates = (await repo.listWorkoutPlans())
        .filter((p) => p.status !== "archived" && p.exerciseCount > 0)
        .slice(0, 10)
        .map((p) => ({ id: p.id, name: p.name, clientName: p.clientId ? (names.get(p.clientId) ?? null) : null, days: p.weekdays.length, exercises: p.exerciseCount }));
    }
  }

  return (
    <WorkoutEditor
      key={plan.id}
      initialPlan={plan}
      isNew={isNew}
      exercises={exercises}
      clients={clients}
      defaults={{ defaultSets: coach.defaultSets, defaultReps: coach.defaultReps, defaultRestSeconds: coach.defaultRestSeconds }}
      favorites={coach.preferences.favoriteExerciseIds}
      shareMessage={coach.preferences.shareMessageWorkout}
      templates={templates}
    />
  );
}
