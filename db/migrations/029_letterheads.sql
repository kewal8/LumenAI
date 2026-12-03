-- A doctor can keep several letterheads (one per hospital or centre they
-- report for) and marks one as the default, used when printing.
-- report_identity keeps the on/off switch; its old header and footer columns
-- stay for now so the previous release keeps working until this one is live.
create table letterheads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  name text not null,
  header_image text,
  footer_image text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index letterheads_user on letterheads (user_id, created_at);
-- At most one default per doctor.
create unique index letterheads_one_default on letterheads (user_id) where is_default;

-- Each doctor's existing letterhead becomes their first one, and the default.
insert into letterheads (user_id, name, header_image, footer_image, is_default)
select user_id, 'My letterhead', header_image, footer_image, true
from report_identity
where header_image is not null or footer_image is not null;
