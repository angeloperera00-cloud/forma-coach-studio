import { redirect } from "next/navigation";
import { uuid } from "@/lib/id";

/** Same as workouts: a new sheet gets its final address right away (/nutrition/<id>?new=1). */
export default async function NewNutritionPage({ searchParams }: PageProps<"/nutrition/new">) {
  const sp = await searchParams;
  const q = new URLSearchParams({ new: "1" });
  for (const key of ["client", "from"]) {
    const v = sp[key];
    if (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)) q.set(key, v);
  }
  redirect(`/nutrition/${uuid()}?${q.toString()}`);
}
