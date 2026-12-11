-- levelXp(200) = 1990000, levelXp(199) = 1970100, levelXp(115) = 655500.
with saves as materialized (
  select id, body::jsonb #> '{save,progress,xp}' as stored_xp
  from skirry.records
  where kind = 'progress' and jsonb_typeof(body::jsonb #> '{save,progress}') = 'object'
), amounts as materialized (
  select id, stored_xp,
    case
      when jsonb_typeof(stored_xp) = 'number' then stored_xp::numeric
      when jsonb_typeof(stored_xp) = 'string'
        and trim(stored_xp #>> '{}') ~ '^[+-]?[0-9]{1,30}([.][0-9]{1,30})?([eE][+-]?[0-9]{1,4})?$'
        then (stored_xp #>> '{}')::numeric
      else 0
    end as xp
  from saves
), revised as (
  update skirry.records as records
  set body = jsonb_set(
      jsonb_set(records.body::jsonb, '{save,progress,xp}',
        to_jsonb(case when amounts.xp >= 1990000 then 655500
                      else greatest(0, least(amounts.xp, 1970100)) end)),
      '{revision}', to_jsonb(gen_random_uuid()::text))::text,
      version = records.version + 1
  from amounts
  where records.kind = 'progress' and records.id = amounts.id
    and records.body::jsonb #> '{save,progress,xp}' is not distinct from amounts.stored_xp
    and (amounts.xp < 0 or amounts.xp > 1970100
         or jsonb_typeof(amounts.stored_xp) is distinct from 'number')
  returning records.id, amounts.xp >= 1990000 as reset_quest
), journals as (
  select 'quest-' || rtrim(translate(encode(sha256(convert_to(id, 'UTF8')), 'base64'), '+/', '-_'), '=') as id
  from revised
  where reset_quest
), legacy_journals as (
  select id from journals
  union
  select left(id, -length('-level-200-reset'))
  from skirry.records
  where kind = 'profile' and id like 'quest-%-level-200-reset'
), cleared as (
  update skirry.records as records
  set body = jsonb_set(records.body::jsonb, '{data}', to_jsonb((
        (records.body::jsonb ->> 'data')::jsonb - 'questCamps' - 'questStones' - 'questRun')::text))::text,
      version = records.version + 1
  from legacy_journals
  where records.kind = 'profile' and records.id = legacy_journals.id
    and (records.body::jsonb ->> 'data')::jsonb ?| array['questCamps', 'questStones', 'questRun']
)
-- Use a fresh journal key so a server draining an old deployment can only
-- write to the retired journal, even before the schema migration is applied.
insert into skirry.records (kind, id, body)
select 'profile', id || '-level-200-reset', jsonb_build_object(
  'data', jsonb_build_object('id', id || '-level-200-reset')::text,
  'updated', floor(extract(epoch from statement_timestamp()) * 1000)::bigint
)::text
from journals
on conflict (kind, id) do nothing;
