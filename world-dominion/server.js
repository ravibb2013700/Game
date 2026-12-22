const express=require('express'),http=require('http'),path=require('path'),{Server}=require('socket.io');
const app=express(),server=http.createServer(app),io=new Server(server,{maxHttpBufferSize:2000});
app.get('/',(q,r)=>r.sendFile(path.join(__dirname,'index.html')));
app.use('/three',express.static(path.join(__dirname,'node_modules/three/build')));
app.use('/strategy',express.static(path.join(__dirname,'../threejs-3d-strategy-game')));

// --- Config and map (the server's copy is the only one) ---
const C={tick:1/30,walk:4,run:7,low:2,jump:6,gravity:16,radius:.4,half:28,zone:6,target:100,time:180,team:5};
const G=[ // cooldown, range, damage, minimum aim cosine (0 = ray)
 {cd:.6,range:45,dmg:50},{cd:.18,range:18,dmg:14},{cd:.9,range:9,dmg:40,cone:.8},
 {cd:1.5,range:80,dmg:0,mark:5},{cd:12,shield:6}];
const solids=[]; // x,z,width,depth,height,type
const add=(x,z,w,d,h,t)=>solids.push({x,z,w,d,h,t});
for(const s of[-1,1]){add(s*10,s*4,2,6,1,'crate');add(s*5,-s*11,7,1,2.6,'wall');add(-s*16,s*14,6,5,3.5,'house');add(s*3,s*8,2,2,1.2,'rock');}
for(let i=0;i<44;i++){const a=i*2.4,r=15+(i%5)*2.8,x=Math.cos(a)*r,z=Math.sin(a)*r;
 if(Math.abs(x)>7&&!solids.some(s=>Math.hypot(s.x-x,s.z-z)<5))add(x,z,.8,.8,5,'tree');}

// --- Movement and collision ---
const overlap=(x,z,s)=>Math.abs(x-s.x)<s.w/2+C.radius&&Math.abs(z-s.z)<s.d/2+C.radius;
const floor=p=>Math.max(0,...solids.filter(s=>overlap(p.x,p.z,s)&&p.y>=s.h-.05).map(s=>s.h));
function move(p,dt){
 const i=p.input,len=Math.hypot(i.x,i.z)||1,low=i.stance>0;
 const speed=low?C.low:i.run?C.run:C.walk;
 for(const k of['x','z']){
  const next={x:p.x,z:p.z};next[k]+=i[k]/Math.max(1,len)*speed*dt;
  if(Math.abs(next[k])<C.half&&!solids.some(s=>p.y<s.h-.05&&overlap(next.x,next.z,s)))p[k]=next[k];
 }
 if(i.jump&&p.grounded&&!low)p.vy=C.jump;
 i.jump=false;p.vy-=C.gravity*dt;p.y+=p.vy*dt;
 const f=floor(p);p.grounded=p.y<=f;if(p.grounded){p.y=f;p.vy=0;}
}
const eye=p=>p.y+[1.6,1.1,.9][p.input.stance];
function blocked(o,d,dist){ // sampled line of sight
 for(let t=.5;t<dist;t+=.3){const x=o.x+d[0]*t,y=o.y+d[1]*t,z=o.z+d[2]*t;
  if(y<0||solids.some(s=>y<s.h&&Math.abs(x-s.x)<s.w/2&&Math.abs(z-s.z)<s.d/2))return true;}
 return false;
}

// --- Rooms ---
const rooms=new Map();let nextId=1;
function spawn(p){const s=p.team?1:-1;Object.assign(p,{x:s*22,z:(Math.random()-.5)*10,y:0,vy:0,hp:100,down:0});}
function player(name,team,bot){const p={id:'p'+nextId++,name,team,bot,score:0,cd:0,fired:0,marked:0,
 input:{x:0,z:0,yaw:team?Math.PI/2:-Math.PI/2,aim:[team?-1:1,0,0],stance:0,lean:0,g:0}};spawn(p);return p;}
const count=(r,t,bot)=>[...r.players.values()].filter(p=>p.team===t&&(bot===undefined||p.bot===bot)).length;
function makeRoom(){const r={id:'match'+nextId++,players:new Map(),shields:[],scores:[0,0],time:C.time,over:0};
 for(const t of[0,1,1]){const b=player('Bot '+nextId,t,true);r.players.set(b.id,b);}rooms.set(r.id,r);return r;}

