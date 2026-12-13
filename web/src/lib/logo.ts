"use client";

import { env } from "./env";
import { supabase } from "./supabase";

// Team logos (0004 storage rules): PNG, JPG or WebP up to 2 MB, at least 256×256.
// The browser crops the centre square and uploads a 512×512 WebP to team-logos/<team_id>/.
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const MIN_SIDE = 256;
const OUT_SIDE = 512;

export function checkLogoFile(file: { type: string; size: number }): string | null {
  if (!LOGO_TYPES.includes(file.type)) return "PNG, JPG, WebP 사진만 올릴 수 있어요";
  if (file.size > LOGO_MAX_BYTES) return "2MB 이하 사진만 올릴 수 있어요";
  return null;
}

/** Centre square of the image, scaled to 512×512 WebP. */
export async function squareWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  if (side < MIN_SIDE) {
    bitmap.close();
    throw new Error("가로세로 256픽셀 이상인 사진을 골라 주세요");
  }
  const canvas = document.createElement("canvas");
  canvas.width = OUT_SIDE;
  canvas.height = OUT_SIDE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서는 사진을 줄일 수 없어요");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, OUT_SIDE, OUT_SIDE);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
  if (!blob) throw new Error("사진을 바꾸지 못했어요");
  return blob;
}

/** Uploads and returns the storage path to save on the team (teams.logo_path). */
export async function uploadLogo(teamId: string, blob: Blob): Promise<string> {
  const path = `${teamId}/logo-${Date.now()}.webp`;
  const { error } = await supabase().storage.from("team-logos").upload(path, blob, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error("로고를 올리지 못했어요. 잠시 후 다시 시도해 주세요");
  return path;
}

export async function removeLogo(path: string): Promise<void> {
  await supabase().storage.from("team-logos").remove([path]);
}

export function logoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/team-logos/${path}`;
}
