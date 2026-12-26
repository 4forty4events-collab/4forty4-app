-- public_profiles is a simple view, so Postgres lets writes through it to profiles, as the
-- view's owner and past row security. With the default grants anyone holding the public key
-- could rename or delete any profile. The app only ever reads it.
begin;
revoke insert, update, delete, truncate, references, trigger on public.public_profiles from anon, authenticated, public;
commit;
