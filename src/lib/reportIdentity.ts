import { db } from "@/lib/db";
import { defaultLetterhead } from "@/lib/letterheads";

/** What a doctor puts on their reports besides the findings. */
export type ReportIdentity = {
  /** Sign-off lines under the report: name, qualification, registration number. */
  signatureText: string;
  signatureImage: string | null;
  /** The default letterhead's images (Settings → Letterhead), used for printing. */
  headerImage: string | null;
  footerImage: string | null;
  /** Whether printed and PDF reports carry the letterhead. */
  letterheadEnabled: boolean;
};

export const NO_IDENTITY: ReportIdentity = {
  signatureText: "",
  signatureImage: null,
  headerImage: null,
  footerImage: null,
  letterheadEnabled: false,
};

export const SIGNATURE_TEXT_LIMIT = 400;
// Length of the data URL. The browser shrinks images before sending them.
export const SIGNATURE_IMAGE_LIMIT = 300_000;
export const LETTERHEAD_IMAGE_LIMIT = 900_000;

const DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

/** A submitted image: a PNG or JPEG data URL within `limit`, null to remove, or an error message. */
export function parseImage(value: unknown, limit: number): string | null | { error: string } {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !DATA_URL.test(value)) return { error: "Use a PNG or JPG image." };
  if (value.length > limit) return { error: "That image is too large. Try a smaller one." };
  return value;
}

export async function getIdentity(userId: string): Promise<ReportIdentity> {
  const [[row], letterhead] = await Promise.all([
    db()`
      select signature_text, signature_image, letterhead_enabled
      from report_identity where user_id = ${userId}
    `,
    defaultLetterhead(userId),
  ]);
  return {
    signatureText: row?.signature_text ?? "",
    signatureImage: row?.signature_image ?? null,
    headerImage: letterhead?.headerImage ?? null,
    footerImage: letterhead?.footerImage ?? null,
    letterheadEnabled: row?.letterhead_enabled ?? false,
  };
}

/** The identity as a page is first sent: the words and settings, with the images left to be fetched. */
export type IdentitySummary = ReportIdentity & {
  /** Changes whenever the images do, so the browser can keep them until then. Null when there are none. */
  imagesVersion: string | null;
};

export type IdentityImages = Pick<ReportIdentity, "signatureImage" | "headerImage" | "footerImage">;

/**
 * Everything but the images. They can be a couple of megabytes together, so
 * they are not sent inside every report page: the browser fetches them once
 * from /api/account/identity-images and keeps them until they change.
 */
export async function getIdentitySummary(userId: string): Promise<IdentitySummary> {
  // The version follows both the signature and the default letterhead, so a
  // change to either (or choosing another default) fetches the images again.
  const [row] = await db()`
    select r.signature_text, r.letterhead_enabled,
           greatest(r.updated_at, l.updated_at) as changed_at,
           (r.signature_image is not null or l.header_image is not null or l.footer_image is not null) as has_images
    from (select ${userId}::uuid as user_id) me
    left join report_identity r on r.user_id = me.user_id
    left join letterheads l on l.user_id = me.user_id and l.is_default
  `;
  if (!row?.has_images && row?.signature_text == null) return { ...NO_IDENTITY, imagesVersion: null };
  return {
    ...NO_IDENTITY,
    signatureText: row.signature_text ?? "",
    letterheadEnabled: row.letterhead_enabled ?? false,
    imagesVersion: row.has_images ? `${userId.slice(0, 8)}-${(row.changed_at as Date).getTime()}` : null,
  };
}

export async function getIdentityImages(userId: string): Promise<IdentityImages> {
  const [[row], letterhead] = await Promise.all([
    db()`select signature_image from report_identity where user_id = ${userId}`,
    defaultLetterhead(userId),
  ]);
  return {
    signatureImage: row?.signature_image ?? null,
    headerImage: letterhead?.headerImage ?? null,
    footerImage: letterhead?.footerImage ?? null,
  };
}

/** Saves the sign-off and the letterhead on/off switch. The letterheads themselves live in lib/letterheads. */
export async function saveIdentity(
  userId: string,
  next: Pick<ReportIdentity, "signatureText" | "signatureImage" | "letterheadEnabled">,
) {
  await db()`
    insert into report_identity (user_id, signature_text, signature_image, letterhead_enabled)
    values (${userId}, ${next.signatureText}, ${next.signatureImage}, ${next.letterheadEnabled})
    on conflict (user_id) do update set
      signature_text = excluded.signature_text,
      signature_image = excluded.signature_image,
      letterhead_enabled = excluded.letterhead_enabled,
      updated_at = now()
  `;
}
