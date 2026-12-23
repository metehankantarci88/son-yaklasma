(()=>{
'use strict';
const $=s=>document.querySelector(s);
const C=$('#c'), ctx=C.getContext('2d');
let W=0,H=0,DPR=1,safe={t:0,r:0,b:0,l:0};
function resize(){
  DPR=Math.min(2,window.devicePixelRatio||1); W=innerWidth; H=innerHeight;
  C.width=Math.round(W*DPR); C.height=Math.round(H*DPR);
  const cs=getComputedStyle($('#safe'));
  safe={t:parseFloat(cs.paddingTop)||0,r:parseFloat(cs.paddingRight)||0,b:parseFloat(cs.paddingBottom)||0,l:parseFloat(cs.paddingLeft)||0};
}
addEventListener('resize',resize); resize();

const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const IS_TOUCH=matchMedia('(pointer: coarse)').matches;
const DEG=Math.PI/180, KT=1.94384, FT=3.28084, FPM=196.85, NM=1852;
const clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t;
const sm=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const wrap=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a;};
const hash=i=>{const s=Math.sin(i*127.1+311.7)*43758.5453;return s-Math.floor(s);};

/* ---------- World ---------- */
const RWA={x0:0,x1:900,elev:10,code:'LTZA',name:'YEŞİLOVA'};
const RWB={x0:6300,x1:7200,elev:45,code:'LTZB',name:'KARAKAYA'};
const AIM=RWB.x0+300, GS=3*DEG, WATER=4;
function hills(x){
  return 62+52*Math.sin(x*0.0019+1.3)+30*Math.sin(x*0.0043+0.4)+12*Math.sin(x*0.011+2.1)+5*Math.sin(x*0.031)
        +150*Math.exp(-(((x-3700)/330)**2));
}
function terrain(x){
  const a0=RWA.x0-150,a1=RWA.x1+150,b0=RWB.x0-150,b1=RWB.x1+150;
  if(x>=a0&&x<=a1) return RWA.elev;
  if(x>=b0&&x<=b1) return RWB.elev;
  const hl=Math.max(-10,hills(x));
  if(x<a0) return lerp(RWA.elev,hl,sm((a0-x)/400))+Math.max(0,a0-300-x)**2*0.004;
  if(x>b1) return lerp(RWB.elev,hl,sm((x-b1)/500))+Math.max(0,x-(b1+600))**2*0.004;
  const tA=sm((x-a1)/600), tB=sm((b0-x)/800);
  if(tA<1) return lerp(RWA.elev,hl,tA);
  return lerp(RWB.elev,hl,tB);
}
const ground=x=>Math.max(terrain(x),WATER);
function rwAt(x){ if(x>=RWA.x0&&x<=RWA.x1) return RWA; if(x>=RWB.x0&&x<=RWB.x1) return RWB; return null; }

/* ---------- Aircraft ---------- */
const AC={m:1150,S:16.2,CD0:0.027,K:0.054,Tmax:3100,Vprop:118,g:9.81};
const VR=55,VREF=65,VFE=85,VLE=130,VNE=163;

const RING_X=[1700,2400,3050,3700,4350,5000,5650], RING_OFF=[40,65,55,60,70,55,0], RING_R=15;
function maxG(a,b){let m=-1e9;for(let x=a;x<=b;x+=10)m=Math.max(m,ground(x));return m;}
function makeRings(){
  return RING_X.map((x,i)=>{
    let y=maxG(x-140,x+140)+RING_OFF[i]+RING_R;
    if(i===RING_X.length-1){const gl=RWB.elev+(AIM-x)*Math.tan(GS); y=Math.max(gl,maxG(x-140,x+140)+RING_R+20);}
    return {x,y,st:0,n:i+1};
  });
}

let P=null, rings=[], state='brief', result=null, endT=0, endShown=false;
const settings={invert:false};
try{settings.invert=localStorage.getItem('sy.invert')==='1';}catch(e){}
$('#invert').checked=settings.invert;
let best=0; try{best=+(localStorage.getItem('sy.best')||0);}catch(e){}

const cam={x:0,y:0,s:4};
const parts=[], toasts=[];

function reset(){
  P={x:RWA.x0+45,y:RWA.elev,vx:0,vy:0,th:0,q:0,stick:0,thr:0,flaps:1,flapPos:1,gearDown:true,gearPos:1,
     onGround:true,airborneOnce:false,td:null,time:0,A:null,acc:0,lastV:0,hints:{},dead:false,exT:0,crashT:0};
  P.A=aero(P);
  rings=makeRings(); parts.length=0; toasts.length=0; result=null; endShown=false;
  cam.s=clamp(Math.min(H/150,W/260),1,6); cam.x=P.x+40; cam.y=P.y+H*0.22/cam.s;
}

/* ---------- Aerodynamics ---------- */
function aero(p){
  const v=Math.hypot(p.vx,p.vy);
  const gam=v>0.5?Math.atan2(p.vy,p.vx):p.th;
  const a=wrap(p.th-gam), f=p.flapPos;
  const CL0=0.28+0.32*f, CLa=5.0, as=(15-1.2*f)*DEG, CLmax=CL0+CLa*as;
  let cl, stalled=false;
  if(a>as){stalled=true;cl=Math.max(CLmax-(a-as)*4,1.05*Math.sin(2*a));}
  else if(a<-0.28){stalled=true;const mn=CL0-CLa*0.28;cl=Math.min(mn+(-0.28-a)*4,1.05*Math.sin(2*a));}
  else cl=CL0+CLa*a;
  let cd=AC.CD0+AC.K*cl*cl+0.015*f+0.008*f*f+0.015*p.gearPos;
  if(stalled) cd+=1.1*Math.sin(a)**2;
  const rho=1.225*Math.exp(-p.y/9000), q=0.5*rho*v*v;
  return {v,gam,a,cl,cd,L:q*AC.S*cl,D:q*AC.S*cd,stalled,as};
}

/* ---------- Simulation step ---------- */
function step(dt){
  const p=P;
  if(input.thrUp) p.thr=Math.min(1,p.thr+dt*0.55);
  if(input.thrDn) p.thr=Math.max(0,p.thr-dt*0.55);
  p.flapPos+=clamp(p.flaps-p.flapPos,-dt/1.8,dt/1.8);
  p.gearPos+=clamp((p.gearDown?1:0)-p.gearPos,-dt/4,dt/4);
  let u=(input.up?1:0)-(input.down?1:0); if(settings.invert)u=-u;
  p.stick+=clamp(u-p.stick,-dt*3.5,dt*3.5);

  const A=aero(p); p.A=A;
  const ux=A.v>0.5?p.vx/A.v:Math.cos(p.th), uy=A.v>0.5?p.vy/A.v:Math.sin(p.th);
  const T=AC.Tmax*p.thr*Math.max(0.2,1-A.v/AC.Vprop);
  const fx=T*Math.cos(p.th)-A.D*ux-A.L*uy;
  const fy=T*Math.sin(p.th)-A.D*uy+A.L*ux;
  const Wt=AC.m*AC.g, px=p.x;

  if(p.onGround){
    const rw=rwAt(p.x);
    const N=Math.max(0,Wt-fy);
    const mu=rw?(input.brake?0.45:0.022):(input.brake?0.3:0.12);
    const auth=clamp(A.v/30,0,1.2);
    if(p.stick>0.05&&A.v>14) p.th+=p.stick*0.34*auth*dt; else p.th-=(p.stick<-0.05?0.5:0.2)*dt;
    p.th=clamp(p.th,0,0.26); p.q=0;
    const ax=fx/AC.m, fr=mu*N/AC.m;
    let nv;
    if(p.vx<=0.02&&ax<=fr) nv=0; else {nv=p.vx+(ax-fr)*dt; if(nv<0)nv=0;}
    p.vx=nv; p.vy=0; p.x+=p.vx*dt; p.y=ground(p.x);
    if(fy>Wt&&p.vx>12){p.onGround=false;p.vy=0.05;p.q=0;}
    else{
      if(!rwAt(p.x)&&p.vx>13) return crash('Pistten çıktın','Pist dışına yüksek hızla çıktın. Teker koyduktan sonra gazı kes ve fren yap.');
      if(p.vx<0.5&&p.thr<0.15&&p.airborneOnce) return finish();
    }
  } else {
    const auth=clamp(A.v/32,0,1.3);
    let qT=auth*(p.stick*0.75-1.6*(A.a-0.045));
    if(A.v<14) qT-=0.9*Math.cos(p.th)*(1-A.v/14);
    p.q+=(qT-p.q)*Math.min(1,dt*5);
    p.th=wrap(p.th+p.q*dt);
    p.vx+=fx/AC.m*dt; p.vy+=(fy-Wt)/AC.m*dt;
    p.x+=p.vx*dt; p.y+=p.vy*dt;
    const g=ground(p.x);
    if(!p.airborneOnce&&p.y-g>8) p.airborneOnce=true;
    for(const r of rings){
      if(r.st===0&&px<r.x&&p.x>=r.x){
        if(Math.abs(p.y+1.2-r.y)<RING_R){r.st=1;toast(`+100 · Halka ${r.n}/7`,'#3fd27a');chime(988,0.12);setTimeout(()=>chime(1319,0.18),90);}
        else {r.st=-1;toast(`Halka ${r.n} kaçtı`,'#f2b33d');chime(330,0.25);}
      }
    }
    if(A.v*KT>VNE) return crash('Yapısal hasar',`Hız ${Math.round(A.v*KT)} kt oldu. VNE 163 kt'tır; dalışta gazı kes ve burnu yumuşakça kaldır.`);
    if(p.y>2600) return crash('Görev alanından çıktın','8.500 ft üstüne çıktın. Bu görev alçak irtifada VFR uçuş.');
    if(p.y<=g) return touchdown(A,g);
  }
}

function touchdown(A,g){
  const p=P; p.y=g;
  const rw=rwAt(p.x), fpm=-p.vy*FPM, thd=p.th/DEG;
  if(!rw){
    if(terrain(p.x)<WATER) return crash('Göle düştün',`Su yüzeyine ${Math.round(A.v*KT)} kt hızla değdin.`);
    const near=Math.abs(p.x-(RWA.x0+RWA.x1)/2)<700||Math.abs(p.x-(RWB.x0+RWB.x1)/2)<750;
    return crash(near?'Pist dışına indin':'Araziye çarptın',
      near?'Teker koyma noktası pistin dışında kaldı. PAPI ile süzülüşü erken kur.'
          :`Yere ${Math.round(A.v*KT)} kt hızla, ${Math.round(Math.max(0,fpm))} fpm alçalmayla çarptın.`);
  }
  if(p.gearPos<0.98) return crash('Gövde üstü iniş','İniş takımı kilitli değildi. Son yaklaşmada üç yeşil ışığı kontrol et (G).');
  if(fpm>650) return crash('Sert iniş',`Teker koyma ${Math.round(fpm)} fpm. Bu uçağın iniş takımı sınırı 650 fpm.`);
  if(Math.cos(p.th)<0.8) return crash('Kontrol kaybı','Uçak piste uygun olmayan bir açıyla değdi.');
  if(thd<-3) return crash('Burun tekerine indin','Burun aşağıdayken teker koydun. Pistin hemen üstünde burnu hafifçe kaldır (flare).');
  if(thd>17) return crash('Kuyruk sürttü','Burun fazla yukarıdaydı, kuyruk piste vurdu.');
  p.onGround=true; p.vy=0; p.th=clamp(p.th,0,0.26); p.q=0;
  if(p.airborneOnce&&!p.td){
    p.td={fpm,dist:p.x-rw.x0,kt:A.v*KT,rw};
    toast(`Teker koyma: ${Math.round(fpm)} fpm`,'#46d2e8');
    for(let i=0;i<14;i++) emit(p.x-i*0.4,p.y+0.3,-2+Math.random()*2,1+Math.random()*1.5,1.6+Math.random(),1.2,2.2,'#e9edf1',0.55);
  }
}

function crash(title,reason){
  if(state!=='fly') return;
  state='crashed'; P.dead=true; endT=0; result={ok:false,title,reason};
  const k=plK();
  for(let i=0;i<70;i++){
    const a=Math.random()*Math.PI*2, sp=4+Math.random()*16;
    const fire=i<34;
    emit(P.x,P.y+1.5*k,Math.cos(a)*sp+P.vx*0.2,Math.abs(Math.sin(a))*sp*0.8,fire?0.7+Math.random()*0.6:2.5+Math.random()*2,fire?2:3,fire?3:5,fire?(Math.random()<0.5?'#ffb347':'#ff6a3d'):'#4a4d52',fire?0.95:0.6);
  }
  P.vx=0;P.vy=0; boom();
}
function finish(){
  if(state!=='fly') return;
  const atB=P.x>RWB.x0-300;
  state='done'; endT=0; result={ok:atB,home:!atB};
}

/* ---------- Warnings ---------- */
function warnings(){
  const p=P,A=p.A,w={};
  if(!A||state!=='fly') return w;
  const agl=p.y-ground(p.x);
  if(!p.onGround){
    if(A.a>A.as-2.5*DEG&&A.v>2) w.stall=true;
    if(p.gearPos<1&&agl<110&&p.vy<-0.8) w.gear=true;
    for(let t=1;t<=6;t+=0.5){
      const fx=p.x+p.vx*t, fy=p.y+p.vy*t;
      if(fy<ground(fx)+3){
        if(!(rwAt(fx)&&p.gearPos>0.98&&p.vy>-4)) w.pull=true;
        break;
      }
    }
  }
  if(p.flapPos>0.3&&A.v*KT>VFE) w.vfe=true;
  if(p.gearPos>0.05&&A.v*KT>VLE) w.vle=true;
  return w;
}

/* ---------- Particles & toasts ---------- */
function emit(x,y,vx,vy,life,size,grow,col,alpha){parts.push({x,y,vx,vy,life,max:life,size,grow,col,alpha});}
function updParts(dt){
  for(let i=parts.length-1;i>=0;i--){
    const q=parts[i]; q.life-=dt;
    if(q.life<=0){parts.splice(i,1);continue;}
    q.x+=q.vx*dt; q.y+=q.vy*dt; q.vx*=0.985; q.vy=q.vy*0.985+0.8*dt; q.size+=q.grow*dt;
  }
  if(parts.length>600) parts.splice(0,parts.length-600);
  for(let i=toasts.length-1;i>=0;i--){toasts[i].life-=dt; if(toasts[i].life<=0) toasts.splice(i,1);}
}
function toast(t,col='#e8eef5',dur=2.8){toasts.push({t,col,life:dur,max:dur}); if(toasts.length>3) toasts.shift();}

/* ---------- Audio ---------- */
let audio=null, muted=false;
try{muted=localStorage.getItem('sy.mute')==='1';}catch(e){}
function initAudio(){
  if(audio){ if(audio.A.state==='suspended') audio.A.resume(); return; }
  try{
    const A=new (window.AudioContext||window.webkitAudioContext)();
    const o=A.createOscillator(); o.type='sawtooth';
    const o2=A.createOscillator(); o2.type='square';
    const f=A.createBiquadFilter(); f.type='lowpass'; f.frequency.value=500;
    const g=A.createGain(); g.gain.value=0;
    const o2g=A.createGain(); o2g.gain.value=0.5;
    o.connect(f); o2.connect(o2g); o2g.connect(f); f.connect(g); g.connect(A.destination);
    const h=A.createOscillator(); h.type='square'; h.frequency.value=440;
    const hg=A.createGain(); hg.gain.value=0; h.connect(hg); hg.connect(A.destination);
    o.start(); o2.start(); h.start();
    audio={A,o,o2,f,g,h,hg};
  }catch(e){audio=null;}
}
function rpm(){ if(state==='brief') return 0; if(P.dead) return 0; return 700+P.thr*1600+(P.A?P.A.v:0)*6; }
function updAudio(w){
  if(!audio) return;
  const {A,o,o2,f,g,hg}=audio, t=A.currentTime, run=!muted&&state==='fly', r=rpm();
  o.frequency.setTargetAtTime(Math.max(20,r/30),t,0.08);
  o2.frequency.setTargetAtTime(Math.max(10,r/60),t,0.08);
  f.frequency.setTargetAtTime(280+P.thr*900,t,0.1);
  g.gain.setTargetAtTime(run?0.018+0.04*P.thr:0,t,0.15);
  hg.gain.setTargetAtTime(run&&w.stall?0.022:0,t,0.03);
}
function chime(fr,d){
  if(!audio||muted) return;
  const {A}=audio, t=A.currentTime, o=A.createOscillator(), g=A.createGain();
  o.type='sine'; o.frequency.value=fr;
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.07,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+d);
  o.connect(g); g.connect(A.destination); o.start(t); o.stop(t+d+0.05);
}
function boom(){
  if(!audio||muted) return;
  const {A}=audio, t=A.currentTime, len=A.sampleRate*1.4, b=A.createBuffer(1,len,A.sampleRate), d=b.getChannelData(0);
  for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.2);
  const s=A.createBufferSource(); s.buffer=b;
  const f=A.createBiquadFilter(); f.type='lowpass'; f.frequency.value=700;
  const g=A.createGain(); g.gain.value=0.35;
  s.connect(f); f.connect(g); g.connect(A.destination); s.start(t);
}

