-- Third part of 20261230090000: ways to learn who is on an outing without asking for it by name.
--  1. taggable_people gave the author of a post everyone on "its" outing, with roles, and a post can name any
--     outing. The author must be on it. tag_person_in_post likewise.
--  2. Triggers run before the access rules, and answered differently for a person who is on the outing:
--     adding a row to trip_participants by hand (never allowed: the right to try goes away), and sending an
--     outing card in someone else's name.
-- Each change replaces one exact piece of the live function and stops if it is not there exactly once.
begin;
revoke insert on public.trip_participants from anon, authenticated;
do $m$
declare c record; def text;
begin
  for c in select * from (values
    ('public.taggable_people(uuid)', 'and p.user_id = auth.uid()      -- authors only',
     'and p.user_id = auth.uid() and public.is_trip_participant(p.trip_id, auth.uid())      -- authors only, on that outing'),
    ('public.tag_person_in_post(uuid,uuid,integer)', 'if v_trip is null or not exists (',
     'if v_trip is null or not public.is_trip_participant(v_trip, auth.uid()) or not exists ('),
    ('public.check_chat_extras()', 'if t.id is null or new.photo_id is not null',
     'if t.id is null or (auth.uid() is not null and v_from is distinct from auth.uid()) or new.photo_id is not null')
  ) v(f, old_text, new_text) loop
    def := pg_get_functiondef(c.f::regprocedure);
    if (length(def) - length(replace(def, c.old_text, ''))) <> length(c.old_text) then raise exception '% is not as expected', c.f; end if;
    execute replace(def, c.old_text, c.new_text);
  end loop;
end $m$;
commit;
