// Playwright route handler that stands in for Supabase (auth + PostgREST + RPC + functions).
import {USER_ID,profile,tables as baseTables} from './fixtures.mjs';
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
export function jwt(aal='aal1'){const now=Math.floor(Date.now()/1000);return `${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:USER_ID,role:'authenticated',aud:'authenticated',aal,amr:[{method:'password',timestamp:now}],session_id:'s1',exp:now+3600,iat:now,email:'test@example.com'})}.sig`;}
const user={id:USER_ID,aud:'authenticated',role:'authenticated',email:'test@example.com',app_metadata:{},user_metadata:{},factors:[],created_at:'2026-01-01T00:00:00Z'};
export function makeMock({role='CEO',fail=[],tables=baseTables,delayMs=0,log=[]}={}){
  return async route=>{
    const req=route.request(); const url=new URL(req.url()); const p=url.pathname;
    log.push({method:req.method(),path:p,t:Date.now()});
    if(delayMs) await new Promise(r=>setTimeout(r,delayMs));
    const json=(body,status=200,headers={})=>route.fulfill({status,headers:{'content-type':'application/json','access-control-allow-origin':'*',...headers},body:JSON.stringify(body)});
    if(req.method()==='OPTIONS') return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    if(p.startsWith('/auth/v1/token')){const now=Math.floor(Date.now()/1000);return json({access_token:jwt(),token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:'r1',user});}
    if(p.startsWith('/auth/v1/user')) return json(user);
    if(p.startsWith('/auth/v1/logout')) return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
    if(p.startsWith('/auth/v1/')) return json({});
    if(p.startsWith('/functions/v1/')) return json({ok:true});
    if(p.startsWith('/rest/v1/rpc/')) return json(null);
    if(p.startsWith('/rest/v1/')){
      const t=p.slice('/rest/v1/'.length);
      if(fail.includes(t)) return json({message:`simulated failure on ${t}`,code:'XX000'},500);
      if(req.method()!=='GET'&&req.method()!=='HEAD') return json([],201);
      let rows=t==='user_profiles'?[profile(role)]:(tables[t]||[]);
      const single=(req.headers()['accept']||'').includes('vnd.pgrst.object');
      if(single) return rows.length?json(rows[0]):json({message:'no rows',code:'PGRST116'},406);
      return json(rows,200,{'content-range':`0-${Math.max(rows.length-1,0)}/${rows.length}`});
    }
    return route.continue();
  };
}
