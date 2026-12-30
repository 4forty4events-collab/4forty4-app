-- The contact and post-outing checks against a live database. Everything it writes is cancelled: it ends by raising its own result.
do $t$
declare u uuid[]; a1 uuid; a2 uuid; bl uuid; ow uuid; me uuid; trip uuid; stop uuid; p1 uuid; p2 uuid; w text; q text; who uuid; x text; y text; z text; ok int; bad int; j jsonb;
begin
 -- people without earned chat first; me (the asker) and the four others
 select array_agg(id) into u from (select i.id from auth.users i order by explorer_credits(i.id), exists(select 1 from user_blocks k where i.id in (k.blocker_id,k.blocked_id)), i.created_at desc limit 5) s;
 a1:=u[1]; a2:=u[2]; bl:=u[3]; me:=u[4]; ow:=u[5];
 delete from user_blocks where blocker_id = any(u) and blocked_id = any(u); delete from direct_messages where sender_id=a1 and recipient_id=ow or sender_id=ow and recipient_id=a1; delete from message_requests where sender_id = any(u) and recipient_id = any(u);
 insert into message_requests(sender_id,recipient_id,body,status) values (a1,a2,'check','accepted'); insert into user_blocks(blocker_id,blocked_id) values (bl,a2);
 insert into direct_messages(sender_id,recipient_id,body) values (a1,a2,'check');
 insert into collaborative_trips(title,created_by,is_public) values ('check',ow,false) returning id into trip;
 insert into trip_participants(trip_id,user_id,role) values (trip,ow,'owner'),(trip,a1,'editor'),(trip,a2,'viewer') on conflict (trip_id,user_id) do update set role=excluded.role;
 insert into trip_items(trip_id,custom_place) values (trip,'{"name":"check"}') returning id into stop;
 create function pg_temp.ask(p_who uuid, p_q text) returns text language plpgsql as $f$ declare v text; begin
  perform set_config('request.jwt.claims', case when p_who is null then '{"role":"anon"}' else jsonb_build_object('sub',p_who,'role','authenticated')::text end, true); perform set_config('request.jwt.claim.sub', coalesce(p_who::text,''), true);
  execute 'set local role ' || case when p_who is null then 'anon' else 'authenticated' end;
  begin execute p_q into v; exception when others then v := 'REFUSED ' || sqlerrm; end; reset role; perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true); return coalesce(v,'nothing'); end $f$;
 create temp table res(name text, good boolean, note text) on commit drop;
 p1 := pg_temp.ask(a1, format('select create_experience_post(''memory'',''check'',p_market=>''DZ'',p_trip=>%L)->>''id''',trip)); p2 := pg_temp.ask(a2, format('select create_experience_post(''memory'',''check'',p_market=>''DZ'',p_trip=>%L)->>''id''',trip));
 perform pg_temp.ask(a2, format('select attach_post_to_stop(%L,%L)::text',p2,stop));
 -- 1. have written / have not / blocked: the same refusal
 for w, who in select * from (values ('signed in',me),('guest',null::uuid)) v loop
  foreach q in array array['direct_messages(sender_id,recipient_id,body) values (%L,%L,''check'')','message_requests(sender_id,recipient_id,body) values (%L,%L,''check'')','follows(follower_id,following_id) values (%L,%L)','post_tags(tagged_by,tagged_user_id,post_id) values (%L,%L,'''||p1||''')'] loop
   x := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',a1,a2)); y := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',a1,ow)); z := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',bl,a2));
   insert into res values (split_part(q,'(',1)||' in their name ('||w||')', x=y and y=z and x like 'REFUSED%', x||' | '||y||' | '||z); end loop;
  foreach q in array array['post_likes(user_id,post_id) values (%L,%L)','post_comments(user_id,post_id,body) values (%L,%L,''check'')'] loop
   x := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',bl,p2)); y := pg_temp.ask(who, format('with x as (insert into '||q||' returning 1) select 1::text from x',a1,p2)); insert into res values (split_part(q,'(',1)||' in their name ('||w||')', x=y and x like 'REFUSED%', x||' | '||y); end loop;
  -- 2. the post without its outing
  x := pg_temp.ask(who, format('select string_agg(coalesce(trip_id::text,''-'')||coalesce(trip_item_id::text,''-''),'' '') from posts where id in (%L,%L)',p1,p2)); insert into res values ('posts read, no outing or stop ('||w||')', x='-- --', x);
  x := pg_temp.ask(who, format('select count(*)::text from posts where trip_id=%L or trip_item_id=%L',trip,stop)); insert into res values ('posts of an outing ('||w||')', x='0', x);
  x := pg_temp.ask(who, format('select count(*)::text from post_outings where trip_id=%L',trip)); insert into res values ('links ('||w||')', x='0' or x like 'REFUSED permission%', x);
 end loop;
 -- 3. what people still do
 for w, who in select * from (values ('owner',ow),('editor',a1),('member',a2)) v loop x := pg_temp.ask(who, format('select count(*)::text from post_outings where trip_id=%L',trip)); insert into res values (w||' reads the links', x='2', x); end loop;
 x := pg_temp.ask(a2, format('with x as (insert into direct_messages(sender_id,recipient_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',a2,a1)); insert into res values ('people who know each other write', x='1', x);
 x := pg_temp.ask(bl, format('with x as (insert into direct_messages(sender_id,recipient_id,body) values (%L,%L,''check'') returning 1) select 1::text from x',bl,a2)); insert into res values ('blocked: refused, with its reason', x like 'REFUSED%unavailable%', x);
 insert into message_requests(sender_id,recipient_id,body,status) values (me,ow,'check','pending'); x := pg_temp.ask(ow, format('select respond_to_message_request(%L,true)',me)); insert into res values ('a request is accepted and delivered', x='accepted' and exists(select 1 from direct_messages where sender_id=me and recipient_id=ow and body='check'), x);
 x := pg_temp.ask(a2, format('select count(*)::text from taggable_people(%L)',p2)); insert into res values ('the author can tag the others', x in ('1','2'), x);
 x := pg_temp.ask(me, format('with x as (insert into posts(user_id,body,market,trip_id) values (%L,''check'',''DZ'',%L) returning trip_id) select coalesce(trip_id::text,''none'') from x',me,trip)); insert into res values ('an outsider naming the outing links nothing', x='none', x);
 perform pg_temp.ask(ow, format('select set_trip_public(%L,true)::text',trip)); x := pg_temp.ask(me, format('select count(trip_id)||''/''||count(trip_item_id) from posts where id in (%L,%L)',p1,p2)); insert into res values ('made public: the day shows', x='2/0', x);
 perform pg_temp.ask(ow, format('select set_trip_public(%L,false)::text',trip)); x := pg_temp.ask(me, format('select count(trip_id)::text from posts where id in (%L,%L)',p1,p2)); insert into res values ('made private: it goes', x='0', x);
 select count(*) filter (where good), count(*) filter (where not coalesce(good,false)), coalesce(jsonb_object_agg(name,note) filter (where not coalesce(good,false)),'{}') into ok, bad, j from res;
 raise exception 'RESULT % passed, % failed %', ok, bad, j;
end $t$;
