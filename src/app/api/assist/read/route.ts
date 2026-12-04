import { READ_FILE_BYTES } from "@/lib/assist";
import { readDocument } from "@/lib/assistAi";
import { recordClaudeUsage } from "@/lib/usage";
import { assistFailure, assistUser } from "../shared";

const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];

/**
 * Reads a scanned PDF or a picture of a document (a previous report, a referral
 * note) into text. The file is read and forgotten: only the text goes back.
 */
export async function POST(request: Request) {
  const user = await assistUser();
  if (user instanceof Response) return user;

  const body = await request.json().catch(() => ({}));
  const mediaType = typeof body.mediaType === "string" ? body.mediaType : "";
  const data = typeof body.data === "string" ? body.data : "";
  if (!TYPES.includes(mediaType) || !data) {
    return Response.json({ error: "Choose a PDF or a picture (PNG or JPG)." }, { status: 400 });
  }
  if ((data.length * 3) / 4 > READ_FILE_BYTES) {
    return Response.json({ error: "This file is larger than 8 MB. Paste its text instead." }, { status: 413 });
  }

  try {
    const outcome = await readDocument({ mediaType, data });
    await recordClaudeUsage(user, "assist", outcome.model, outcome.usage, outcome.durationMs);
    const text = outcome.result?.text.trim() ?? "";
    if (!text) return Response.json({ error: "No text could be read from this file. Paste its text instead." }, { status: 422 });
    return Response.json({ text });
  } catch (error) {
    return assistFailure(request, error);
  }
}
