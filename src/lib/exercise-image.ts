/** Derivatives exist only for the locally generated image family. CDN URLs stay intact. */
export function exerciseImageUrls(path: string, thumbnail = false) {
  const [pathname, query] = path.split("?", 2);
  if (!/^\/media\/.+-1280\.webp$/.test(pathname)) return [path];
  const encoded = pathname.split("/").map(segment => {
    try { return encodeURIComponent(decodeURIComponent(segment)); }
    catch { return encodeURIComponent(segment); }
  }).join("/");
  const suffix = query ? `?${query}` : "";
  const original = encoded + suffix;
  return thumbnail ? [encoded.replace(/-1280\.webp$/, "-640.webp") + suffix, original] : [
    encoded.replace(/-1280\.webp$/, "-640.avif") + suffix,
    encoded.replace(/-1280\.webp$/, "-1280.avif") + suffix,
    encoded.replace(/-1280\.webp$/, "-640.webp") + suffix, original,
  ];
}
