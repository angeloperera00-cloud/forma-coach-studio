import "server-only";
import { getSession } from "@/lib/auth/session";
import { getClientLink } from "@/lib/auth/clients";
import { supabaseServiceClient } from "@/lib/auth/supabase";
import { canReadMedia, type MediaAccess, type StorageMedia } from "./paths";

/**
 * Which uploaded images the current request may read:
 * - a coach signed in with Supabase Auth: only their own uploads;
 * - a client in the clients' area: only their coach's uploads;
 * - single-studio modes (local credentials, or sign-in off with fictional data): every upload.
 */
export async function mediaAccess(): Promise<MediaAccess> {
  const link = await getClientLink();
  if (link) return { kind: "owners", owners: new Set([link.coachId ?? "studio"]) };
  const session = await getSession();
  if (!session) return { kind: "none" };
  if (session.provider === "supabase") return session.userId ? { kind: "owners", owners: new Set([session.userId]) } : { kind: "none" };
  return { kind: "any" };
}

/** Reads an uploaded image from the private bucket after checking access. Null when missing or not allowed. */
export async function readStorageMedia(media: StorageMedia, access?: MediaAccess): Promise<Buffer | null> {
  if (!canReadMedia(access ?? (await mediaAccess()), media)) return null;
  const sb = supabaseServiceClient();
  if (!sb) return null;
  const { data, error } = await sb.storage.from("media").download(media.path);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}
