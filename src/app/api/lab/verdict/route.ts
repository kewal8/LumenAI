import { apiUser, fail, handle } from "@/lib/auth/respond";
import { asUuid, db } from "@/lib/db";
import { LAB_ISSUE_IDS, labEnabled } from "@/lib/lab";

// Model Lab: the doctor's verdict on one run — which answer they used, and what
// each answer got wrong. Saved against the models, which the doctor never saw.
export const POST = handle(async (request) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!(await labEnabled(user.id))) return fail(403, "The Model Lab is not turned on for this account.");

  const body = await request.json();
  const runId = typeof body.runId === "string" ? asUuid(body.runId) : null;
  const best = typeof body.best === "string" ? body.best : null;
  const issues = (body.issues ?? {}) as Record<string, unknown>;
  if (!runId || !best) return fail(400, "Choose the answer you used.");

  const sql = db();
  const [run] = await sql`select id from lab_runs where id = ${runId}::uuid and user_id = ${user.id}`;
  if (!run) return fail(404, "That comparison no longer exists.");

  const answers = await sql`select label from lab_answers where run_id = ${runId}::uuid`;
  await sql.transaction([
    ...answers.map((answer) => {
      const marked = Array.isArray(issues[answer.label])
        ? (issues[answer.label] as unknown[]).filter((id): id is string => typeof id === "string" && LAB_ISSUE_IDS.has(id))
        : [];
      return sql`
        update lab_answers set issues = ${marked}, best = ${answer.label === best}
        where run_id = ${runId}::uuid and label = ${answer.label}
      `;
    }),
    sql`update lab_runs set judged_at = now() where id = ${runId}::uuid`,
  ]);
  return Response.json({ ok: true });
});
