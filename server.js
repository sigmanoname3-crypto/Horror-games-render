const express=require('express'),http=require('http'),path=require('path'),{WebSocketServer}=require('ws');
const app=express();
app.get('/',(q,r)=>r.sendFile(path.join(__dirname,'index.html')));
app.use('/three',express.static(path.join(__dirname,'node_modules/three')));
const srv=http.createServer(app),wss=new WebSocketServer({server:srv});
const C=2.5;
// ===== MAPA: 3 andares (0 porão, 1 térreo + quintal, 2 andar de cima) =====
const G=20,M=[0,1].map(()=>Array.from({length:G},()=>Array(G).fill('#')));
const cv=(l,x0,z0,x1,z1,ch='.')=>{for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)M[l][z][x]=ch};
cv(0,1,1,18,18);cv(0,3,3,16,16,'#');
for(let l=0;l<2;l++){cv(l,4,4,7,8);cv(l,12,4,15,8);cv(l,4,10,7,15);cv(l,12,10,15,15);cv(l,9,4,10,15);
  for(const [x,z] of [[8,6],[8,12],[11,6],[11,12],[5,9],[13,9]])M[l][z][x]='.'}
cv(0,9,16,10,16);M[0][4][10]='u';M[1][4][10]='d';
const L=M.map(m=>m.map(r=>r.join('')));
const GX=18.6*C,GZ=10*C; // portão de ferro, no muro do quintal (lado de fora da casa)
// gavetas: [andar, x, z, parede onde encosta]
const DS=[[0,4,5,'w'],[0,6,4,'n'],[0,15,6,'e'],[0,12,5,'w'],[0,4,12,'w'],[0,6,15,'s'],[0,15,11,'e'],[0,13,15,'s'],[0,12,13,'w'],[0,9,8,'w'],[0,10,13,'e'],
 [1,4,6,'w'],[1,7,4,'n'],[1,15,5,'e'],[1,12,4,'n'],[1,4,11,'w'],[1,6,15,'s'],[1,15,12,'e'],[1,13,15,'s'],[1,9,9,'w'],[1,10,14,'e']];
const solid=(l,x,z)=>{const c=L[l][z]?.[x];return !c||c==='#'};
const floors=[];L.forEach((m,l)=>m.forEach((r,z)=>[...r].forEach((c,x)=>{if(c==='.'&&(l===1||(x>=4&&x<=15&&z>=4&&z<=15)))floors.push([l,x,z])})));
const rndCell=()=>floors[Math.random()*floors.length|0];
function nb(l,x,z){const o=[],c=L[l][z][x];
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])if(!solid(l,x+dx,z+dz))o.push([l,x+dx,z+dz]);
  if(c==='u')o.push([1,x,z]);if(c==='d')o.push([0,x,z]);
  return o}
const k=n=>n[0]*1024+n[2]*32+n[1];
function step(a,b){const prev=new Map([[k(a),null]]),q=[a];
  for(let i=0;i<q.length;i++){const n=q[i];if(k(n)===k(b))break;for(const m of nb(...n))if(!prev.has(k(m))){prev.set(k(m),n);q.push(m)}}
  if(!prev.has(k(b)))return null;
  let n=b,d=0,p=null;while(k(n)!==k(a)){p=n;n=prev.get(k(n));d++}
  return {next:p||a,d}}
// ===== SALA (um jogo completo por sala) =====
function makeRoom(max,code,onEmpty){
const H=[{name:'Sukuna'},{name:'Vini'}],P=new Map(),CH=[],AM=[],SHOT_KO_S=60,SHOT_RANGE=14,MAXAMMO=3,AMMO_N=3,CHIDORI_CD=10,KO_S=120,BOLT_V=16,wsolid=(l,x,z)=>solid(l,Math.floor(x/C),Math.floor(z/C));let cid=1,aid=1;let dr,pages,open,won,burning,rid=0,nid=1,collapseEnd=0,lost=false;const CUT_S=16,COLLAPSE_S=60;
const drs=()=>dr.map(d=>[d.id,d.l,d.x,d.z,d.s,d.o]);
const bc=o=>{const s=JSON.stringify(o);for(const p of P.values())if(p.ws.readyState===1)p.ws.send(s)};
function respawn(p){p.l=1;p.x=6.5*C+(Math.random()-.5)*2;p.z=7*C+(Math.random()-.5)*2;p.inv=Date.now()+3000;
  if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'tp',x:p.x,z:p.z,l:1}))}
