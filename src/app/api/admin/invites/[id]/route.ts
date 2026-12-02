import { apiUser, fail, handle } from "@/lib/auth/respond";
import { asUuid, db } from "@/lib/db";

// Staff see every waiting invitation, so they can cancel any of them.
export const DELETE = handle<RouteContext<"/api/admin/invites/[id]">>(async (_request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!user.isPlatformAdmin) return fail(403, "Only Radmatic staff can do this.");

  const { id } = await context.params;
  const removed = await db()`
    delete from invites
    where id = ${asUuid(id)}::uuid and accepted_at is null
    returning id
  `;
  if (removed.length === 0) return fail(404, "That invitation was already accepted or cancelled.");
  return Response.json({ ok: true });
});
