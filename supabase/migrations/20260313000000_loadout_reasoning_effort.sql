alter table loadouts add column reasoning_effort text default null;
alter table loadouts add constraint loadouts_reasoning_effort_check
  check (reasoning_effort is null or reasoning_effort in ('xhigh','high','medium','low','minimal','none'));
