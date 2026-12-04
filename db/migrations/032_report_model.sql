-- The model one account's reports are written with. Empty means the default
-- (Opus). Set by staff, for example to try a cheaper model with one doctor.
alter table users add column report_model text;
