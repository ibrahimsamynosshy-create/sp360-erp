// E2E smoke + timing run against a static copy of the app, with Supabase mocked.
// Usage: node e2e/run.mjs [appRoot] [--role CEO] [--fail table1,table2] [--runs 3] [--json out.json]
// Browser: CHROME_PATH env, else @sparticuz/chromium if installed (local), else playwright's own chromium.
import {chromium} from 'playwright-core'; import path from 'node:path'; import fs from 'node:fs'; import zlib from 'node:zlib';
import {startServer} from '../support/server.mjs'; import {makeMock} from '../support/supabase-mock.mjs';
const args=process.argv.slice(2); const opt=k=>{const i=args.indexOf('--'+k);return i>=0?args[i+1]:null;};
const root=path.resolve(args[0]&&!args[0].startsWith('--')?args[0]:path.join(import.meta.dirname,'..','..'));
const role=opt('role')||'CEO'; const fail=(opt('fail')||'').split(',').filter(Boolean); const runs=Number(opt('runs')||1);
const VENDOR=process.env.VENDOR_DIR; // serves cdn.jsdelivr.net/npm/<pkg>@<ver>/<file> from VENDOR/node_modules/<pkg>/<file>
async function browserPath(){ if(process.env.CHROME_PATH) return {executablePath:process.env.CHROME_PATH};
  try{const m=await import(process.env.SPARTICUZ||'@sparticuz/chromium');const c=m.default;return {executablePath:await c.executablePath(),args:c.args};}catch{return {};} }
const srv=await startServer(root); const base=`http://127.0.0.1:${srv.address().port}/`;
const browser=await chromium.launch({headless:true,...await browserPath()});
const results=[];
for(let r=0;r<runs;r++){
  const ctx=await browser.newContext({viewport:{width:1366,height:850},serviceWorkers:'block'});
  const page=await ctx.newPage(); const errors=[];
  if(opt('throttle')){ // e.g. --throttle 10,40  => 10 Mbit/s down, 40 ms RTT (typical office/4G link)
    const [mbps,rtt]=opt('throttle').split(',').map(Number); const cdp=await ctx.newCDPSession(page);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:rtt,downloadThroughput:mbps*125000,uploadThroughput:mbps*125000/2});
  } const reqLog=[]; let bytes=0;
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text());});
  page.on('requestfinished',async rq=>{try{const z=await rq.sizes();bytes+=z.responseBodySize+z.responseHeadersSize;}catch{}});
  await page.route('**/*.supabase.co/**',makeMock({role,fail,log:reqLog}));
  await page.route('https://cdn.jsdelivr.net/**',route=>{const m=new URL(route.request().url()).pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.+)$/);
    if(!VENDOR||!m) return route.abort(); return route.fulfill({status:200,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(VENDOR,'node_modules',m[1],m[2]))});});
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.route('https://fonts.gstatic.com/**',r=>r.abort());
  const t0=Date.now();
  await page.goto(base,{waitUntil:'load'}); const tLoad=Date.now()-t0;
  await page.waitForSelector('#login-email',{state:'visible',timeout:15000}); const tLogin=Date.now()-t0;
  await page.fill('#login-email','test@example.com'); await page.fill('#login-pass','x');
  const t1=Date.now(); await page.click('#btn-login');
  try{ await page.waitForFunction(()=>/Portfolio CPI/i.test(document.getElementById('page-dashboard')?.innerText||''),null,{timeout:20000}); }
  catch(e){ console.error('DASHBOARD TIMEOUT', JSON.stringify({errors,auth:await page.locator('#auth-error').innerText().catch(()=>''),dash:(await page.locator('#page-dashboard').innerText().catch(()=>'')).slice(0,400),reqs:reqLog.slice(-15)},null,1)); throw e; }
  const tDash=Date.now()-t1;
  await page.waitForTimeout(800); // let deferred chart rendering run
  const text=await page.locator('#page-dashboard').innerText();
  const kpi=label=>{const m=text.match(new RegExp(label+'\s*\n\s*([^\n]+)','i'));return m?m[1].trim():null;};
  const charts=await page.evaluate(()=>typeof Chart!=='undefined'?Object.keys(Chart.instances||{}).length:-1);
  const perf=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {domContentLoaded:Math.round(n.domContentLoadedEventEnd),loadEvent:Math.round(n.loadEventEnd)};});
  results.push({run:r+1,role,fail,tLoad,tLogin,tDash,bytes,perf,charts,restCalls:reqLog.filter(x=>x.path.startsWith('/rest/')).length,
    kpi:{cpi:kpi('Portfolio CPI'),spi:kpi('Portfolio SPI'),value:kpi('Portfolio Value'),gp:kpi('Gross Profit')},
    dataWarnings:(text.match(/(unavailable|could not load|failed to load)[^\n]*/gi)||[]).slice(0,5),
    errors:errors.filter(e=>!/WebSocket|realtime|ERR_FAILED|net::/.test(e)).slice(0,10)});
  await ctx.close();
}
await browser.close(); srv.close();
const out=opt('json'); const s=JSON.stringify(results,null,1); if(out) fs.writeFileSync(out,s); console.log(s);
// --assert: the fixture portfolio has hand-computed answers (see support/fixtures.mjs and unit/evm.test.mjs)
if(args.includes('--assert')){
  const bad=[];
  for(const r of results){
    if(!fail.length&&r.kpi.cpi!=='0.86') bad.push(`run ${r.run}: Portfolio CPI ${r.kpi.cpi}, expected 0.86`);
    if(!fail.length&&r.kpi.spi!=='0.84') bad.push(`run ${r.run}: Portfolio SPI ${r.kpi.spi}, expected 0.84`);
    if(r.charts<6) bad.push(`run ${r.run}: ${r.charts} charts rendered, expected 6`);
    if(fail.length&&!r.dataWarnings.length) bad.push(`run ${r.run}: failed sources not reported`);
    if(!fail.length&&r.errors.length) bad.push(`run ${r.run}: browser errors: ${r.errors.join(' | ')}`);
  }
  if(bad.length){console.error('ASSERTION FAILURES:\n'+bad.join('\n'));process.exit(1);}
  console.error('All smoke assertions passed.');
}
