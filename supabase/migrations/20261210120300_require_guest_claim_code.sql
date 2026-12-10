-- Guest claim codes, part 2: the one-argument claim_guest_profile.
--
-- App builds without claim codes call claim_guest_profile(public_player_id).
-- It now runs the same checks as the two-argument form from
-- 20261210120250_add_guest_claim_codes with no code, so only guests already
-- linked to the caller can be claimed through it. Older builds can no longer
-- claim an unlinked guest after this, so apply it only once the app update
-- that sends claim codes is out. Needs 20261210120250 first.

create or replace function public.claim_guest_profile(
  p_public_player_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.claim_guest_profile(p_public_player_id, null::text);
end;
$$;

revoke all on function public.claim_guest_profile(text) from public, anon;
grant execute on function public.claim_guest_profile(text) to authenticated, service_role;
