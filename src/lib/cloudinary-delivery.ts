import { exerciseImageUrls } from "./exercise-image";
/** Restrict cache preparation to the Cloudinary CDN, not arbitrary remote URLs. */
export function isCloudinaryImage(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com" && !parsed.port &&
      !parsed.username && !parsed.password && /^\/[a-z0-9_-]+\/image\/upload\/v\d+\/vicgym\/v1\/[a-f0-9-]+\.webp$/i.test(parsed.pathname) && !parsed.search;
  } catch { return false; }
}

export function preparedImageUrls(imagePath: string) {
  return exerciseImageUrls(imagePath);
}
