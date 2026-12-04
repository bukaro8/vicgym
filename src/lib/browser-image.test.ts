// @vitest-environment node
import { describe, expect, it } from "vitest";
import { inspectImage, inspectVideo, MAX_IMAGE_ORIGINAL } from "./browser-image";

function png(width: number, height: number) {
  const header = Buffer.alloc(24);
  header.writeUInt32BE(0x89504e47, 0); header.write("PNG", 1); header.write("IHDR", 12);
  header.writeUInt32BE(width, 16); header.writeUInt32BE(height, 20);
  return header;
}
describe("image header and upload limits", () => {
  it.each([1, 11, 25, 50])("accepts an inspectable %i MB original without reading it all", async (mb) => {
    const header = png(4000, 3000);
    const slice = { arrayBuffer: async () => header.buffer.slice(header.byteOffset, header.byteOffset + header.byteLength) };
    const file = { size: mb * 1024 * 1024, slice: () => slice } as unknown as Blob;
    expect(await inspectImage(file)).toMatchObject({ width: 4000, height: 3000 });
  });
  it("rejects excessive dimensions and huge originals before raster decoding", async () => {
    await expect(inspectImage(new Blob([png(16000, 16000)]))).rejects.toThrow("25-megapixel");
    await expect(inspectImage({ size: MAX_IMAGE_ORIGINAL + 1 } as Blob)).rejects.toThrow("50 MB");
    await expect(inspectImage(new Blob(["not PNG"]))).rejects.toThrow("valid static");
  });
  it("bounds original MP4 uploads at 100 MB and rejects a false extension", async () => {
    await expect(inspectVideo({ size: 100_000_001 } as File)).rejects.toThrow("100 MB");
    await expect(inspectVideo(new File(["broken"], "gemini.mp4"))).rejects.toThrow("valid MP4");
    const header = Buffer.alloc(16); header.write("ftyp", 4);
    await expect(inspectVideo(new File([header], "gemini.mp4"))).resolves.toBeUndefined();
  });
});
