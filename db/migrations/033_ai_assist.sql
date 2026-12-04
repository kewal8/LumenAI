-- AI Assist (patient history, Clinician Checklist, Prior Compare): set by staff,
-- one account at a time while it is tried. Off for everyone else.
alter table users add column ai_assist boolean not null default false;
