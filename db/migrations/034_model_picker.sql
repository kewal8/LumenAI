-- Staff can give an account a model picker on the report screen, to try
-- different AI models (Claude and GPT) on the same reports. Off for everyone else.
alter table users add column model_picker boolean not null default false;
