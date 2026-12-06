-- OpenAI's models can now write reports for an account set to one by staff,
-- so their usage is recorded alongside Claude's and Deepgram's.
alter table usage_events drop constraint usage_events_provider_check;
alter table usage_events add constraint usage_events_provider_check
  check (provider in ('claude', 'deepgram', 'openai'));
