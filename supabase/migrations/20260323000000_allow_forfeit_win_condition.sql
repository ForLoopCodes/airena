-- Extend match win_condition enum check to support forfeit endings.
-- Preserves existing constraints while allowing explicit surrender resolution records.

alter table matches
drop constraint if exists matches_win_condition_check;

alter table matches
add constraint matches_win_condition_check
check (win_condition in ('tower_destroyed', 'timeout_tower_hp', 'timeout_unit_hp', 'draw', 'forfeit'));
