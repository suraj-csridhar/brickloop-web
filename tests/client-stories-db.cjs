const {PGlite}=require('@electric-sql/pglite'),fs=require('fs');
(async()=>{const db=new PGlite();
await db.exec(`create schema auth; create schema private; create role anon; create role authenticated;
grant usage on schema auth,private to authenticated;
create function auth.uid() returns uuid language sql as $$ select current_setting('app.actor')::uuid $$;
create function private.has_role(text) returns boolean language sql as $$ select $1=current_setting('app.staff') $$;`);
for(const d of ['migrations','tests','rollback']){
 await db.exec(fs.readFileSync(d==='migrations'?'supabase/migrations/20261219051147_client_stories.sql':'supabase/'+d+'/20261219072000_client_stories.sql','utf8'));
 if(d==='migrations') await db.exec(fs.readFileSync('supabase/migrations/20261219051255_client_story_policies.sql','utf8'));
 console.log(d,'pass')
}
await db.close()})().catch(e=>{console.error(e.message,e.where);process.exit(1)})
