-- Everyday use against a live database: messages, groups, invitations, joining, notifications, Radar, who may call.
-- Everything it writes is cancelled: it ends by raising its own result. It never writes to call_settings.
do $t$
declare u uuid[]; a uuid; b uuid; c uuid; d uuid; g uuid; trip uuid; pub uuid; k text; cl uuid; cg uuid; st uuid; x text; y text; w text; who uuid; q text; ok int; bad int; j jsonb; s0 text; vid uuid;
begin
 select md5(string_agg(z::text,'')) into s0 from call_settings z;
 select array_agg(id) into u from (select i.id from auth.users i order by explorer_credits(i.id), i.created_at desc limit 4) s;
 a:=u[1]; b:=u[2]; c:=u[3]; d:=u[4];
 -- four people who have never met, with the settings everyone starts with
 delete from user_blocks where blocker_id=any(u) or blocked_id=any(u); delete from user_mutes where muter_id=any(u) or muted_id=any(u); delete from follows where follower_id=any(u) or following_id=any(u);
 delete from direct_messages where sender_id=any(u) or recipient_id=any(u); delete from message_requests where sender_id=any(u) or recipient_id=any(u); delete from trip_participants where user_id=any(u);
 delete from notifications where user_id=any(u); delete from group_members where user_id=any(u); delete from call_participants where user_id=any(u);
 insert into user_settings(user_id) select unnest(u) on conflict do nothing; update user_settings set allow_calls=true, allow_requests_from='everyone' where user_id=any(u);
 create function pg_temp.ask(p_who uuid, p_q text) returns text language plpgsql as $f$ declare v text; begin
  perform set_config('request.jwt.claims', case when p_who is null then '{"role":"anon"}' else jsonb_build_object('sub',p_who,'role','authenticated')::text end, true); perform set_config('request.jwt.claim.sub', coalesce(p_who::text,''), true);
  execute 'set local role ' || case when p_who is null then 'anon' else 'authenticated' end;
  begin execute p_q into v; exception when others then v := 'REFUSED ' || sqlerrm; end; reset role; perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true); return coalesce(v,'nothing'); end $f$;
 create function pg_temp.told(p_who uuid, p_type text) returns boolean language sql as $f$ select pg_temp.ask(p_who, format('select count(*)::text from list_notifications(50,0) where type=%L',p_type)) = '1' $f$;
 create temp table res(name text, good boolean, note text) on commit drop;
 -- messages
 x := pg_temp.ask(a, format('select can_call(%L)::text',b)); insert into res values ('strangers may not call each other yet', x='false', x);
 x := pg_temp.ask(a, format('select start_call(''direct'',%L,false)::text',b)); insert into res values ('and the call says so', x like 'REFUSED CALL_NOT_YET%', x);
 if explorer_credits(a) < 1 then x := pg_temp.ask(a, format('select send_message_request(%L,''check'')',b)); insert into res values ('a request is sent', x='pending', x);
 else insert into message_requests(sender_id,recipient_id,body,status) values (a,b,'check','pending'); insert into res values ('SKIPPED: nobody without earned chat',false,''); end if;
 insert into res values ('the other is told', pg_temp.told(b,'message_request'), '');
 x := pg_temp.ask(b, 'select count(*)::text from my_message_requests()'); insert into res values ('and finds it', x='1', x);
 x := pg_temp.ask(c, format('select count(*)::text from message_requests where sender_id=%L',a)); insert into res values ('nobody else does', x='0', x);
 x := pg_temp.ask(b, format('select respond_to_message_request(%L,true)',a)); insert into res values ('accepted', x='accepted', x);
 x := pg_temp.ask(b, format('with x as (insert into direct_messages(sender_id,recipient_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',b,a)); insert into res values ('the answer is written', x='1', x);
 insert into res values ('and announced', pg_temp.told(a,'message'), '');
 x := pg_temp.ask(a, format('select count(*)::text from direct_messages where %L in (sender_id,recipient_id)',b)); insert into res values ('both messages are read', x='2', x);
 for w, who in select * from (values ('someone else',c),('guest',null::uuid)) v loop x := pg_temp.ask(who, format('select count(*)::text from direct_messages where %L in (sender_id,recipient_id)',b)); insert into res values (w||' reads none', x='0' or x like 'REFUSED permission%', x); end loop;
 x := pg_temp.ask(a, format('select can_send_voice(%L,null)::text',b)); y := pg_temp.ask(c, format('select can_send_voice(%L,null)::text',b)); insert into res values ('voice messages: only those who write', x='true' and y='false', x||y);
 -- groups
 x := pg_temp.ask(a, format('select create_group(''check'',array[%L]::uuid[])::text',c)); insert into res values ('a group cannot take in strangers', x like 'REFUSED you can only add%', x);
 x := pg_temp.ask(a, format('select create_group(''check'',array[%L]::uuid[])::text',b)); insert into res values ('a group is made', x not like 'REFUSED%', x); g := case when x not like 'REFUSED%' then x::uuid end;
 insert into res values ('the person added is told', pg_temp.told(b,'group_added'), '');
 x := pg_temp.ask(b, format('with x as (insert into group_messages(group_id,sender_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',g,b)); insert into res values ('a member writes in it', x='1', x);
 insert into res values ('the group is told', pg_temp.told(a,'group_message'), '');
 x := pg_temp.ask(c, format('with x as (insert into group_messages(group_id,sender_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',g,c)); insert into res values ('an outsider cannot write', x like 'REFUSED%', x);
 x := pg_temp.ask(c, format('select (select count(*) from group_messages where group_id=%1$L)||''/''||(select count(*) from group_members where group_id=%1$L)',g)); insert into res values ('nor read, nor see who is in it', x='0/0', x);
 x := pg_temp.ask(c, format('with x as (insert into follows(follower_id,following_id) values (%L,%L) returning 1) select 1::text from x',c,a)); insert into res values ('following works', x='1', x);
 x := pg_temp.ask(b, format('select add_group_members(%L,array[%L]::uuid[])::text',g,c)); insert into res values ('a plain member cannot add', x like 'REFUSED only%', x);
 x := pg_temp.ask(a, format('select add_group_members(%L,array[%L]::uuid[])::text',g,c)); insert into res values ('the owner adds someone who follows them', x not like 'REFUSED%' and exists(select 1 from group_members where group_id=g and user_id=c), x);
 perform pg_temp.ask(c, format('select leave_group(%L)::text',g)); insert into res values ('leaving works', not exists(select 1 from group_members where group_id=g and user_id=c), '');
 -- outings: invitations, joining, notifications
 x := pg_temp.ask(a, 'select create_group_trip(''check'',null,null,null,false)::text'); insert into res values ('an outing is made', x not like 'REFUSED%', x); select id into trip from collaborative_trips where created_by=a and title='check' order by created_at desc limit 1;
 x := pg_temp.ask(a, format('select outing_invite(%L)->>''token''',trip)); insert into res values ('its link is made', length(x)=32, x); k := x;
 x := pg_temp.ask(d, format('select join_outing(null,%L)::text',k)); insert into res values ('the link lets a person in', x=trip::text and exists(select 1 from trip_participants where trip_id=trip and user_id=d and role='viewer'), x);
 insert into res values ('the organiser is told', pg_temp.told(a,'trip_joined'), '');
 x := pg_temp.ask(c, 'select join_outing(null,''0000'')::text'); insert into res values ('a wrong link does not', x like 'REFUSED JOIN_GONE%', x);
 x := pg_temp.ask(null, format('select join_outing(null,%L)::text',k)); insert into res values ('nor a guest', x like 'REFUSED%', x);
 x := pg_temp.ask(a, format('select add_trip_participant(%L,%L,''viewer'')::text',trip,b)); insert into res values ('adding a stranger to an outing asks for a follow', (x like 'REFUSED%') = not exists(select 1 from trip_participants where trip_id=trip and user_id=b), x);
 x := pg_temp.ask(a, format('select add_trip_participant(%L,%L,''viewer'')::text',trip,c)); insert into res values ('someone who follows the organiser is added', exists(select 1 from trip_participants where trip_id=trip and user_id=c), x);
 insert into res values ('and told', pg_temp.told(c,'trip_invite'), '');
 x := pg_temp.ask(d, format('with x as (insert into trip_messages(trip_id,user_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',trip,d)); insert into res values ('the newcomer writes in its chat', x='1', x);
 insert into collaborative_trips(title,created_by,is_public) values ('check public',a,true) returning id into pub; insert into trip_participants(trip_id,user_id,role) values (pub,a,'owner') on conflict do nothing;
 x := pg_temp.ask(b, format('select join_outing(%L)::text',pub)); insert into res values ('a public outing is open to anyone', x=pub::text, x);
 -- writing in somebody else's name, where the other script does not look
 -- b has just written a lot and is blocked by the story's author, a third person; d is neither: the refusal may not differ
 insert into stories(user_id,media_url) values (c,'https://example.org/x.jpg') returning id into st; insert into user_blocks(blocker_id,blocked_id) values (c,b);
 insert into group_messages(group_id,sender_id,body) select g,b,'check' from generate_series(1,29); insert into trip_messages(trip_id,user_id,body) select trip,b,'check' from generate_series(1,40);
 foreach q in array array['group_messages(group_id,sender_id,body) values ('''||g||''',%L,''check'')','trip_messages(trip_id,user_id,body) values ('''||trip||''',%L,''check'')','story_likes(story_id,user_id) values ('''||st||''',%L)','posts(user_id,body,market) values (%L,''check'',''DZ'')'] loop
  for w, who in select * from (values ('signed in',d),('guest',null::uuid)) v loop
   x := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',a)); y := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',b)); insert into res values (split_part(q,'(',1)||' in their name ('||w||')', x=y and x like 'REFUSED%', x||' | '||y); end loop; end loop;
 x := pg_temp.ask(d, format('with x as (insert into story_likes(story_id,user_id) values (%L,%L) returning 1) select 1::text from x',st,d)); insert into res values ('liking a story in one''s own name', x='1', x);
 -- Radar
 for w, who in select * from (values ('signed in',a),('guest',null::uuid)) v loop x := pg_temp.ask(who, 'select count(*)::text from radar_scan(36.7538,3.0588,5000,80)'); insert into res values ('Radar finds places ('||w||')', x ~ '^[0-9]+$' and x<>'0', x);
  x := pg_temp.ask(who, format('select count(*)::text from evaluate_radar_proximity(%L,36.75::float8,3.05::float8,0::float8,0::float8,interval ''1 hour'',1)',b)); insert into res values ('nobody runs Radar for someone else ('||w||')', x like 'REFUSED permission denied%', x); end loop;
 -- who may call
 x := pg_temp.ask(a, 'select call_options()->>''enabled'''); insert into res values ('calls are on', x='true', x);
 x := pg_temp.ask(a, format('select start_call(''direct'',%L,false)->>''callId''',b)); insert into res values ('two people who have written: the call starts', x not like 'REFUSED%', x); cl := case when x not like 'REFUSED%' then x::uuid end;
 x := pg_temp.ask(a, format('select call_token_gate(%L,''token'')',cl)); insert into res values ('the caller gets in', x='ok', x);
 x := pg_temp.ask(b, format('select can_see_call(%L)::text',cl)); insert into res values ('the other sees it ring', x='true', x);
 x := pg_temp.ask(c, format('select can_see_call(%1$L)||'' ''||call_token_gate(%1$L,''token'')',cl)); insert into res values ('a third person neither sees nor enters it', x='false not_allowed', x);
 x := pg_temp.ask(b, format('select join_call(%L,false)::text',cl)); y := pg_temp.ask(b, format('select call_token_gate(%L,''token'')',cl)); insert into res values ('the other answers and gets in', y='ok', x||' '||y);
 perform pg_temp.ask(a, format('select leave_call(%L)::text',cl)); insert into res values ('hanging up ends it', exists(select 1 from calls where id=cl and status='ended'), (select status from calls where id=cl));
 x := pg_temp.ask(c, format('select start_call(''group'',%L,false)::text',g)); insert into res values ('an outsider cannot call a group', x like 'REFUSED CALL_NOT_AVAILABLE%', x);
 x := pg_temp.ask(a, format('select start_call(''group'',%L,false)->>''callId''',g)); insert into res values ('a member can', x not like 'REFUSED%', x); cg := case when x not like 'REFUSED%' then x::uuid end; perform pg_temp.ask(a, format('select end_call(%L)::text',cg)); update calls set status='ended', ended_at=now() where id=cg;
 x := pg_temp.ask(null, format('select start_call(''direct'',%L,false)::text',b)); insert into res values ('a guest cannot call', x like 'REFUSED permission denied%', x);
 perform pg_temp.ask(b, format('select block_user(%L)::text',a)); x := pg_temp.ask(a, format('select start_call(''direct'',%L,false)::text',b)); insert into res values ('a block stops calls', x like 'REFUSED CALL_NOT%' and is_blocked(a,b), x);
 x := pg_temp.ask(a, 'with x as (update call_settings set enabled=false returning 1) select count(*)::text from x'); insert into res values ('nobody changes the call settings', x='0' or x like 'REFUSED%', x);
 insert into res select 'call settings untouched', s0 = md5(string_agg(z::text,'')), '' from call_settings z;
 select count(*) filter (where good), count(*) filter (where not coalesce(good,false)), coalesce(jsonb_object_agg(name,note) filter (where not coalesce(good,false)),'{}') into ok, bad, j from res;
 raise exception 'RESULT % passed, % failed %', ok, bad, j;
end $t$;
