/** Restrict cache preparation to the Cloudinary CDN, not arbitrary remote URLs. */
export function isCloudinaryImage(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com" && !parsed.port &&
      !parsed.username && !parsed.password && /^\/[a-z0-9_-]+\/image\/upload\/v\d+\/vicgym\/v1\/[a-f0-9-]+\.webp$/i.test(parsed.pathname) && !parsed.search;
  } catch { return false; }
}

export function preparedImageUrls(imagePath: string) {
  if (isCloudinaryImage(imagePath)) return [imagePath];
  const stem = imagePath.replace(/-1280\.webp$/, "");
  return [`${stem}-640.avif`, `${stem}-1280.avif`, `${stem}-640.webp`, `${stem}-1280.webp`];
}
