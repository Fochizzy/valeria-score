-- Check score inputs when a seat is created or its values change.
create or replace function private.validate_session_score_inputs()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  input_column text;
  score_inputs jsonb;
begin
  for input_column, score_inputs in
    select candidate.column_name, candidate.score_inputs
    from (values
      ('inputs', new.inputs, case when tg_op = 'INSERT' then true else new.inputs is distinct from old.inputs end),
      ('draft_inputs', new.draft_inputs, case when tg_op = 'INSERT' then true else new.draft_inputs is distinct from old.draft_inputs end)
    ) as candidate(column_name, score_inputs, changed)
    where candidate.changed
  loop
    if input_column = 'draft_inputs' and score_inputs is null then
      continue;
    end if;

    if (case
      when jsonb_typeof(score_inputs) = 'object' then exists (
        select 1
        from jsonb_each(score_inputs) as entry
        where case
          when jsonb_typeof(entry.value) = 'number' then
            entry.value::numeric not between 0 and 999999
            or entry.value::numeric <> trunc(entry.value::numeric)
          else true
        end
      )
      else true
    end) then
      raise exception using
        errcode = '22023',
        message = format('%s must be a JSON object with whole numbers from 0 to 999999', input_column);
    end if;
  end loop;

  return new;
end;
$$;

create trigger session_scores_validate_inputs
before insert or update on public.session_scores
for each row
execute function private.validate_session_score_inputs();
