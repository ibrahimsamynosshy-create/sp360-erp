// Regression guards: fail CI if a corrected issue comes back.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path';
import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);
const R=path.join(import.meta.dirname,'..','..'); const rd=f=>fs.readFileSync(path.join(R,f),'utf8');
const app=rd('app.js'), html=rd('index.html'), core=rd('js/sp360-core.js'), sw=rd('sw.js'), dsw=fs.existsSync(path.join(R,'daftar/sw.js'))?rd('daftar/sw.js'):null;
const {version}=require('../../js/sp360-core.js');

test('issue 8: every script reference carries the one app version', ()=>{
  assert.match(html,new RegExp(`app\\.js\\?v=${version.replace(/\./g,'\\.')}"`));
  assert.match(html,new RegExp(`sp360-core\\.js\\?v=${version.replace(/\./g,'\\.')}"`));
  assert.doesNotMatch(app,/v4\.3\.2'\)|replace\('v4\.2','v4\.3\.2'\)/);
});
test('issue 4: no "1.00" fallback when AC or PV is zero', ()=>{
  assert.doesNotMatch(app,/[Aa][Cc]\s*>\s*0\s*\?\s*\(?[^:;]{0,40}\)?(\.toFixed\(\d\))?\s*:\s*'1\.00'/);
  assert.doesNotMatch(app,/ac\s*>\s*0\s*\?\s*ev\s*\/\s*ac\s*:\s*1\b/);
  assert.doesNotMatch(app,/[Pp][Vv]\s*>\s*0\s*\?\s*\(?[^:;]{0,40}\)?(\.toFixed\(\d\))?\s*:\s*'1\.00'/);
});
test('issue 5: no "PV ≠ BAC" baseline guess', ()=>assert.doesNotMatch(app,/Number\(p\.pv\)\s*!==\s*Number\(p\.bac\)/));
test('issue 3: no query helper that turns errors into empty lists', ()=>{
  assert.doesNotMatch(app,/safeQ\s*=\s*async[^\n]*catch\s*\(e\)\s*\{\s*return \[\];?\s*\}/);
  assert.doesNotMatch(app,/return r\.data\|\|\[\];\s*\}\s*catch\s*\(e\)\s*\{\s*return \[\]/);
});
test('issue 2: awardOpp checks the database result', ()=>{
  const fn=app.slice(app.indexOf('async function awardOpp'),app.indexOf('async function convertToProject'));
  assert.match(fn,/const \{data:upd,error\}=await sb\.from\('opportunities'\)/); assert.match(fn,/if\(error\)/); assert.match(fn,/\.neq\('status','won'\)/);
});
test('issue 9: service workers delete only their own caches', ()=>{
  assert.match(sw,/k\.startsWith\(CACHE_PREFIX\)\s*&&\s*k !== CACHE_VERSION/); assert.match(sw,/FOREIGN_PATHS/);
  if(dsw) assert.match(dsw,/k\.startsWith\('daftar-al-mashghal-'\)/);
});
test('issue 11: no blocking third-party scripts; CSP allows scripts from this site only', ()=>{
  assert.doesNotMatch(html,/<script[^>]+src="https?:\/\//);
  assert.match(html,/script-src 'self';/);
});
test('vendored libraries match the integrity hashes in sp360-core.js', ()=>{
  for(const m of core.matchAll(/src: '(vendor\/[^']+)', sri: '(sha384-[^']+)'/g)){
    const h='sha384-'+crypto.createHash('sha384').update(fs.readFileSync(path.join(R,m[1]))).digest('base64');
    assert.equal(h,m[2],m[1]);
  }
});
test('functions wrapped for on-demand loading exist in app.js', ()=>{
  const block=app.slice(app.lastIndexOf('SP360.libs.wrap(['));
  const names=[...app.slice(app.indexOf("SP360.libs.wrap(['exportPortfolioExcel'")).matchAll(/'([A-Za-z_][A-Za-z0-9_]*)'/g)].map(m=>m[1]).filter(n=>!['excel','pdf','chart'].includes(n));
  for(const n of names) assert.match(app,new RegExp(`async function ${n}\\(`),n);
});
