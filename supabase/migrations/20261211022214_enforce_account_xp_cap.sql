do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'skirry.records'::regclass and conname = 'records_progress_xp_cap'
  ) then
    alter table skirry.records
    add constraint records_progress_xp_cap check (
      case
        when kind <> 'progress' or body::jsonb -> 'save' = 'null'::jsonb then true
        when jsonb_typeof(body::jsonb #> '{save,progress,xp}') = 'number'
          then (body::jsonb #>> '{save,progress,xp}')::numeric between 0 and 1970100
        else false
      end
    );
  end if;
end;
$$;
