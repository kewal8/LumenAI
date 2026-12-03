import { LETTERHEAD_NAME_LIMIT } from "@/lib/letterheads";
import { LETTERHEAD_IMAGE_LIMIT, parseImage } from "@/lib/reportIdentity";

/** A submitted letterhead, checked: a name, at least one image, and whether to make it the default. */
type Read =
  | { error: string }
  | { name: string; headerImage: string | null; footerImage: string | null; makeDefault: boolean };

export function readLetterhead(body: Record<string, unknown>): Read {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { error: "Give the letterhead a name, such as the hospital it is for." };
  if (name.length > LETTERHEAD_NAME_LIMIT) return { error: "That name is too long." };
  const headerImage = parseImage(body.header, LETTERHEAD_IMAGE_LIMIT);
  if (headerImage && typeof headerImage === "object") return { error: headerImage.error };
  const footerImage = parseImage(body.footer, LETTERHEAD_IMAGE_LIMIT);
  if (footerImage && typeof footerImage === "object") return { error: footerImage.error };
  if (!headerImage && !footerImage) return { error: "Add a header or a footer image." };
  return { name, headerImage, footerImage, makeDefault: body.makeDefault === true };
}