function spawnAmmo(l){const c=floors.filter(f=>f[0]===l),[,x,z]=c[Math.random()*c.length|0];AM.push({id:aid++,l,x:(x+.5)*C,z:(z+.5)*C})}
function newRound(){
  dr=DS.map((d,i)=>({id:i,l:d[0],x:(d[1]+.5)*C,z:(d[2]+.5)*C,s:d[3],o:0,pg:-1}));[...dr].sort(()=>Math.random()-.5).slice(0,6).forEach((d,i)=>d.pg=i);pages=Array.from({length:6},(_,i)=>({id:i}));
  open=false;won=false;burning=false;lost=false;collapseEnd=0;rid++;CH.length=0;AM.length=0;for(let l=0;l<2;l++)for(let i=0;i<AMMO_N;i++)spawnAmmo(l);
  H.forEach((h,i)=>Object.assign(h,i?{l:0,x:13.5*C,z:12.5*C}:{l:1,x:13.5*C,z:13.5*C},{stun:0,ko:false,dest:null,chase:false,ry:0,gone:false}));
  for(const p of P.values()){p.esc=0;p.cd=0;p.ammo=MAXAMMO;p.sc=0;respawn(p)}
  bc({t:'round',pg:pages,dr:drs()})}
newRound();
// ao juntar as 6 páginas: a foto se forma, queima, a maldição acaba e o portão abre
function startBurn(){burning=true;const r=rid;bc({t:'burn'});H.forEach(h=>h.stun=Math.max(h.stun,6.5+CUT_S+1));
  // 1) foto queima (6,5s)  2) cutscene (CUT_S s): Vini e Sukuna evaporam  3) casa desmorona: COLLAPSE_S s para fugir
  setTimeout(()=>{if(r!==rid||!burning)return;bc({t:'cut'});
    setTimeout(()=>{if(r!==rid)return;burning=false;open=true;H.forEach(h=>{h.gone=true;h.ko=false;h.stun=0;h.chase=false});
      collapseEnd=Date.now()+COLLAPSE_S*1000;bc({t:'collapse',s:COLLAPSE_S})},CUT_S*1000)},6500)}
function join(ws,sk){
  const p={id:nid++,ws,x:6.5*C,z:7*C,l:1,ry:0,sp:0,inv:Date.now()+3000,hits:0,k:sk===1?1:0,cd:0,ammo:MAXAMMO,sc:0};P.set(p.id,p);
  ws.send(JSON.stringify({t:'init',code,max,id:p.id,L,C,pg:pages,dr:drs(),open,col:collapseEnd?Math.max(1,Math.ceil((collapseEnd-Date.now())/1000)):0,gate:[GX,GZ],tp:[p.x,p.z,1]}));ws.send(JSON.stringify({t:'ammo',n:p.ammo}));
  ws.on('message',m=>{let d;try{d=JSON.parse(m)}catch{return}
    if(d.t==='p'&&!p.esc&&d.l>=0&&d.l<=1&&isFinite(d.x)&&isFinite(d.z)&&(open||(d.x>=4*C&&d.x<16*C&&d.z>=4*C&&d.z<16*C))){p.x=+d.x;p.z=+d.z;p.l=d.l|0;p.ry=+d.ry||0;p.sp=d.sp?1:0;p.cr=d.cr&&!d.sp?1:0}
    else if(d.t==='k')p.k=d.k===1?1:0;
    else if(d.t==='shot'){const now=Date.now();
      if(p.k===0&&!p.esc&&p.ammo>0&&now>=p.sc){p.sc=now+800;p.ammo--;const fx=-Math.sin(p.ry),fz=-Math.cos(p.ry);
        for(const h of H){if(h.ko||h.gone||h.l!==p.l)continue;const dx=h.x-p.x,dz=h.z-p.z,f=dx*fx+dz*fz,w=Math.abs(dx*fz-dz*fx);
          if(f<0||f>SHOT_RANGE||w>.6+f*.18)continue;
          let blocked=false;for(let t=.5;t<f;t+=.5)if(wsolid(p.l,p.x+fx*t,p.z+fz*t)){blocked=true;break}
          if(!blocked){h.ko=true;h.stun=SHOT_KO_S;h.chase=false;bc({t:'ko',who:h.name,by:p.id,s:SHOT_KO_S,how:'shot'})}}
        bc({t:'bang',x:p.x,z:p.z,l:p.l,ry:p.ry});ws.send(JSON.stringify({t:'ammo',n:p.ammo}))}}
    else if(d.t==='chi'){const now=Date.now();
      if(p.k===1&&!p.esc&&now>=p.cd){p.cd=now+CHIDORI_CD*1000;const s=Math.sin(p.ry),c=Math.cos(p.ry);
        CH.push({id:cid++,l:p.l,x:p.x-s*.9+c*.3,z:p.z-c*.9-s*.3,dx:-s,dz:-c,t:2.2,by:p.id});
        ws.send(JSON.stringify({t:'chi',cd:CHIDORI_CD}))}}
    else if(d.t==='open'){const g=dr[d.id|0];
      if(g&&!g.o&&!p.esc&&g.l===p.l&&Math.hypot(g.x-p.x,g.z-p.z)<3.2){g.o=1;bc({t:'dr',id:g.id,pg:g.pg,by:p.id});
        const pc=[p.l,Math.floor(p.x/C),Math.floor(p.z/C)];for(const h of H){if(h.ko||h.gone)continue;const r=step([h.l,Math.floor(h.x/C),Math.floor(h.z/C)],pc);if(r&&r.d<14)h.dest=pc} // gaveta faz barulho
        if(g.pg>=0){const i=pages.findIndex(q=>q.id===g.pg);if(i>=0){pages.splice(i,1);if(!pages.length)setTimeout(startBurn,400);bc({t:'got',id:g.pg,left:pages.length,by:p.id})}}}}});
  ws.on('close',()=>{P.delete(p.id);if(!P.size)stop()});return p}
