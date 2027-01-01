-- 1 Jan 2027 (Suraj): "in the images along with Developer Render, add one more option Brickloop Render".
-- Adds one image category to public.media_kind: brickloop_render, a render Brickloop made.
-- Nothing else changes. Existing rows keep their kind (the developer's own renders stay `render`).
-- The approval rules, the 60-image limit and the public read rules already treat every kind except `brochure`
-- as an image, so a Brickloop render is approved, counted and shown exactly like a developer render.
-- The site labels it "Brickloop render" (app.js, account.js).
-- Rollback: supabase/rollback/20270101100000_brickloop_render.sql.

alter type public.media_kind add value if not exists 'brickloop_render';
