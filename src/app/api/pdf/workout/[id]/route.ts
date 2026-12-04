import { NextResponse } from "next/server";
import { getRepository } from "@/lib/data";
import { getSession } from "@/lib/auth/session";
import { idSchema } from "@/lib/domain/schemas";
import { renderWorkoutPdf } from "@/lib/pdf/workout-pdf";
import { pdfFilename, pdfResponse, pdfStyleFrom } from "@/lib/pdf/shared";
import { readWorkoutExport } from "@/lib/pdf/requests";

const filename = (client: string | null, name: string) => pdfFilename("Scheda allenamento", client, name);

/** Saved sheet (?style=simple|images). */
export async function GET(request: Request, ctx: RouteContext<"/api/pdf/workout/[id]">) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const repo = getRepository();
  const plan = await repo.getWorkoutPlan(id);
  if (!plan) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [coach, exercises, client] = await Promise.all([repo.getCoach(), repo.listExercises({ includeHidden: true }), plan.clientId ? repo.getClient(plan.clientId) : null]);
  const clientName = client ? `${client.firstName} ${client.lastName}` : null;
  try {
    const pdf = await renderWorkoutPdf({ plan, clientName, coach, exercises, style: pdfStyleFrom(request) });
    return pdfResponse(pdf, filename(clientName, plan.name));
  } catch (error) {
    console.error("[pdf:workout]", error);
    return NextResponse.json({ error: "Creazione del PDF non riuscita" }, { status: 500 });
  }
}

/** Export from the editor: the sheet travels in the request body (see lib/pdf/requests). */
export async function POST(request: Request, ctx: RouteContext<"/api/pdf/workout/[id]">) {
  const data = await readWorkoutExport(request, (await ctx.params).id);
  if (data instanceof Response) return data;
  const { plan, clientName, coach, exercises } = data;
  try {
    const pdf = await renderWorkoutPdf({ plan, clientName, coach, exercises, style: pdfStyleFrom(request) });
    return pdfResponse(pdf, filename(clientName, plan.name));
  } catch (error) {
    console.error("[pdf:workout]", error);
    return NextResponse.json({ error: "Creazione del PDF non riuscita" }, { status: 500 });
  }
}
