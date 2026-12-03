import { apiUser, fail, handle } from "@/lib/auth/respond";
import { LETTERHEADS_LIMIT, addLetterhead } from "@/lib/letterheads";
import { readLetterhead } from "./read";

/** Adds a letterhead. The first one becomes the default. */
export const POST = handle(async (request) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const next = readLetterhead(await request.json());
  if ("error" in next) return fail(400, next.error);
  const id = await addLetterhead(user.id, next);
  if (!id) return fail(400, `You can keep up to ${LETTERHEADS_LIMIT} letterheads. Delete one to add another.`);
  return Response.json({ ok: true, id });
});
