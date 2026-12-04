import { NextResponse } from "next/server";
import { getRepository } from "@/lib/data";
import { getSession } from "@/lib/auth/session";
import { idSchema } from "@/lib/domain/schemas";
import { renderNutritionPdf } from "@/lib/pdf/nutrition-pdf";
import { pdfFilename, pdfResponse, pdfStyleFrom } from "@/lib/pdf/shared";
import { readNutritionExport } from "@/lib/pdf/requests";

const filename = (client: string | null, name: string) => pdfFilename("Scheda alimentare", client, name);

/** Saved sheet (?style=simple|images). */
export async function GET(request: Request, ctx: RouteContext<"/api/pdf/nutrition/[id]">) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const repo = getRepository();
  const plan = await repo.getNutritionPlan(id);
  if (!plan) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [coach, client, foods] = await Promise.all([repo.getCoach(), plan.clientId ? repo.getClient(plan.clientId) : null, repo.listFoods()]);
  const clientName = client ? `${client.firstName} ${client.lastName}` : null;
  const sources = new Map(foods.map((f) => [f.id, f.source]));
  try {
    const pdf = await renderNutritionPdf({ plan, clientName, coach, sourceOf: (id) => sources.get(id), style: pdfStyleFrom(request) });
    return pdfResponse(pdf, filename(clientName, plan.name));
  } catch (error) {
    console.error("[pdf:nutrition]", error);
    return NextResponse.json({ error: "Creazione del PDF non riuscita" }, { status: 500 });
  }
}

/** Export from the editor: the sheet travels in the request body (see lib/pdf/requests). */
export async function POST(request: Request, ctx: RouteContext<"/api/pdf/nutrition/[id]">) {
  const data = await readNutritionExport(request, (await ctx.params).id);
  if (data instanceof Response) return data;
  const { plan, clientName, coach, sourceOf } = data;
  try {
    const pdf = await renderNutritionPdf({ plan, clientName, coach, sourceOf, style: pdfStyleFrom(request) });
    return pdfResponse(pdf, filename(clientName, plan.name));
  } catch (error) {
    console.error("[pdf:nutrition]", error);
    return NextResponse.json({ error: "Creazione del PDF non riuscita" }, { status: 500 });
  }
}
