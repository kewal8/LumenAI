import { db } from "@/lib/db";

/** One of a doctor's letterheads: a header and footer printed on every sheet. */
export type Letterhead = {
  id: string;
  name: string;
  headerImage: string | null;
  footerImage: string | null;
  isDefault: boolean;
};

export const LETTERHEAD_NAME_LIMIT = 80;
/** Enough for every centre a doctor reports for; keeps the Settings list short. */
export const LETTERHEADS_LIMIT = 10;

type Row = {
  id: string;
  name: string;
  header_image: string | null;
  footer_image: string | null;
  is_default: boolean;
};

const toLetterhead = (row: Row): Letterhead => ({
  id: row.id,
  name: row.name,
  headerImage: row.header_image,
  footerImage: row.footer_image,
  isDefault: row.is_default,
});

/** The doctor's letterheads, the default first, then in the order they were added. */
export async function listLetterheads(userId: string): Promise<Letterhead[]> {
  const rows = (await db()`
    select id, name, header_image, footer_image, is_default from letterheads
    where user_id = ${userId}
    order by is_default desc, created_at
  `) as Row[];
  return rows.map(toLetterhead);
}

/** The letterhead printing uses, or null when the doctor has none. */
export async function defaultLetterhead(userId: string): Promise<Letterhead | null> {
  const [row] = (await db()`
    select id, name, header_image, footer_image, is_default from letterheads
    where user_id = ${userId} and is_default
  `) as Row[];
  return row ? toLetterhead(row) : null;
}

/** Adds a letterhead. The first one, or one asked to be, becomes the default. Returns its id, or null at the limit. */
export async function addLetterhead(
  userId: string,
  next: { name: string; headerImage: string | null; footerImage: string | null; makeDefault: boolean },
) {
  const sql = db();
  const [{ count }] = await sql`select count(*)::int as count from letterheads where user_id = ${userId}`;
  if (count >= LETTERHEADS_LIMIT) return null;
  const makeDefault = next.makeDefault || count === 0;
  const id = crypto.randomUUID();
  await sql.transaction([
    ...(makeDefault ? [sql`update letterheads set is_default = false where user_id = ${userId} and is_default`] : []),
    sql`
      insert into letterheads (id, user_id, name, header_image, footer_image, is_default)
      values (${id}, ${userId}, ${next.name}, ${next.headerImage}, ${next.footerImage}, ${makeDefault})
    `,
  ]);
  return id;
}

/** Changes a letterhead's name and images. False when it is not this doctor's. */
export async function updateLetterhead(
  userId: string,
  id: string,
  next: { name: string; headerImage: string | null; footerImage: string | null },
) {
  const rows = await db()`
    update letterheads set name = ${next.name}, header_image = ${next.headerImage},
      footer_image = ${next.footerImage}, updated_at = now()
    where id = ${id} and user_id = ${userId}
    returning id
  `;
  return rows.length > 0;
}

/** Makes this letterhead the one printing uses. False when it is not this doctor's. */
export async function setDefaultLetterhead(userId: string, id: string) {
  const sql = db();
  const [found] = await sql`select id from letterheads where id = ${id} and user_id = ${userId}`;
  if (!found) return false;
  await sql.transaction([
    sql`update letterheads set is_default = false where user_id = ${userId} and is_default and id <> ${id}`,
    sql`update letterheads set is_default = true, updated_at = now() where id = ${id}`,
  ]);
  return true;
}

/** Deletes a letterhead. When it was the default, the oldest one left takes its place. */
export async function deleteLetterhead(userId: string, id: string) {
  const sql = db();
  const [gone] = await sql`delete from letterheads where id = ${id} and user_id = ${userId} returning is_default`;
  if (!gone) return false;
  if (gone.is_default) {
    await sql`
      update letterheads set is_default = true, updated_at = now()
      where id = (select id from letterheads where user_id = ${userId} order by created_at limit 1)
    `;
  }
  return true;
}
