const express=require('express'),http=require('http'),path=require('path'),{WebSocketServer}=require('ws');
const app=express();
app.get('/',(q,r)=>r.sendFile(path.join(__dirname,'index.html')));
app.use('/three',express.static(path.join(__dirname,'node_modules/three')));
const srv=http.createServer(app),wss=new WebSocketServer({server:srv});
const C=2.5;
// ===== MAPA: 3 andares (0 porão, 1 térreo + quintal, 2 andar de cima) =====
const L1=['################','#..............#','#.############.#','#.#....#.....#.#','#.#....#.....#.#','#.#..........#.#','#.#..u.......#.#','#.###.####.###.#','#.#....#.....#.#','#.#....#.....#.#','#.#....#.....#.#','#.#.v........#.#','#.#..........#.#','#.#####.######.#','#..............#','################'].map(r=>r.padEnd(16,'#').slice(0,16));
const inner=(x,z)=>x>=3&&x<=12&&z>=3&&z<=12;
const L=[0,1,2].map(l=>L1.map((r,z)=>[...r].map((c,x)=>{
  if(l===1)return c;
  if(!inner(x,z))return '#';
  if(l===2)return c==='u'?'d':c==='v'?'.':c;
  if(c==='v')return '^';
  if(c==='u')return '.';
  return (x%3===0&&z%3===0)||(x===8&&z>=5&&z<=10)?'#':'.';
}).join('')));
const solid=(l,x,z)=>{const c=L[l][z]?.[x];return !c||c==='#'};
const floors=[];L.forEach((m,l)=>m.forEach((r,z)=>[...r].forEach((c,x)=>{if(c==='.')floors.push([l,x,z])})));
const rndCell=()=>floors[Math.random()*floors.length|0];
function nb(l,x,z){const o=[],c=L[l][z][x];
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])if(!solid(l,x+dx,z+dz))o.push([l,x+dx,z+dz]);
  if(c==='u')o.push([2,x,z]);if(c==='d')o.push([1,x,z]);if(c==='v')o.push([0,x,z]);if(c==='^')o.push([1,x,z]);
  return o}
const k=n=>n[0]*256+n[2]*16+n[1];
function step(a,b){const prev=new Map([[k(a),null]]),q=[a];
  for(let i=0;i<q.length;i++){const n=q[i];if(k(n)===k(b))break;for(const m of nb(...n))if(!prev.has(k(m))){prev.set(k(m),n);q.push(m)}}
  if(!prev.has(k(b)))return null;
  let n=b,d=0,p=null;while(k(n)!==k(a)){p=n;n=prev.get(k(n));d++}
  return {next:p||a,d}}
// ===== SALA (um jogo completo por sala) =====
function makeRoom(max,code,onEmpty){
const H=[{name:'Sukuna'},{name:'Vini'}],P=new Map(),CH=[],AM=[],SHOT_KO_S=60,SHOT_RANGE=14,MAXAMMO=3,AMMO_N=3,CHIDORI_CD=10,KO_S=120,BOLT_V=16,wsolid=(l,x,z)=>solid(l,Math.floor(x/C),Math.floor(z/C));let cid=1,aid=1;let pages,open,won,burning,rid=0,nid=1;
const bc=o=>{const s=JSON.stringify(o);for(const p of P.values())if(p.ws.readyState===1)p.ws.send(s)};
function respawn(p){p.l=0;p.x=6.5*C+(Math.random()-.5)*2;p.z=11.5*C+(Math.random()-.5)*2;p.inv=Date.now()+3000;
  if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'tp',x:p.x,z:p.z,l:0}))}
function spawnAmmo(l){const c=floors.filter(f=>f[0]===l),[,x,z]=c[Math.random()*c.length|0];AM.push({id:aid++,l,x:(x+.5)*C,z:(z+.5)*C})}
function newRound(){
  pages=Array.from({length:6},(_,i)=>{const [l,x,z]=rndCell();return {id:i,l,x:(x+.5)*C,z:(z+.5)*C}});
  open=false;won=false;burning=false;rid++;CH.length=0;AM.length=0;for(let l=0;l<3;l++)for(let i=0;i<AMMO_N;i++)spawnAmmo(l);
  H.forEach((h,i)=>Object.assign(h,i?{l:1,x:9.5*C,z:11.5*C}:{l:2,x:10.5*C,z:4.5*C},{stun:0,ko:false,dest:null,chase:false,ry:0}));
  for(const p of P.values()){p.esc=0;p.cd=0;p.ammo=MAXAMMO;p.sc=0;respawn(p)}
  bc({t:'round',pg:pages})}