// ===== IA DOS CAÇADORES (Sukuna e Vini) =====
const DT=.05;
const iv=setInterval(()=>{
  for(let i=CH.length-1;i>=0;i--){const c=CH[i];c.t-=DT;c.x+=c.dx*BOLT_V*DT;c.z+=c.dz*BOLT_V*DT;
    let dead=c.t<=0||wsolid(c.l,c.x,c.z);
    if(!dead)for(const h of H)if(!h.ko&&!h.gone&&h.l===c.l&&Math.hypot(h.x-c.x,h.z-c.z)<1.3){h.ko=true;h.stun=KO_S;h.chase=false;bc({t:'ko',who:h.name,by:c.by,s:KO_S,how:'chi'});dead=true;break}
    if(dead)CH.splice(i,1)}
  for(const p of P.values()){if(p.k!==0||p.esc||p.ammo>=MAXAMMO)continue;
    for(let i=0;i<AM.length;i++){const a=AM[i];if(a.l===p.l&&Math.hypot(a.x-p.x,a.z-p.z)<1.5){AM.splice(i,1);p.ammo++;const r=rid,l=a.l;setTimeout(()=>{if(r===rid)spawnAmmo(l)},45000);
      if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'ammo',n:p.ammo,pick:1}));break}}}
  for(const h of H){
    if(h.gone)continue;h.stun=Math.max(0,h.stun-DT);if(h.ko&&!h.stun)h.ko=false;if(h.ko){h.chase=false;continue}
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
  if(open)for(const p of P.values())if(!p.esc&&p.l===0&&Math.hypot(p.x-GX,p.z-GZ)<2.6){p.esc=1;if(p.ws.readyState===1)p.ws.send(JSON.stringify({t:'esc'}))}
  const at=[...P.values()].filter(p=>p.esc).length;
  if(open&&!won&&P.size&&at===P.size){won=true;collapseEnd=0;bc({t:'win'});setTimeout(newRound,8000)}
  if(collapseEnd&&!won&&!lost&&Date.now()>=collapseEnd){lost=true;collapseEnd=0;bc({t:'lose'});setTimeout(newRound,7000)}
  const f=n=>+n.toFixed(2);
  bc({t:'s',o:open?1:0,g:at,n:P.size,pl:[...P.values()].filter(p=>!p.esc).map(p=>[p.id,f(p.x),f(p.z),p.l,f(p.ry),p.k,p.cr|0]),a:AM.map(a=>[a.id,a.l,f(a.x),f(a.z)]),c:CH.map(c=>[c.id,f(c.x),f(c.z),c.l]),h:H.map(h=>[f(h.x),f(h.z),h.l,f(h.ry),h.chase?1:0,h.ko?Math.ceil(h.stun):0,h.gone?1:0])})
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
