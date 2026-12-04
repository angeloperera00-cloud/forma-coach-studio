import { promises as fs } from "node:fs";
import path from "node:path";
import { getRepository } from "@/lib/data";
import { demoDataDir } from "@/lib/data/demo/repository";
import { MEDIA_FOLDERS, type MediaFolder } from "@/lib/domain/constants";
import { getSession } from "@/lib/auth/session";
import { storageMediaFromParts } from "@/lib/media/paths";
import { mediaAccess, readStorageMedia } from "@/lib/media/access";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const FILE_RE = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
const HEADERS = { "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
const notFound = () => new Response("Not found", { status: 404 });

/**
 * Uploaded images, never public:
 * - /api/media/s/<owner>/<folder>/<file> — Supabase Storage (private bucket): only the owning coach,
 *   or a client of that coach in the clients' area, can read the file;
 * - /api/media/<folder>/<file> — demo mode files in .demo-data/media.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/media/[...path]">) {
  const { path: parts = [] } = await ctx.params;
  const repo = getRepository();

  if (parts[0] === "s") {
    if (repo.mode !== "supabase") return notFound();
    const media = storageMediaFromParts(parts.slice(1));
    if (!media) return notFound();
    const access = await mediaAccess();
    if (access.kind === "none") return new Response("Unauthorized", { status: 401 });
    // Not allowed and missing look the same: nobody can probe other coaches' files.
    const data = await readStorageMedia(media, access);
    return data ? new Response(new Uint8Array(data), { headers: { "Content-Type": media.contentType, ...HEADERS } }) : notFound();
  }

  if (repo.mode !== "demo") return notFound();
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const [folder, file] = parts;
  if (parts.length !== 2 || !MEDIA_FOLDERS.includes(folder as MediaFolder) || !FILE_RE.test(file)) return notFound();
  try {
    const data = await fs.readFile(path.join(await demoDataDir(), "media", folder, file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": TYPES[file.split(".").pop()!], ...HEADERS } });
  } catch {
    return notFound();
  }
}
