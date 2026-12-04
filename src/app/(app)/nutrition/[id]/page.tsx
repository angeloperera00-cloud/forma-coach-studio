import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRepository } from "@/lib/data";
import { getClientOptions } from "@/lib/data/queries";
import { idSchema } from "@/lib/domain/schemas";
import type { NutritionPlan } from "@/lib/domain/types";
import { defaultNutritionSettings, normalizeNutritionSettings } from "@/lib/domain/nutrition";
import { uuid } from "@/lib/id";
import { NutritionEditor, type NutritionTemplateOption } from "@/components/nutrition/nutrition-editor";

export async function generateMetadata({ params, searchParams }: PageProps<"/nutrition/[id]">): Promise<Metadata> {
  const { id } = await params;
  const sp = await searchParams;
  if (!idSchema.safeParse(id).success) return { title: "Scheda alimentare" };
  const plan = await getRepository().getNutritionPlan(id);
  return { title: plan?.name ?? (sp.new ? "Nuova scheda alimentare" : "Scheda alimentare") };
}

/** Copy with new ids (a saved sheet used as the starting point of a new one). */
function copyOf(source: NutritionPlan, id: string, clientId: string | null): NutritionPlan {
  const now = new Date().toISOString();
  return {
    ...source,
    id,
    clientId,
    status: "draft",
    publishedAt: null,
    createdAt: now,
    updatedAt: now,
    settings: normalizeNutritionSettings(source.settings, source.meals),
    meals: source.meals.map((m) => ({ ...m, id: uuid() })),
  };
}

export default async function NutritionPlanPage({ params, searchParams }: PageProps<"/nutrition/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!idSchema.safeParse(id).success) notFound();
  const repo = getRepository();
  const [stored, foods, clients, coach] = await Promise.all([repo.getNutritionPlan(id), repo.listFoods(), getClientOptions(), repo.getCoach()]);

  let plan = stored;
  let templates: NutritionTemplateOption[] = [];
  const isNew = !stored;
  if (!plan) {
    if (sp.new !== "1") notFound();
    const requested = typeof sp.client === "string" ? clients.find((c) => c.id === sp.client) : undefined;
    const from = typeof sp.from === "string" && idSchema.safeParse(sp.from).success ? await repo.getNutritionPlan(sp.from) : null;
    const now = new Date().toISOString();
    plan = from
      ? copyOf(from, id, requested?.id ?? null)
      : {
          id,
          clientId: requested?.id ?? null,
          name: requested ? `Alimentazione ${requested.firstName}` : "Nuova scheda alimentare",
          notes: null,
          status: "draft",
          weekStart: null,
          targets: { kcal: null, protein: null, carbs: null, fat: null },
          settings: defaultNutritionSettings(),
          publishedAt: null,
          createdAt: now,
          updatedAt: now,
          meals: [],
        };
    if (!from) {
      const names = new Map(clients.map((c) => [c.id, `${c.firstName} ${c.lastName}`]));
      const plans = await repo.listNutritionPlans();
      templates = plans
        .filter((p) => p.status !== "archived" && p.mealCount > 0)
        .slice(0, 10)
        .map((p) => ({ id: p.id, name: p.name, clientName: p.clientId ? (names.get(p.clientId) ?? null) : null, days: Math.max(1, p.daysWithMeals.length), items: p.mealCount }));
    }
  }

  return <NutritionEditor key={plan.id} initialPlan={plan} isNew={isNew} foods={foods} clients={clients} shareMessage={coach.preferences.shareMessageNutrition} templates={templates} />;
}
