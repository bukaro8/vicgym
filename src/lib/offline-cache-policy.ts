import { isCloudinaryImage } from "./cloudinary-delivery";
export function isAccountNeutralOfflinePath(pathname: string): boolean {
  return pathname === "/offline" || pathname.startsWith("/offline/");
}

export function isSafePreparedAsset(url: string): boolean {
  if (isCloudinaryImage(url)) return true;
  if (!url.startsWith("/")) return false;
  const pathname = url.split(/[?#]/, 1)[0];
  return pathname.startsWith("/media/") || isAccountNeutralOfflinePath(pathname);
}
