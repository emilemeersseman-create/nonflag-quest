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