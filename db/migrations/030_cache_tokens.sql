-- Prompt caching: how many of a Claude call's input tokens were read from the
-- cache (5% of the input price) or written to it (125%). input_tokens stays
-- the total, so older rows and totals read the same.
alter table usage_events
  add column cache_read_tokens integer not null default 0,
  add column cache_write_tokens integer not null default 0;
