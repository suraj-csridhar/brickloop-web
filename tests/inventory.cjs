const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const {window:w} = new JSDOM(file('index.html'), {
  url:'https://example.org/', pretendToBeVisual:true, runScripts:'outside-only'
});
w.matchMedia = () => ({matches:true, addEventListener(){}});
w.ResizeObserver = class { observe(){} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function(){ this.open = true };
w.HTMLDialogElement.prototype.close = function(){ this.open = false };
w.BL_CONFIG = {previewOnly:true, analytics:false};
for (const x of ['data','plates','possession','stories-core','lead','opinion','app','assess','pages','eoi','v5','discovery-core','discovery','clients']) w.eval(file(x+'.js'));
const $ = s => w.document.querySelector(s);
const click = s => { assert.ok($(s), s); $(s).click() };
const rows = [];
let role = 'listings_editor', calls = 0;
const tick = () => new Promise(resolve => setTimeout(resolve,20));
const sb = {
  auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:{id:'fixture'}}}})},
  from(name){
    // QA 23 Dec: these checks predate the builder master, so the stand-in has no builders table (the old free-text Developer field).
    if (name === 'builders') { const b = { select() { return b; }, order() { return { data: null, error: { message: 'relation "public.builders" does not exist' } }; } }; return b; }
    const q = {
      select(){return q}, limit() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, 
      eq(k,v){
        if(name==='user_roles') return {data:[{role}]};
        q[k]=v;
        return q;
      },
      order(){return {data:name==='projects'?structuredClone(rows):[]}},
      insert(row){const x={...row,updated_at:1};rows.push(x);return {select:()=>({single:async()=>({data:{id:x.id,updated_at:1}})}),then:(a,b)=>Promise.resolve({}).then(a,b)}},
      update(row){q.row=row;return q},
      maybeSingle(){
        const r=rows.find(x=>x.id===q.id && x.updated_at===q.updated_at);
        if(r) Object.assign(r,q.row,{updated_at:r.updated_at+1});
        return {data:r};
      }
    };
    return q;
  },
  async rpc(name,args){
    if(name==='my_access') return {error:{message:'Older database without my_access'}}; // exercises the fallback
    if(name==='admin_users') return {data:[]}; // BL-028: names for who sent and approved a listing
    if(name==='listing_review_list') return {error:{message:'Older database without the review list'}}; // 1 Jan 2027
    calls++;
    assert.equal(name,'transition_listing');
    const r=rows.find(x=>x.id===args.project);
    assert.equal(args.expected_at,r.updated_at);
    r.listing_state=args.new_state;
    if(args.new_state==='delisted'){
      assert.ok(args.reason.trim());
      r.accepts_enquiries=r.eoi_open=false;
    }
    r.updated_at++;
    return {};
  }
};
w.BLHooks={};
w.supabase={createClient:()=>sb};
w.confirm=()=>true;
w.eval(file('account.js'));
async function act(s){click(s);await tick()}
async function login(next){
  role=next;
  w.location.hash='#/homes';
  await tick();
  // Re-initialise the account module with a new simulated staff session.
  w.eval(file('account.js'));
  await tick();
  w.location.hash='#/console/listings';
  await tick();
}
(async()=>{
  await tick();
  w.location.hash='#/console/listings';
  await tick();
  await act('[data-new]');
  for(const [key,v] of Object.entries({name:'Test Home',developer:'Fixture',locality:'Test',micro_market:'East Bengaluru',home_type:'apartment',sales_stage:'new_launch',configuration:'3 BHK',price_label:'From ₹1 Cr',sources:'https://example.org',checked_on:new Date().toISOString().slice(0,10)})) $('#lf-'+key).value=v;
  const save='.lform button[type=submit]:not([data-send])';
  await act(save);
  assert.equal(rows[0].listing_state,'draft');
  assert.ok(!$('[data-st=published]'));
  await act('[data-edit]');
  $('#lf-name').value='Edited';
  await act(save);
  assert.equal(rows[0].name,'Edited');
  await act('[data-edit]');
  rows[0].updated_at++;
  await act(save);
  assert.match($('.lform .done').textContent,/changed/);
  await login('listings_editor');
  await act('[data-st=in_review]');
  assert.ok(!$('[data-st=published]'));
  await login('admin'); // approvals are part of Super Admin
  assert.ok($('[data-new]'), 'a Super Admin can also add listings');
  await act('[data-st=published]');
  assert.equal(rows[0].listing_state,'published');
  w.prompt=()=> '  ';
  await act('[data-st=delisted]');
  assert.equal(calls,2);
  w.prompt=()=> 'Unavailable';
  await act('[data-st=delisted]');
  assert.equal(rows[0].listing_state,'delisted');
  assert.ok(!$('[data-st=published]'));
  await act('[data-st=draft]');
  assert.equal(rows[0].listing_state,'draft');
  assert.match($('#clmsg').textContent,/Restored/);
  w.location.hash='#home/no-longer-available';
  await tick();
  assert.match($('#page-view').textContent,/no longer listed/);
  assert.ok($('#page-view a[href="#/homes"]'));
  console.log('Inventory console and stale link passed');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>w.close());
