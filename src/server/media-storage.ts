import { readFile } from "node:fs/promises";
import path from "node:path";
export class MediaValidationError extends Error {}

export function mediaFilePath(filename: string) {
  if (!/^[0-9a-f-]{36}(?:-(?:640|1280)\.(?:webp|avif)|\.mp4)$/.test(filename)) throw new Error("Invalid media filename");
  return path.join(path.resolve(process.env.EXERCISE_MEDIA_ROOT ?? ".local/exercise-media"), filename);
}
export async function readStoredMedia(filename: string) { return readFile(mediaFilePath(filename)); }
