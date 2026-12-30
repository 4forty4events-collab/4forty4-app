-- The private-rights checks against a live database. Everything it writes is cancelled: it ends by raising its own result.
do $t$
declare u uuid[]; own uuid; ed uuid; mem uuid; str uuid; oth uuid; trip uuid; stop uuid; ph uuid := gen_random_uuid(); ps uuid := gen_random_uuid(); po uuid := gen_random_uuid();
 r jsonb := '[]'; w text; who uuid; q text; a text; b text; n int; ok int := 0; bad int := 0; j jsonb;
begin
 select array_agg(id) into u from (select x.id from auth.users x order by exists(select 1 from user_blocks k where x.id in (k.blocker_id,k.blocked_id)), is_profile_public(x.id), x.created_at limit 5) z;
 own:=u[1]; ed:=u[2]; mem:=u[3]; str:=u[4]; oth:=u[5];
 insert into collaborative_trips(title,created_by,is_public) values ('check',own,false) returning id into trip;
 insert into trip_participants(trip_id,user_id,role) values (trip,own,'owner'),(trip,ed,'editor'),(trip,mem,'viewer') on conflict (trip_id,user_id) do update set role=excluded.role;
 insert into trip_items(trip_id,custom_place) values (trip,'{"name":"check"}') returning id into stop;
 insert into posts(id,user_id,body,status,market,trip_id) values (ps,str,'check','published','DZ',trip),(ph,mem,'check','published','DZ',trip),(po,own,'check','published','DZ',null);
 insert into post_comments(post_id,user_id,body) values (po,ed,'check'),(po,mem,'check'); insert into user_mutes(muter_id,muted_id,mode) values (own,ed,'restrict') on conflict do nothing;
 -- one question, asked as somebody; the answer or the refusal, as text
 create function pg_temp.ask(p_who uuid, p_q text) returns text language plpgsql as $f$ declare v text; begin
  perform set_config('request.jwt.claims', case when p_who is null then '{"role":"anon"}' else jsonb_build_object('sub',p_who,'role','authenticated')::text end, true); perform set_config('request.jwt.claim.sub', coalesce(p_who::text,''), true);
  execute 'set local role ' || case when p_who is null then 'anon' else 'authenticated' end;
  begin execute p_q into v; exception when others then v := 'REFUSED ' || sqlerrm; end; reset role; perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true); return coalesce(v,'nothing'); end $f$;
 create temp table res(name text, good boolean, note text) on commit drop;
 -- nobody asks about somebody else
 for w, who in select * from (values ('guest',null::uuid),('stranger',str),('a member',mem)) x loop
  foreach q in array array['is_trip_editor(%1$L,%2$L)','trip_role(%1$L,%2$L)','is_trip_participant(%1$L,%2$L)','can_edit_trip(%1$L,%2$L)','is_restricted_by(%3$L,%2$L)','explorer_passport(%3$L)','explorer_credits(%3$L)'] loop
   a := pg_temp.ask(who, format('select public.'||q||'::text',trip,ed,own)); insert into res values (w||': '||split_part(q,'(',1), a like 'REFUSED permission denied%', a); end loop;
 end loop;
 -- each about themselves
 for w, who, a in select * from (values ('owner',own,'true true owner'),('editor',ed,'true true editor'),('member',mem,'true false viewer'),('stranger',str,'false false -'),('guest',null,'false false -')) x loop
  b := pg_temp.ask(who, format('select public.is_trip_participant(%1$L)||'' ''||public.is_trip_editor(%1$L)||'' ''||coalesce(public.trip_role(%1$L),''-'')',trip)); insert into res values (w||': own place',b=a,b);
  b := pg_temp.ask(who, format('select (select count(*) from trip_participants where trip_id=%1$L)||''/''||(select count(*) from collaborative_trips where id=%1$L)||''/''||(select count(*) from trip_items where trip_id=%1$L)',trip)); insert into res values (w||': reads the outing', b = case when w in ('stranger','guest') then '0/0/0' else '3/1/1' end, b);
 end loop;
 -- the ways round
 b := pg_temp.ask(str, format('select count(*)::text from taggable_people(%L)',ps)); insert into res values ('stranger''s post lists nobody',b='0',b);
 b := pg_temp.ask(mem, format('select count(*)::text from taggable_people(%L)',ph)); insert into res values ('member''s post lists the others',b in ('1','2'),b);
 update collaborative_trips set is_public=true where id=trip;
 for w, q in select * from (values ('tagging','select tag_person_in_post('''||ps||''',%L)::text'),('adding by hand','with x as (insert into trip_participants(trip_id,user_id,role) values ('''||trip||''',%L,''viewer'') returning 1) select 1::text from x'),
   ('card in their name','with x as (insert into direct_messages(sender_id,recipient_id,body,post_id,trip_id) values (%L,'''||own||''',''x'','''||ph||''','''||trip||''') returning 1) select 1::text from x'),
   ('post in their name','with x as (insert into posts(user_id,body,market,trip_item_id) values (%L,''check'',''DZ'','''||stop||''') returning 1) select 1::text from x')) x loop
  a := pg_temp.ask(str, case when w='adding by hand' then replace(format(q,ed),'with x as (','with x as (') else format(q,ed) end); b := pg_temp.ask(str, format(q,oth)); insert into res values (w||': same refusal', a=b and a like 'REFUSED%', a||' | '||b);
 end loop;
 update collaborative_trips set is_public=false where id=trip;
 -- private Passport, comments
 insert into res select 'passport of a private profile: '||x.w, case when x.w='owner' then v ? 'level' else v = '{"private": true}' end, left(v::text,60) from (values ('guest',null::uuid),('stranger',str),('owner',own)) x(w,p), lateral (select pg_temp.ask(x.p, format('select explorer_passport_visible(%L)::text',own))::jsonb v) l where not is_profile_public(own);
 for w, who, a in select * from (values ('owner',own,'2'),('restricted person',ed,'2'),('another',mem,'1'),('guest',null,'0')) x loop b := pg_temp.ask(who, format('select count(*)::text from post_comments where post_id=%L',po)); insert into res values (w||': comments',b=a,b); end loop;
 -- invitations, chat, joining, money still work for the people on it
 b := pg_temp.ask(own, format('select (outing_invite(%L) is not null)::text',trip)); insert into res values ('owner invites',b='true',b);
 b := pg_temp.ask(str, format('select (outing_invite(%L) is not null)::text',trip)); insert into res values ('stranger cannot invite',b like 'REFUSED%',b);
 b := pg_temp.ask(mem, format('select chat_topic_ok(''chat:trip:%s'',true)::text',trip)); insert into res values ('member: live chat',b='true',b);
 b := pg_temp.ask(str, format('select chat_topic_ok(''chat:trip:%s'',true)::text',trip)); insert into res values ('stranger: no live chat',b='false',b);
 b := pg_temp.ask(str, format('select join_outing(%L)::text',trip)); insert into res values ('stranger cannot join a private outing',b like 'REFUSED JOIN_GONE%',b);
 b := pg_temp.ask(str, format('select outing_card(%L,null)->>''state''',trip)); insert into res values ('its card says nothing to a stranger',b='gone',b);
 b := pg_temp.ask(mem, format('select can_send_voice_trip(%L)::text',trip)); insert into res values ('member: voice in outing',b='true',b);
 b := pg_temp.ask(ed, format('with x as (update collaborative_trips set market=''DZ'' where id=%L returning 1) select 1::text',trip)); insert into res values ('editor changes the outing',b='1',b);
 b := pg_temp.ask(mem, format('with x as (insert into trip_messages(trip_id,user_id,body) values (%L,%L,''check'')) select 1::text',trip,mem)); insert into res values ('member writes in the chat',b='1',b);
 b := pg_temp.ask(str, format('with x as (insert into trip_messages(trip_id,user_id,body) values (%L,%L,''check'')) select 1::text',trip,str)); insert into res values ('stranger cannot write in it',b like 'REFUSED%',b);
 -- the server
 set local role service_role; b := public.is_trip_participant(trip,ed)||' '||public.is_trip_editor(trip,ed)||' '||public.trip_role(trip,ed)||' '||public.can_edit_trip(trip,ed)||' '||public.is_restricted_by(own,ed); reset role; insert into res values ('server gets every answer',b='true true editor true true',b);
 select count(*) filter (where good), count(*) filter (where not coalesce(good,false)), coalesce(jsonb_object_agg(name,note) filter (where not coalesce(good,false)),'{}') into ok, bad, j from res;
 raise exception 'RESULT % passed, % failed %', ok, bad, j;
end $t$;
