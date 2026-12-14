// Minimal static server for the repo root (tests only).
import http from 'node:http'; import zlib from 'node:zlib'; import fs from 'node:fs'; import path from 'node:path';
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json','.css':'text/css'};
export function startServer(root,port=0){
  return new Promise(res=>{
    const srv=http.createServer((req,rsp)=>{
      let p=decodeURIComponent(new URL(req.url,'http://x').pathname);
      if(p.endsWith('/')) p+='index.html';
      const f=path.join(root,p);
      if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){rsp.writeHead(404);return rsp.end('nf');}
      const type=TYPES[path.extname(f)]||'application/octet-stream';
      // gzip text like GitHub Pages does, so transfer sizes match production
      if(/text|json|javascript|manifest/.test(type)&&/gzip/.test(req.headers['accept-encoding']||'')){
        rsp.writeHead(200,{'content-type':type,'content-encoding':'gzip','cache-control':'no-store'});
        return fs.createReadStream(f).pipe(zlib.createGzip({level:6})).pipe(rsp);
      }
      rsp.writeHead(200,{'content-type':type,'cache-control':'no-store'});
      fs.createReadStream(f).pipe(rsp);
    });
    srv.listen(port,'127.0.0.1',()=>res(srv));
  });
}
