import { z } from "zod";
export const cataloguePreferencesSchema = z.object({
  query: z.string().max(200),
  muscle: z.string().max(100),
  equipment: z.string().max(100),
  source: z.string().max(100),
  status: z.enum(["all", "active", "archived", "merged"]),
  media: z.enum([
    "",
    "image",
    "video",
    "has-image",
    "has-video",
    "both",
    "neither",
  ]),
  sort: z.enum(["name", "name-desc", "updated", "status"]),
  size: z.union([z.literal(25), z.literal(50), z.literal(100)]),
});
export type CataloguePreferences = z.infer<typeof cataloguePreferencesSchema>;
export const defaultCataloguePreferences: CataloguePreferences = {
  query: "",
  muscle: "",
  equipment: "",
  source: "",
  status: "all",
  media: "",
  sort: "name",
  size: 25,
};
export function parseCataloguePreferences(raw: string) {
  try {
    const parsed = cataloguePreferencesSchema.safeParse(JSON.parse(raw), {
      jitless: true,
    });
    return parsed.success ? parsed.data : defaultCataloguePreferences;
  } catch {
    return defaultCataloguePreferences;
  }
}
