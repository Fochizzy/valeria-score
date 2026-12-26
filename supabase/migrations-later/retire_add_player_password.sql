-- NOT IN supabase/migrations/ ON PURPOSE. Apply it only once hardly anyone
-- runs an app build that adds players by password (see "Retiring the
-- password" in docs/database-hardening-2026-12.md), then move this file into
-- supabase/migrations/ under the version production records. Kept there
-- now, it would hold the CI drift check red until that day.
--
-- Old builds still show the password field. After this, using it says what
-- to do instead, and nothing compares a password any more: the check goes in
-- before anything else in the function runs. No newer build calls it, so the
-- function can be dropped altogether later.

do $migration$
declare
  definition text := pg_get_functiondef('public.add_player_to_session_verified(uuid,uuid,text)'::regprocedure);
  first_line constant text := 'v_caller := auth.uid();';
begin
  if (length(definition) - length(replace(definition, first_line, ''))) <> length(first_line) then
    raise exception 'Could not locate the start of add_player_to_session_verified';
  end if;

  execute replace(
    definition,
    first_line,
    $body$raise exception 'Adding a player with their password is no longer available. Update the app to invite them, or share the join code.';

  v_caller := auth.uid();$body$
  );
end;
$migration$;
