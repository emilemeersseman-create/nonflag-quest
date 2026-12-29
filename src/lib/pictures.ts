import { supabase } from "@/integrations/supabase/client";
import type { Picture } from "./types";

export async function uploadPicture(file: File): Promise<Picture> {
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, WebP or GIF picture.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a picture smaller than 10 MB.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to upload private pictures.");
  const path = `${user.id}/${crypto.randomUUID()}`;
  const { error } = await supabase.storage.from("campaign-pictures").upload(path, file, { contentType: file.type });
  if (error) throw new Error("Your picture could not be uploaded. Please try again.");
  return { path, name: file.name };
}

/** Longest side, in pixels, of the copy the AI looks at. */
const AI_SIZE = 1024;

/** A smaller JPEG copy as a data URL, so sending it to the AI stays quick and cheap. */
async function shrink(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, AI_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare pictures.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** The picture in the form the AI receives it. */
export async function pictureForAI(picture: Picture): Promise<string> {
  const { data, error } = await supabase.storage.from("campaign-pictures").download(picture.path);
  if (error || !data) throw new Error("Picture could not be loaded.");
  return shrink(data);
}

/** An added picture, to use as someone's portrait. */
export const loadForPortrait = pictureForAI;
