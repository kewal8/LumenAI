import { apiUser, fail, handle } from "@/lib/auth/respond";
import type { CurrentUser, Role } from "@/lib/auth/session";
import { asUuid, db } from "@/lib/db";
import { removedFromTeamEmail, roleChangedEmail } from "@/lib/emails/messages";
import { sendLater } from "@/lib/emails/send";
import { ROLE_LABELS, assignableRoles, canManageMember } from "@/lib/team";

type Context = RouteContext<"/api/team/members/[id]">;

async function findTarget(user: CurrentUser, id: string) {
  if (!user.org) return null;
  const [member] = await db()`
    select m.user_id as id, m.role, u.email, u.name from memberships m join users u on u.id = m.user_id
    where m.user_id = ${asUuid(id)}::uuid and m.org_id = ${user.org.id}
  `;
  if (!member) return null;
  const target = { id: member.id as string, role: member.role as Role, email: member.email as string, name: member.name as string };
  return canManageMember({ id: user.id, role: user.org.role }, target) ? target : null;
}

export const PATCH = handle<Context>(async (request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const target = await findTarget(user, (await context.params).id);
  if (!target || !user.org) return fail(403, "You cannot change this person.");

  const { role: requested } = await request.json();
  const role = assignableRoles(user.org.role).find((allowed) => allowed === requested);
  if (!role) return fail(403, "You cannot give that role.");

  await db()`
    update memberships set role = ${role}
    where user_id = ${target.id} and org_id = ${user.org.id}
  `;
  if (role !== target.role) {
    sendLater(
      target.email,
      roleChangedEmail({ name: target.name, orgName: user.org.name, roleLabel: ROLE_LABELS[role], changedBy: user.name }),
      user.email,
    );
  }
  return Response.json({ ok: true });
});

export const DELETE = handle<Context>(async (_request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const target = await findTarget(user, (await context.params).id);
  if (!target) return fail(403, "You cannot remove this person.");

  // The account is deleted outright, which also ends its sessions and frees
  // the email for a new invitation. Once reports are stored per user this
  // must become "turn off" instead, so their reports are kept.
  await db()`delete from users where id = ${target.id}`;
  if (user.org) {
    sendLater(target.email, removedFromTeamEmail({ name: target.name, orgName: user.org.name, removedBy: user.name }), user.email);
  }
  return Response.json({ ok: true });
});
