import { readFile } from "node:fs/promises";
import path from "node:path";
export class MediaValidationError extends Error {}

export function mediaFilePath(filename: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-(?:640|1280)\.(?:webp|avif)|\.mp4)$/.test(filename)) {
    throw new Error("Invalid media filename");
  }
  // Legacy media is provisioned at runtime, never copied from the build checkout.
  const root = path.resolve(/* turbopackIgnore: true */ process.env.EXERCISE_MEDIA_ROOT ?? ".local/exercise-media");
  return path.join(/* turbopackIgnore: true */ root, filename);
}
export async function readStoredMedia(filename: string) {
  return readFile(/* turbopackIgnore: true */ mediaFilePath(filename));
}
