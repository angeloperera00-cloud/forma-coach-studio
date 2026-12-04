import { MEDIA_FOLDERS, type MediaFolder } from "@/lib/domain/constants";

/*
 * Images uploaded with Supabase live in the PRIVATE Storage bucket "media" under
 * <owner>/<folder>/<uuid>.<ext>, where owner is the coach's user id (or "studio" when sign-in
 * goes through local credentials). The app never links to Storage directly: it uses
 * /api/media/s/<owner>/<folder>/<file>, which checks who is asking before streaming the file.
 *
 * The first version stored uploads as <folder>/<file> (no owner, single studio): those are
 * addressed as owner "legacy" and readable by any authorized coach or client (random names).
 */

export const STORAGE_MEDIA_PREFIX = "/api/media/s/";
const OWNER_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|studio|legacy)$/;
export const LEGACY_OWNER = "legacy";
const FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export interface StorageMedia {
  owner: string;
  folder: MediaFolder;
  file: string;
  /** Object path inside the bucket. */
  path: string;
  contentType: "image/jpeg" | "image/png" | "image/webp";
}

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** Validates the parts of a storage media path (strictly: no traversal, known folders only). */
export function storageMediaFromParts(parts: readonly string[]): StorageMedia | null {
  if (parts.length !== 3) return null;
  const [owner, folder, file] = parts;
  if (!OWNER_RE.test(owner) || !MEDIA_FOLDERS.includes(folder as MediaFolder) || !FILE_RE.test(file)) return null;
  const ext = file.slice(file.lastIndexOf(".") + 1) as keyof typeof TYPES;
  const path = owner === LEGACY_OWNER ? `${folder}/${file}` : `${owner}/${folder}/${file}`;
  return { owner, folder: folder as MediaFolder, file, path, contentType: TYPES[ext] };
}

/** /api/media/s/<owner>/<folder>/<file> → parts, or null for any other URL. */
export function storageMediaFromUrl(url: string | null | undefined): StorageMedia | null {
  if (!url || !url.startsWith(STORAGE_MEDIA_PREFIX)) return null;
  return storageMediaFromParts(url.slice(STORAGE_MEDIA_PREFIX.length).split("?")[0].split("/"));
}

export const storageMediaUrl = (objectPath: string) => `${STORAGE_MEDIA_PREFIX}${objectPath}`;

/** Old public Storage URL (…/storage/v1/object/public/media/<path>) → app URL; anything else unchanged. */
export function fromLegacyPublicUrl(url: string): string {
  const m = url.match(/^https?:\/\/[^/]+\/storage\/v1\/object\/public\/media\/([^?#]+)/);
  if (!m) return url;
  const parts = m[1].split("/");
  // <folder>/<file> (first version) → legacy/<folder>/<file>
  const full = parts.length === 2 ? [LEGACY_OWNER, ...parts] : parts;
  return storageMediaFromParts(full) ? storageMediaUrl(full.join("/")) : url;
}

/** Who may read a file: an owner id, "studio", or every owner (single-studio modes). */
export type MediaAccess = { kind: "owners"; owners: ReadonlySet<string> } | { kind: "any" } | { kind: "none" };

export const canReadMedia = (access: MediaAccess, media: StorageMedia) =>
  access.kind === "any" || (access.kind === "owners" && (access.owners.has(media.owner) || media.owner === LEGACY_OWNER));