newRound();
// ao juntar as 6 páginas: a foto se forma, queima, a maldição acaba e o portão abre
function startBurn(){burning=true;const r=rid;bc({t:'burn'});H.forEach(h=>h.stun=Math.max(h.stun,6.5));
  setTimeout(()=>{if(r===rid&&burning){burning=false;open=true}},6500)}
function join(ws,sk){
  const p={id:nid++,ws,x:6.5*C,z:11.5*C,l:0,ry:0,sp:0,inv:Date.now()+3000,hits:0,k:sk===1?1:0,cd:0,ammo:MAXAMMO,sc:0};P.set(p.id,p);
  ws.send(JSON.stringify({t:'init',code,max,id:p.id,L,C,pg:pages,open,gate:[14.5*C,1.5*C],tp:[p.x,p.z,0]}));ws.send(JSON.stringify({t:'ammo',n:p.ammo}));
  ws.on('message',m=>{let d;try{d=JSON.parse(m)}catch{return}
    if(d.t==='p'&&!p.esc&&d.l>=0&&d.l<=2&&isFinite(d.x)&&isFinite(d.z)){p.x=+d.x;p.z=+d.z;p.l=d.l|0;p.ry=+d.ry||0;p.sp=d.sp?1:0;p.cr=d.cr&&!d.sp?1:0}
    else if(d.t==='k')p.k=d.k===1?1:0;
    else if(d.t==='shot'){const now=Date.now();
      if(p.k===0&&!p.esc&&p.ammo>0&&now>=p.sc){p.sc=now+800;p.ammo--;const fx=-Math.sin(p.ry),fz=-Math.cos(p.ry);
        for(const h of H){if(h.ko||h.l!==p.l)continue;const dx=h.x-p.x,dz=h.z-p.z,f=dx*fx+dz*fz,w=Math.abs(dx*fz-dz*fx);
          if(f<0||f>SHOT_RANGE||w>.6+f*.18)continue;
          let blocked=false;for(let t=.5;t<f;t+=.5)if(wsolid(p.l,p.x+fx*t,p.z+fz*t)){blocked=true;break}
          if(!blocked){h.ko=true;h.stun=SHOT_KO_S;h.chase=false;bc({t:'ko',who:h.name,by:p.id,s:SHOT_KO_S,how:'shot'})}}
        bc({t:'bang',x:p.x,z:p.z,l:p.l,ry:p.ry});ws.send(JSON.stringify({t:'ammo',n:p.ammo}))}}
    else if(d.t==='chi'){const now=Date.now();
      if(p.k===1&&!p.esc&&now>=p.cd){p.cd=now+CHIDORI_CD*1000;const s=Math.sin(p.ry),c=Math.cos(p.ry);
        CH.push({id:cid++,l:p.l,x:p.x-s*.9+c*.3,z:p.z-c*.9-s*.3,dx:-s,dz:-c,t:2.2,by:p.id});
        ws.send(JSON.stringify({t:'chi',cd:CHIDORI_CD}))}}
    else if(d.t==='pick'){const i=pages.findIndex(g=>g.id===d.id),g=pages[i];
      if(g&&!p.esc&&g.l===p.l&&Math.hypot(g.x-p.x,g.z-p.z)<3){pages.splice(i,1);if(!pages.length)setTimeout(startBurn,400);bc({t:'got',id:g.id,left:pages.length,by:p.id})}}});
  ws.on('close',()=>{P.delete(p.id);if(!P.size)stop()});return p}