/* ---------- Camera ---------- */
function updCam(dt){
  const p=P, v=Math.hypot(p.vx,p.vy), agl=p.y-ground(p.x);
  const viewH=Math.max(110,agl*2.1+90);
  let s=H/viewH;
  s=Math.min(s,W/Math.max(200,v*(W>H?8:5)));
  s=clamp(s,0.55,6);
  cam.s+=(s-cam.s)*Math.min(1,dt*1.4);
  const vh=H/cam.s, vw=W/cam.s;
  const tx=p.x+clamp(p.vx*2.2,-vw*0.25,vw*0.28);
  let ty=p.y+clamp(p.vy*1.5,-vh*0.2,vh*0.2);
  ty=Math.max(ty,ground(p.x)+vh*0.28);
  cam.x+=(tx-cam.x)*Math.min(1,dt*4);
  cam.y+=(ty-cam.y)*Math.min(1,dt*3);
  cam.x=clamp(cam.x,p.x-vw*0.4,p.x+vw*0.4);
  cam.y=clamp(cam.y,p.y-vh*0.38,p.y+vh*0.38);
}
const X=wx=>W/2+(wx-cam.x)*cam.s, Y=wy=>H/2-(wy-cam.y)*cam.s;
const plScale=()=>Math.max(cam.s,2.6);
const plK=()=>plScale()/cam.s;

/* ---------- Scenery ---------- */
let seed=11; const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};
const clouds=[]; for(let i=0;i<40;i++) clouds.push({x:-1600+i*300+rnd()*220,y:150+rnd()*760,w:60+rnd()*130,pf:0.5+rnd()*0.35,k:rnd()});
const BANDS=[[-1e9,WATER,'#98b47f'],[WATER,40,'#a7c88c'],[40,100,'#c3d196'],[100,180,'#dccf9b'],[180,260,'#d5b88a'],[260,1e9,'#c49b74']];

