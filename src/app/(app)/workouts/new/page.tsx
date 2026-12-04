import { redirect } from "next/navigation";
import { uuid } from "@/lib/id";

/**
 * A new sheet gets its final address right away (/workouts/<id>?new=1): autosave, refresh and
 * draft recovery then work on the same page, and the editor never remounts after the first save.
 */
export default async function NewWorkoutPage({ searchParams }: PageProps<"/workouts/new">) {
  const sp = await searchParams;
  const q = new URLSearchParams({ new: "1" });
  for (const key of ["client", "from"]) {
    const v = sp[key];
    if (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)) q.set(key, v);
  }
  redirect(`/workouts/${uuid()}?${q.toString()}`);
}
