import { test } from "node:test";
import assert from "node:assert/strict";
import { canReadMedia, fromLegacyPublicUrl, storageMediaFromParts, storageMediaFromUrl, type MediaAccess } from "./paths";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const F = "0f8fad5b-d9cb-469f-a165-70867728950e.jpg";
const owners = (...ids: string[]): MediaAccess => ({ kind: "owners", owners: new Set(ids) });

test("valid paths", () => {
  assert.deepEqual(storageMediaFromUrl(`/api/media/s/${A}/exercises/${F}`), { owner: A, folder: "exercises", file: F, path: `${A}/exercises/${F}`, contentType: "image/jpeg" });
  assert.equal(storageMediaFromUrl(`/api/media/s/studio/avatars/${F}`)?.path, `studio/avatars/${F}`);
  assert.equal(storageMediaFromUrl(`/api/media/s/legacy/foods/${F}`)?.path, `foods/${F}`, "legacy files live at <folder>/<file>");
  assert.equal(storageMediaFromUrl(`/api/media/s/${A}/foods/${F}?v=2`)?.path, `${A}/foods/${F}`);
});

test("rejects traversal, unknown folders, bad names and other URLs", () => {
  for (const bad of [
    `/api/media/s/../exercises/${F}`,
    `/api/media/s/${A}/../${F}`,
    `/api/media/s/${A}/secrets/${F}`,
    `/api/media/s/${A}/exercises/../../x.jpg`,
    `/api/media/s/${A}/exercises/${F.replace(".jpg", ".svg")}`,
    `/api/media/s/${A}/exercises/${F}/extra`,
    `/api/media/s/${A.toUpperCase()}/exercises/${F}`,
    `/api/media/s/exercises/${F}`,
    `/api/media/exercises/${F}`,
    `https://evil.example/api/media/s/${A}/exercises/${F}`,
    null,
    "",
  ]) assert.equal(storageMediaFromUrl(bad), null, String(bad));
  assert.equal(storageMediaFromParts(["legacy", "..", F]), null);
});

test("old public Storage URLs become access-checked app URLs", () => {
  const host = "https://abcd.supabase.co/storage/v1/object/public/media/";
  assert.equal(fromLegacyPublicUrl(`${host}${A}/exercises/${F}`), `/api/media/s/${A}/exercises/${F}`);
  assert.equal(fromLegacyPublicUrl(`${host}exercises/${F}`), `/api/media/s/legacy/exercises/${F}`);
  assert.equal(fromLegacyPublicUrl(`${host}studio/foods/${F}?t=1`), `/api/media/s/studio/foods/${F}`);
  // unchanged: bundled images, other buckets, invalid paths
  for (const same of ["/exercises/squat.jpg", "https://abcd.supabase.co/storage/v1/object/public/other/x.jpg", `${host}${A}/exercises/../x.jpg`, `${host}secrets/${F}`])
    assert.equal(fromLegacyPublicUrl(same), same);
});

test("access rules", () => {
  const mineA = storageMediaFromParts([A, "exercises", F])!;
  const legacy = storageMediaFromParts(["legacy", "exercises", F])!;
  assert.equal(canReadMedia(owners(A), mineA), true, "owner reads own file");
  assert.equal(canReadMedia(owners(B), mineA), false, "another coach cannot");
  assert.equal(canReadMedia({ kind: "none" }, mineA), false, "anonymous cannot");
  assert.equal(canReadMedia({ kind: "none" }, legacy), false, "anonymous cannot read legacy");
  assert.equal(canReadMedia(owners(B), legacy), true, "authorized users read legacy (single-studio) files");
  assert.equal(canReadMedia({ kind: "any" }, mineA), true, "single-studio mode");
});
