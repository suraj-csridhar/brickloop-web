-- 31 Dec 2026: publish the real listings that meet the publish rule (developer price and configurations, a source, checked today).
-- Run after real_listings_2026-12-31.sql, only on Suraj's yes. Moves each draft to review and then to published, the same
-- path the console uses. Once any real listing is published, the site shows only real listings and the samples drop out.
begin;
update public.projects set listing_state = 'in_review' where id in ('brigade-autograph', 'sobha-oneworld', 'santorra-godrej-msr-city', 'purva-hallmark') and listing_state = 'draft' and not is_sample;
update public.projects set listing_state = 'published' where id in ('brigade-autograph', 'sobha-oneworld', 'santorra-godrej-msr-city', 'purva-hallmark') and listing_state = 'in_review';
commit;
