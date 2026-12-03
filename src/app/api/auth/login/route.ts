import { burnPasswordCheck, verifyPassword } from "@/lib/auth/crypto";
import { clientIp, fail, handle } from "@/lib/auth/respond";
import { MAX_DEVICES, homePath, normaliseEmail } from "@/lib/auth/rules";
import { createSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { otherDevicesSignedOutEmail, signInPausedEmail } from "@/lib/emails/messages";
import { sendLater } from "@/lib/emails/send";

const MAX_FAILURES = 5;
const WRONG = "Wrong email or password.";

export const POST = handle(async (request) => {
  const body = await request.json();
  const email = normaliseEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return fail(400, "Enter your email and password.");

  const sql = db();
  const ip = clientIp(request);

  // Both read together: one wait on the database, not two.
  // Five wrong passwords for one email in 15 minutes pauses sign-in for it.
  const [[{ failures }], [user]] = await Promise.all([
    sql`
      select count(*)::int as failures from login_attempts
      where lower(email) = ${email} and not succeeded
        and created_at > now() - interval '15 minutes'
    `,
    // With it, how many devices the account is signed in on now.
    sql`
      select id, email, name, password_hash, disabled_at, is_platform_admin,
             (select count(*)::int from sessions s where s.user_id = users.id and s.expires_at > now()) as devices
      from users where lower(email) = ${email}
    `,
  ]);
  if (failures >= MAX_FAILURES) {
    return fail(429, "Too many attempts. Wait 15 minutes, or reset your password.");
  }

  let ok = false;
  if (user) ok = await verifyPassword(password, user.password_hash);
  else await burnPasswordCheck(password);

  const logged = sql`
    insert into login_attempts (email, ip, succeeded) values (${email}, ${ip}, ${ok})
  `;
  const origin = new URL(request.url).origin;
  if (!ok) {
    await logged;
    // The wrong password that starts the pause tells the owner, once per pause.
    if (user && !user.disabled_at && failures === MAX_FAILURES - 1) {
      sendLater(user.email, signInPausedEmail({ name: user.name, origin, minutes: 15 }));
    }
    return fail(401, WRONG);
  }
  if (user.disabled_at) {
    await logged;
    return fail(403, "This account has been turned off. Contact your administrator.");
  }

  // Signed in on too many devices: nothing changes until the person chooses to
  // sign the others out. The password was right, so this is not a failed attempt.
  const signOutOthers = body.signOutOthers === true;
  if (user.devices >= MAX_DEVICES && !signOutOthers) {
    await logged;
    return Response.json(
      { error: `This account is already signed in on ${MAX_DEVICES} devices.`, deviceLimit: true },
      { status: 409 },
    );
  }
  if (signOutOthers && user.devices > 0) {
    await sql`delete from sessions where user_id = ${user.id}`;
    sendLater(user.email, otherDevicesSignedOutEmail({ name: user.name, origin }));
  }

  // The attempt, the last sign-in time and the new session are written together.
  await Promise.all([
    logged,
    sql`update users set last_login_at = now() where id = ${user.id}`,
    createSession(user.id, request.headers.get("user-agent")),
  ]);
  return Response.json({ ok: true, home: homePath(user.is_platform_admin) });
});
