import "server-only";
import { getRepository } from "./index";
import type { Client, ClientOption, NutritionPlanSummary, WorkoutPlanSummary } from "@/lib/domain/types";

/** The plan that represents a client "right now": latest published, else latest draft. */
function currentPlan<T extends { clientId: string | null; status: string; publishedAt: string | null; updatedAt: string }>(plans: T[], clientId: string): T | null {
  const own = plans.filter((p) => p.clientId === clientId && p.status !== "archived");
  const published = own.filter((p) => p.status === "published").sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  if (published[0]) return published[0];
  return own.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

export function toClientOptions(clients: Client[], workouts: WorkoutPlanSummary[], nutrition: NutritionPlanSummary[]): ClientOption[] {
  return clients.map((c) => {
    const w = currentPlan(workouts, c.id);
    const n = currentPlan(nutrition, c.id);
    return {
      id: c.id,
      firstName: c.firstName,
      lastName: c.lastName,
      phone: c.phone,
      avatarUrl: c.avatarUrl,
      goal: c.goal,
      status: c.status,
      workout: w ? { id: w.id, name: w.name, status: w.status } : null,
      nutrition: n ? { id: n.id, name: n.name, status: n.status } : null,
    };
  });
}

export async function getClientOptions(): Promise<ClientOption[]> {
  const repo = getRepository();
  const [clients, workouts, nutrition] = await Promise.all([repo.listClients(), repo.listWorkoutPlans(), repo.listNutritionPlans()]);
  return toClientOptions(clients, workouts, nutrition);
}

export type RecentPlan =
  | ({ kind: "workout" } & WorkoutPlanSummary & { clientName: string | null; clientAvatar: string | null })
  | ({ kind: "nutrition" } & NutritionPlanSummary & { clientName: string | null; clientAvatar: string | null });

/** Home: the latest sheets and the clients worked with most recently (no statistics). */
export async function getHomeData() {
  const repo = getRepository();
  const [clients, workouts, nutrition] = await Promise.all([repo.listClients(), repo.listWorkoutPlans(), repo.listNutritionPlans()]);
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const decorate = (clientId: string | null) => {
    const c = clientId ? clientById.get(clientId) : undefined;
    return { clientName: c ? `${c.firstName} ${c.lastName}`.trim() : null, clientAvatar: c?.avatarUrl ?? null };
  };
  const recentPlans: RecentPlan[] = [
    ...workouts.filter((p) => p.status !== "archived").map((p) => ({ kind: "workout" as const, ...p, ...decorate(p.clientId) })),
    ...nutrition.filter((p) => p.status !== "archived").map((p) => ({ kind: "nutrition" as const, ...p, ...decorate(p.clientId) })),
  ]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);
  const recentClients = clients
    .filter((c) => c.status !== "archived")
    .sort((a, b) => (b.lastActivityAt ?? b.updatedAt).localeCompare(a.lastActivityAt ?? a.updatedAt))
    .slice(0, 6);
  return { recentPlans, recentClients, clientCount: clients.length };
}
