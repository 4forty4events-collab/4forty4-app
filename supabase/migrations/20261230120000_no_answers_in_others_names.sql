-- Checks that run before the access rule must not answer about other people.
-- A person could send a request that writes a row in SOMEBODY ELSE's name. The access rule always refused it, but
-- the table's own checks run first and refuse with a different reason when, for example, the two people named have
-- written to each other. So the first thing each table now asks is: is this row in the writer's own name? If not, it
-- gives the access rule's own refusal, the same whoever is named.
-- Functions of the database (accepting a message request, for example) write as the owner and are not concerned.
begin;
create schema if not exists private;
create function private.own_name_first() returns trigger language plpgsql set search_path to '' as $f$
begin
  if current_user in ('anon', 'authenticated') and (to_jsonb(new) ->> tg_argv[0])::uuid is distinct from auth.uid() then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  return new;
end $f$;
revoke all on function private.own_name_first() from public;
-- Triggers run in the order of their names: "a_" comes before all the others.
create trigger a_own_name_first before insert on public.direct_messages for each row execute function private.own_name_first('sender_id');
create trigger a_own_name_first before insert on public.group_messages for each row execute function private.own_name_first('sender_id');
create trigger a_own_name_first before insert on public.trip_messages for each row execute function private.own_name_first('user_id');
create trigger a_own_name_first before insert on public.follows for each row execute function private.own_name_first('follower_id');
create trigger a_own_name_first before insert on public.post_likes for each row execute function private.own_name_first('user_id');
create trigger a_own_name_first before insert on public.post_comments for each row execute function private.own_name_first('user_id');
create trigger a_own_name_first before insert on public.story_likes for each row execute function private.own_name_first('user_id');
create trigger a_own_name_first before insert or update on public.posts for each row execute function private.own_name_first('user_id');
-- No rule ever allowed a person to add these by hand; functions do it. Trying was enough to learn who blocked whom.
revoke insert on public.message_requests, public.post_tags from anon, authenticated;
commit;
