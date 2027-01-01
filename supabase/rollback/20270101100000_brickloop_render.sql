-- Undo 20270101100000_brickloop_render.sql. Pair with the previous account.js and app.js release.
-- Postgres cannot drop an enum value, so brickloop_render stays in public.media_kind and nothing uses it.
-- Brickloop renders become developer renders rather than being deleted, so no image loses its render label;
-- check them before running this, since they will then read "Developer render" on the site. Their files stay in storage.
begin;
update public.listing_media set kind = 'render' where kind::text = 'brickloop_render';
commit;
