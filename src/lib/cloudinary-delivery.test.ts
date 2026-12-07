import { describe, expect, it } from "vitest";
import { isCloudinaryImage, preparedImageUrls } from "./cloudinary-delivery";
import { isSafePreparedAsset } from "./offline-cache-policy";

describe("Cloudinary offline delivery", () => {
  const url = "https://res.cloudinary.com/demo/image/upload/v123/vicgym/v1/11111111-1111-4111-8111-111111111111.webp";
  it("prepares just the reusable image while retaining legacy derivatives", () => {
    expect(preparedImageUrls(url)).toEqual([url]);
    expect(preparedImageUrls("/media/exercises/press-1280.webp")).toContain("/media/exercises/press-640.avif");
    expect(isSafePreparedAsset(url)).toBe(true);
  });
  it("encodes every offline derivative and leaves standalone originals intact", () => {
    const paths = preparedImageUrls("/media/exercises/press/ChatGPT Image Nov 25, 2026-1280.webp");
    expect(paths).toHaveLength(4);
    expect(paths.every(path => !path.includes(" ") && !path.includes(",") && path.includes("%2C"))).toBe(true);
    expect(preparedImageUrls("/media/exercises/standalone.webp")).toEqual(["/media/exercises/standalone.webp"]);
  });
  it("rejects arbitrary origins, transformations, video downloads and credentials", () => {
    for (const invalid of [url.replace("res.cloudinary.com", "evil.test"), url.replace("/image/", "/video/"), url.replace("/v123/", "/w_500/v123/"), url.replace("https://", "https://user:password@"), url + "?untrusted=1"]) {
      expect(isCloudinaryImage(invalid)).toBe(false);
      expect(isSafePreparedAsset(invalid)).toBe(false);
    }
  });
});