function fire(r,p){
 const g=G[p.input.g];if(!p.input.fire||p.cd>0)return;
 p.cd=g.cd;p.fired++;
 if(g.shield){r.shields.push({x:p.x,z:p.z,team:p.team,t:g.shield});return;}
 const o={x:p.x,y:eye(p),z:p.z},d=p.input.aim;let hits=[];
 for(const q of r.players.values()){
  if(q.team===p.team||q.down)continue;
  const v=[q.x-o.x,q.y+[1,.7,.6][q.input.stance]-o.y,q.z-o.z],dist=Math.hypot(...v)||1;
  const along=v[0]*d[0]+v[1]*d[1]+v[2]*d[2];
  const hit=g.cone?along/dist>g.cone:along>0&&Math.sqrt(Math.max(0,dist*dist-along*along))<.7;
  if(hit&&dist<g.range&&!blocked(o,v.map(n=>n/dist),dist))hits.push({q,dist});
 }
 if(!g.cone)hits=hits.sort((a,b)=>a.dist-b.dist).slice(0,1);
 for(const{q}of hits){
  if(g.mark){q.marked=g.mark;continue;}
  if(r.shields.some(s=>s.team===q.team&&Math.hypot(q.x-s.x,q.z-s.z)<4))continue;
  q.hp-=g.dmg;if(q.hp<=0){q.hp=0;q.down=3;p.score+=10;}
 }
}
function bot(r,p){
 const foe=[...r.players.values()].find(q=>q.team!==p.team&&!q.down&&Math.hypot(q.x-p.x,q.z-p.z)<14);
 const d=Math.hypot(p.x,p.z),i=p.input;
 i.x=d>3?-p.x/d:0;i.z=d>3?-p.z/d:0;i.jump=Math.random()<.02;i.fire=false;i.yaw=Math.atan2(p.x,p.z);
 if(foe){const v=[foe.x-p.x,foe.y+1-eye(p),foe.z-p.z],n=Math.hypot(...v)||1;
  i.aim=v.map(a=>a/n+(Math.random()-.5)*.12);i.yaw=Math.atan2(-v[0],-v[2]);i.fire=Math.random()<.04;}
}
function step(r){
 const dt=C.tick;
 if(r.over){r.over-=dt;if(r.over<=0){r.over=0;r.time=C.time;r.scores=[0,0];r.shields=[];
  r.players.forEach(p=>{p.score=0;spawn(p);});}return;}
 r.time-=dt;r.shields=r.shields.filter(s=>(s.t-=dt)>0);const inZone=[0,0];
 for(const p of r.players.values()){
  p.cd-=dt;p.marked=Math.max(0,p.marked-dt);
  if(p.down){p.down-=dt;if(p.down<=0)spawn(p);continue;}
  if(p.bot)bot(r,p);move(p,dt);fire(r,p);
  if(Math.hypot(p.x,p.z)<C.zone)inZone[p.team]++;
 }
 for(const t of[0,1])if(inZone[t]&&!inZone[1-t]){r.scores[t]+=5*dt;
  r.players.forEach(p=>{if(p.team===t&&Math.hypot(p.x,p.z)<C.zone)p.score+=dt;});}
 if(r.time<=0||Math.max(...r.scores)>=C.target)r.over=10;
}
const snapshot=r=>({time:r.time,scores:r.scores.map(Math.floor),over:r.over,shields:r.shields,
 players:[...r.players.values()].map(p=>({id:p.id,name:p.name,team:p.team,x:p.x,y:p.y,z:p.z,hp:p.hp,
  down:p.down>0,score:Math.floor(p.score),fired:p.fired,marked:p.marked>0,grounded:p.grounded,
  yaw:p.input.yaw,stance:p.input.stance,lean:p.input.lean,g:p.input.g}))});
let frame=0;
setInterval(()=>{frame++;for(const r of rooms.values()){step(r);if(frame%2===0)io.to(r.id).volatile.emit('state',snapshot(r));}},C.tick*1000);

// --- Socket events: join {name}, input {...} ; server sends joined, state ---
io.on('connection',socket=>{
 let room,me;
 socket.on('join',data=>{
  if(me)return;
  const name=String(data?.name||'Player').replace(/[<>]/g,'').slice(0,16);
  room=[...rooms.values()].find(r=>count(r,0,false)+count(r,1,false)<10)||makeRoom();
  const team=count(room,0,false)<=count(room,1,false)?0:1;
  if(count(room,team)>=C.team){const b=[...room.players.values()].find(p=>p.bot&&p.team===team);room.players.delete(b.id);}
  me=player(name,team,false);room.players.set(me.id,me);socket.join(room.id);
  socket.emit('joined',{id:me.id,room:room.id,solids,zone:C.zone,half:C.half});
 });
 socket.on('input',d=>{
  if(!me||!d||!Array.isArray(d.aim))return;
  const num=(v,a,b)=>Number.isFinite(v)?Math.min(b,Math.max(a,v)):0;
  const aim=[0,1,2].map(k=>num(d.aim[k],-1,1)),n=Math.hypot(...aim)||1,i=me.input;
  Object.assign(i,{x:num(d.x,-1,1),z:num(d.z,-1,1),yaw:num(d.yaw,-1e4,1e4),aim:aim.map(a=>a/n),
   run:!!d.run,fire:!!d.fire,jump:i.jump||!!d.jump,stance:Math.round(num(d.stance,0,2)),
   lean:Math.round(num(d.lean,-1,1)),g:Math.round(num(d.g,0,4))});
 });
 socket.on('disconnect',()=>{
  if(!me)return;room.players.delete(me.id);
  if(![...room.players.values()].some(p=>!p.bot))rooms.delete(room.id);
 });
});
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('[INIT] http://localhost:'+(process.env.PORT||3000)));
