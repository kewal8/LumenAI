import { apiUser, fail, handle } from "@/lib/auth/respond";
import { db } from "@/lib/db";
import { normaliseEmail } from "@/lib/auth/rules";

// Turns the Model Lab on or off for an account, by email. Staff only.
export const PATCH = handle(async (request) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!user.isPlatformAdmin) return fail(403, "Only Radmatic staff can do this.");

  const body = await request.json();
  const email = normaliseEmail(body.email);
  if (!email) return fail(400, "Enter the account's email.");
  const updated = await db()`
    update users set lab_enabled = ${body.enabled === true} where lower(email) = ${email} returning name
  `;
  if (updated.length === 0) return fail(404, "No account has that email.");
  return Response.json({ ok: true, name: updated[0].name });
});
