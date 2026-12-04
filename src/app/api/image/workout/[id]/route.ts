import { NextResponse } from "next/server";
import { readWorkoutExport } from "@/lib/pdf/requests";
import { PartNotFound, partFrom, renderWorkoutImage, type ImageFormat } from "@/lib/pdf/image";
import { imageResponse } from "@/lib/pdf/shared";

/** PNG/JPG of the sheet sent from the editor: ?format=png|jpg plus day/chunk or day/exercise (see lib/export/parts). */
export async function POST(request: Request, ctx: RouteContext<"/api/image/workout/[id]">) {
  const format: ImageFormat = new URL(request.url).searchParams.get("format") === "jpg" ? "jpg" : "png";
  const data = await readWorkoutExport(request, (await ctx.params).id);
  if (data instanceof Response) return data;
  try {
    return imageResponse(await renderWorkoutImage(data, format, partFrom(request)), format, ["Scheda allenamento", data.clientName, data.plan.name]);
  } catch (error) {
    if (error instanceof PartNotFound) return NextResponse.json({ error: "Parte della scheda non trovata" }, { status: 404 });
    console.error("[image:workout]", error);
    return NextResponse.json({ error: "Creazione dell'immagine non riuscita" }, { status: 500 });
  }
}
