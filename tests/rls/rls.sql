insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;

create or replace function pg_temp.expect(label text, ok boolean) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', label; end if; end $$;

-- A creates two interviews
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into interviews (room, title) values ('aaa-bbb-ccc', 'Backend loop'), ('ddd-eee-fff', 'Frontend loop');
select pg_temp.expect('owner_id defaults to auth.uid()', (select count(*) from interviews where owner_id = auth.uid()) = 2);

-- B sees nothing of A's, cannot update or delete them
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect('B sees none', (select count(*) from interviews) = 0);
update interviews set title = 'hacked' where room = 'aaa-bbb-ccc';
delete from interviews where room = 'aaa-bbb-ccc';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect('A rows untouched by B', (select count(*) from interviews where title in ('Backend loop','Frontend loop')) = 2);

-- B cannot insert a row owned by A
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin
    insert into interviews (owner_id, room, title) values ('00000000-0000-0000-0000-00000000000a', 'ggg-hhh-jjj', 'planted');
    raise exception 'FAILED: B inserted a row for A';
  exception when insufficient_privilege or check_violation then null; end;
end $$;

-- B cannot take over A's row by changing owner_id (own row first)
insert into interviews (room, title) values ('kkk-mmm-nnn', 'B interview');
do $$ begin
  begin
    update interviews set owner_id = '00000000-0000-0000-0000-00000000000a' where room = 'kkk-mmm-nnn';
    raise exception 'FAILED: B reassigned owner';
  exception when insufficient_privilege or check_violation then null; end;
end $$;

-- duplicate room is rejected
do $$ begin
  begin
    insert into interviews (room, title) values ('aaa-bbb-ccc', 'squat');
    raise exception 'FAILED: duplicate room accepted';
  exception when unique_violation then null; end;
end $$;

-- constraints: bad room format, empty title
do $$ begin
  begin insert into interviews (room, title) values ('BAD', 'x'); raise exception 'FAILED: bad room accepted';
  exception when check_violation then null; end;
  begin insert into interviews (room, title) values ('qqq-rrr-sss', ''); raise exception 'FAILED: empty title accepted';
  exception when check_violation then null; end;
end $$;

-- owner can save a report and delete
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update interviews set report = '{"summary":"ok"}', report_at = now() where room = 'aaa-bbb-ccc';
select pg_temp.expect('report saved', (select report->>'summary' from interviews where room = 'aaa-bbb-ccc') = 'ok');
delete from interviews where room = 'ddd-eee-fff';
select pg_temp.expect('owner delete', (select count(*) from interviews) = 1);

-- anon has no access at all
reset role; set role anon;
do $$ begin
  begin perform 1 from interviews; raise exception 'FAILED: anon can read';
  exception when insufficient_privilege then null; end;
end $$;
-- recordings table: not reachable by anon/authenticated
do $$ begin
  begin perform 1 from coderoom_updates; raise exception 'FAILED: anon reads recordings';
  exception when insufficient_privilege then null; end;
end $$;
set role authenticated;
do $$ begin
  begin perform 1 from coderoom_updates; raise exception 'FAILED: authenticated reads recordings';
  exception when insufficient_privilege then null; end;
end $$;
