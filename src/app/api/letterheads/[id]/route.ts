import { apiUser, fail, handle } from "@/lib/auth/respond";
import { asUuid } from "@/lib/db";
import { deleteLetterhead, setDefaultLetterhead, updateLetterhead } from "@/lib/letterheads";
import { readLetterhead } from "../read";

const GONE = "That letterhead was not found. It may have been deleted.";

/** Changes a letterhead, or with { makeDefault: true } alone, makes it the default. */
export const PATCH = handle<RouteContext<"/api/letterheads/[id]">>(async (request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const id = asUuid((await context.params).id);
  if (!id) return fail(404, GONE);
  const body = await request.json();

  if (body.name === undefined) {
    if (body.makeDefault !== true) return fail(400, "Nothing to change.");
    return (await setDefaultLetterhead(user.id, id)) ? Response.json({ ok: true }) : fail(404, GONE);
  }

  const next = readLetterhead(body);
  if ("error" in next) return fail(400, next.error);
  if (!(await updateLetterhead(user.id, id, next))) return fail(404, GONE);
  if (next.makeDefault) await setDefaultLetterhead(user.id, id);
  return Response.json({ ok: true });
});

/** Deletes a letterhead. When it was the default, the oldest one left takes its place. */
export const DELETE = handle<RouteContext<"/api/letterheads/[id]">>(async (_request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const id = asUuid((await context.params).id);
  if (!id || !(await deleteLetterhead(user.id, id))) return fail(404, GONE);
  return Response.json({ ok: true });
});
