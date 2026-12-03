import { apiUser, fail, handle } from "@/lib/auth/respond";
import { asUuid, db } from "@/lib/db";
import { planActivatedEmail, planEndedEmail } from "@/lib/emails/messages";
import { sendLater } from "@/lib/emails/send";
import { findPlan } from "@/lib/plans";
import { activatePlan, endPlan } from "@/lib/subscription";

// Starts or ends an organisation's paid plan by hand. Used after payment has
// been taken, until online payment is connected.
export const PATCH = handle<RouteContext<"/api/admin/organizations/[id]/plan">>(async (request, context) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!user.isPlatformAdmin) return fail(403, "Only Radmatic staff can do this.");

  const { id } = await context.params;
  const [org] = await db()`select id from organizations where id = ${asUuid(id)}::uuid`;
  if (!org) return fail(404, "That account no longer exists.");

  // Plan emails go to the organisation's owners.
  const owners = () => db()`
    select u.email, u.name from memberships m join users u on u.id = m.user_id
    where m.org_id = ${org.id} and m.role = 'owner' and u.disabled_at is null
  `;

  const body = await request.json();
  if (body.action === "end") {
    await endPlan(org.id);
    for (const owner of await owners()) sendLater(owner.email, planEndedEmail({ name: owner.name }));
    return Response.json({ ok: true });
  }

  const plan = findPlan(body.plan);
  const cycle = body.cycle === "yearly" ? "yearly" : body.cycle === "monthly" ? "monthly" : null;
  if (!plan || !cycle) return fail(400, "Choose a plan and a billing cycle.");
  // The first activation of a referred account pays its referrer.
  const referralReward = await activatePlan(org.id, plan, cycle);
  const [{ period_end }] = await db()`select period_end from subscriptions where org_id = ${org.id}`;
  const origin = new URL(request.url).origin;
  for (const owner of await owners()) {
    sendLater(
      owner.email,
      planActivatedEmail({ name: owner.name, planName: plan.name, cycle, periodEnd: (period_end as Date).toISOString(), origin }),
    );
  }
  return Response.json({ ok: true, referralReward });
});
