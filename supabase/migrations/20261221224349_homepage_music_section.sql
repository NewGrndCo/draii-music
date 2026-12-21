-- Keep the existing homepage layout and Next Up algorithm independent of this collection.
alter table public.artist_profile
  add column homepage_music_mode text not null default 'next_up'
    check (homepage_music_mode in ('next_up', 'instagram')),
  add column instagram_song_ids uuid[] not null default '{}'::uuid[]
    check (cardinality(instagram_song_ids) <= 100 and array_position(instagram_song_ids, null::uuid) is null),
  add constraint artist_profile_instagram_requires_tracks
    check (homepage_music_mode <> 'instagram' or cardinality(instagram_song_ids) > 0);

-- Public profile reads were already allowed. Writes must continue to go through
-- the existing owner-verified admin-mutate edge function using service_role.
revoke insert, update, delete on public.artist_profile from anon, authenticated, public;
comment on column public.artist_profile.homepage_music_mode is 'Presentation mode for the existing Next Up slot.';
comment on column public.artist_profile.instagram_song_ids is 'Ordered song IDs resolved only against the playable public music library.';