function drawSky(){
  const g=ctx.createLinearGradient(0,0,0,H);
  const hi=clamp(cam.y/1500,0,1);
  g.addColorStop(0,hi>0.5?'#3d78b2':'#4a86bf'); g.addColorStop(0.72,'#bcd7e7'); g.addColorStop(1,'#dbe9ef');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  const sx=W*0.8, sy=H*0.16, r=Math.max(W,H)*0.22;
  const sg=ctx.createRadialGradient(sx,sy,0,sx,sy,r);
  sg.addColorStop(0,'rgba(255,248,222,.95)'); sg.addColorStop(0.08,'rgba(255,244,210,.55)'); sg.addColorStop(1,'rgba(255,244,210,0)');
  ctx.fillStyle=sg; ctx.fillRect(0,0,W,H);
}
function farH(x,k){return k?120+90*Math.sin(x*0.0011+0.7)+50*Math.sin(x*0.0029+2)+20*Math.sin(x*0.007):80+60*Math.sin(x*0.0017+2.2)+30*Math.sin(x*0.0041)+12*Math.sin(x*0.011+1);}
function drawFar(){
  const layers=[[0.18,0.85,'#b4cad3',1],[0.32,1.1,'#9fbac2',0]];
  for(const [pf,vs,col,k] of layers){
    const fs=(0.32+clamp(cam.s,0.6,6)*0.06)*vs;
    const base=H/2+(cam.y*pf)*cam.s*0.6+24;
    if(base-260*fs>H) continue;
    ctx.beginPath(); ctx.moveTo(0,H);
    for(let sx=0;sx<=W+6;sx+=6){const wx=cam.x*pf+(sx-W/2)/fs; ctx.lineTo(sx,base-farH(wx,k)*fs);}
    ctx.lineTo(W,H); ctx.closePath(); ctx.fillStyle=col; ctx.fill();
  }
}
function drawClouds(){
  for(const c of clouds){
    const k=cam.s*c.pf, w=c.w*k; if(w<14) continue;
    const sx=W/2+(c.x-cam.x)*k, sy=H/2-(c.y-cam.y)*k;
    if(sx<-w*1.2||sx>W+w*1.2||sy<-w||sy>H+w) continue;
    ctx.fillStyle='rgba(206,222,233,.75)';
    ctx.beginPath(); ctx.ellipse(sx,sy+w*0.06,w*0.55,w*0.12,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.88)';
    ctx.beginPath();
    ctx.ellipse(sx,sy,w*0.5,w*0.13,0,0,Math.PI*2);
    ctx.ellipse(sx-w*0.18,sy-w*0.07,w*0.2,w*0.13,0,0,Math.PI*2);
    ctx.ellipse(sx+w*0.1,sy-w*0.11,w*0.24,w*0.17,0,0,Math.PI*2);
    ctx.ellipse(sx+w*0.32,sy-w*0.03,w*0.15,w*0.1,0,0,Math.PI*2);
    ctx.fill();
  }
}
function drawTerrain(){
  const st=3, pts=[];
  for(let sx=-st;sx<=W+st;sx+=st){const wx=cam.x+(sx-W/2)/cam.s; pts.push([sx,wx,terrain(wx)]);}
  ctx.save();
  ctx.beginPath(); ctx.moveTo(-st,H+10);
  for(const [sx,,t] of pts) ctx.lineTo(sx,Y(t));
  ctx.lineTo(W+st,H+10); ctx.closePath(); ctx.clip();
  for(const [a,b,col] of BANDS){
    const y1=Math.max(-10,Y(b)), y2=Math.min(H+10,Y(a));
    if(y2<=y1) continue; ctx.fillStyle=col; ctx.fillRect(0,y1,W,y2-y1);
  }
  ctx.strokeStyle='rgba(92,72,40,.28)'; ctx.lineWidth=1;
  for(let i=1;i<BANDS.length;i++){const y=Y(BANDS[i][0]); if(y>-2&&y<H+2){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}}
  ctx.fillStyle='rgba(60,44,22,.12)';
  for(let wy=Math.ceil((cam.y-H/2/cam.s)/20)*20; Y(wy)>-10; wy+=20){ if(wy%40===0) continue; const y=Y(wy); if(y<H) ctx.fillRect(0,y,W,1);}
  ctx.restore();
  // water
  const wy=Y(WATER);
  ctx.fillStyle='#7fb6dc';
  for(const [sx,,t] of pts){ if(t<WATER){ ctx.fillRect(sx-st/2,wy,st+0.6,Y(t)-wy+1); } }
  ctx.fillStyle='rgba(233,246,255,.9)';
  for(const [sx,,t] of pts){ if(t<WATER) ctx.fillRect(sx-st/2,wy-1,st+0.6,Math.max(1.5,cam.s*0.25)); }
  // surface line
  ctx.beginPath(); let started=false;
  for(const [sx,,t] of pts){ if(t<WATER){started=false;continue;} const y=Y(t); if(!started){ctx.moveTo(sx,y);started=true;} else ctx.lineTo(sx,y); }
  ctx.strokeStyle='#5a8a44'; ctx.lineWidth=Math.max(2,cam.s*0.7); ctx.stroke();
}
function drawTrees(){
  if(cam.s<0.9) return;
  const l=cam.x-W/2/cam.s-20, r=cam.x+W/2/cam.s+20;
  for(let i=Math.floor(l/24);i<=Math.ceil(r/24);i++){
    const x=i*24+hash(i)*14;
    if((x>RWA.x0-260&&x<RWA.x1+260)||(x>RWB.x0-260&&x<RWB.x1+260)) continue;
    const t=terrain(x); if(t<WATER+0.5||hash(i*3.1)<0.25) continue;
    const h=(6+hash(i*7.7)*7)*cam.s, sx=X(x), sy=Y(t);
    if(sy>H+5||sy<-h) continue;
    ctx.strokeStyle='#5b4632'; ctx.lineWidth=Math.max(1,cam.s*0.4);
    ctx.beginPath(); ctx.moveTo(sx,sy); ctx.lineTo(sx,sy-h*0.45); ctx.stroke();
    if(t>150||hash(i*1.3)<0.3){
      ctx.fillStyle=hash(i*2.2)<0.5?'#3f6b3c':'#4c7a45';
      ctx.beginPath(); ctx.moveTo(sx,sy-h); ctx.lineTo(sx-h*0.28,sy-h*0.25); ctx.lineTo(sx+h*0.28,sy-h*0.25); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle=hash(i*2.2)<0.5?'#557f40':'#62904a';
      ctx.beginPath(); ctx.ellipse(sx,sy-h*0.66,h*0.3,h*0.36,0,0,Math.PI*2); ctx.fill();
    }
  }
}
function drawAirport(rw,t){
  const s=cam.s;
  if(X(rw.x1+300)<0||X(rw.x0-420)>W) return;
  const gy=Y(rw.elev), m=v=>v*s;
  // hangar
  const hx=X(rw.x0+170);
  ctx.fillStyle='#8592a1'; ctx.fillRect(hx,gy-m(10),m(44),m(10));
  ctx.beginPath(); ctx.ellipse(hx+m(22),gy-m(10),m(22),m(5),0,Math.PI,0); ctx.fill();
  ctx.fillStyle='#5e6a78'; ctx.fillRect(hx+m(8),gy-m(8),m(28),m(8));
  // tower
  const tx=X(rw.x0+430);
  ctx.fillStyle='#9aa6b3'; ctx.fillRect(tx-m(2.5),gy-m(20),m(5),m(20));
  ctx.fillStyle='#6d7a89'; ctx.fillRect(tx-m(5),gy-m(25),m(10),m(5));
  ctx.fillStyle='#2b3a4c'; ctx.fillRect(tx-m(4.6),gy-m(24.4),m(9.2),m(3.4));
  ctx.fillStyle='#4a5664'; ctx.fillRect(tx-m(5.6),gy-m(26.2),m(11.2),m(1.4));
  if(Math.floor(t*1.2)%2===0){ctx.fillStyle='#46e08a';ctx.beginPath();ctx.arc(tx,gy-m(27.2),Math.max(1.5,m(0.6)),0,7);ctx.fill();}
  // windsock
  const wx=X(rw.x0+90);
  ctx.strokeStyle='#cfd5db'; ctx.lineWidth=Math.max(1,m(0.3)); ctx.beginPath(); ctx.moveTo(wx,gy); ctx.lineTo(wx,gy-m(6)); ctx.stroke();
  for(let i=0;i<4;i++){ctx.fillStyle=i%2?'#f5f5f5':'#ff7a1a';ctx.fillRect(wx-m(1+i*0.9),gy-m(6),m(0.9),m(1.1-i*0.12));}
  // hold-short sign
  const hs=X(rw.x0-25);
  ctx.fillStyle='#d8282f'; ctx.fillRect(hs-m(2.4),gy-m(2.6),m(4.8),m(1.8));
  if(s>3){ctx.fillStyle='#fff';ctx.font=`700 ${Math.round(m(1.1))}px "B612 Mono",monospace`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('09-27',hs,gy-m(1.7));}
  // runway
  const th=Math.max(3,m(1.1));
  ctx.fillStyle='#3b4048'; ctx.fillRect(X(rw.x0),gy-1,(rw.x1-rw.x0)*s,th+1);
  ctx.fillStyle='#f2f2f2';
  for(let x=rw.x0+80;x<rw.x1-80;x+=50) ctx.fillRect(X(x),gy+th*0.3,m(28),Math.max(1,th*0.35));
  for(const e of [rw.x0+6,rw.x1-36]) for(let k=0;k<5;k++) ctx.fillRect(X(e+k*6),gy,m(3.6),Math.max(1.5,th*0.8));
  // edge lights
  const lr=Math.max(1.4,m(0.35));
  for(let x=rw.x0;x<=rw.x1;x+=60){ctx.fillStyle=x===rw.x0?'#3fe07a':x+60>rw.x1?'#ff4d4d':'#fff4c8';ctx.beginPath();ctx.arc(X(x),gy-lr,lr,0,7);ctx.fill();}
  // approach lights with sequenced flasher
  const seq=Math.floor(t*14)%14;
  for(let k=1;k<=10;k++){
    const ax=X(rw.x0-k*30), ay=gy+0;
    const gh=Y(ground(rw.x0-k*30));
    ctx.strokeStyle='#7c858f'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(ax,gh); ctx.lineTo(ax,gy-m(1.5)); ctx.stroke();
    const on=(10-k)===seq;
    ctx.fillStyle=on?'#ffffff':'rgba(255,250,220,.7)';
    ctx.beginPath(); ctx.arc(ax,gy-m(1.5),on?Math.max(3,m(1)):lr,0,7); ctx.fill();
    if(on){ctx.fillStyle='rgba(255,255,255,.25)';ctx.beginPath();ctx.arc(ax,gy-m(1.5),Math.max(8,m(3)),0,7);ctx.fill();}
  }
  // label
  const lx=X(rw.x0+430), ly=gy-m(30)-14;
  ctx.textAlign='center'; ctx.textBaseline='bottom';
  ctx.font='700 13px "B612 Mono",monospace';
  const t1=`${rw.code} · ${rw.name}`, t2=`ELEV ${Math.round(rw.elev*FT)} FT · RWY 09/27 · 900 M`;
  const bw=Math.max(ctx.measureText(t1).width,ctx.measureText(t2).width*0.8)+16;
  ctx.fillStyle='rgba(255,255,255,.82)'; rr(lx-bw/2,ly-36,bw,38,5); ctx.fill();
  ctx.strokeStyle='#1f4f9a'; ctx.lineWidth=1.5; ctx.stroke();
  ctx.fillStyle='#1f4f9a'; ctx.fillText(t1,lx,ly-17);
  ctx.font='400 10px "B612 Mono",monospace'; ctx.fillText(t2,lx,ly-3);
}
function papiWhites(){
  const ang=Math.atan2(P.y+1.2-RWB.elev,AIM-P.x)/DEG;
  return [2.5,2.83,3.17,3.5].map(a=>ang>a);
}
function drawPAPI(){
  const sx=X(AIM-14); if(sx<-40||sx>W+40) return;
  const gy=Y(RWB.elev), wh=P.x<AIM?papiWhites():[false,false,false,false], s=cam.s;
  for(let i=0;i<4;i++){
    const x=X(AIM-24+i*5);
    ctx.fillStyle='#2e3238'; ctx.fillRect(x-Math.max(3,s*1.2),gy-Math.max(4,s*1.4),Math.max(6,s*2.4),Math.max(4,s*1.4));
    ctx.fillStyle=wh[i]?'#ffffff':'#ff3b3b';
    ctx.beginPath(); ctx.arc(x,gy-Math.max(2,s*0.7),Math.max(2,s*0.55),0,7); ctx.fill();
  }
}
function drawRoute(){
  const pts=rings.map(r=>[r.x,r.y]).concat([[AIM,RWB.elev+2]]);
  pts.unshift([RWA.x1,RWA.elev+60]);
  ctx.save(); ctx.setLineDash([10,8]); ctx.strokeStyle='rgba(212,58,160,.35)'; ctx.lineWidth=2;
  ctx.beginPath(); pts.forEach(([x,y],i)=>{i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y));}); ctx.stroke(); ctx.restore();
}
function drawRings(front,t){
  const nr=rings.find(r=>r.st===0);
  for(const r of rings){
    const sx=X(r.x), sy=Y(r.y), ry=RING_R*cam.s, rx=Math.max(4,4*cam.s);
    if(sx<-60||sx>W+60||sy<-ry-40||sy>H+ry+40) continue;
    const col=r.st===1?'rgba(63,210,122,.55)':r.st===-1?'rgba(255,77,77,.4)':'#d0279a';
    ctx.lineWidth=Math.max(3,1.6*cam.s); ctx.strokeStyle=col;
    ctx.beginPath();
    if(front) ctx.ellipse(sx,sy,rx,ry,0,Math.PI/2,Math.PI*1.5); else ctx.ellipse(sx,sy,rx,ry,0,-Math.PI/2,Math.PI/2);
    ctx.stroke();
    if(!front){
      if(r===nr&&!RM){const p=(Math.sin(t*5)+1)/2; ctx.strokeStyle=`rgba(255,120,210,${0.15+0.25*p})`; ctx.lineWidth=Math.max(6,3*cam.s); ctx.beginPath(); ctx.ellipse(sx,sy,rx+6,ry+6,0,0,Math.PI*2); ctx.stroke();}
      ctx.fillStyle=r.st===0?'#ffffff':'rgba(255,255,255,.6)'; ctx.font='700 12px "B612 Mono",monospace'; ctx.textAlign='center'; ctx.textBaseline='bottom';
      ctx.fillText(String(r.n),sx,sy-ry-6);
    }
  }
}
function drawParts(){
  for(const q of parts){
    const a=q.alpha*(q.life/q.max); const sx=X(q.x), sy=Y(q.y), r=Math.max(1.5,q.size*cam.s);
    if(sx<-r||sx>W+r||sy<-r||sy>H+r) continue;
    ctx.globalAlpha=a; ctx.fillStyle=q.col; ctx.beginPath(); ctx.arc(sx,sy,r,0,7); ctx.fill();
  }
  ctx.globalAlpha=1;
}
function drawPlane(t){
  const p=P, ps=plScale(), sx=X(p.x), sy=Y(p.y), ch=p.dead;
  ctx.save(); ctx.translate(sx,sy); ctx.rotate(-p.th); ctx.scale(ps,-ps); ctx.translate(0,1.55);
  const lw=1.1/ps; ctx.lineWidth=lw; ctx.lineJoin='round';
  const fus=ch?'#3b3836':'#f3f5f7', edge=ch?'#1c1a19':'#2b3440', blue=ch?'#2a2826':'#1f4f9a', mag=ch?'#2a2826':'#c8238f';
  // gear
  const gl=p.gearPos;
  if(gl>0.02){
    ctx.strokeStyle='#4a525c'; ctx.lineWidth=0.14;
    for(const gx of [0.1,3.0]){ ctx.beginPath(); ctx.moveTo(gx,-0.3); ctx.lineTo(gx,-0.3-0.95*gl); ctx.stroke(); }
    ctx.fillStyle='#1d2228';
    for(const gx of [0.1,3.0]){ ctx.beginPath(); ctx.arc(gx,-0.3-0.95*gl,0.3*Math.max(0.4,gl),0,7); ctx.fill(); }
    ctx.fillStyle='#8a939d'; for(const gx of [0.1,3.0]){ ctx.beginPath(); ctx.arc(gx,-0.3-0.95*gl,0.11*Math.max(0.4,gl),0,7); ctx.fill(); }
    ctx.lineWidth=lw;
  }
  // far stabilizer
  ctx.fillStyle=ch?'#2b2927':'#c9d0d8'; ctx.beginPath(); ctx.ellipse(-3.85,0.45,0.8,0.09,0,0,7); ctx.fill();
  // fuselage
  ctx.beginPath();
  ctx.moveTo(4.3,0.05); ctx.quadraticCurveTo(4.2,0.55,3.8,0.62); ctx.lineTo(2.7,0.76); ctx.lineTo(1.9,1.34); ctx.lineTo(-0.25,1.34);
  ctx.quadraticCurveTo(-2.2,1.0,-3.9,0.56); ctx.lineTo(-4.35,0.52); ctx.lineTo(-4.35,0.26); ctx.lineTo(-3.0,0.06); ctx.lineTo(-0.6,-0.35);
  ctx.lineTo(2.4,-0.35); ctx.quadraticCurveTo(4.0,-0.3,4.3,0.05); ctx.closePath();
  ctx.fillStyle=fus; ctx.fill(); ctx.strokeStyle=edge; ctx.stroke();
  // stripe
  ctx.fillStyle=blue; ctx.beginPath(); ctx.moveTo(4.05,0.3); ctx.lineTo(-4.3,0.44); ctx.lineTo(-4.3,0.33); ctx.lineTo(4.1,0.16); ctx.closePath(); ctx.fill();
  ctx.fillStyle=mag; ctx.beginPath(); ctx.moveTo(4.08,0.13); ctx.lineTo(-4.3,0.3); ctx.lineTo(-4.3,0.27); ctx.lineTo(4.1,0.08); ctx.closePath(); ctx.fill();
  // windows
  ctx.fillStyle=ch?'#151515':'#2b3a4c';
  ctx.beginPath(); ctx.moveTo(2.58,0.82); ctx.lineTo(1.93,1.27); ctx.lineTo(1.5,1.27); ctx.lineTo(1.5,0.82); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(1.36,0.82); ctx.lineTo(1.36,1.27); ctx.lineTo(0.0,1.27); ctx.lineTo(-0.35,0.86); ctx.closePath(); ctx.fill();
  if(!ch){ctx.fillStyle='rgba(180,215,240,.35)'; ctx.beginPath(); ctx.moveTo(2.3,0.86); ctx.lineTo(1.9,1.15); ctx.lineTo(1.75,1.15); ctx.lineTo(2.1,0.86); ctx.closePath(); ctx.fill();}
  // fin
  ctx.beginPath(); ctx.moveTo(-2.85,1.02); ctx.lineTo(-3.85,2.25); ctx.lineTo(-4.45,2.25); ctx.lineTo(-4.32,0.52); ctx.closePath();
  ctx.fillStyle=fus; ctx.fill(); ctx.strokeStyle=edge; ctx.stroke();
  ctx.fillStyle=mag; ctx.beginPath(); ctx.moveTo(-3.73,2.1); ctx.lineTo(-3.85,2.25); ctx.lineTo(-4.45,2.25); ctx.lineTo(-4.43,2.0); ctx.closePath(); ctx.fill();
  // beacon
  if(!ch&&Math.floor(t*1.4)%2===0){ctx.fillStyle='#ff2d2d'; ctx.beginPath(); ctx.arc(-4.15,2.32,0.12,0,7); ctx.fill(); ctx.fillStyle='rgba(255,45,45,.25)'; ctx.beginPath(); ctx.arc(-4.15,2.32,0.45,0,7); ctx.fill();}
  // near stabilizer
  ctx.fillStyle=ch?'#2b2927':'#e3e8ed'; ctx.beginPath(); ctx.ellipse(-3.8,0.42,0.85,0.1,0,0,7); ctx.fill(); ctx.strokeStyle=edge; ctx.stroke();
  // wing root
  ctx.beginPath(); ctx.moveTo(1.15,-0.25); ctx.bezierCurveTo(1.1,-0.02,0.4,0.04,-0.55,-0.16); ctx.lineTo(-0.55,-0.31); ctx.bezierCurveTo(0.2,-0.4,1.0,-0.4,1.15,-0.25); ctx.closePath();
  ctx.fillStyle=ch?'#2f2c2a':'#d5dbe2'; ctx.fill(); ctx.strokeStyle=edge; ctx.stroke();
  // flap
  ctx.save(); ctx.translate(-0.55,-0.235); ctx.rotate(p.flapPos*15*DEG);
  ctx.beginPath(); ctx.moveTo(0,0.07); ctx.lineTo(-0.62,0.0); ctx.lineTo(-0.62,-0.035); ctx.lineTo(0,-0.075); ctx.closePath();
  ctx.fillStyle=ch?'#2f2c2a':'#c3cad3'; ctx.fill(); ctx.strokeStyle=edge; ctx.stroke(); ctx.restore();
  // registration
  if(ps>5&&!ch){ctx.save(); ctx.scale(1,-1); ctx.fillStyle=blue; ctx.font='700 0.36px "B612 Mono",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('TC-UZM',-2.3,-0.72); ctx.restore();}
  // propeller
  ctx.fillStyle=ch?'#222':'#3a414a'; ctx.beginPath(); ctx.ellipse(4.3,0.07,0.16,0.2,0,0,7); ctx.fill();
  const r=rpm();
  if(r>0){
    const a=0.18+0.25*P.thr; ctx.fillStyle=`rgba(210,218,226,${a})`; ctx.beginPath(); ctx.ellipse(4.42,0.07,0.07,1.0,0,0,7); ctx.fill();
    ctx.strokeStyle=`rgba(40,46,54,${0.35-0.2*P.thr})`; ctx.lineWidth=0.08; const ang=t*r*0.1; const L=Math.cos(ang)*0.95;
    ctx.beginPath(); ctx.moveTo(4.42,0.07-L); ctx.lineTo(4.42,0.07+L); ctx.stroke();
  } else if(!ch){ ctx.strokeStyle='#2d333a'; ctx.lineWidth=0.08; ctx.beginPath(); ctx.moveTo(4.42,-0.75); ctx.lineTo(4.42,0.9); ctx.stroke(); }
  ctx.restore();
}

/* ---------- HUD ---------- */
const F=(px,b)=>`${b?'700 ':''}${Math.round(px*10)/10}px "B612 Mono",ui-monospace,Menlo,monospace`;
function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
const PANEL='rgba(8,14,22,.74)', LINE='rgba(70,95,125,.7)';

function layout(){
  const hs=clamp(Math.min(W/980,H/680),0.72,1.1);
  const L=safe.l+12, R=W-safe.r-12, T=safe.t+12, B=H-safe.b-12;
  const narrow=W<680, touchOn=IS_TOUCH;
  const mission={x:L,y:T,w:narrow?Math.min(250*hs,W-L-safe.r-190):230*hs,h:60*hs};
  mission.w=Math.max(mission.w,170);
  const mm=narrow?{x:L,y:T+mission.h+8,w:R-L,h:44*hs}:{x:R-280*hs,y:T+42,w:280*hs,h:72*hs};
  const att=narrow?{cx:W/2,cy:mm.y+mm.h+12+40*hs,r:38*hs}:{cx:W/2,cy:T+54*hs,r:48*hs};
  let tapeH=Math.min(270*hs,H*(touchOn&&!narrow?0.36:0.42));
  let tapeY=touchOn&&!narrow?H*0.44-tapeH/2:H*0.5-tapeH/2;
  if(narrow) tapeY=Math.max(att.cy+att.r+70*hs,tapeY);
  const spd={x:L,y:tapeY,w:66*hs,h:tapeH};
  const alt={x:R-96*hs,y:tapeY,w:78*hs,h:tapeH};
  const vsi={x:R-14*hs,y:tapeY,w:14*hs,h:tapeH};
  const sw=Math.min(410*hs,R-L), sh=60*hs;
  const sysY=(touchOn&&(narrow||W<760))?H-safe.b-150-sh:B-sh;
  const sys={x:W/2-sw/2,y:sysY,w:sw,h:sh};
  return {hs,L,R,T,B,narrow,mission,mm,att,spd,alt,vsi,sys};
}

function drawSpeed(r,kt,trend,hs){
  const {x,y,w,h}=r, cy=y+h/2, ppk=3.0*hs, yk=k=>cy-(k-kt)*ppk, bx=x+w-8*hs;
  ctx.save(); rr(x,y,w,h,6*hs); ctx.fillStyle=PANEL; ctx.fill(); ctx.clip();
  const band=(a,b,col,off)=>{const y1=yk(b),y2=yk(a);ctx.fillStyle=col;ctx.fillRect(bx+off,y1,3*hs,y2-y1);};
  band(46,85,'#f4f6f8',0); band(52,130,'#3fd27a',3.6*hs); band(130,163,'#f2b33d',3.6*hs);
  ctx.fillStyle='#ff4d4d'; ctx.fillRect(bx-2*hs,yk(163)-1.5*hs,10*hs,3*hs);
  ctx.strokeStyle='rgba(232,238,245,.85)'; ctx.fillStyle='#e8eef5'; ctx.lineWidth=1;
  ctx.font=F(12*hs); ctx.textAlign='right'; ctx.textBaseline='middle';
  const k0=Math.floor((kt-h/2/ppk)/5)*5, k1=kt+h/2/ppk;
  for(let k=Math.max(0,k0);k<=k1;k+=5){
    const yy=yk(k), big=k%10===0;
    ctx.beginPath(); ctx.moveTo(bx-1,yy); ctx.lineTo(bx-1-(big?9:5)*hs,yy); ctx.stroke();
    if(big&&k>=20) ctx.fillText(String(k),bx-13*hs,yy);
  }
  ctx.font=F(9*hs,true); ctx.textAlign='left'; ctx.fillStyle='#46d2e8';
  for(const [k,l] of [[VR,'R'],[VREF,'REF']]){const yy=yk(k); ctx.fillText(l,x+3*hs,yy); ctx.fillRect(bx-3*hs,yy-1,5*hs,2);}
  if(Math.abs(trend)>1){ctx.strokeStyle='#d43aa0';ctx.lineWidth=3*hs;ctx.beginPath();ctx.moveTo(bx-1.5*hs,cy);ctx.lineTo(bx-1.5*hs,cy-trend*ppk);ctx.stroke();}
  ctx.restore();
  ctx.strokeStyle=LINE; ctx.lineWidth=1; rr(x,y,w,h,6*hs); ctx.stroke();
  const bh=28*hs; ctx.fillStyle='#04080c'; ctx.strokeStyle='#e8eef5'; ctx.lineWidth=1.3;
  ctx.beginPath(); ctx.moveTo(x+1,cy-bh/2); ctx.lineTo(x+w-15*hs,cy-bh/2); ctx.lineTo(x+w-5*hs,cy); ctx.lineTo(x+w-15*hs,cy+bh/2); ctx.lineTo(x+1,cy+bh/2); ctx.closePath(); ctx.fill(); ctx.stroke();
  const over=kt>VNE-3, low=kt<50&&!P.onGround;
  ctx.fillStyle=over||low?'#ff4d4d':'#ffffff'; ctx.font=F(17*hs,true); ctx.textAlign='right'; ctx.textBaseline='middle';
  ctx.fillText(String(Math.max(0,Math.round(kt))),x+w-17*hs,cy+1);
  ctx.fillStyle='#8fa3b8'; ctx.font=F(9.5*hs,true); ctx.textAlign='left'; ctx.textBaseline='bottom'; ctx.fillText('IAS KT',x,y-4);
}
function drawAlt(r,v,ft,gft,fpm,hs){
  const {x,y,w,h}=r, cy=y+h/2, ppf=0.3*hs, yf=f=>cy-(f-ft)*ppf;
  ctx.save(); rr(x,y,w,h,6*hs); ctx.fillStyle=PANEL; ctx.fill(); ctx.clip();
  const gy=yf(gft); if(gy<y+h){ctx.fillStyle='rgba(150,98,48,.55)';ctx.fillRect(x,gy,w,y+h-gy); ctx.strokeStyle='#f2b33d'; ctx.lineWidth=2*hs; ctx.beginPath(); ctx.moveTo(x,gy); ctx.lineTo(x+w,gy); ctx.stroke();}
  ctx.strokeStyle='rgba(232,238,245,.85)'; ctx.fillStyle='#e8eef5'; ctx.lineWidth=1; ctx.font=F(11.5*hs); ctx.textAlign='left'; ctx.textBaseline='middle';
  const f0=Math.floor((ft-h/2/ppf)/20)*20, f1=ft+h/2/ppf;
  for(let f=f0;f<=f1;f+=20){const yy=yf(f), big=f%100===0; ctx.beginPath(); ctx.moveTo(x+1,yy); ctx.lineTo(x+1+(big?9:5)*hs,yy); ctx.stroke(); if(big) ctx.fillText(String(f),x+13*hs,yy);}
  ctx.restore();
  ctx.strokeStyle=LINE; ctx.lineWidth=1; rr(x,y,w,h,6*hs); ctx.stroke();
  const bh=28*hs; ctx.fillStyle='#04080c'; ctx.strokeStyle='#e8eef5'; ctx.lineWidth=1.3;
  ctx.beginPath(); ctx.moveTo(x+w-1,cy-bh/2); ctx.lineTo(x+12*hs,cy-bh/2); ctx.lineTo(x+2*hs,cy); ctx.lineTo(x+12*hs,cy+bh/2); ctx.lineTo(x+w-1,cy+bh/2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#fff'; ctx.font=F(15*hs,true); ctx.textAlign='right'; ctx.textBaseline='middle'; ctx.fillText(String(Math.round(ft)),x+w-6*hs,cy+1);
  ctx.fillStyle='#8fa3b8'; ctx.font=F(9.5*hs,true); ctx.textAlign='left'; ctx.textBaseline='bottom'; ctx.fillText('ALT FT',x,y-4);
  const agl=ft-gft;
  if(agl<2500){
    const ty=y+h+6*hs, th=22*hs;
    ctx.fillStyle=PANEL; rr(x,ty,w,th,5*hs); ctx.fill(); ctx.strokeStyle=LINE; ctx.stroke();
    ctx.fillStyle=agl<200?'#f2b33d':'#3fd27a'; ctx.font=F(11.5*hs,true); ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(`RA ${Math.max(0,Math.round(agl))}`,x+w/2,ty+th/2+1);
  }
  // VSI
  const vx=v.x, vw=v.w, vc=v.y+v.h/2, sc=(v.h/2-8*hs)/2000;
  ctx.fillStyle=PANEL; rr(vx,v.y,vw,v.h,4*hs); ctx.fill(); ctx.strokeStyle=LINE; ctx.stroke();
  ctx.strokeStyle='rgba(232,238,245,.6)'; ctx.lineWidth=1;
  for(const f of [-2000,-1000,-500,0,500,1000,2000]){const yy=vc-f*sc; ctx.beginPath(); ctx.moveTo(vx+2,yy); ctx.lineTo(vx+(f%1000===0?vw-2:vw*0.5),yy); ctx.stroke();}
  const fv=clamp(fpm,-2000,2000), py=vc-fv*sc;
  ctx.strokeStyle=fpm<-650&&!P.onGround?'#f2b33d':'#46d2e8'; ctx.lineWidth=3*hs; ctx.beginPath(); ctx.moveTo(vx+vw/2,vc); ctx.lineTo(vx+vw/2,py); ctx.stroke();
  ctx.fillStyle=ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(vx-1,py); ctx.lineTo(vx+vw+1,py-4*hs); ctx.lineTo(vx+vw+1,py+4*hs); ctx.closePath(); ctx.fill();
  if(Math.abs(fpm)>=50){ctx.font=F(10*hs,true); ctx.textAlign='right'; ctx.textBaseline=fpm>0?'bottom':'top'; ctx.fillText(String(Math.round(fpm/10)*10),vx+vw,fpm>0?v.y-3:v.y+v.h+3);}
}
function drawAtt(a,hs){
  const {cx,cy,r}=a, th=P.th, inv=Math.cos(th)<0;
  const pd=Math.atan2(Math.sin(th),Math.abs(Math.cos(th)))/DEG;
  const gd=P.A?(inv?null:P.A.gam/DEG):0;
  const ppd=r/22;
  ctx.save(); ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.clip();
  ctx.translate(cx,cy); if(inv) ctx.rotate(Math.PI);
  const hy=pd*ppd;
  ctx.fillStyle='#2f78c4'; ctx.fillRect(-r,-r*3,r*2,r*3+hy);
  ctx.fillStyle='#8a5a2b'; ctx.fillRect(-r,hy,r*2,r*3);
  ctx.strokeStyle='#fff'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(-r,hy); ctx.lineTo(r,hy); ctx.stroke();
  ctx.lineWidth=1; ctx.fillStyle='#fff'; ctx.font=F(8.5*hs); ctx.textBaseline='middle';
  for(let d=-30;d<=30;d+=5){ if(!d) continue; const yy=hy-d*ppd; const L=(d%10===0?14:7)*hs; ctx.beginPath(); ctx.moveTo(-L,yy); ctx.lineTo(L,yy); ctx.stroke(); if(d%10===0){ctx.textAlign='left'; ctx.fillText(String(Math.abs(d)),L+3,yy);} }
  ctx.restore();
  if(gd!==null&&P.A&&P.A.v>8){
    const fy=cy+(pd-gd)*ppd;
    if(Math.abs(fy-cy)<r-6){
      ctx.strokeStyle='#3fd27a'; ctx.lineWidth=2*hs;
      ctx.beginPath(); ctx.arc(cx,fy,4.5*hs,0,7); ctx.moveTo(cx-4.5*hs,fy); ctx.lineTo(cx-11*hs,fy); ctx.moveTo(cx+4.5*hs,fy); ctx.lineTo(cx+11*hs,fy); ctx.moveTo(cx,fy-4.5*hs); ctx.lineTo(cx,fy-9*hs); ctx.stroke();
    }
  }
  ctx.strokeStyle='#f2b33d'; ctx.lineWidth=3*hs;
  ctx.beginPath(); ctx.moveTo(cx-r*0.62,cy); ctx.lineTo(cx-r*0.24,cy); ctx.lineTo(cx-r*0.16,cy+5*hs); ctx.moveTo(cx+r*0.62,cy); ctx.lineTo(cx+r*0.24,cy); ctx.lineTo(cx+r*0.16,cy+5*hs); ctx.stroke();
  ctx.fillStyle='#f2b33d'; ctx.fillRect(cx-2*hs,cy-2*hs,4*hs,4*hs);
  ctx.strokeStyle='rgba(232,238,245,.8)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.stroke();
  if(inv){ctx.fillStyle='#f2b33d'; ctx.font=F(9*hs,true); ctx.textAlign='center'; ctx.textBaseline='top'; ctx.fillText('INV',cx,cy+r*0.45);}
  // PAPI repeater
  if(P.x<AIM&&AIM-P.x<4500&&P.x>RWB.x0-4500){
    const wh=papiWhites(), bx=cx+r+14*hs, by=cy-6*hs;
    ctx.fillStyle=PANEL; rr(bx-6*hs,by-14*hs,62*hs,34*hs,5*hs); ctx.fill();
    ctx.fillStyle='#8fa3b8'; ctx.font=F(8*hs,true); ctx.textAlign='left'; ctx.textBaseline='top'; ctx.fillText('PAPI',bx,by-11*hs);
    for(let i=0;i<4;i++){ctx.fillStyle=wh[i]?'#ffffff':'#ff3b3b'; ctx.beginPath(); ctx.arc(bx+5*hs+i*13*hs,by+9*hs,4.5*hs,0,7); ctx.fill();}
  }
}
function drawSys(r,hs){
  const p=P,A=p.A;
  ctx.fillStyle=PANEL; rr(r.x,r.y,r.w,r.h,8*hs); ctx.fill(); ctx.strokeStyle=LINE; ctx.lineWidth=1; ctx.stroke();
  const cw=r.w/5, mid=i=>r.x+cw*(i+0.5), vy=r.y+r.h*0.64;
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ['THR','RPM','FLAPS','GEAR','AoA'].forEach((t,i)=>{ctx.fillStyle='#8fa3b8';ctx.font=F(9*hs,true);ctx.fillText(t,mid(i),r.y+12*hs); if(i){ctx.strokeStyle='rgba(70,95,125,.45)';ctx.beginPath();ctx.moveTo(r.x+cw*i,r.y+8*hs);ctx.lineTo(r.x+cw*i,r.y+r.h-8*hs);ctx.stroke();}});
  const bw=cw-22*hs, bx=mid(0)-bw/2, by=r.y+24*hs, bh=8*hs;
  ctx.fillStyle='rgba(70,95,125,.4)'; ctx.fillRect(bx,by,bw,bh); ctx.fillStyle='#46d2e8'; ctx.fillRect(bx,by,bw*p.thr,bh);
  ctx.fillStyle='#e8eef5'; ctx.font=F(11*hs,true); ctx.fillText(`${Math.round(p.thr*100)}%`,mid(0),r.y+r.h-12*hs);
  const rp=rpm(); ctx.fillStyle=rp>=2000?'#3fd27a':'#e8eef5'; ctx.font=F(15*hs,true); ctx.fillText(String(Math.round(rp/10)*10),mid(1),vy);
  const tr=Math.abs(p.flapPos-p.flaps)>0.02; ctx.fillStyle=tr?'#46d2e8':(p.flaps&&A&&A.v*KT>VFE?'#f2b33d':'#e8eef5'); ctx.font=F(15*hs,true); ctx.fillText(['UP','15°','30°'][p.flaps],mid(2),vy);
  const s=9*hs, gc=mid(3), gy1=r.y+22*hs, gy2=r.y+36*hs;
  const gcol=p.gearPos>=0.999?'#3fd27a':p.gearPos>0.001?'#ff4d4d':null;
  for(const [gx,gy] of [[gc-s/2,gy1],[gc-s*1.6,gy2],[gc+s*0.6,gy2]]){ if(gcol){ctx.fillStyle=gcol;ctx.fillRect(gx,gy,s,s);} else {ctx.strokeStyle='#5c7088';ctx.lineWidth=1;ctx.strokeRect(gx+0.5,gy+0.5,s-1,s-1);} }
  if(!gcol){ctx.fillStyle='#8fa3b8';ctx.font=F(9*hs,true);ctx.fillText('UP',gc,r.y+r.h-9*hs);}
  const ar=A?clamp(A.a/A.as,0,1.15):0, ab=cw-22*hs, ax=mid(4)-ab/2;
  ctx.fillStyle='rgba(70,95,125,.4)'; ctx.fillRect(ax,by,ab,bh);
  ctx.fillStyle=ar<0.75?'#3fd27a':ar<0.92?'#f2b33d':'#ff4d4d'; ctx.fillRect(ax,by,ab*Math.min(1,Math.max(0,ar)),bh);
  if(input.brake){ctx.fillStyle='#f2b33d';ctx.font=F(11*hs,true);ctx.fillText('BRK',mid(4),r.y+r.h-12*hs);}
  else{ctx.fillStyle='#e8eef5';ctx.font=F(11*hs,true);ctx.fillText(A?`${Math.round(A.a/DEG)}°`:'0°',mid(4),r.y+r.h-12*hs);}
}
function fmtT(s){s=Math.max(0,Math.floor(s));return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;}
function drawMission(r,hs){
  ctx.fillStyle=PANEL; rr(r.x,r.y,r.w,r.h,7*hs); ctx.fill(); ctx.strokeStyle=LINE; ctx.lineWidth=1; ctx.stroke();
  const px=r.x+10*hs;
  ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.font=F(10*hs,true); ctx.fillStyle='#7fb0ff'; ctx.fillText('LTZA → LTZB',px,r.y+12*hs);
  ctx.textAlign='right'; ctx.fillStyle='#e8eef5'; ctx.fillText(fmtT(P.time),r.x+r.w-10*hs,r.y+12*hs);
  rings.forEach((g,i)=>{const cx=px+5*hs+i*14*hs, cy=r.y+29*hs; ctx.beginPath(); ctx.arc(cx,cy,4.5*hs,0,7);
    if(g.st===1){ctx.fillStyle='#3fd27a';ctx.fill();} else if(g.st===-1){ctx.fillStyle='#ff4d4d';ctx.fill();} else {ctx.strokeStyle='#d43aa0';ctx.lineWidth=1.6*hs;ctx.stroke();}});
  const passed=rings.filter(g=>g.st===1).length;
  ctx.textAlign='right'; ctx.fillStyle='#8fa3b8'; ctx.font=F(9.5*hs,true); ctx.fillText(`${passed}/7`,r.x+r.w-10*hs,r.y+29*hs);
  const nr=rings.find(g=>g.st===0);
  ctx.textAlign='left'; ctx.font=F(10*hs,true);
  if(nr){ctx.fillStyle='#ff7fcf'; ctx.fillText(`HALKA ${nr.n} · ${Math.max(0,(nr.x-P.x)/1000).toFixed(1)} KM`,px,r.y+47*hs);}
  else {ctx.fillStyle='#7fb0ff'; ctx.fillText(`LTZB RWY 09 · ${Math.max(0,(AIM-P.x)/NM).toFixed(1)} NM`,px,r.y+47*hs);}
}
let mmPts=null; const MM={x0:-400,x1:7700,ym:340};
function drawMini(r,hs){
  if(!mmPts){mmPts=[];for(let i=0;i<=220;i++){const x=MM.x0+(MM.x1-MM.x0)*i/220;mmPts.push([x,ground(x)]);}}
  ctx.fillStyle=PANEL; rr(r.x,r.y,r.w,r.h,7*hs); ctx.fill(); ctx.strokeStyle=LINE; ctx.lineWidth=1; ctx.stroke();
  const fx=x=>r.x+6+(x-MM.x0)/(MM.x1-MM.x0)*(r.w-12), fy=y=>r.y+r.h-5-clamp(y,0,MM.ym)/MM.ym*(r.h-14);
  ctx.save(); rr(r.x,r.y,r.w,r.h,7*hs); ctx.clip();
  ctx.beginPath(); ctx.moveTo(fx(MM.x0),r.y+r.h); for(const [x,y] of mmPts) ctx.lineTo(fx(x),fy(y)); ctx.lineTo(fx(MM.x1),r.y+r.h); ctx.closePath();
  ctx.fillStyle='rgba(167,200,140,.35)'; ctx.fill(); ctx.strokeStyle='#a7c88c'; ctx.lineWidth=1; ctx.stroke();
  ctx.setLineDash([3,3]); ctx.strokeStyle='rgba(255,255,255,.45)'; ctx.beginPath(); ctx.moveTo(fx(AIM),fy(RWB.elev)); ctx.lineTo(fx(AIM-2200),fy(RWB.elev+2200*Math.tan(GS))); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle='#7fb0ff'; ctx.lineWidth=3; for(const w of [RWA,RWB]){ctx.beginPath();ctx.moveTo(fx(w.x0),fy(w.elev));ctx.lineTo(fx(w.x1),fy(w.elev));ctx.stroke();}
  for(const g of rings){ctx.beginPath();ctx.arc(fx(g.x),fy(g.y),2.6*hs,0,7);ctx.fillStyle=g.st===1?'#3fd27a':g.st===-1?'#ff4d4d':'#d43aa0';ctx.fill();}
  const pxp=fx(P.x), pyp=fy(P.y);
  ctx.save(); ctx.translate(pxp,pyp); ctx.rotate(-P.th); ctx.fillStyle='#fff'; ctx.beginPath(); ctx.moveTo(6*hs,0); ctx.lineTo(-4*hs,-3.5*hs); ctx.lineTo(-4*hs,3.5*hs); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.restore();
  ctx.fillStyle='#8fa3b8'; ctx.font=F(8.5*hs,true); ctx.textBaseline='top'; ctx.textAlign='left'; ctx.fillText('PROFİL',r.x+7,r.y+4);
}
function drawEdgeArrow(wx,wy,label,Lo){
  const sx=X(wx), sy=Y(wy), m=46;
  if(sx>m&&sx<W-m&&sy>m&&sy<H-m) return;
  const cx=W/2, cy=H/2, dx=sx-cx, dy=sy-cy;
  const mx=Math.max(m,W/2-Math.min(W/2-Lo.spd.x-Lo.spd.w,Lo.alt.x-W/2)+50);
  const k=Math.min((W/2-mx)/Math.max(1e-6,Math.abs(dx)),(H/2-m)/Math.max(1e-6,Math.abs(dy)));
  const ex=cx+dx*k, ey=cy+dy*k, a=Math.atan2(dy,dx);
  ctx.save(); ctx.translate(ex,ey); ctx.rotate(a); ctx.fillStyle='#d43aa0'; ctx.strokeStyle='rgba(255,255,255,.8)'; ctx.lineWidth=1.5;
  ctx.beginPath(); ctx.moveTo(14,0); ctx.lineTo(-8,-9); ctx.lineTo(-3,0); ctx.lineTo(-8,9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.font='700 11px "B612 Mono",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle';
  const lx=ex-Math.cos(a)*30, ly=ey-Math.sin(a)*22; const tw=ctx.measureText(label).width+10;
  ctx.fillStyle='rgba(8,14,22,.7)'; rr(lx-tw/2,ly-9,tw,18,4); ctx.fill(); ctx.fillStyle='#ffd0ee'; ctx.fillText(label,lx,ly+1);
}
function drawHUD(w,t){
  const Lo=layout(), hs=Lo.hs, p=P, A=p.A||aero(p);
  const kt=A.v*KT, ft=p.y*FT, gft=ground(p.x)*FT, fpm=p.onGround?0:p.vy*FPM;
  const nr=rings.find(g=>g.st===0);
  if(nr) drawEdgeArrow(nr.x,nr.y,`HALKA ${nr.n}`,Lo); else drawEdgeArrow(AIM,RWB.elev,'LTZB',Lo);
  drawMission(Lo.mission,hs); drawMini(Lo.mm,hs); drawAtt(Lo.att,hs);
  drawSpeed(Lo.spd,kt,p.acc*6*KT,hs); drawAlt(Lo.alt,Lo.vsi,ft,gft,fpm,hs); drawSys(Lo.sys,hs);
  const flash=RM||Math.floor(t*3)%2===0, list=[];
  if(w.pull) list.push(['PULL UP','#ff4d4d',true]);
  if(w.stall) list.push(['STALL','#ff4d4d',true]);
  if(w.gear) list.push(['GEAR','#f2b33d',false]);
  if(w.vfe) list.push(['VFE','#f2b33d',false]);
  if(w.vle) list.push(['VLE','#f2b33d',false]);
  let ay=Lo.att.cy+Lo.att.r+12*hs;
  if(list.length){
    ctx.font=F(13*hs,true); const pad=10*hs, gap=8*hs, bh=24*hs;
    const ws=list.map(([s])=>ctx.measureText(s).width+pad*2), tot=ws.reduce((a,b)=>a+b,0)+gap*(list.length-1);
    let x=W/2-tot/2;
    list.forEach(([s,c,f],i)=>{const on=!f||flash; ctx.fillStyle=on?c:'rgba(8,14,22,.75)'; rr(x,ay,ws[i],bh,4*hs); ctx.fill(); ctx.strokeStyle=c; ctx.lineWidth=1.5; ctx.stroke();
      ctx.fillStyle=on?'#0b0f14':c; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(s,x+ws[i]/2,ay+bh/2+1); x+=ws[i]+gap;});
  }
  ay+=34*hs;
  toasts.forEach((o,i)=>{
    const a=Math.min(1,o.life/0.5, (o.max-o.life)/0.2+0.2);
    ctx.globalAlpha=clamp(a,0,1); ctx.font=F(13*hs,true); const tw=ctx.measureText(o.t).width+22*hs, th=26*hs, y=ay+i*(th+6*hs);
    ctx.fillStyle='rgba(8,14,22,.78)'; rr(W/2-tw/2,y,tw,th,13*hs); ctx.fill(); ctx.fillStyle=o.col; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(o.t,W/2,y+th/2+1);
  });
  ctx.globalAlpha=1;
}

/* ---------- Hints ---------- */
function hints(){
  const p=P,h=p.hints,agl=p.y-ground(p.x);
  if(!p.onGround&&agl>20&&p.vy>0.5&&p.gearDown&&!h.gear){h.gear=1;toast(IS_TOUCH?'Pozitif tırmanma: TEKER ile takımı topla':'Pozitif tırmanma: G ile iniş takımını topla','#46d2e8',3.4);}
  if(!p.onGround&&agl>60&&p.flaps>0&&!h.flap&&h.gear){h.flap=1;toast(IS_TOUCH?'Flapları topla: FLAP ▲':'Flapları topla: V','#46d2e8',3);}
  if(p.x>RWB.x0-3200&&!h.appr&&rings.every(g=>g.st!==0)){h.appr=1;toast('Son yaklaşma: teker aşağı, flap 30°, 65 kt','#46d2e8',4.5);}
  if(p.td&&!h.stop){h.stop=1;setTimeout(()=>{if(state==='fly')toast(IS_TOUCH?'Gazı kes (GAZ −) ve FREN':'Gazı kes (S) ve fren yap (Boşluk)','#46d2e8',3.4);},700);}
}

/* ---------- End screen ---------- */
function showEnd(){
  endShown=true;
  const p=P, passed=rings.filter(g=>g.st===1).length;
  let score=passed*100, title, reason, eyebrow='Uçuş sonrası rapor', grade='', gcol='#8fa3b8';
  const td=p.td;
  if(result.ok&&td){
    const f=Math.abs(td.fpm), d=td.dist;
    const fb=f<=150?400:f<=300?250:f<=450?100:0, zb=(d>=150&&d<=450)?200:(d<=650?80:0), tb=Math.max(0,Math.round(240-p.time));
    score+=500+fb+zb+tb;
    title=f<=150?'Kelebek gibi indin':f<=300?'Temiz bir iniş':f<=450?'Kabul edilebilir iniş':'Sert ama sağlam iniş';
    reason=`LTZB pist 09'da durdun. ${passed} halkadan geçtin; teker koyma eşikten ${Math.round(d)} m ileride, ${Math.round(f)} fpm ile oldu.`+(d<150?' Biraz erken değdin, PAPI\'yi 2 beyaz 2 kırmızıda tut.':d>450?' Teker koyma bölgesini (150–450 m) geçtin.':'');
    grade=score>=1900?'S':score>=1550?'A':score>=1150?'B':'C'; gcol=grade==='S'?'#46d2e8':grade==='A'?'#3fd27a':grade==='B'?'#f2b33d':'#e8eef5';
  } else if(result.ok||result.home){
    title=result.home?'Kalkış meydanına döndün':'Pistte durdun';
    reason=result.home?`LTZA'ya güvenle indin ama görev LTZB'ye inişti. ${passed} halkadan geçtin.`:'Uçak durdu.';
    eyebrow='Görev tamamlanmadı';
  } else {
    title=result.title; reason=result.reason; eyebrow='Kaza raporu'; score=passed*100;
  }
  if(score>best&&result.ok){best=score;try{localStorage.setItem('sy.best',String(best));}catch(e){}}
  $('#endEyebrow').textContent=eyebrow;
  $('#endTitle').innerHTML=(grade?`<span class="grade" style="color:${gcol}">${grade}</span>`:'')+escapeHtml(title);
  $('#endReason').textContent=reason;
  const st=[
    ['Halkalar',`${passed}/7`,`${passed*100} puan`],
    ['Teker koyma',td?`${Math.round(Math.abs(td.fpm))} fpm`:'—',td?`${Math.round(td.kt)} kt`:''],
    ['Eşikten mesafe',td?`${Math.round(td.dist)} m`:'—','hedef 150–450 m'],
    ['Uçuş süresi',fmtT(p.time),''],
    ['Puan',String(score),best?`en iyi ${best}`:'']
  ];
  $('#endStats').innerHTML=st.map(([k,v,s])=>`<div class="stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');
  $('#end').hidden=false; $('#topbtns').hidden=true; $('#touch').hidden=true;
  setTimeout(()=>$('#againBtn').focus({preventScroll:true}),50);
}
const escapeHtml=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- Input ---------- */
const input={up:false,down:false,thrUp:false,thrDn:false,brake:false};
const KEYS={ArrowUp:'up',ArrowDown:'down',KeyW:'thrUp',ShiftLeft:'thrUp',ShiftRight:'thrUp',KeyS:'thrDn',ControlLeft:'thrDn',ControlRight:'thrDn',Space:'brake',KeyB:'brake'};
function action(a){
  if(state!=='fly') return;
  const p=P;
  if(a==='flapDn'&&p.flaps<2){p.flaps++; toast(`Flap ${['UP','15°','30°'][p.flaps]}`);}
  if(a==='flapUp'&&p.flaps>0){p.flaps--; toast(`Flap ${['UP','15°','30°'][p.flaps]}`);}
  if(a==='gear'){
    if(p.onGround&&p.gearDown){toast('Yerdeyken iniş takımı toplanmaz','#f2b33d');return;}
    p.gearDown=!p.gearDown; toast(p.gearDown?'İniş takımı aşağı':'İniş takımı yukarı');
  }
}
addEventListener('keydown',e=>{
  if(e.target&&e.target.tagName==='INPUT'&&e.code!=='Enter') return;
  const k=KEYS[e.code];
  if(k){ if(state==='fly'){input[k]=true; e.preventDefault();} return; }
  if(e.repeat) return;
  switch(e.code){
    case 'KeyF': action('flapDn'); break;
    case 'KeyV': action('flapUp'); break;
    case 'KeyG': action('gear'); break;
    case 'KeyP': case 'Escape': togglePause(); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyR': if(state!=='brief') start(); break;
    case 'Enter': if(state==='brief'||(state!=='fly'&&state!=='paused'&&endShown)){e.preventDefault();start();} break;
  }
});
addEventListener('keyup',e=>{const k=KEYS[e.code]; if(k) input[k]=false;});
addEventListener('blur',()=>{for(const k in input) input[k]=false;});
document.querySelectorAll('#touch .tb').forEach(b=>{
  const k=b.dataset.k, a=b.dataset.a;
  const on=e=>{e.preventDefault(); b.classList.add('on'); try{b.setPointerCapture(e.pointerId);}catch(_){} if(k) input[k]=true; if(a) action(a);};
  const off=()=>{b.classList.remove('on'); if(k) input[k]=false;};
  b.addEventListener('pointerdown',on); b.addEventListener('pointerup',off); b.addEventListener('pointercancel',off); b.addEventListener('lostpointercapture',off);
  b.addEventListener('contextmenu',e=>e.preventDefault());
});

/* ---------- Flow ---------- */
function setMuteLabel(){$('#muteBtn').textContent=muted?'Ses: Kapalı':'Ses: Açık';}
function toggleMute(){muted=!muted; try{localStorage.setItem('sy.mute',muted?'1':'0');}catch(e){} setMuteLabel();}
function togglePause(){
  if(state==='fly'){state='paused'; for(const k in input) input[k]=false; $('#pause').hidden=false; setTimeout(()=>$('#resumeBtn').focus({preventScroll:true}),30);}
  else if(state==='paused'){state='fly'; $('#pause').hidden=true; last=performance.now();}
}
function start(){
  initAudio(); reset(); state='fly';
  $('#brief').hidden=true; $('#end').hidden=true; $('#pause').hidden=true;
  $('#topbtns').hidden=false; $('#touch').hidden=!IS_TOUCH;
  for(const k in input) input[k]=false;
  toast(IS_TOUCH?'Flap 15° hazır. GAZ + ile tam gaz, 55 kt\'ta ▲':'Flap 15° hazır. W ile tam gaz, 55 kt\'ta ↑ ile burnu kaldır','#46d2e8',5);
  C.focus&&C.focus();
}
$('#startBtn').addEventListener('click',start);
$('#againBtn').addEventListener('click',start);
$('#briefBtn').addEventListener('click',()=>{reset(); state='brief'; $('#end').hidden=true; $('#brief').hidden=false; updBest();});
$('#resumeBtn').addEventListener('click',togglePause);
$('#restartBtn').addEventListener('click',start);
$('#pauseBtn').addEventListener('click',togglePause);
$('#muteBtn').addEventListener('click',toggleMute);
$('#invert').addEventListener('change',e=>{settings.invert=e.target.checked; try{localStorage.setItem('sy.invert',settings.invert?'1':'0');}catch(_){}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='fly') togglePause();});
function updBest(){$('#bestLine').textContent=best?`veya Enter · en iyi puan ${best}`:'veya Enter';}
setMuteLabel(); updBest();

/* ---------- Loop ---------- */
reset();
let last=performance.now(), T=0;
function frame(now){
  const dt=Math.min(0.05,Math.max(0,(now-last)/1000)); last=now; T+=dt;
  if(state==='fly'){
    const n=4; for(let i=0;i<n;i++){ step(dt/n); if(state!=='fly') break; }
    if(state==='fly'){P.time+=dt; hints();}
    const v=Math.hypot(P.vx,P.vy); P.acc+=(((v-P.lastV)/Math.max(dt,1e-3))-P.acc)*Math.min(1,dt*3); P.lastV=v;
    P.exT+=dt;
    if(P.thr>0.15&&P.exT>0.06){P.exT=0; const k=plK(), c=Math.cos(P.th), s=Math.sin(P.th), lx=2.4, ly=-0.3+1.55;
      emit(P.x+(lx*c-ly*s)*k,P.y+(lx*s+ly*c)*k,P.vx*0.3-2,P.vy*0.3,0.9,0.25*k,0.9*k,'#c9ced4',0.22*P.thr);}
  } else if(state==='crashed'){
    endT+=dt; P.crashT+=dt;
    if(Math.random()<dt*14) emit(P.x+(Math.random()-0.5)*4,P.y+2,(Math.random()-0.5)*2,3+Math.random()*2,3,2.5,3,'#3e4146',0.5);
    if(endT>1.9&&!endShown) showEnd();
  } else if(state==='done'){
    endT+=dt; if(endT>0.7&&!endShown) showEnd();
  }
  updParts(dt); updCam(dt);
  const w=warnings();
  ctx.setTransform(DPR,0,0,DPR,0,0);
  drawSky(); drawFar(); drawClouds(); drawTerrain(); drawTrees();
  drawAirport(RWA,T); drawAirport(RWB,T); drawPAPI();
  if(state!=='brief'){ drawRoute(); }
  drawRings(false,T); drawParts(); drawPlane(T); drawRings(true,T);
  if(state==='fly'||state==='paused'||state==='crashed'||state==='done') drawHUD(w,T);
  updAudio(w);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