// ===== IA DOS CAÇADORES (Sukuna e Vini) =====
const DT=.05;
const iv=setInterval(()=>{
  for(let i=CH.length-1;i>=0;i--){const c=CH[i];c.t-=DT;c.x+=c.dx*BOLT_V*DT;c.z+=c.dz*BOLT_V*DT;
    let dead=c.t<=0||wsolid(c.l,c.x,c.z);
    if(!dead)for(const h of H)if(!h.ko&&h.l===c.l&&Math.hypot(h.x-c.x,h.z-c.z)<1.3){h.ko=true;h.stun=KO_S;h.chase=false;bc({t:'ko',who:h.name,by:c.by,s:KO_S,how:'chi'});dead=true;break}
    if(dead)CH.splice(i,1)}
  for(const p of P.values()){if(p.k!==0||p.esc||p.ammo>=MAXAMMO)continue;
    for(let i=0;i<AM.length;i++){const a=AM[i];if(a.l===p.l&&Math.hypot(a.x-p.x,a.z-p.z)<1.5){AM.splice(i,1);p.ammo++;const r=rid,l=a.l;setTimeout(()=>{if(r===rid)spawnAmmo(l)},45000);
      if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'ammo',n:p.ammo,pick:1}));break}}}
  for(const h of H){
    h.stun=Math.max(0,h.stun-DT);if(h.ko&&!h.stun)h.ko=false;if(h.ko){h.chase=false;continue}
    const hc=[h.l,Math.floor(h.x/C),Math.floor(h.z/C)];
    let tgt=null,best=1e9;
    if(!h.stun)for(const p of P.values()){const pc=[p.l,Math.floor(p.x/C),Math.floor(p.z/C)];
      if(p.esc||solid(pc[0],pc[1],pc[2]))continue;const r=step(hc,pc);
      if(r&&r.d<(p.cr?3:p.sp?16:9)&&r.d<best){best=r.d;tgt=pc}}
    h.chase=!!tgt;
    if(!tgt){if(!h.dest||k(h.dest)===k(hc)||Math.random()<.003)h.dest=rndCell();tgt=h.dest}
    const r=step(hc,tgt);if(!r)continue;
    const [nl,nx,nz]=r.next,tx=(nx+.5)*C,tz=(nz+.5)*C;
    if(nl!==h.l){h.l=nl;h.x=tx;h.z=tz}
    else{const dx=tx-h.x,dz=tz-h.z,d=Math.hypot(dx,dz)||1,m=Math.min((h.chase?4.2:2.4)*DT,d);
      h.x+=dx/d*m;h.z+=dz/d*m;if(d>.01)h.ry=Math.atan2(dx,dz)}
    if(!h.stun)for(const p of P.values())if(!p.esc&&p.l===h.l&&Date.now()>p.inv&&Math.hypot(p.x-h.x,p.z-h.z)<1.3){
      p.hits++;respawn(p);H.forEach(o=>{if(!o.ko)o.stun=4});
      if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'caught',by:h.name,n:p.hits}));break}}
  if(open)for(const p of P.values())if(!p.esc&&p.l===1&&Math.hypot(p.x-14.5*C,p.z-1.5*C)<2.5){p.esc=1;if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'esc'}))}
  const at=[...P.values()].filter(p=>p.esc).length;
  if(open&&!won&&P.size&&at===P.size){won=true;bc({t:'win'});setTimeout(newRound,8000)}
  const f=n=>+n.toFixed(2);
  bc({t:'s',o:open?1:0,g:at,n:P.size,pl:[...P.values()].filter(p=>!p.esc).map(p=>[p.id,f(p.x),f(p.z),p.l,f(p.ry),p.k,p.cr|0]),a:AM.map(a=>[a.id,a.l,f(a.x),f(a.z)]),c:CH.map(c=>[c.id,f(c.x),f(c.z),c.l]),h:H.map(h=>[f(h.x),f(h.z),h.l,f(h.ry),h.chase?1:0,h.ko?Math.ceil(h.stun):0])})
},DT*1000);
function stop(){clearInterval(iv);onEmpty()}
return {P,max,join}}
// ===== SALAS (solo = 1 jogador, multiplayer = até 2) =====
const rooms=new Map(),LET='ABCDEFGHJKLMNPQRSTUVWXYZ';
const mkCode=()=>{let c;do{c=[0,1,2,3].map(()=>LET[Math.random()*LET.length|0]).join('')}while(rooms.has(c));return c};
wss.on('connection',ws=>{let joined=false;ws.on('error',()=>{});
  const err=m=>{if(ws.readyState===1)ws.send(JSON.stringify({t:'err',m}))};
  ws.on('message',m=>{if(joined)return;let d;try{d=JSON.parse(m)}catch{return}
    if(d.t!=='join')return;let r;
    if(d.mode==='solo'||d.mode==='create'){const c=mkCode();r=makeRoom(d.mode==='solo'?1:2,c,()=>rooms.delete(c));rooms.set(c,r)}
    else{r=rooms.get(String(d.code||'').toUpperCase().trim());
      if(!r)return err('Sala não encontrada. Confira o código.');
      if(r.P.size>=r.max)return err('Sala cheia (máximo 2 jogadores).')}
    joined=true;r.join(ws,d.skin)})});
srv.listen(process.env.PORT||3000,()=>console.log('Fanfic House online'));
