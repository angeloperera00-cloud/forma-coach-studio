import { NextResponse } from "next/server";
import { readNutritionExport } from "@/lib/pdf/requests";
import { PartNotFound, partFrom, renderNutritionImage, type ImageFormat } from "@/lib/pdf/image";
import { imageResponse } from "@/lib/pdf/shared";

/** PNG/JPG of the sheet sent from the editor: ?format=png|jpg plus day/chunk (see lib/export/parts). */
export async function POST(request: Request, ctx: RouteContext<"/api/image/nutrition/[id]">) {
  const format: ImageFormat = new URL(request.url).searchParams.get("format") === "jpg" ? "jpg" : "png";
  const data = await readNutritionExport(request, (await ctx.params).id);
  if (data instanceof Response) return data;
  try {
    return imageResponse(await renderNutritionImage(data, format, partFrom(request)), format, ["Scheda alimentare", data.clientName, data.plan.name]);
  } catch (error) {
    if (error instanceof PartNotFound) return NextResponse.json({ error: "Parte della scheda non trovata" }, { status: 404 });
    console.error("[image:nutrition]", error);
    return NextResponse.json({ error: "Creazione dell'immagine non riuscita" }, { status: 500 });
  }
}
