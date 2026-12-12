-- Keep authenticated read access to the existing analytics rollups.
revoke all on public.player_global_stats from public, anon, authenticated;
revoke all on public.player_global_stats_30d from public, anon, authenticated;
revoke all on public.player_duke_stats from public, anon, authenticated;
revoke all on public.player_duke_stats_30d from public, anon, authenticated;
revoke all on public.duke_global_stats from public, anon, authenticated;
revoke all on public.duke_input_stat_profiles from public, anon, authenticated;
revoke all on public.global_input_stat_profiles from public, anon, authenticated;
revoke all on public.global_game_margin_stats from public, anon, authenticated;

grant select on public.player_global_stats to authenticated, service_role;
grant select on public.player_global_stats_30d to authenticated, service_role;
grant select on public.player_duke_stats to authenticated, service_role;
grant select on public.player_duke_stats_30d to authenticated, service_role;
grant select on public.duke_global_stats to authenticated, service_role;
grant select on public.duke_input_stat_profiles to authenticated, service_role;
grant select on public.global_input_stat_profiles to authenticated, service_role;
grant select on public.global_game_margin_stats to authenticated, service_role;
