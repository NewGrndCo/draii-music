alter table public.artist_profile
  add column share_message text,
  add constraint artist_profile_share_message_length
    check (char_length(share_message) <= 240);

comment on column public.artist_profile.share_message is
  'Public default share text for songs and releases; null uses the site default.';
