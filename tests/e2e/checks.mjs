// Behaviour checks in a real browser: award safety (issue 2) and service-worker isolation (issues 9-10).
import {chromium} from 'playwright-core'; import path from 'node:path';
import {startServer} from '../support/server.mjs'; import {makeMock} from '../support/supabase-mock.mjs';
const root=path.resolve(process.argv[2]||path.join(import.meta.dirname,'..','..'));
async function browserPath(){ if(process.env.CHROME_PATH) return {executablePath:process.env.CHROME_PATH};
  try{const m=await import(process.env.SPARTICUZ||'@sparticuz/chromium');const c=m.default;return {executablePath:await c.executablePath(),args:c.args};}catch{return {};} }
const srv=await startServer(root); const base=`http://127.0.0.1:${srv.address().port}/`;
const browser=await chromium.launch({headless:true,...await browserPath()});
const results=[]; const check=(name,pass,detail)=>results.push({name,result:pass?'PASS':'FAIL',detail});

async function loggedIn(mockOpts){
  const ctx=await browser.newContext({serviceWorkers:'block'}); const page=await ctx.newPage();
  const mock=makeMock({role:'PMO Manager',...mockOpts});
  await page.route('**/*.supabase.co/**',async route=>{
    const u=new URL(route.request().url());
    if(u.pathname==='/rest/v1/opportunities'&&route.request().method()==='PATCH'&&mockOpts.patch) return mockOpts.patch(route);
    return mock(route);
  });
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  page.on('dialog',d=>d.accept());
  await page.goto(base); await page.waitForSelector('#login-email',{state:'visible'});
  // PMO Manager needs MFA; for these checks we log in as CEO and call the function directly
  return {ctx,page};
}
const toastAfter=async(page,fn)=>{await page.evaluate(fn);await page.waitForTimeout(400);return page.evaluate(()=>document.getElementById('toast')?.innerText||'');};

// Issue 2a: the database refuses the update → user sees the failure, no "awarded" message
{ const {ctx,page}=await loggedIn({patch:r=>r.fulfill({status:403,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({message:'permission denied for table opportunities',code:'42501'})})});
  const t=await toastAfter(page,()=>window.awardOpp('o1','OPP-001','Test','Client',1000,'IT'));
  check('awardOpp: database error is reported, not "awarded"',/Award failed: permission denied/.test(t)&&!/awarded — now convert/.test(t),t); await ctx.close(); }
// Issue 2b: already won (conditional update changes no row) → "already awarded", nothing claimed
{ const {ctx,page}=await loggedIn({patch:r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'[]'})});
  const t=await toastAfter(page,()=>window.awardOpp('o1','OPP-001','Test','Client',1000,'IT'));
  check('awardOpp: second award of the same opportunity changes nothing',/already awarded/.test(t),t); await ctx.close(); }
// Issue 2c: normal award succeeds
{ let sentFilter=''; const {ctx,page}=await loggedIn({patch:r=>{sentFilter=new URL(r.request().url()).search;return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'[{"id":"o1"}]'});}});
  const t=await toastAfter(page,()=>window.awardOpp('o1','OPP-001','Test','Client',1000,'IT'));
  check('awardOpp: success path, update is conditional on status ≠ won',/Opportunity awarded/.test(t)&&/status=neq\.won/.test(sentFilter),t+' | filter '+decodeURIComponent(sentFilter)); await ctx.close(); }

// Issues 9-10: ERP worker must not delete Daftar's cache, and must not answer Daftar requests
{ const ctx=await browser.newContext(); const page=await ctx.newPage();
  await page.route('**/*.supabase.co/**',makeMock({}));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.goto(base+'daftar/'); await page.waitForTimeout(1500);
  await page.evaluate(()=>caches.open('unrelated-app-cache').then(c=>c.put('/x',new Response('keep'))));
  const before=await page.evaluate(()=>caches.keys());
  await page.goto(base); await page.waitForTimeout(2500);
  const after=await page.evaluate(()=>caches.keys());
  const regs=await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).map(r=>new URL(r.scope).pathname));
  check('ERP worker keeps Daftar and other apps\' caches',before.some(k=>k.startsWith('daftar-'))&&after.some(k=>k.startsWith('daftar-'))&&after.includes('unrelated-app-cache'),JSON.stringify({before,after}));
  check('Each app has its own worker scope',regs.includes('/')&&regs.includes('/daftar/'),JSON.stringify(regs));
  const erpCache=await page.evaluate(async()=>{const k=(await caches.keys()).find(k=>k.startsWith('sp360-shell-'));if(!k)return null;return (await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname);});
  check('ERP cache holds no Daftar files',Array.isArray(erpCache)&&!erpCache.some(p=>p.includes('/daftar/')),JSON.stringify(erpCache));
  await ctx.close(); }

// Issue 11: if Chart.js cannot load, the dashboard still shows its figures (no crash)
{ const ctx=await browser.newContext({serviceWorkers:'block'}); const page=await ctx.newPage(); const errs=[];
  page.on('pageerror',e=>errs.push(e.message));
  await page.route('**/vendor/chart.umd-*.js',r=>r.abort());
  await page.route('**/*.supabase.co/**',makeMock({role:'CEO'}));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.goto(base); await page.waitForSelector('#login-email',{state:'visible'});
  await page.fill('#login-email','t@e.com'); await page.fill('#login-pass','x'); await page.click('#btn-login');
  let ok=false; try{ await page.waitForFunction(()=>/Portfolio CPI/i.test(document.getElementById('page-dashboard')?.innerText||''),null,{timeout:15000}); ok=true; }catch{}
  await page.waitForTimeout(600);
  check('Dashboard figures show even when Chart.js cannot load',ok&&!errs.length,JSON.stringify({rendered:ok,pageErrors:errs}));
  await ctx.close(); }

// Pages changed in Phase 1 open without errors (CEO role, mocked data)
{ const ctx=await browser.newContext({serviceWorkers:'block'}); const page=await ctx.newPage(); const errs=[];
  page.on('pageerror',e=>errs.push(e.message));
  await page.route('**/*.supabase.co/**',makeMock({role:'CEO'}));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.goto(base); await page.waitForSelector('#login-email',{state:'visible'});
  await page.fill('#login-email','t@e.com'); await page.fill('#login-pass','x'); await page.click('#btn-login');
  await page.waitForFunction(()=>/Portfolio CPI/i.test(document.getElementById('page-dashboard')?.innerText||''),null,{timeout:15000});
  for(const id of ['projects','ceo','scorecard','weekly','ratios']){
    // weekly is not in the CEO role's menu, so its loader is called directly
    await page.evaluate(i=>i==='weekly'?loadWeeklyReport():navTo(i,document.getElementById('nav-'+i)),id); await page.waitForTimeout(1500);
    const txt=await page.evaluate(i=>document.getElementById('page-'+i)?.innerText||'',id);
    check(`Page "${id}" opens without errors`,!/Failed to load page/.test(txt)&&txt.length>50&&!errs.length,JSON.stringify({chars:txt.length,sample:txt.slice(0,120),errs}));
    errs.length=0;
  }
  await ctx.close(); }

await browser.close(); srv.close();
console.log(JSON.stringify(results,null,1)); if(results.some(r=>r.result!=='PASS')) process.exit(1);
