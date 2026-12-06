import {render,screen} from "@testing-library/react";
import {it,expect} from "vitest";
import {ResponsiveEquipmentImage} from "./responsive-equipment-image";
it("encodes legacy filenames before constructing responsive candidates",()=>{
 const path="/media/exercises/incline-dumbbell-press/ChatGPT Image Nov 25, 2026, 05_51_42 PM-3-1280.webp";
 const {container}=render(<ResponsiveEquipmentImage image={{storagePath:path,altText:"Incline press",provider:"vicgym-local"}}/>);
 expect(screen.getByAltText("Incline press").getAttribute("src")).toContain("ChatGPT%20Image%20Nov%2025%2C%202026%2C%2005_51_42%20PM-3-1280.webp");
 for(const source of container.querySelectorAll("source")){const candidates=source.getAttribute("srcset")!.split(", ");expect(candidates).toHaveLength(2);expect(candidates.every(c=>!c.includes("ChatGPT Image")&&c.includes("%2C"))).toBe(true);}
});
it("does not double encode existing paths and retains CDN originals",()=>{
 const {rerender}=render(<ResponsiveEquipmentImage image={{storagePath:"/media/Press%20image%2C-1280.webp?v=1",altText:"Encoded"}}/>);expect(screen.getByAltText("Encoded").getAttribute("src")).toBe("/media/Press%20image%2C-1280.webp?v=1");
 rerender(<ResponsiveEquipmentImage image={{storagePath:"https://res.cloudinary.com/test/image/upload/v1/image.webp",altText:"Cloudinary"}}/>);expect(screen.getByAltText("Cloudinary")).toHaveAttribute("src","https://res.cloudinary.com/test/image/upload/v1/image.webp");
});
