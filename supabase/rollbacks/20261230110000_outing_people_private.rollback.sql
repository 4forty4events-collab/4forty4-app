-- Puts the three functions and the right back as they were on 30 December 2026. This reopens what the migration closes.
begin;
grant insert on public.trip_participants to anon, authenticated;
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
  ) v(f, new_text, old_text) loop
    def := pg_get_functiondef(c.f::regprocedure);
    if (length(def) - length(replace(def, c.old_text, ''))) <> length(c.old_text) then raise exception '% is not as expected', c.f; end if;
    execute replace(def, c.old_text, c.new_text);
  end loop;
end $m$;
commit;
