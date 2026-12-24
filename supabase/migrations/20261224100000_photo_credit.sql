-- Photo credit for licensed covers (CC BY / CC BY-SA need the author shown where the photo is used).
-- One additive, nullable column on venue_attributions: the author's name as the licence asks it to be
-- credited. The app shows "Photo: <credit> · <licence>" under the cover, linked to source_ref.
alter table public.venue_attributions add column if not exists credit text;
