// Exercise the shipped Supabase browser client with a local HTTP response double.
// Synthetic sessions are used only in jsdom. No email or external request is made.
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const file=name=>require('fs').readFileSync(name,'utf8');
const site='https://suraj-csridhar.github.io/brickloop-web/';
const user={id:'fixture',email:'test@example.invalid',aud:'authenticated'};
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const access=[encode({typ:'JWT'}),encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}), 'ZmFrZQ'].join('.');
const session={user,access_token:access,refresh_token:'fixture',token_type:'bearer',expires_in:3600};
const wait=async check=>{
  for(let i=0;i<100;i++){ if(check()) return; await new Promise(r=>setTimeout(r,10)); }
  assert.fail('Timed out waiting for '+check);
};
const windows=[];
function page(hash,role='admin',storage={}) {
  const {window:w}=new JSDOM(file('index.html'),{url:site+hash,pretendToBeVisual:true,runScripts:'outside-only'});
  windows.push(w);
  Object.assign(w,{Headers,Request,Response,TextEncoder,TextDecoder,scrollTo(){},matchMedia:()=>({matches:true,addEventListener(){}}),ResizeObserver:class{observe(){}},BLHooks:{},BL_CONFIG:{url:'https://fixture.supabase.co',key:'test',analytics:false,previewOnly:true}});
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  Object.entries(storage).forEach(([k,v])=>w.localStorage.setItem(k,v));
  const calls=[];
  w.fetch=async(url,options={})=>{
    const u=new URL(url),path=u.pathname;
    assert.equal(u.hostname,'fixture.supabase.co');
    const body=JSON.parse(options.body||'{}');
    calls.push({path,redirect:u.searchParams.get('redirect_to'),create:body.create_user});
    if(path.endsWith('/token')) {
      if(body.password==='banned') return Response.json({code:'user_banned',message:'User is banned'},{status:400});
      if(body.password!=='fixture only') return Response.json({code:'invalid_credentials',message:'Invalid login credentials'},{status:400});
      return Response.json(session);
    }
    if(path.endsWith('/user')) return Response.json(user);
    if(path.endsWith('/user_roles')) return Response.json([{role}]);
    if(path.startsWith('/rest/')) return Response.json([]);
    return Response.json({});
  };
  for(const name of ['data','plates','possession','stories-core','lead','opinion','app','assess','pages','eoi','v5','discovery-core','discovery','clients','vendor/supabase-2.120.0','account','assess-console']) w.eval(file(name+'.js'));
  const $=s=>w.document.querySelector(s);
  return {w,$,calls,click:s=>{assert.ok($(s),s);$(s).click()}};
}
(async()=>{
  const tab=page('#/console/listings');
  const {w,$,click,calls}=tab;
  await wait(()=>$('[data-g-pass]'));
  $('[data-g-email]').value=user.email;
  $('[data-g-pass]').value='incorrect';
  click('[data-g-login]');
  await wait(()=>/incorrect/.test($('.gmsg').textContent));
  assert.ok(!$('.console'));
  $('[data-g-pass]').value='banned';
  click('[data-g-login]');
  await wait(()=>/deactivated/.test($('.gmsg').textContent));
  assert.ok(!$('.console'));
  assert.ok(!calls.some(c=>c.path.endsWith('/signup')),'sign-in never signs anyone up');
  click('[data-g-reset]');
  await wait(()=>!$('[data-sent]').hidden);
  assert.equal(calls.find(c=>c.path.endsWith('/recover')).redirect,site);
  click('[data-g-back]');
  click('[data-g-send]');
  await wait(()=>!$('[data-sent]').hidden);
  const otp=calls.find(c=>c.path.endsWith('/otp'));
  assert.equal(otp.redirect,site);
  assert.equal(otp.create,false);
  const callback='#access_token='+access+'&refresh_token=fixture&type=';
  const link=page(callback+'magiclink','admin',{...w.localStorage});
  await wait(()=>link.$('[data-new]'));
  assert.equal(link.w.location.hash,'#/console/listings');
  const reset=page(callback+'recovery','admin',{...w.localStorage});
  await wait(()=>reset.$('[autocomplete=new-password]'));
  assert.equal(reset.w.location.hash,'#/account/password');
  const [a,b]=reset.w.document.querySelectorAll('[autocomplete=new-password]');
  a.value='longer fixture password';
  b.value='different';
  reset.click('.authgate button');
  assert.match(reset.$('.gmsg').textContent,/match/);
  b.value=a.value;
  reset.click('.authgate button');
  await wait(()=>reset.$('.authgate [data-signout]'));
  click('[data-g-back]');
  $('[data-g-pass]').value='fixture only';
  click('[data-g-login]');
  await wait(()=>$('[data-new]'));
  assert.equal(w.location.hash,'#/console/listings');
  const persisted={...w.localStorage};
  const restored=page('#/console/listings','admin',persisted);
  await wait(()=>restored.$('[data-new]'));
  const tabs=Array.from(restored.w.document.querySelectorAll('.cs-nav a'),a=>a.hash);
  assert.equal(tabs.length,14); // 30 Dec 2026: five modules; 1 Jan 2027 adds Listings → Collections: 14 parts for a Super Admin
  for(const hash of tabs){
    restored.w.location.hash=hash;
    await wait(()=>restored.$('.cs-nav [aria-current]')?.hash===hash && restored.$('#cbody')?.textContent.trim() && !/Loading…/.test(restored.$('#cbody').textContent));
    console.log('Rendered',hash,restored.$('#cbody').textContent.trim().slice(0,48));
  }
  const member=page('#/console/listings','member',persisted);
  await wait(()=>member.$('#page-view').textContent.includes('does not have a team role'));
  assert.ok(!member.$('[data-new]'));
  click('[data-signout]');
  await wait(()=>w.location.hash==='#top');
  assert.equal((await w.BLDB.auth.getSession()).data.session,null);
  const expired=page('#error=access_denied&error_code=otp_expired');
  await wait(()=>expired.$('.gmsg')?.textContent.includes('expired'));
  assert.equal(expired.w.location.hash,'#/account');
  console.log('PASS password, invalid credentials, link, recovery, console return, session restore, member denial, sign-out and expired link');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>windows.forEach(w=>w.close()));
