-- Video length (seconds) from the YouTube Data API, shown on thumbnails ("3:12").
-- Null for playlists, without an API key, or when YouTube did not answer.
alter table training_videos
  add column if not exists duration_seconds integer check (duration_seconds is null or duration_seconds >= 0);
