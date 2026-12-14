// EVM rules — reference values worked out by hand (see comments), not by the code under test.
import test from 'node:test'; import assert from 'node:assert/strict'; import {createRequire} from 'node:module';
const require=createRequire(import.meta.url); const {evm,num,q,version}=require('../../js/sp360-core.js');
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} ≠ ${b}`);

test('version is one string', ()=>assert.match(version,/^\d+\.\d+\.\d+(-dev)?$/));
test('num(): blanks are null, numbers stay numbers', ()=>{ assert.equal(num(''),null); assert.equal(num(null),null); assert.equal(num('abc'),null); assert.equal(num('0'),0); assert.equal(num(1.5),1.5); });
test('CPI = EV / AC', ()=>near(evm.cpi(400000,500000),0.8));
test('CPI is N/A (null), not 1.00, when AC = 0', ()=>{ assert.equal(evm.cpi(100000,0),null); assert.equal(evm.fmt(evm.cpi(100000,0)),'N/A'); });
test('CPI is null when AC is missing', ()=>assert.equal(evm.cpi(100,null),null));
test('SPI = EV / PV; N/A when PV = 0', ()=>{ near(evm.spi(150000,200000),0.75); assert.equal(evm.spi(10,0),null); });
test('EAC methods', ()=>{
  // BAC 1,000,000 · EV 400,000 · AC 500,000 · PV 450,000 → CPI 0.8, SPI 0.888…
  near(evm.eac(1,1e6,4e5,5e5,4.5e5),1250000);                 // BAC/CPI
  near(evm.eac(2,1e6,4e5,5e5,4.5e5),1100000);                 // AC + (BAC−EV)
  near(evm.eac(3,1e6,4e5,5e5,4.5e5),500000+600000/(0.8*(400/450))); // AC + (BAC−EV)/(CPI·SPI) = 1,343,750
  near(evm.eac(3,1e6,4e5,5e5,4.5e5),1343750,1e-6);
  assert.equal(evm.eac(1,1e6,1e5,0,1e5),null);                // no AC → EAC by CPI not possible
});
test('ETC, VAC, TCPI', ()=>{ near(evm.etc(1250000,500000),750000); near(evm.vac(1e6,1250000),-250000); near(evm.tcpi(1e6,4e5,5e5),1.2); assert.equal(evm.tcpi(100,50,100),null); });
test('Portfolio CPI excludes projects without actual cost; SPI uses approved baselines only', ()=>{
  const P=[{id:'p1',ev:400000,ac:500000,pv:450000},{id:'p2',ev:100000,ac:0,pv:120000},{id:'p3',ev:0,ac:0,pv:0},{id:'p4',ev:150000,ac:140000,pv:200000}];
  const bl=new Set(['p1','p2','p4']);
  const r=evm.portfolio(P,p=>bl.has(p.id));
  // CPI: (400k+150k)/(500k+140k) = 550/640 = 0.859375  (p2 has no AC → excluded, not counted as 1.00)
  near(r.cpi,0.859375); assert.equal(r.cpiProjects,2); assert.equal(r.excludedNoActualCost,2);
  // SPI: (400k+100k+150k)/(450k+120k+200k) = 650/770 = 0.844155…  (p4 has PV = BAC and IS counted)
  near(r.spi,650/770); assert.equal(r.spiProjects,3);
  assert.equal(evm.fmt(r.cpi),'0.86'); assert.equal(evm.fmt(r.spi),'0.84');
});
test('Portfolio with no qualifying projects → N/A', ()=>{ const r=evm.portfolio([{ev:5,ac:0,pv:0}],()=>false); assert.equal(r.cpi,null); assert.equal(r.spi,null); });
test('q.run keeps a failed query apart from an empty result', async()=>{
  const ok=await q.run('a',()=>Promise.resolve({data:[],error:null})); assert.equal(ok.ok,true); assert.deepEqual(ok.data,[]);
  const bad=await q.run('b',()=>Promise.resolve({data:null,error:{message:'permission denied'}})); assert.equal(bad.ok,false); assert.equal(bad.error,'permission denied');
  const thrown=await q.run('c',()=>{throw new Error('network');}); assert.equal(thrown.ok,false); assert.equal(thrown.error,'network');
  assert.equal(q.val(bad,d=>d.length),'Unavailable'); assert.equal(q.val(ok,d=>d.length),0);
});
test('q.all lists failed sources', async()=>{
  const r=await q.all({x:()=>({data:[1]}),y:()=>({error:{message:'boom'}})});
  assert.equal(r.x.ok,true); assert.deepEqual(r.failed.map(f=>f.label),['y']);
});
test('q.fetchAll pages past the 1000-row limit', async()=>{
  const total=2345; const mk=()=>({range:(a,b)=>Promise.resolve({data:Array.from({length:Math.max(0,Math.min(b,total-1)-a+1)},(_,i)=>a+i),error:null})});
  const r=await q.fetchAll(mk,1000); assert.equal(r.data.length,2345); assert.equal(r.data[2344],2344);
});
