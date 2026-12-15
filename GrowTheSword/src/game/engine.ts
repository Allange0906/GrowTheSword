// @ts-nocheck
/*
 * 불꽃 대장간 게임 엔진.
 * 원래 index.html의 <script>를 그대로 옮긴 것이다 (밸런스·연출·저장 로직은 한 줄도 바꾸지 않음).
 * 바뀐 점은 세 가지뿐이다.
 *  1) 즉시 실행 함수 대신 startGame()으로 감싸, React가 화면(DOM)을 그린 뒤에 시작한다.
 *  2) 탭 클릭 처리 대신 setPage()를 내보내 React 라우터가 페이지를 바꾼다.
 *  3) three.js를 CDN 대신 npm 패키지에서 불러온다 (같은 0.160.0, 실패하면 똑같이 2D로 전환).
 * DOM은 React가 만든 요소를 id로 찾아 직접 갱신한다.
 */
import type { PageId } from '../routes';

export interface GameHandle {
  setPage(page: PageId): void;
}

let handle: GameHandle | null = null;

/** 한 번만 시작한다 (개발 모드에서 effect가 두 번 불려도 안전). */
export function startGame(initialPage: PageId): GameHandle {
  if (!handle) handle = run(initialPage);
  return handle;
}

function run(initialPage) {
/* ===================== 밸런스 (기획안 3장) ===================== */
// +15부터는 13장에 따라 ×0.8 (돈 대신 성공률이 +20 도달을 조절)
const P=[.95,.90,.85,.80,.75,.70,.65,.60,.55,.50,.45,.40,.36,.33,.30,.22,.21,.20,.20,.20];
// 가격 곡선 (12장): 단계가 오를수록 배율이 커지고(×1.3→×2.4), 외형이 바뀌는 +4·+8·+12·+16에서 크게 뛴다. +20 = 1억 2,500만
const PRICE=[100,132,182,260,655,1010,1610,2660,7700,13500,24600,46000,150000,298000,606000,1270000,4620000,10200000,22900000,53000000,125000000];
const price=n=>PRICE[Math.max(0,Math.min(20,n))];
// 강화비 (13장): +0~9 원가 1%, +10~14 2%, +15~ 5% (최소 10G). 검 한 자루를 팔면 중반 50~100번, 후반 20번을 칠 수 있다
const COST_R=n=>n<10?.01:n<15?.02:.05;
const COST=PRICE.map((p,n)=>{const v=p*COST_R(n);if(v<10)return 10;const d=Math.pow(10,Math.max(0,Math.floor(Math.log10(v))-2));return Math.round(v/d)*d});
const cost=n=>COST[Math.max(0,Math.min(20,n))];
// 감정: 팔 때마다 값이 흔들린다. 보통 ×0.7~1.4 안팎, 5% 대박(×2~3), 8% 헐값(×0.4~0.6)
function appraise(){const r=Math.random();if(r<.05)return{k:'jackpot',m:2+Math.random()};if(r<.13)return{k:'cheap',m:.4+Math.random()*.2};
  let g=0;for(let i=0;i<6;i++)g+=Math.random();g=(g-3)/Math.sqrt(.5);return{k:'normal',m:Math.exp(-.0162+.18*g)}}
const SHARD_NEED=5;
// 실패 규칙: +5~9 실패의 30%, +10~14 실패의 45%만 하락(나머지 유지).
// +15~19 실패: 20%는 파괴, 나머지는 하락. (시뮬레이션: 500명 중 평균 약 11명 +20)
const DESTROY=.20;
// 11장 확정안: 파괴는 +5부터(실패 중 +5~9 2%, +10~14 6%, +15~19 20%). +0~4는 안전 구간.
const DRATE=n=>n<5?0:n<10?.02:n<15?.06:DESTROY;
// 대성공: 성공 중 +0~9 10%, +10~13 5%. 오르는 폭 +2/+3/+4/+5 = 60/25/10/5%. 대성공으로는 +15까지만 오른다.
const CRIT_CAP=15,CRIT=n=>n>=CRIT_CAP-1?0:n<10?.10:.05;
const critMult=s=>s==='black'?3:s==='blue'?1.5:1;
const JUMPS=[[2,.6],[3,.25],[4,.1],[5,.05]];
const pickJump=()=>{let r=Math.random(),a=0;for(const [j,p] of JUMPS){a+=p;if(r<a)return j}return 2};
const dropP=n=>n<5?0:n<10?.30:n<15?.45:1;
const TIERS=[{max:3,id:'stick',name:'나뭇가지'},{max:7,id:'wood',name:'목검'},{max:11,id:'iron',name:'철검'},{max:15,id:'crystal',name:'청옥검'},{max:20,id:'flame',name:'화염검'}];
const tierOf=n=>TIERS.find(t=>n<=t.max);
const fmt=n=>Math.round(n).toLocaleString('ko-KR');
const pct=x=>(Math.round(x*1000)/10)+'%';

/* ===================== 화로 상태 (기획안 2장) ===================== */
const ST={
  ember:{name:'잔불',succ:.75,destroy:0,cost:.5,sell:1.2,pal:['#3a1426','#6b1f2a','#9a2a2e','#c93333','#f8683c'],desc:'불이 사그라들었습니다. 강화는 어렵지만 파괴가 없고 비용이 반값입니다. 감정사가 검을 20% 비싸게 삽니다.'},
  steady:{name:'안정',succ:1,destroy:1,cost:1,sell:1,pal:['#7a1f2b','#c93333','#f8683c','#f9a03c','#ffe17d'],desc:'평범한 불입니다. 모든 수치가 기본값입니다.'},
  blaze:{name:'맹렬',succ:1.12,destroy:1,cost:1.3,sell:1,pal:['#c93333','#f8683c','#f9a03c','#ffe17d','#fff6cf'],desc:'불이 세게 탑니다. 성공률이 오르는 대신 장작값만큼 강화비가 비쌉니다.'},
  overheat:{name:'과열',succ:1.25,destroy:2,cost:1,sell:.85,pal:['#f8683c','#f9a03c','#ffe17d','#fff6cf','#ffffff'],desc:'화로가 끓어오릅니다. 성공률이 크게 오르지만 파괴 확률이 2배이고, 감정사는 무른 검이라며 값을 깎습니다.'},
  blue:{name:'청염',succ:1.4,destroy:1,cost:2,sell:1.3,pal:['#2d477c','#207496','#0fb3ba','#2bd0bf','#d8fff8'],desc:'푸른 불꽃! 성공률과 판매가가 크게 오릅니다. 강화비는 2배이고, 대성공 확률이 1.5배입니다.'},
  black:{name:'흑염',succ:.85,destroy:.5,cost:1,sell:1,pal:['#1a1226','#2e1d4a','#4b2f7a','#7a52b8','#c7b0ff'],desc:'검은 불꽃이 일렁입니다. 성공률은 낮지만 파괴 확률이 절반이고, 대성공 확률이 3배입니다.'},
};
const ORDER=['ember','steady','blaze','overheat'];
const bandOf=h=>h<20?'ember':h<50?'steady':h<80?'blaze':'overheat';
const hex2=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const rgb=a=>`rgb(${a[0]|0},${a[1]|0},${a[2]|0})`;
const lerp=(a,b,t)=>a+(b-a)*t;
const rnd=(a,b)=>a+Math.random()*(b-a);
const ri=(a,b)=>Math.floor(rnd(a,b+1));
const pick=a=>a[Math.floor(Math.random()*a.length)];

const F={fuel:58,heat:46,event:null,eventEnd:0,overSince:0,overTried:false,npcIn:rnd(900,1500),fakeIn:3,state:'steady',forced:'',golden:true,speed:1,
  pal:ST.steady.pal.map(hex2)};
function furnaceTarget(){
  const st=F.state, base=ST[st].pal.map(hex2);
  if(!ORDER.includes(st)) return base;
  const i=ORDER.indexOf(st), lo=[0,20,50,80][i], hi=[20,50,80,100][i];
  const f=Math.max(0,Math.min(1,(F.heat-lo)/(hi-lo)));
  const nx=ST[ORDER[Math.min(3,i+1)]].pal.map(hex2);
  return base.map((c,k)=>c.map((v,j)=>lerp(v,nx[k][j],f*.3)));
}
function isGolden(){return F.golden && new Date().getMinutes()<5}
function stepFurnace(dt){
  F.fuel=Math.max(0,F.fuel-.05*dt);
  F.heat+= (F.fuel-F.heat)*.012*dt + (Math.random()-.5)*.6*Math.sqrt(dt);
  F.heat=Math.max(0,Math.min(100,F.heat));
  F.npcIn-=dt; if(F.npcIn<=0){F.npcIn=rnd(900,1500);const a=ri(30,60);F.fuel=Math.min(100,F.fuel+a);feed(`대장장이 NPC가 장작을 한 아름 넣었습니다 (연료 +${a})`,'sys');}
  // events
  const now=performance.now();
  if(F.event && now>F.eventEnd){F.event=null;}
  const band=bandOf(F.heat);
  if(band==='overheat'){ if(!F.overSince){F.overSince=now;F.overTried=false}
    if(!F.overTried && now-F.overSince>180000/F.speed){F.overTried=true; if(Math.random()<.25) startEvent('blue',rnd(60,90));}
  } else F.overSince=0;
  if(!F.event && Math.random()<dt*1.5/3600) startEvent('black',90);
  // fake players
  F.fakeIn-=dt; if(F.fakeIn<=0){F.fakeIn=rnd(4,12);fakeAction();}
  let st=F.forced||(isGolden()?'blue':(F.event||band));
  if(st!==F.state){const prev=F.state;F.state=st;onStateChange(prev,st);}
}
function startEvent(kind,sec){
  feed(kind==='blue'?'불끝이 푸르게 물듭니다… 곧 청염이 옵니다':'불티가 보랏빛으로 변합니다… 흑염의 전조','sys');
  setTimeout(()=>{F.event=kind;F.eventEnd=performance.now()+sec*1000/F.speed;},10000/F.speed);
}
function onStateChange(prev,st){
  feed(`화로가 ${ST[st].name} 상태가 되었습니다`,'sys');
  if(st==='blue'||st==='black') toast(`${ST[st].name}! ${ST[st].desc.split('.')[0]}.`,st==='blue'?'cool':'','state');
  renderForge();
}

/* ===================== 저장 상태 ===================== */
let uid=1;
const newSword=(lvl=0)=>({id:'s'+Date.now().toString(36)+(uid++),lvl,name:''});
const DEF=()=>({gold:3000,sword:newSword(0),storage:[],items:{ticket:0,charm:0},reached5:false,shards:0,forecastUntil:0,listings:[],trades:[],stats:{tries:0,succ:0,destroyed:0},muted:false,hide:{}});
let S=DEF();
try{const raw=localStorage.getItem('forge-proto-v1'); if(raw){S=Object.assign(DEF(),JSON.parse(raw));}}catch(e){}
if(!S.reached5&&(S.sword.lvl>=5||S.storage.some(x=>x.lvl>=5)))S.reached5=true;
let saveT=0;function save(){clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem('forge-proto-v1',JSON.stringify(S))}catch(e){}},300)}

/* ===================== 더미 데이터 ===================== */
const NA=['불꽃','강철','새벽','모루','잿빛','달빛','숯','청염','무쇠','화덕','별똥','쇳물','노을','풀무','은빛','붉은','검은','바람','천둥','서리'];
const NB=['손','지기','망치','요정','늑대','대장','장인','사냥꾼','팔','왕','기사','도령','곰','고양이','토끼','단조사','검객','나그네','두더지','여우'];
const names=[];{const used=new Set();while(names.length<70){const n=pick(NA)+pick(NB)+(Math.random()<.3?ri(1,99):'');if(!used.has(n)){used.add(n);names.push(n)}}}
const RANK=(()=>{const lv=[20,19,18,18,17,17,17,16,16,16,16,16,15,15,15,15,15,15,15,15,14,14,14,14,14,14,14,14,14,14,13,13,13,13,13,13,13,13,13,13,12,12,12,12,12,12,12,12,12,12];
  return lv.map((l,i)=>({name:names[i],lvl:l,gold:Math.round(Math.exp(rnd(Math.log(30000),Math.log(60000000)))/100)*100}));})();
let MARKET=[];
function genMarket(){const lv=[3,4,6,7,8,9,10,11,12,13,14,16];MARKET=lv.map((l,i)=>{const m=[1.1,1.15,1.2,1.25,1.3,1.35,1.4][ri(0,6)];return{id:'m'+i,lvl:l,seller:names[20+i],mult:m,price:Math.round(price(l)*m),ago:ri(1,58)}});}
genMarket();
if(!S.trades.length){S.trades=Array.from({length:8},()=>{const l=ri(5,15),m=[1.1,1.15,1.2,1.25,1.3][ri(0,4)];return{lvl:l,from:pick(names),to:pick(names),price:Math.round(price(l)*m)}});}

/* ===================== 사운드 ===================== */
let AC=null;
function ac(){if(S.muted)return null;try{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC}catch(e){return null}}
function noise(a,dur,f,type='highpass',g=.3){const b=a.createBuffer(1,a.sampleRate*dur,a.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=a.createBufferSource();s.buffer=b;const fl=a.createBiquadFilter();fl.type=type;fl.frequency.value=f;const gn=a.createGain();gn.gain.setValueAtTime(g,a.currentTime);gn.gain.exponentialRampToValueAtTime(.001,a.currentTime+dur);s.connect(fl).connect(gn).connect(a.destination);s.start();return {s,fl}}
function glide(f0,f1,d,type='sawtooth',g=.06,when=0){const a=ac();if(!a)return;const t=a.currentTime+when;const o=a.createOscillator(),gn=a.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d);gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(gn).connect(a.destination);o.start(t);o.stop(t+d+.02)}
// 둔탁한 '퉁': 울림 없이 짧고 낮게
function dull(pitch=.75){const a=ac();if(!a)return;const t=a.currentTime;[[300,1,.18],[710,.35,.09]].forEach(([f,g,d])=>{const o=a.createOscillator(),gn=a.createGain();o.type='triangle';o.frequency.value=f*pitch;gn.gain.setValueAtTime(.0001,t);gn.gain.exponentialRampToValueAtTime(.3*g,t+.004);gn.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(gn).connect(a.destination);o.start(t);o.stop(t+d+.05)});noise(a,.12,700,'lowpass',.45)}
function clang(pitch=1,vol=1){const a=ac();if(!a)return;const t=a.currentTime;const det=pitch*rnd(.97,1.03);
  [[523,1,1.1],[1243,.55,.8],[2087,.35,.6],[3310,.22,.4],[4410,.12,.25]].forEach(([f,g,d])=>{const o=a.createOscillator(),gn=a.createGain();o.type='sine';o.frequency.value=f*det;gn.gain.setValueAtTime(.0001,t);gn.gain.exponentialRampToValueAtTime(.22*g*vol,t+.004);gn.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(gn).connect(a.destination);o.start(t);o.stop(t+d+.05)});
  noise(a,.05,2500,'highpass',.35*vol);}
function tone(f,d,type='square',g=.06,when=0){const a=ac();if(!a)return;const t=a.currentTime+when;const o=a.createOscillator(),gn=a.createGain();o.type=type;o.frequency.value=f;gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(gn).connect(a.destination);o.start(t);o.stop(t+d+.02)}
const STREAK_CAP=8;let streak=0;
const sfx={
  // 대성공: 오른 단계 수만큼 빠르게 올라가는 화음 + 반짝임
  crit(k){[784,988,1175,1568,1976,2349].slice(0,k+1).forEach((f,i)=>tone(f,.16,'square',.05,i*.07));tone(3136,.6,'sine',.035,(k+1)*.07);tone(2637,.5,'triangle',.03,(k+1)*.07+.05);const a=ac();if(a)noise(a,.3,5000,'highpass',.08)},
  success(k=1){const step=Math.min(k,STREAK_CAP)-1;const m=Math.pow(2,step*(12/(STREAK_CAP-1))/12);const gap=.1-step*.008;
    const notes=[784,988,1175,1568].slice(0,Math.min(4,2+Math.floor(step/2)));
    notes.forEach((f,i)=>tone(f*m,.12+(i===notes.length-1?.12:0),step>=3?'triangle':'square',.05+step*.003,.1+i*gap));
    if(step>=STREAK_CAP-1)tone(2*notes.at(-1)*m,.18,'sine',.04,.1+notes.length*gap)},
  // 실패(유지): 둔탁한 퉁 + 짧은 저음
  stay(){dull(.8);tone(147,.16,'triangle',.12,.05)},
  // 하락: 퉁 + 단조로 떨어지는 세 음 + 낮은 쿵
  down(){dull(.7);tone(70,.35,'sine',.35,.01);tone(392,.13,'square',.045,.14);tone(311,.13,'square',.045,.28);tone(233,.4,'square',.05,.42)},
  // 파괴: 날카로운 균열음 + 불협화음 + 파편 떨어지는 소리 + 묵직한 붕괴
  destroy(){const a=ac();if(!a)return;noise(a,.16,1600,'highpass',.7);[233,247,262,277].forEach(f=>tone(f,.3,'sawtooth',.045));
    for(let i=0;i<16;i++)tone(rnd(2200,5600),rnd(.03,.08),'sine',.05,.12+Math.random()*.55);
    tone(52,.9,'sine',.45,.1);glide(260,45,.9,'sawtooth',.07,.18);const n=noise(a,.7,2500,'bandpass',.35);n.fl.frequency.exponentialRampToValueAtTime(150,a.currentTime+.6)},
  // 방지권·부적 발동: 퉁 + 맑은 방패 화음
  save(){dull(.85);tone(1047,.12,'triangle',.09,.1);tone(1319,.12,'triangle',.09,.2);tone(1568,.4,'triangle',.08,.3)},
  blip(){tone(880,.05,'square',.03)},
  // 대성공 슬로우: 피치가 내려가는 휭 + 심장 박동 두 번
  slowmo(){const a=ac();if(!a)return;const n=noise(a,.55,1800,'bandpass',.22);n.fl.frequency.exponentialRampToValueAtTime(220,a.currentTime+.5);tone(55,.18,'sine',.22,.02);tone(50,.2,'sine',.18,.26)},
  // 대성공 충돌: 낮은 쿵 + 밝은 종소리 + 잔향 (점프가 클수록 종이 한 음씩 높다)
  impact(up){const a=ac();if(!a)return;const t=a.currentTime;const o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.setValueAtTime(140,t);o.frequency.exponentialRampToValueAtTime(38,t+.45);g.gain.setValueAtTime(.45,t);g.gain.exponentialRampToValueAtTime(.001,t+.6);o.connect(g).connect(a.destination);o.start(t);o.stop(t+.65);
    noise(a,.25,900,'lowpass',.35);const b=[1568,1760,1976,2349][Math.min(3,Math.max(0,up-2))];tone(b,.9,'sine',.07,.03);tone(b*1.5,.7,'triangle',.035,.06);tone(b*2,1.2,'sine',.02,.1)},
  whoosh(){const a=ac();if(!a)return;const n=noise(a,.35,700,'bandpass',.25);n.fl.frequency.exponentialRampToValueAtTime(2600,a.currentTime+.3)},
  ting(){tone(1976,.25,'sine',.05);tone(2637,.35,'sine',.03,.04)},
  coin(){tone(1319,.06,'square',.04);tone(1760,.12,'square',.04,.06)},
};

/* ===================== 장면 렌더 (픽셀 래스터) ===================== */
// 검 스프라이트에서 뽑은 색: 나무 · 철 · 남색 손잡이 · 화염 · 청옥
const WD=['#3e2618','#5d3b27','#735340','#9a6f55','#c59367'];
const IR=['#24232a','#3a3836','#6a6867','#868481','#a6a4a1','#cbc6c2'];
const NV=['#14132a','#1c1b33','#252540','#2e2c49','#393750','#4a4766','#66637d'];
const scene=document.getElementById('scene'),c=scene.getContext('2d');c.imageSmoothingEnabled=false;
var FSC=1;let FW=160,FH=120;const fcv=document.createElement('canvas');fcv.width=FW;fcv.height=FH;const fx=fcv.getContext('2d');
const mini=document.getElementById('mini'),mx=mini.getContext('2d');
// 픽셀 다각형 채우기 (안티앨리어싱 없음)
function pf(x,pts,col){x.fillStyle=col;let y0=1e9,y1=-1e9;for(const p of pts){if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1]}
  const n=pts.length;for(let y=Math.floor(y0);y<Math.ceil(y1);y++){const yc=y+.5,xs=[];
    for(let i=0;i<n;i++){const a=pts[i],b=pts[(i+1)%n];if((a[1]<=yc&&b[1]>yc)||(b[1]<=yc&&a[1]>yc))xs.push(a[0]+(yc-a[1])/(b[1]-a[1])*(b[0]-a[0]))}
    xs.sort((p,q)=>p-q);for(let k=0;k+1<xs.length;k+=2){const l=Math.round(xs[k]),r=Math.round(xs[k+1]);if(r>l)x.fillRect(l,y,r-l,1)}}}
const pr=(x,X,Y,W,H,col)=>{x.fillStyle=col;x.fillRect(X,Y,W,H)};
const IMG={},SPR={};
let CUSTOM={};try{CUSTOM=JSON.parse(localStorage.getItem('forge-sprites')||'{}')}catch(e){}
function spriteSrc(id){return CUSTOM[id]||`img/sword_${id}.png`}
function loadSprite(id){const im=new Image();im.onload=()=>{const cv=document.createElement('canvas');cv.width=64;cv.height=64;const x=cv.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(im,0,0,64,64);
  const d=x.getImageData(0,0,64,64);const px=[];for(let y=0;y<64;y++)for(let xx=0;xx<64;xx++){const i=(y*64+xx)*4;if(d.data[i+3]>128)px.push([xx,y,`rgb(${d.data[i]},${d.data[i+1]},${d.data[i+2]})`])}
  const w=document.createElement('canvas');w.width=64;w.height=64;const wx=w.getContext('2d');wx.drawImage(cv,0,0);wx.globalCompositeOperation='source-in';wx.fillStyle='#fff';wx.fillRect(0,0,64,64);
  SPR[id]={px,white:w};for(const k in TC)if(k.startsWith(id))delete TC[k];};im.src=spriteSrc(id);IMG[id]=im;}
TIERS.forEach(t=>loadSprite(t.id));
var TC={};function tint(id,col){const k=id+col;if(TC[k])return TC[k];const w=document.createElement('canvas');w.width=64;w.height=64;const x=w.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(IMG[id],0,0,64,64);x.globalCompositeOperation='source-in';x.fillStyle=col;x.fillRect(0,0,64,64);return TC[k]=w}

/* --- 정적 배경 (한 번만 그림) --- */
const BG=document.createElement('canvas');BG.width=320;BG.height=180;
const LIT=[[],[],[]];// 화로 빛이 닿는 벽돌 픽셀 (거리 3단계)
(function buildBG(){const b=BG.getContext('2d');
  // 벽: 남색 벽돌 (화염검 손잡이 색)
  pr(b,0,0,320,180,NV[1]);
  for(let r=0;r<16;r++)for(let k=-1;k<15;k++){const x=k*24+(r%2?12:0),y=r*10;const v=(k*7+r*3+k*r)%9;
    const face=v===0?NV[3]:v===4?NV[5]:NV[4];pr(b,x+1,y+1,22,8,face);pr(b,x+1,y+1,22,1,v===4?NV[6]:NV[5]);pr(b,x+1,y+8,22,1,NV[2]);
    if(v===2){pr(b,x+6,y+4,2,1,NV[2]);pr(b,x+7,y+5,3,1,NV[2])}}
  // 벽 선반 + 집게
  pr(b,6,46,30,4,WD[3]);pr(b,6,46,30,1,WD[4]);pr(b,6,49,30,1,WD[1]);pr(b,8,50,3,6,WD[1]);pr(b,31,50,3,6,WD[1]);
  [[12,1],[22,0]].forEach(([x,o])=>{pr(b,x,50,2,36,IR[3]);pr(b,x+4,50,2,32+o*4,IR[2]);pr(b,x,50,6,2,IR[4]);pr(b,x+1,84,4,2,IR[2])});
  pr(b,9,30,22,2,IR[2]);pr(b,10,32,2,6,IR[3]);pr(b,28,32,2,6,IR[3]);
  // 바닥: 나무 판자
  pr(b,0,152,320,28,WD[1]);for(let r=0;r<4;r++){const y=152+r*7;pr(b,0,y,320,1,WD[2]);pr(b,0,y+6,320,1,WD[0]);for(let x=(r*37)%48;x<320;x+=48)pr(b,x,y+1,1,5,WD[0])}
  // 화로 굴뚝 (철 회색 석재)
  pf(b,[[64,0],[136,0],[148,24],[52,24]],IR[2]);pf(b,[[64,0],[68,0],[56,24],[52,24]],IR[3]);pf(b,[[132,0],[136,0],[148,24],[144,24]],IR[1]);
  for(let y=6;y<24;y+=6){pr(b,58,y,84,1,IR[1]);for(let x=70+(y%12?10:0);x<136;x+=20)pr(b,x,y-5,1,5,IR[1])}
  // 처마
  pr(b,40,24,120,9,IR[3]);pr(b,40,24,120,1,IR[5]);pr(b,40,25,120,1,IR[4]);pr(b,40,32,120,1,IR[1]);
  for(let x=60;x<160;x+=24)pr(b,x,26,1,6,IR[2]);
  // 기둥
  [[40,'L'],[144,'R']].forEach(([x])=>{pr(b,x,33,16,92,IR[2]);pr(b,x,33,2,92,IR[3]);pr(b,x+14,33,2,92,IR[1]);for(let y=45;y<125;y+=12){pr(b,x,y,16,1,IR[1]);pr(b,x+((y/12)%2?5:10),y-11,1,11,IR[1])}});
  // 화구 안쪽
  pr(b,56,33,88,92,'#12111f');for(let y=40;y<120;y+=8)pr(b,56,y,88,1,'#0d0c18');
  // 받침 석판
  pr(b,32,124,136,8,IR[4]);pr(b,32,124,136,1,IR[5]);pr(b,32,131,136,1,IR[2]);
  pr(b,36,132,128,20,IR[2]);pr(b,36,132,2,20,IR[3]);pr(b,162,132,2,20,IR[1]);for(let x=52;x<164;x+=28)pr(b,x,132,1,20,IR[1]);pr(b,36,142,128,1,IR[1]);
  pr(b,86,136,28,13,IR[1]);pr(b,88,138,24,11,IR[0]);pr(b,88,138,24,1,IR[2]);
  // 모루 받침 그루터기 (목검 색)
  pr(b,224,136,52,16,WD[2]);pr(b,224,136,52,3,WD[4]);pr(b,226,137,48,1,WD[3]);pr(b,232,138,36,1,WD[3]);pr(b,224,136,2,16,WD[3]);pr(b,273,136,3,16,WD[1]);
  for(let x=232;x<272;x+=9)pr(b,x,140,1,12,WD[1]);
  // 모루 (철검 색)
  pf(b,[[230,136],[270,136],[264,127],[236,127]],IR[2]);pr(b,236,127,28,1,IR[3]);
  pr(b,242,114,16,13,IR[2]);pr(b,242,114,2,13,IR[3]);pr(b,256,114,2,13,IR[1]);
  pf(b,[[214,104],[286,104],[286,110],[280,114],[220,114],[214,110]],IR[3]);
  pf(b,[[214,104],[192,106],[196,108],[214,110]],IR[3]);pr(b,194,106,20,1,IR[4]);
  pr(b,214,102,72,3,IR[4]);pr(b,215,102,70,1,IR[5]);pr(b,220,113,60,1,IR[1]);pr(b,284,104,2,6,IR[2]);
  // 빛 받는 벽돌 픽셀 목록
  const d=b.getImageData(0,0,320,180).data;const face=new Set([NV[3],NV[4],NV[5],NV[6]].map(h=>parseInt(h.slice(1),16)));
  for(let y=0;y<152;y++)for(let x=0;x<320;x++){if((x+y)%2)continue;if(x>38&&x<162&&y>0)continue;const i=(y*320+x)*4;if(!face.has(d[i]<<16|d[i+1]<<8|d[i+2]))continue;
    const dd=Math.hypot((x-100)/1.25,(y-80));if(dd<70)LIT[0].push(x,y);else if(dd<100)LIT[1].push(x,y);else if(dd<135)LIT[2].push(x,y)}
})();

/* --- 지오메트릭 불꽃 --- */
const FL=[];for(let i=0;i<64;i++)FL.push(newFl(true));
function newFl(init){return{u:rnd(-1,1)*Math.pow(Math.random(),.6)*(Math.random()<.5?-1:1),v:init?Math.random():0,sp:rnd(.25,.55),sz:rnd(.8,1.3),rot:rnd(0,6.28),ph:rnd(0,6.28)}}
const SH=[],PT=[];
let shake=0,flash=0,flashGold=0,anim=null,bob=0;
// 연출용 가상 시계: 망치 애니메이션과 강화 타이밍은 vNow()를 따른다. 대성공 슬로우 모션에서만 느려진다
let VT=performance.now(),tScale=1,fxScale=1;const vNow=()=>VT;const VQ=[];
function vAt(ms,fn){VQ.push({t:VT+ms,fn});VQ.sort((a,b)=>a.t-b.t)}
function vTick(realDt){VT+=realDt*tScale;while(VQ.length&&VQ[0].t<=VT){const q=VQ.shift();q.fn()}}
// 대성공 연출: 슬로우(0.5초) → 히트스톱(0.08초) → 파동
const SLOW_MS=500,TCOL={stick:'#ffd84a',wood:'#ffd84a',iron:'#e8f0ff',crystal:'#5ff0de',flame:'#ffa63c'};
let CFX=null,RINGS=[],RAYS=null,punch=0,critGlow=0,whiteOut=0;
function slowSkip(){if(CFX&&CFX.phase==='slow'){CFX.until=0;return true}return false}
function critImpact(n,up){const big=up>=4;CFX={phase:'stop',until:performance.now()+80};tScale=0;fxScale=0;
  whiteOut=big?.9:.7;shake=big?.6:.45;punch=1;critGlow=0;flashGold=.8;sfx.impact(up);sparks(big?70:50,true);
  const col=big?TCOL[tierOf(Math.min(20,n+up)).id]:'#ffd84a',k=big?3:up>=3?2:1;
  for(let i=0;i<k;i++)RINGS.push({r:2,v:big?260:200,delay:i*.09,life:big?1.1:.85,w:i?2:3,col:i?'#fff3b0':col,full:big&&i===k-1});
  if(up>=3)RAYS={t:0,life:big?.9:.6,n:big?14:10,a0:Math.random()*6.28}}
function smallRing(){RINGS.push({r:2,v:150,delay:0,life:.45,w:2,col:'#ffe17d'})}
function critStep(now){if(!CFX)return;
  if(CFX.phase==='slow'){critGlow=Math.min(1,1-(CFX.until-now)/SLOW_MS);if(now>=CFX.until){tScale=1;fxScale=1}}
  else if(CFX.phase==='stop'&&now>=CFX.until){CFX=null;tScale=1;fxScale=1}}
// 2D 오버레이: 비네팅, 섬광, 픽셀 링, 빛줄기 (추가 렌더 패스 없음)
function drawCritFx(x,w,h,cx,cy,dt){
  const sl=CFX&&CFX.phase==='slow'?critGlow:0;
  if(sl>0){const g=x.createRadialGradient(cx,cy,Math.min(w,h)*.15,cx,cy,Math.max(w,h)*.75);g.addColorStop(0,'rgba(255,190,60,'+(.12*sl)+')');g.addColorStop(.45,'rgba(0,0,0,'+(.25*sl)+')');g.addColorStop(1,'rgba(0,0,0,'+(.7*sl)+')');x.fillStyle=g;x.fillRect(0,0,w,h)}
  if(RAYS){RAYS.t+=dt;const k=RAYS.t/RAYS.life;if(k>=1)RAYS=null;else{x.save();x.globalAlpha=(1-k)*.55;x.fillStyle='#ffe17d';const L=Math.max(w,h)*(.4+k*.8);
    for(let i=0;i<RAYS.n;i++){const a=RAYS.a0+i*6.283/RAYS.n+k*.4,da=.035+(i%2)*.02;x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+Math.cos(a-da)*L,cy+Math.sin(a-da)*L);x.lineTo(cx+Math.cos(a+da)*L,cy+Math.sin(a+da)*L);x.closePath();x.fill()}x.restore()}}
  for(let i=RINGS.length-1;i>=0;i--){const q=RINGS[i];if(q.delay>0){q.delay-=dt;continue}q.t=(q.t||0)+dt;const k=q.t/q.life;if(k>=1){RINGS.splice(i,1);continue}
    const r=Math.round(q.r+q.v*(q.full?1.6:1)*(1-Math.pow(1-k,2))*q.life),seg=Math.max(16,Math.round(r*1.2));x.globalAlpha=Math.min(1,(1-k)*1.4);x.fillStyle=q.col;
    for(let j=0;j<seg;j++){const a=j/seg*6.283;x.fillRect(Math.round(cx+Math.cos(a)*r),Math.round(cy+Math.sin(a)*r*.82),q.w,q.w)}x.globalAlpha=1}
  if(whiteOut>0){x.fillStyle='rgba(255,250,225,'+Math.min(1,whiteOut)+')';x.fillRect(0,0,w,h);whiteOut-=dt*4.5}
  if(punch>0)punch=Math.max(0,punch-dt*3.2)}
// 픽셀 직선 (브레젠햄)
function pline(x,A,B){let x0=Math.round(A[0]),y0=Math.round(A[1]);const x1=Math.round(B[0]),y1=Math.round(B[1]);const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy;
  for(let n=0;n<400;n++){x.fillRect(x0,y0,1,1);if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}}
const shapeW=v=>Math.pow(Math.sin(Math.PI*Math.min(1,(v+.14)/1.14)),.85)*(1-.4*v);
function drawFlame(t,dt){
  {const nw=Math.max(160,Math.ceil(160*FSC)),nh=Math.max(120,Math.ceil(120*FSC));if(nw>FW||nh>FH){FW=Math.max(FW,nw);FH=Math.max(FH,nh);fcv.width=FW;fcv.height=FH}}
  fx.clearRect(0,0,FW,FH);
  const h=F.heat/100,pal=F.pal.map(rgb),st=F.state;
  const Hh=(30+h*80)*(st==='ember'?.85:1)*(st==='blue'?1.08:1)*FSC;
  const Wm=(16+h*20)*FSC,cx=FW/2,by=FH-4;
  const jit=st==='overheat'?1.6:st==='blue'?1.2:.6;
  const list=FL.map(p=>{p.v+=p.sp*dt*(.6+h*.9);if(p.v>1)Object.assign(p,newFl(false));
    const w=shapeW(p.v)*Wm,x=cx+p.u*w*.9+Math.sin(t*3+p.v*6+p.ph)*p.v*3.5*jit,y=by-p.v*Hh;
    const I=(1-Math.abs(p.u))*(1-p.v*.7);const s=(3+9*(1-p.v)*(1-Math.abs(p.u)*.4))*p.sz*(.7+h*.5)*FSC;return{p,x,y,I,s}});
  // 개별 삼각형 파티클 (어두운 것부터 그려 밝은 중심이 위로)
  list.sort((a,b)=>a.I-b.I);
  const drawn=[];
  for(const q of list){const idx=Math.max(0,Math.min(4,Math.floor(q.I*5+.4)));const r=q.p.rot+t*.6,pts=[];
    for(let k=0;k<3;k++){const a=r+k*2.1+Math.sin(t*4+q.p.ph+k)*.25,rr=q.s*(k===1?1.25:.85);pts.push([q.x+Math.cos(a)*rr,q.y+Math.sin(a)*rr*1.25-(k===0?q.s*.4:0)])}
    pf(fx,pts,pal[idx]);drawn.push({x:q.x,y:q.y,I:q.I,v:q.p.v,idx,pts})}
  // 메쉬 느낌: 중심부의 촘촘한 파티클만 골라, 가까운 이웃과 꼭짓점끼리 1px 선으로 살짝 묶는다
  const core=drawn.filter(d=>d.I>.5&&d.v<.75).sort((a,b)=>b.I-a.I);
  const deg=new Map(),cap=Math.round(5+h*6),maxD=(9+h*7)*FSC;let links=0;
  for(const A of core){if(links>=cap)break;if((deg.get(A)||0)>=2)continue;
    let best=null,bd=1e9;for(const B of core){if(B===A||(deg.get(B)||0)>=2)continue;const d=Math.hypot(A.x-B.x,A.y-B.y);if(d<bd&&d<maxD){bd=d;best=B}}
    if(!best)continue;
    // 너무 붙은 꼭짓점(겹친 면 속)은 건너뛰고, 4px 이상 떨어진 가장 가까운 꼭짓점 쌍을 잇는다
    let pa=null,pb=null,pd=1e9;for(const p of A.pts)for(const q of best.pts){const d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d>=4&&d<pd){pd=d;pa=p;pb=q}}
    if(!pa)continue;
    // 밝은 중심부 위에서는 한 톤 어두운 선 = 면과 면 사이의 모서리처럼 보이게
    const lo=Math.min(A.idx,best.idx);fx.fillStyle=lo>=3?pal[2]:pal[Math.min(4,lo+2)];pline(fx,pa,pb);
    // 같은 쌍의 두 번째 꼭짓점도 이어 얇은 면처럼 보이게 (가끔만)
    if(links%3===0){const pa2=A.pts.find(p=>p!==pa),pb2=best.pts.find(p=>p!==pb);if(Math.hypot(pa2[0]-pb2[0],pa2[1]-pb2[1])<maxD*1.3)pline(fx,pa2,pb2)}
    deg.set(A,(deg.get(A)||0)+1);deg.set(best,(deg.get(best)||0)+1);links++}
  const rate=(st==='ember'?.6:2)+h*14+(st==='blue'?8:0);
  if(Math.random()<rate*dt)SH.push({x:cx+rnd(-Wm*.5,Wm*.5),y:by-Hh*rnd(.55,.9),vx:rnd(-10,10),vy:-rnd(18,40)*(.6+h),life:rnd(.8,1.8),s:rnd(1.5,3.5),r:rnd(0,6),c:ri(2,4)});
  for(let i=SH.length-1;i>=0;i--){const s=SH[i];s.life-=dt;if(s.life<=0||s.y<-4){SH.splice(i,1);continue}s.x+=s.vx*dt+Math.sin(t*5+s.r)*.3;s.y+=s.vy*dt;const z=s.s*Math.min(1,s.life)*Math.max(.6,FSC);
    pf(fx,[[s.x,s.y-z],[s.x+z,s.y+z*.7],[s.x-z,s.y+z*.6]],pal[s.c]);}
}
function litDither(arr,col,step){c.fillStyle=col;for(let i=0;i<arr.length;i+=2*step)c.fillRect(arr[i],arr[i+1],1,1)}
function drawScene(t,dt){
  const pal=F.pal.map(rgb),h=F.heat/100;
  c.save();if(shake>0){c.translate(ri(-2,2),ri(-2,1));shake-=dt}
  c.drawImage(BG,0,0);
  // 벽에 비친 불빛: 체커 디더링
  if(h>.2)litDither(LIT[0],pal[0],h>.6?2:3);if(h>.55)litDither(LIT[1],pal[0],h>.85?3:4);if(h>.85)litDither(LIT[2],pal[0],5);
  // 화구 안쪽 빛
  c.fillStyle=pal[0];for(let y=33;y<124;y++){const lvl=(y-33)/91*(.4+h);if(lvl<.35||(lvl<.8&&y%2))continue;for(let x=56+(y%2);x<144;x+=2)c.fillRect(x,y,1,1)}
  pr(c,56,33,2,91,pal[1]);pr(c,142,33,2,91,pal[1]);if(h>.4){pr(c,58,33,1,91,pal[0]);pr(c,141,33,1,91,pal[0])}
  // 불꽃
  drawFlame(t,dt);c.drawImage(fcv,20,124-FH+4);
  // 숯
  for(let i=0;i<13;i++){const x=58+i*6.5,gl=(Math.sin(t*3+i*1.7)+1)/2;pf(c,[[x,124],[x+4,116+(i%3)],[x+8,124]],i%3?NV[2]:IR[1]);pr(c,Math.round(x+3),118+(i%3),2,1,pal[gl>.6?4:3]);}
  // 석판·바닥·모루에 비친 빛
  for(let x=60;x<140;x+=2)if(Math.random()<.4+h*.5)c.fillStyle=pal[2],c.fillRect(x,124,1,1);
  if(h>.2){c.fillStyle=pal[1];for(let x=40;x<160;x+=(h>.6?2:3))c.fillRect(x+(x%4?1:0),152,1,1);for(let x=56;x<144;x+=4)c.fillRect(x,153,1,1)}
  c.fillStyle=pal[3];for(let y=104;y<110;y+=2)c.fillRect(214+(y%4?0:1),y,1,1);if(h>.5)c.fillRect(194,106,4,1);
  // 검
  const n=S.sword.lvl,tid=tierOf(n).id;bob=Math.round(Math.sin(t*2)*1.5);
  pr(c,224,101,50,1,IR[2]);
  if(!(anim&&anim.broken)&&IMG[tid].complete){
    if(n>=12&&SPR[tid]){const g=tint(tid,n>=16?'#f9a03c':'#2bd0bf');c.globalAlpha=.35+.25*Math.sin(t*4)+Math.min(.3,(n-12)*.04);
      for(const [ox,oy] of [[-1,0],[1,0],[0,-1],[0,1]])c.drawImage(g,214+ox,40+bob+oy,64,64);c.globalAlpha=1}
    c.drawImage(IMG[tid],214,40+bob,64,64);
    if(flash>0&&SPR[tid]){c.globalAlpha=Math.min(1,flash*2)>.5?1:.5;c.drawImage(SPR[tid].white,214,40+bob,64,64);c.globalAlpha=1;flash-=dt}
    if(n>=12&&Math.random()<(n-10)*dt*1.2)PT.push({x:rnd(222,276),y:rnd(46,100),vx:0,vy:-rnd(6,14),g:0,life:rnd(.5,1),c:n>=16?pick(['#ffe17d','#f8683c','#f9a03c']):pick(['#2bd0bf','#0fb3ba','#d8fff8']),s:1});
  }
  drawHammer();
  for(let i=PT.length-1;i>=0;i--){const p=PT[i];p.life-=dt;if(p.life<=0){PT.splice(i,1);continue}p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(p.y>151&&p.g){p.y=151;p.vy*=-.3;p.vx*=.6}c.fillStyle=p.c;c.fillRect(Math.round(p.x),Math.round(p.y),p.s,p.s)}
  c.restore();drawCritFx(c,scene.width,scene.height,HIT[0],HIT[1],dt0real());
  mx.clearRect(0,0,18,18);mx.imageSmoothingEnabled=false;mx.drawImage(fcv,FW/2-40,FH-90,80,90,0,0,18,18);
}
/* --- 망치: 회전한 사각형을 픽셀로 래스터 --- */
const PIV=[318,72],HL=70,A_REST=3.75,A_UP=4.10,A_HIT=3.1416;
const ease=x=>1-Math.pow(1-Math.min(1,Math.max(0,x)),2);
// 망치 자세: 0=쉼, 1=치켜듦, -1=타격 (장면마다 각도만 다르게 매핑)
function hammerPose(now){
  if(!anim) return Math.sin(now/600)*.1;
  const e=now-anim.t0,seg=anim.seg,k=e%seg.cycle,strike=seg.up+seg.down;
  if(e>=seg.cycle*anim.hits)return 0;
  if(k<seg.up)return ease(k/seg.up);
  if(k<strike)return lerp(1,-1,(k-seg.up)/seg.down);
  if(k<strike+seg.hold)return -1.06;
  return lerp(-1.06,0,ease((k-strike-seg.hold)/(seg.cycle-strike-seg.hold)));
}
const poseAng=(p,r,u,h)=>p>=0?r+(u-r)*p:r+(r-h)*p;
function rbox(a,x0,y0,x1,y1,P=PIV,k=1){const cs=Math.cos(a),sn=Math.sin(a);return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y])=>[P[0]+(x*cs-y*sn)*k,P[1]+(x*sn+y*cs)*k])}
function hammerOn(x,a,P,L,k){const b=(x0,y0,x1,y1,col)=>pf(x,rbox(a,x0,y0,x1,y1,P,k),col);
  b(0,-2,L-6,2,WD[2]);b(0,-2,L-6,-1,WD[4]);b(L-14,-3,L-7,3,IR[1]);
  b(L-7,-11,L+7,11,IR[3]);b(L-7,-11,L+7,-8,IR[4]);b(L+4,-11,L+7,11,IR[5]);b(L-7,8,L+7,11,IR[2]);b(L-7,-11,L-5,11,IR[1]);}
function drawHammer(){hammerOn(c,poseAng(hammerPose(vNow()),A_REST,A_UP,A_HIT),PIV,HL,1)}
const HIT=[244,74];// 3D에서는 매 프레임 타격점 화면 좌표로 갱신
function sparks(n,big){if(focusOn&&!G3)fSparks(n,big);const pal=F.pal.map(rgb);for(let i=0;i<n;i++){const a=rnd(-3.0,-.1),s=rnd(40,big?150:110);PT.push({x:HIT[0]+rnd(-3,3),y:HIT[1]+rnd(-3,3),vx:Math.cos(a)*s,vy:Math.sin(a)*s,g:220,life:rnd(.3,.9),c:pick([pal[3],pal[4],'#fff6cf',pal[4]]),s:Math.random()<.3?2:1})}
  for(let i=0;i<(big?8:4);i++)PT.push({x:HIT[0],y:HIT[1],vx:rnd(-90,90),vy:-rnd(30,110),g:240,life:rnd(.4,.8),c:pal[3],s:2});}
function dust(){if(focusOn&&!G3)fDust();for(let i=0;i<10;i++)PT.push({x:HIT[0]+rnd(-6,6),y:HIT[1]+rnd(-2,4),vx:rnd(-20,20),vy:rnd(-12,-4),g:10,life:rnd(.4,.8),c:pick([IR[2],IR[3],NV[6]]),s:2})}
function breakSword(lvl){if(focusOn&&!G3)fBreak(lvl);const s=SPR[tierOf(lvl).id];if(!s)return;const k=G3?G3.vpx:1,ox=G3?G3.sw[0]-32*k:214,oy=G3?G3.sw[1]-32*k:40;for(const [x,y,col] of s.px){if((x+y)%2)continue;const dx=x-32,dy=y-32;PT.push({x:ox+x*k,y:oy+y*k,vx:dx*rnd(2,5)+rnd(-20,20),vy:dy*rnd(1,3)-rnd(30,90),g:260,life:rnd(.7,1.4),c:col,s:2})}}

/* ===================== 강화 ===================== */
const $=id=>document.getElementById(id);
const cur=()=>ST[F.state];
function eff(){const n=S.sword.lvl,st=cur();return{
  succ:n>=20?0:Math.min(.99,P[n]*st.succ),base:n>=20?0:P[n],
  destroy:DRATE(n)*st.destroy,
  crit:n>=20?0:Math.min(.99,P[n]*st.succ)*Math.min(1,CRIT(n)*critMult(F.state)),
  cost:n>=20?0:Math.max(1,Math.round(cost(n)*st.cost)),
  sell:Math.round(price(n)*st.sell)}}
let busy=false;
// 강화 시간: 기본 1.5초, 불이 거셀수록 짧아져 과열(청염 포함)에서 0.5초
function swingMs(){const st=F.state;if(st==='overheat'||st==='blue')return 500;if(st==='ember')return 1500;
  const h=Math.max(20,Math.min(80,F.heat));return Math.round((1500-(h-20)/60*1000)/50)*50}
let queued=false;// 강화 선입력: 망치질 중에 한 번 더 누르면 끝나자마자 1회 이어서 강화
function enhance(){
  if(G3&&G3.inspecting()&&!busy)G3.cancelInspect();if(G3&&!busy)G3.stopTwirl();
  if(busy){if(slowSkip())return;if(S.sword.lvl<20&&!queued){queued=true;sfx.blip();updEnh()}return}const n=S.sword.lvl;if(n>=20){toast('이미 +20입니다. 최고 단계예요!','good');return}
  if(quickReady()){quickForge();return}
  const e=eff();if(S.gold<e.cost){toast('GOLD가 부족합니다. 검을 팔거나 잡일을 하세요.','bad','nogold');return}
  ac();busy=true;S.gold-=e.cost;S.stats.tries++;
  // 판정
  const st=F.state;let res;
  if(Math.random()<e.succ){let up=1,crit=false;
    if(e.crit>0&&Math.random()<e.crit/e.succ){const to=Math.min(CRIT_CAP,n+pickJump());if(to-n>=2){up=to-n;crit=true}}
    res={k:'up',to:Math.min(20,n+up),up,crit}}
  else if(n<5) res={k:'stay'};
  else if(n<15){ if(Math.random()<e.destroy) res={k:'destroy'};
    else if(Math.random()<dropP(n)){res=S.items.charm>0?{k:'charm'}:{k:'down',to:n-1}} else res={k:'stay'}; }
  else { if(Math.random()<e.destroy){res=S.items.ticket>0?{k:'saved'}:{k:'destroy'}} else res={k:'down',to:n-1} }
  // 대성공은 오른 단계 수만큼 연타한다 (타격마다 소리가 한 음씩 높아짐)
  const T0=swingMs(),hits=res.crit?res.up:1,cyc=res.crit?Math.max(260,Math.round(T0*.65)):T0,up=Math.round(cyc*.36),down=Math.max(50,Math.round(cyc*.08)),T=hits*cyc;
  anim={t0:vNow(),hits,T,seg:{up,down,hold:Math.round(cyc*.12),cycle:cyc}};
  renderForge();
  // 대성공: 첫 타격 직전(내려치기 55% 지점)부터 0.5초 동안 남은 거리를 아주 천천히 → 닿는 순간 히트스톱 + 파동
  if(res.crit){vAt(up+down*.55,()=>{CFX={phase:'slow',until:performance.now()+SLOW_MS};tScale=(down*.45)/SLOW_MS;fxScale=.12;critGlow=0;sfx.slowmo()});
    vAt(up+down,()=>{clang(1.05,1);critImpact(n,res.up)})}
  for(let i=res.crit?1:0;i<hits-1;i++)vAt(i*cyc+up+down,()=>{clang(1.05+i*.08,.9);shake=.15;sparks(18,false);flash=.12;smallRing();floatTxt(`+${n+i+1}`,'var(--gold)')});
  vAt((hits-1)*cyc+up+down,()=>{
    if(res.k==='up'&&res.crit){clang(1.1+hits*.08,1);sfx.crit(hits);shake=Math.max(shake,.3);sparks(44,true);if(hits>1)smallRing()}
    else if(res.k==='up'){clang(1+Math.min(streak,STREAK_CAP)*.025,1);shake=.15;sparks(26,true)}
    else if(res.k==='destroy'){sfx.destroy();sparks(18,true)}
    else if(res.k==='down'){sfx.down();shake=.2;dust();sparks(5,false)}
    else if(res.k==='stay'){sfx.stay();dust();sparks(4,false)}
    else {sfx.save();sparks(8,false)}
    applyResult(n,res)});
  vAt(T+30,()=>{busy=false;anim=null;renderForge();if(queued){queued=false;enhance()}});
}
function applyResult(n,res){
  const nm=()=>tierOf(S.sword.lvl).name;
  switch(res.k){
    case 'up':{const tierChanged=tierOf(n)!==tierOf(res.to);S.sword.lvl=res.to;S.stats.succ++;streak++;
      if(res.crit){flash=.6;flashGold=Math.max(flashGold,.6);S.stats.crit=(S.stats.crit||0)+1;floatTxt(`대성공! +${n} → +${res.to}`,'var(--gold)');
        if(res.up>=4){pinMsg=`★ 초대성공! 나: +${n} → +${res.to} (${ST[F.state].name})`;pinUntil=Date.now()+30000;feed(`★ 초대성공! +${n} → +${res.to} ★`,'pin')}
        else feed(`대성공! +${n} → +${res.to}`,'me')}
      else{flash=.35;sfx.success(streak);floatTxt(`성공 +${res.to}`+(streak>=2?` · ${streak}연속`:''),'var(--good)');
        if(res.to>=10)feed(`내가 ${ST[F.state].name}에서 +${res.to} ${nm()} 강화에 성공했습니다`,'me')}
      if(tierChanged) toast(`검이 ${nm()}(으)로 변했습니다!`,'good','tier');}
      if(res.to===20){toast('+20 달성! 서버에 이름이 새겨집니다.','good');feed('★ 내가 +20 화염검을 완성했습니다! ★','pin')}
      break;
    case 'stay':floatTxt('실패 · 단계 유지','var(--muted)');break;
    case 'charm':S.items.charm--;floatTxt('부적 발동 · 하락 막음','var(--good)');break;
    case 'down':S.sword.lvl=res.to;floatTxt(`실패 −1 → +${res.to}`,'var(--bad)');break;
    case 'saved':S.items.ticket--;shake=.3;floatTxt('방지권이 검을 지켰다!','var(--good)');feed(`내 +${n} 검이 부서질 뻔했지만 방지권이 지켰습니다`,'me');break;
    case 'destroy':shake=.45;breakSword(n);anim.broken=true;S.stats.destroyed++;if(n>=15)S.shards++;
      floatTxt(n>=15?`파괴! 파편 +1`:'파괴!','var(--bad)');feed(`내 +${n} ${tierOf(n).name}이 파괴되었습니다…`,'me');
      setTimeout(()=>{S.sword=newSword(0);renderAll()},500);break;
  }
  if(res.k!=='up')streak=0;
  save();renderAll();
}
// 빠른 단조(기본 기능, 무료): 한 번이라도 +5에 도달한 뒤에는 +5 미만 검을 두드리면 망치질 몇 번에 곧장 +5가 된다
const quickReady=()=>S.reached5&&S.sword.lvl<5;
function quickForge(){
  if(busy||!quickReady())return;
  const from=S.sword.lvl,k=5-from;
  ac();busy=true;
  anim={t0:vNow(),hits:k,seg:{up:110,down:50,hold:40,cycle:240}};
  for(let i=0;i<k;i++)setTimeout(()=>{clang(1+(from+i)*.04,.8);sparks(10,false);S.sword.lvl=from+i+1;flash=.15;renderForge()},160+i*240);
  setTimeout(()=>{busy=false;anim=null;sfx.success();floatTxt('빠른 단조 +5','var(--good)');save();renderAll();if(queued){queued=false;enhance()}},k*240+120);
}
// 감정 판매: 기준가 × 감정 배율. 결과에 따라 연출이 달라진다
function sellAppraised(n,base){const a=appraise(),got=Math.max(1,Math.round(base*a.m));S.gold+=got;
  if(a.k==='jackpot'){sfx.crit(3);toast(`대박 감정! ×${a.m.toFixed(1)} → +${fmt(got)}G`,'good');feed(`대박 감정! +${n} 검이 ${fmt(got)}G에 팔렸습니다 (×${a.m.toFixed(1)})`,n>=12?'pin':'me')}
  else if(a.k==='cheap'){sfx.down();toast(`헐값 감정… ×${a.m.toFixed(1)} → +${fmt(got)}G`,'bad');feed(`헐값 감정… +${n} 검을 ${fmt(got)}G에 넘겼습니다`,'me')}
  else{sfx.coin();toast(`감정가 ×${a.m.toFixed(2)} → +${fmt(got)}G`,'good','sell');feed(`감정사에게 +${n} 검을 ${fmt(got)}G에 팔았습니다 (×${a.m.toFixed(2)})`,'me')}
  return got}
function sellEquipped(){
  if(busy)return;const n=S.sword.lvl,v=eff().sell;
  const go=()=>{const got=sellAppraised(n,v);S.sword=newSword(0);save();renderAll()};
  if(n>=8) confirmBox('감정사에게 판매',`+${n} ${tierOf(n).name}의 기준가는 ${fmt(v)}G입니다(화로 ${cur().name} ×${cur().sell} 반영). 감정 결과에 따라 보통 0.7~1.4배, 5% 확률로 대박(2~3배), 8% 확률로 헐값(0.4~0.6배)으로 팔립니다.`,go,false,'sell-confirm'); else go();
}
let jobCd=0;
function job(){if(performance.now()<jobCd)return;jobCd=performance.now()+1500;S.gold+=50;sfx.coin();save();renderAll()}

/* 화로 개입 */
const cd={bellows:0,log:0,water:0};
function bellows(){const now=Date.now();if(now<cd.bellows)return;cd.bellows=now+60000;F.heat=Math.min(100,F.heat+.3);sfx.blip();feed('내가 풀무질을 했습니다 (열기 +0.3)','me');toast('풀무질! 혼자선 미미하지만 다 같이 누르면 불이 커집니다.','','bellows');renderForge()}
function addLog(){const now=Date.now();if(now<cd.log)return;if(S.gold<1000){toast('GOLD가 부족합니다.','bad','nogold');return}S.gold-=1000;cd.log=now+30000;F.fuel=Math.min(100,F.fuel+3);sfx.blip();feed('내가 장작을 넣었습니다 (연료 +3)','me');save();renderAll()}
function water(){const now=Date.now();if(now<cd.water)return;if(S.gold<500){toast('GOLD가 부족합니다.','bad','nogold');return}S.gold-=500;cd.water=now+180000;F.heat=Math.max(0,F.heat-5);sfx.blip();feed('내가 화로에 물을 끼얹었습니다 (열기 −5)','me');save();renderAll()}
function fakeAction(){
  const r=Math.random(),who=pick(names);
  if(r<.42){const k=ri(2,16);F.heat=Math.min(100,F.heat+.3*k);feed(`${who} 외 ${k-1}명이 풀무질 (열기 +${(.3*k).toFixed(1)})`)}
  else if(r<.58){F.fuel=Math.min(100,F.fuel+3);feed(`${who}님이 장작을 넣었습니다`)}
  else if(r<.66){F.heat=Math.max(0,F.heat-5);feed(`${who}님이 물을 끼얹었습니다! (열기 −5)`)}
  else{const l=ri(8,17);const ok=Math.random()<.4;const destroyed=!ok&&l>=15&&Math.random()<.3;
    feed(ok?`${who}님이 ${ST[F.state].name}에서 +${l+1} 성공`:destroyed?`${who}님의 +${l} 검이 파괴되었습니다`:`${who}님이 +${l}에서 실패`)}
}

/* ===================== 피드 & 토스트 & 모달 ===================== */
const FEED=[];let pinUntil=0,pinMsg='';
function feed(msg,cls=''){const d=new Date();FEED.unshift({t:`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`,msg,cls});if(FEED.length>40)FEED.pop();renderFeed()}
function renderFeed(){const el=$('feed');let h='';if(Date.now()<pinUntil)h+=`<div class="pin">📢 ${esc(pinMsg)}</div>`;
  h+=FEED.map(f=>`<div class="${f.cls}"><time>${f.t}</time>${esc(f.msg)}</div>`).join('');el.innerHTML=h}
const esc=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const hidden=k=>k&&S.hide&&S.hide[k]>Date.now();
function hideFor(k){S.hide=S.hide||{};S.hide[k]=Date.now()+3600000;save()}
function toast(msg,cls='',kind){if(hidden(kind))return;const t=document.createElement('div');t.className='toast '+cls;
  const sp=document.createElement('span');sp.textContent=msg;t.appendChild(sp);
  if(kind){const id='h'+Math.random().toString(36).slice(2,8);const l=document.createElement('label');l.className='hide1h';l.htmlFor=id;
    l.innerHTML=`<input type="checkbox" id="${id}"> 이런 알림 1시간 안 보기`;l.querySelector('input').onchange=e=>{if(e.target.checked){hideFor(kind);t.remove()}};t.appendChild(l)}
  $('toasts').appendChild(t);let hover=false;t.onmouseenter=()=>hover=true;t.onmouseleave=()=>hover=false;
  const end=Date.now()+(kind?3800:2600);const iv=setInterval(()=>{if(!t.isConnected){clearInterval(iv);return}if(!hover&&Date.now()>end){clearInterval(iv);t.remove()}},200)}
function floatTxt(msg,color){['floats','ffloats'].forEach(id=>{$(id).replaceChildren();const d=document.createElement('div');d.className='float';d.style.color=color;d.textContent=msg;$(id).appendChild(d);setTimeout(()=>d.remove(),1200)})}
let mOk=null,mKind=null;
function confirmBox(title,body,ok,html,kind){if(hidden(kind)){ok();return}$('mTitle').textContent=title;$('mBody').innerHTML=(html?body:`<p class="desc" style="margin:0">${esc(body)}</p>`)+(kind?'<label class="hide1h" for="mHide"><input type="checkbox" id="mHide"> 1시간 동안 다시 묻지 않기</label>':'');mOk=ok;mKind=kind||null;$('modal').classList.add('on');setTimeout(()=>($('mBody').querySelector('input[type=text]')||$('mOk')).focus(),0)}
$('mCancel').onclick=()=>{$('modal').classList.remove('on');mOk=null};
$('mOk').onclick=()=>{if(mKind&&$('mHide')&&$('mHide').checked)hideFor(mKind);const f=mOk;$('modal').classList.remove('on');mOk=null;f&&f()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('mCancel').click()});

/* ===================== 렌더: 강화 페이지 ===================== */
function renderHUD(){$('hudGold').textContent=fmt(S.gold);$('hudShard').textContent=S.shards;$('hudTicket').textContent=S.items.ticket;
  const st=cur(),col=ST[F.state].pal[3];[$('hudState'),$('sceneState')].forEach(el=>{el.querySelector('i').style.background=col;el.querySelector('span').textContent=st.name});
  $('muteBtn').textContent=S.muted?'소리 꺼짐':'소리 켜짐';$('muteBtn').setAttribute('aria-pressed',S.muted)}
function chip(label,m,invert){if(m===1)return'';const good=invert?m<1:m>1;return`<span class="chip ${good?'up':'down'}">${label} ×${m}</span>`}
function renderForge(){
  renderHUD();const n=S.sword.lvl,t=tierOf(n),e=eff(),st=cur();
  $('sceneLvl').textContent='+'+n;$('sceneTier').textContent=S.sword.name?`「${S.sword.name}」 ${t.name}`:t.name;
  $('swName').textContent=`${t.name} +${n}`;$('swEng').textContent=S.sword.name?`각인: ${S.sword.name}`:'';
  $('rate').textContent=n>=20?'최고 단계':pct(e.succ);$('rate').style.color=e.succ>e.base?'var(--good)':e.succ<e.base?'var(--bad)':'var(--ink)';
  $('rateBase').textContent=n<20&&e.succ!==e.base?`기본 ${pct(e.base)}`:'';
  {const f=n>=20?0:1-e.succ;const x=f*e.destroy;const d=n>=15?f-x:(f-x)*dropP(n);const k=Math.max(0,f-x-d);
   const parts=[['o-c',e.crit,'대성공'],['o-s',e.succ-e.crit,'성공'],['o-k',k,'유지'],['o-d',d,'하락'],['o-x',x,'파괴']];
   const lg=n>=20?'':parts.filter(p=>p[1]>0).map(([c,v,l])=>`<span><i class="${c}"></i>${l} ${pct(v)}</span>`).join('')
     +(d>0&&S.items.charm>0&&n<15?' <span class="muted">부적이 하락 1회를 막음</span>':'')+(x>0&&S.items.ticket&&n>=15?' <span class="muted">방지권이 파괴 1회를 막음</span>':'')+(n>=CRIT_CAP&&n<20?' <span class="muted">+15부터는 대성공 없음</span>':'');
   ['odds','fOdds'].forEach(id=>[...$(id).children].forEach((el,i)=>el.style.width=(parts[i][1]*100)+'%'));$('oddsl').innerHTML=lg;$('fOddsl').innerHTML=lg;}
  renderFocusInfo(n,t,e,st);
  $('cost').textContent=n>=20?'-':fmt(e.cost)+'G';$('price').textContent=fmt(price(n))+'G';$('sell').textContent=fmt(e.sell)+'G';
  updEnh();
  $('sellBtn').disabled=busy;$('swapCnt').textContent=S.storage.length;$('swapBtn').disabled=busy;
  if(n>=5&&!S.reached5){S.reached5=true;save()}
  $('jobBtn').style.display=n===0&&S.gold<e.cost?'':'none';
  $('oTicket').textContent=S.items.ticket;$('oCharm').textContent=S.items.charm;$('oShard').textContent=S.shards;const sw=swingMs();$('swing').innerHTML=`<span style="color:${sw<1500?'var(--good)':'inherit'}">${(sw/1000).toFixed(sw%100?2:1)}초</span>`;
  // furnace
  const h=F.heat;$('gFill').style.width=h+'%';$('gFill').style.background=ST[bandOf(h)].pal[3];$('gLbl').textContent=`열기 ${h.toFixed(1)} / 연료 ${F.fuel.toFixed(0)}`;
  $('sceneHeat').textContent=`열기 ${Math.round(h)}`;
  {const sw=swingMs();$('effects').innerHTML=(chip('성공률',st.succ)+chip('파괴',st.destroy,true)+chip('강화비',st.cost,true)+chip('판매가',st.sell)+chip('대성공',critMult(F.state)))+`<span class="chip ${sw<1500?'up':''}">강화 ${(sw/1000).toFixed(sw%100?2:1)}초</span>`}
  $('stateDesc').textContent=`${st.name}: ${st.desc}`+(F.forced?' (개발자 패널로 고정됨)':'');
  const now=Date.now();
  const cdTxt=(k,label,price)=>now<cd[k]?`${label} <span class="muted">${Math.ceil((cd[k]-now)/1000)}초</span>`:`${label} <span class="muted">${price}</span>`;
  $('bellows').innerHTML=cdTxt('bellows','풀무질','무료');$('logBtn').innerHTML=cdTxt('log','장작','1,000G');$('waterBtn').innerHTML=cdTxt('water','물','500G');
  $('bellows').disabled=now<cd.bellows;$('logBtn').disabled=now<cd.log;$('waterBtn').disabled=now<cd.water;
  // golden hour
  const d=new Date(),m=d.getMinutes(),s=d.getSeconds();const g=$('golden');
  if(!F.golden){g.style.display='none'}else{g.style.display='';
    if(m<5){g.classList.add('live');$('goldenTxt').textContent=`청염 확정! ${4-m}:${String(59-s).padStart(2,'0')} 남음`}
    else{g.classList.remove('live');const left=(59-m)*60+(60-s);$('goldenTxt').textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')} 뒤 정각, 5분간 청염 확정`}}
  // forecast
  if(Date.now()<S.forecastUntil){$('fcBox').style.display='';}else $('fcBox').style.display='none';
}
let FC=[];
function makeForecast(){const g={fuel:F.fuel,heat:F.heat,npc:F.npcIn};const out=[];
  for(let k=0;k<20;k++){for(let s=0;s<30;s++){g.fuel=Math.max(0,g.fuel-.05);g.heat+=(g.fuel-g.heat)*.012+(Math.random()-.5)*.6;g.heat=Math.max(0,Math.min(100,g.heat));g.npc--;if(g.npc<=0){g.npc=1200;g.fuel=Math.min(100,g.fuel+45)}}
    const when=new Date(Date.now()+(k+1)*30000);out.push(F.golden&&when.getMinutes()<5?'blue':bandOf(g.heat))}
  FC=out;$('fcStrip').innerHTML=FC.map((s,i)=>`<i style="background:${ST[s].pal[3]}" title="${(i+1)*30}초 뒤: ${ST[s].name}"></i>`).join('')}

// 강화 버튼 대신 상태 표시: 비용·예약·망치질 진행도
function updEnh(){['enhanceBtn','fEnh'].forEach(id=>{const b=$(id),n=S.sword.lvl;
  if(n>=20){b.textContent='+20 완성';b.classList.remove('cool');return}
  if(quickReady()&&!busy){b.textContent=id==='fEnh'?`검을 누르면 빠른 단조 +${n}→+5 · 무료`:`검을 누르면 빠른 단조 +${n}→+5 · 무료`;b.classList.remove('cool');return}
  const c=fmt(eff().cost);b.textContent=queued?`다음 강화 예약됨 · ${c}G`:id==='fEnh'?`검을 누르면 강화 · ${c}G`:`검을 누르면 집중 강화 · ${c}G`;
  if(busy&&anim&&anim.T){b.classList.add('cool');b.style.setProperty('--p',Math.min(100,Math.round(100*(vNow()-anim.t0)/anim.T))+'%');return}
  b.classList.remove('cool')});
  const fi=$('fInspect');if(fi){fi.disabled=busy||!G3;fi.style.display=G3?'':'none'}}
/* ===================== 렌더: 거래 ===================== */
const swordImg=l=>spriteSrc(tierOf(l).id);
const swordLabel=s=>`${tierOf(s.lvl).name} +${s.lvl}${s.name?' 「'+esc(s.name)+'」':''}`;
function renderTrade(){
  // slots
  const all=[{s:S.sword,eq:true},...S.storage.map((s,i)=>({s,i}))];
  let h='';for(let k=0;k<5;k++){const it=all[k];if(!it){h+=`<div class="slot"><span class="muted">빈 칸</span></div>`;continue}
    const v=Math.round(price(it.s.lvl)*cur().sell);
    h+=`<div class="slot ${it.eq?'eq':''}"><img src="${swordImg(it.s.lvl)}" alt=""><span class="lvl">+${it.s.lvl}</span><span>${it.eq?'장착 중':tierOf(it.s.lvl).name}</span>
      ${it.eq?'':`<button class="btn sm" data-eq="${it.i}">장착</button><button class="btn sm" data-sellst="${it.i}">판매 ${fmt(v)}G</button>`}</div>`}
  $('slots').innerHTML=h;
  // list select
  const sel=$('listSel'),prev=sel.value;sel.innerHTML=all.map(it=>`<option value="${it.eq?'eq':it.i}">${swordLabel(it.s)}${it.eq?' (장착)':''}</option>`).join('');if([...sel.options].some(o=>o.value===prev))sel.value=prev;
  updListPrice();
  $('myList').innerHTML=S.listings.length?`<div class="list num">${S.listings.map(l=>`<div class="li"><img src="${swordImg(l.sword.lvl)}" alt=""><div class="t"><span>${swordLabel(l.sword)}</span><small>구매자 찾는 중 · ×${l.mult.toFixed(2)}</small></div><div class="p"><b>${fmt(l.price)}G</b><button class="btn sm" data-cancel="${l.id}">취소</button></div></div>`).join('')}</div>`:'<p class="desc" style="margin:0">등록한 매물이 없습니다.</p>';
  $('trades').innerHTML=S.trades.slice(0,10).map(t=>`<div class="li num"><img src="${swordImg(t.lvl)}" alt=""><div class="t"><span><span class="lvl">+${t.lvl}</span> ${tierOf(t.lvl).name}</span><small>${esc(t.from)} → ${esc(t.to)}</small></div><div class="p"><b>${fmt(t.price)}G</b></div></div>`).join('');
  // market
  const f=$('mkFilter').value,so=$('mkSort').value;
  let m=MARKET.filter(x=>f==='all'||(f==='0'?x.lvl<=7:f==='8'?x.lvl>=8&&x.lvl<=11:x.lvl>=12));
  m.sort((a,b)=>so==='lvl'?b.lvl-a.lvl||a.price-b.price:a.price-b.price);
  $('market').innerHTML=m.map(x=>`<div class="li num"><img src="${swordImg(x.lvl)}" alt=""><div class="t"><span><span class="lvl">+${x.lvl}</span> ${tierOf(x.lvl).name}</span><small>${esc(x.seller)} · ${x.ago}분 전 · 원가 ${fmt(price(x.lvl))} ×${x.mult.toFixed(2)}</small></div>
    <div class="p"><b>${fmt(x.price)}G</b><button class="btn sm ${S.gold>=x.price?'good':''}" data-buy="${x.id}" ${S.gold>=x.price?'':'disabled'}>구매</button></div></div>`).join('')||'<p class="desc">조건에 맞는 매물이 없습니다.</p>';
}
function selSword(){const v=$('listSel').value;return v==='eq'?S.sword:S.storage[+v]}
function updListPrice(){const m=+$('listMul').value,s=selSword();$('listMulTxt').textContent='×'+m.toFixed(2);$('listPrice').textContent=s?`${fmt(price(s.lvl)*m)}G (원가 ${fmt(price(s.lvl))}G)`:'-'}
$('listMul').oninput=updListPrice;$('listSel').onchange=updListPrice;
$('listBtn').onclick=()=>{if(busy)return;const v=$('listSel').value,s=selSword();if(!s)return;const m=+$('listMul').value;
  if(v==='eq')S.sword=newSword(0);else S.storage.splice(+v,1);
  const delay=(30+(m-1.1)/.3*60)*1000;S.listings.push({id:'l'+Date.now(),sword:s,mult:m,price:Math.round(price(s.lvl)*m),sellAt:Date.now()+delay});
  toast(`+${s.lvl} 검을 ${fmt(price(s.lvl)*m)}G에 등록했습니다`,'','trade');sfx.blip();save();renderAll()};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.buy){const x=MARKET.find(m=>m.id===b.dataset.buy);if(!x)return;if(S.storage.length>=4){toast('보관함이 가득 찼습니다 (5칸).','bad');return}
    if(S.gold<x.price){toast('GOLD가 부족합니다.','bad');return}
    S.gold-=x.price;S.storage.push(newSword(x.lvl));MARKET=MARKET.filter(m=>m!==x);S.trades.unshift({lvl:x.lvl,from:x.seller,to:'나',price:x.price});sfx.coin();
    feed(`내가 ${x.seller}님의 +${x.lvl} 검을 ${fmt(x.price)}G에 샀습니다`,'me');toast('보관함에 넣었습니다. 장착하면 강화할 수 있어요.','good','trade');save();renderAll()}
  if(b.dataset.eq!==undefined&&b.dataset.eq!==''){if(busy)return;const i=+b.dataset.eq;const tmp=S.sword;S.sword=S.storage[i];S.storage[i]=tmp;sfx.blip();save();renderAll()}
  if(b.dataset.sellst!==undefined&&b.dataset.sellst!==''){const i=+b.dataset.sellst,s=S.storage[i],v=Math.round(price(s.lvl)*cur().sell);
    confirmBox('감정사에게 판매',`보관함의 +${s.lvl} 검(기준가 ${fmt(v)}G)을 감정받아 팝니다. 보통 0.7~1.4배, 대박 5%, 헐값 8%.`,()=>{S.storage.splice(i,1);sellAppraised(s.lvl,v);save();renderAll()},false,'sell-confirm')}
  if(b.dataset.cancel){const l=S.listings.find(x=>x.id===b.dataset.cancel);if(!l)return;if(S.storage.length>=4){toast('보관함이 가득 차서 취소할 수 없습니다.','bad');return}
    S.listings=S.listings.filter(x=>x!==l);S.storage.push(l.sword);save();renderAll()}
  if(b.dataset.shop){buy(b.dataset.shop)}
});
$('mkFilter').onchange=renderTrade;$('mkSort').onchange=renderTrade;
function checkListings(){const now=Date.now();let ch=false;S.listings=S.listings.filter(l=>{if(now<l.sellAt)return true;const buyer=pick(names);S.gold+=l.price;S.trades.unshift({lvl:l.sword.lvl,from:'나',to:buyer,price:l.price});
  feed(`${buyer}님이 내 +${l.sword.lvl} 검을 ${fmt(l.price)}G에 샀습니다`,'me');toast(`판매 완료! +${fmt(l.price)}G`,'good','trade');sfx.coin();ch=true;return false});
  if(ch){S.trades=S.trades.slice(0,20);save();renderAll()}}

/* ===================== 상점 ===================== */
// 12×12 픽셀 아이콘 (검 스프라이트와 같은 색)
const IPAL={a:'#3a3836',b:'#868481',c:'#cbc6c2',d:'#a6a4a1',w:'#5d3b27',x:'#9a6f55',y:'#c59367',r:'#c93333',o:'#f8683c',g:'#ffe17d',t:'#0fb3ba',u:'#2bd0bf',v:'#207496',l:'#a8c64a',k:'#6c7834',n:'#393750'};
const ICONS={
 shield:['..aaaaaaaa..','.abbbbbbbba.','.abccbbbbba.','.abcbbllbba.','.abbbllllba.','.abbbkllbba.','.abbbbllbba.','..abbbbbba..','..abbbbbba..','...abbbba...','....abba....','.....aa.....'],
 glove:['..x.x.x.....','.xyxyxyx....','.xyxyxyx....','.xyxyxyx.x..','.xyyyyyyxyx.','.xyyyyyyyyx.','.xyyyyyyyx..','.xxyyyyyx...','..xxxxxxx...','..ooooooo...','..orororo...','..ooooooo...'],
 hammer:['.aaaaaa.....','abdcccba....','abbbbbba....','.aaaxaaa....','....yx......','....xw......','...yx.......','...xw.......','..yx........','..xw........','.yx.........','.w..........'],
 charm:['...yyyyyy...','...yxxxxy...','...yyyyyy...','...yrrrry...','...yryyry...','...yrrrry...','...yyryyy...','...yyryyy...','...yrrrry...','...yyyyyy...','...y.yy.y...','...y.yy.y...'],
 orb:['....aaaa....','..aavvttaa..','.avvttuutva.','.avttuucuta.','avttuuuuctta','avvttuutttva','.avvtttttva.','..aavvvvaa..','...wxxxxw...','..wxxyyxxw..','..wwwwwwww..','............'],
 chisel:['..........cb','.........cba','........cba.','.......cba..','......cba...','.....awa....','....xw......','...yx.......','..xw........','.yx.........','.w..........','............'],
 horn:['.........aa.','.......aabba','.....aabbdca','...aabbbbdca','.aabbbbbbdca','.abbbbbbbdca','.abbbbbbbdca','.aabbbbbbdca','...aaxbbbdca','....axaabbba','....axa..aa.','....aaa.....'],
 shards:['.....u......','....utu.....','...uttu.....','....uu..u...','.......utu..','..u...uttv..','.utu...vv...','.uttv.......','..vv..u.....','.....utu....','.....utv....','......v.....'],
};
Object.assign(ICONS,{
 coins:['..gggggg....','.goooooog...','.gggggggg...','..gggggg....','...gggggg...','..goooooog..','..gggggggg..','...gggggg...','....gggggg..','...goooooog.','...gggggggg.','....gggggg..'],
 bag:['....xxxx....','...x....x...','...x....x...','..wwwwwwww..','.wxxxxxxxxw.','.wxyyyyyyxw.','.wxyggggyxw.','.wxyggggyxw.','.wxyyyyyyxw.','.wxxxxxxxxw.','.wwwwwwwwww.','............'],
 crown:['............','............','.g...g...g..','.gg.ggg.gg..','.ggggggggg..','.goggrggog..','.ggggggggg..','.ooooooooo..','............','............','............','............'],
 lock:['....aaaa....','...a....a...','...a....a...','..bbbbbbbb..','..bddddddb..','..bdaaaadb..','..bddaaddb..','..bddaaddb..','..bddddddb..','..bbbbbbbb..','............','............']});
const ICON={};for(const k in ICONS){const cv=document.createElement('canvas');cv.width=12;cv.height=12;const x=cv.getContext('2d');ICONS[k].forEach((row,y)=>[...row.padEnd(12,'.').slice(0,12)].forEach((ch,xx)=>{if(IPAL[ch]){x.fillStyle=IPAL[ch];x.fillRect(xx,y,1,1)}}));ICON[k]=cv.toDataURL()}
const SHOP=[
  {id:'charm',name:'하락 방지 부적',icon:'charm',price:()=>cost(Math.max(5,Math.min(14,S.sword.lvl)))*3,desc:'+5~+14에서 단계 하락을 1회 막습니다. 값은 장착한 검 강화비의 3배입니다.',limit:()=>S.items.charm>=3?'최대 3개':''},
  {id:'forecast',name:'화로 예보서',icon:'orb',price:()=>2000,desc:'앞으로 10분간의 화로 예보를 30초 단위로 봅니다. 적중률은 약 70%입니다.',limit:()=>Date.now()<S.forecastUntil?`사용 중 · ${Math.ceil((S.forecastUntil-Date.now())/60000)}분 남음`:''},
  {id:'engrave',name:'검 각인',icon:'chisel',price:()=>5000,desc:'+10 이상 검에 이름을 새깁니다. 랭킹과 소식에 함께 표시됩니다.',limit:()=>S.sword.lvl<10?'장착한 검이 +10 이상이어야 합니다':''},
  {id:'mega',name:'확성기',icon:'horn',price:()=>3000,desc:'서버 소식 맨 위에 한 줄 메시지를 30초간 고정합니다.',limit:()=>Date.now()<pinUntil?'다른 확성기가 사용 중입니다':''},
  {id:'exchange',name:'파편 교환',icon:'shards',price:()=>0,cur:`파편 ${SHARD_NEED}개`,desc:`+15 이상 검이 부서질 때 받는 파편 ${SHARD_NEED}개를 파괴 방지권 1장으로 바꿉니다.`,limit:()=>S.shards<SHARD_NEED?`파편이 ${SHARD_NEED-S.shards}개 더 필요합니다`:S.items.ticket>=1?'방지권은 1장만 보유할 수 있습니다':''},
];
function renderShop(){$('shop').innerHTML=SHOP.map(it=>{const p=it.price(),lim=it.limit();const can=!lim&&(it.id==='exchange'||S.gold>=p);
  return`<div class="px card"><img class="icon" src="${ICON[it.icon]}" alt=""><h3>${it.name}</h3><div class="price num">${it.cur||fmt(p)+'G'}</div><p class="desc">${it.desc}</p>
  <div class="row"><button class="btn ${can?'hot':''}" data-shop="${it.id}" ${can?'':'disabled'}>${it.id==='exchange'?'교환':'구매'}</button><span class="desc">${lim||(S.gold<p&&it.id!=='exchange'?'GOLD 부족':'')}</span></div></div>`}).join('')}
function buy(id){const it=SHOP.find(x=>x.id===id);if(!it||it.limit())return;const p=it.price();
  const pay=()=>{if(id!=='exchange'){if(S.gold<p){toast('GOLD가 부족합니다.','bad');return false}S.gold-=p}return true};
  if(id==='engrave'){confirmBox('검 각인',`<label for="engIn" class="desc">새길 이름 (8자 이내)</label><input type="text" id="engIn" maxlength="8" value="${esc(S.sword.name)}">`,()=>{const v=$('engIn').value.trim();if(!v){toast('이름을 입력하세요.','bad');return}if(!pay())return;S.sword.name=v;feed(`내 +${S.sword.lvl} 검에 「${v}」를 새겼습니다`,'me');sfx.save();save();renderAll()},true);return}
  if(id==='mega'){confirmBox('확성기',`<label for="megaIn" class="desc">서버 전체에 보낼 한 줄 (30자 이내)</label><input type="text" id="megaIn" maxlength="30">`,()=>{const v=$('megaIn').value.trim();if(!v){toast('메시지를 입력하세요.','bad');return}if(!pay())return;pinMsg='나: '+v;pinUntil=Date.now()+30000;sfx.coin();save();renderAll()},true);return}
  if(!pay())return;
  if(id==='ticket')S.items.ticket++;else if(id==='charm')S.items.charm++;
  else if(id==='forecast'){S.forecastUntil=Date.now()+600000;makeForecast()}
  else if(id==='exchange'){S.shards-=SHARD_NEED;S.items.ticket++}
  sfx.coin();toast(`${it.name}${id==='exchange'?' 완료':' 구매'}`,'good','shop');save();renderAll()}

{const NI={forge:'hammer',trade:'coins',shop:'bag',rank:'crown',raid:'lock'};document.querySelectorAll('.ni').forEach(el=>{const k=el.parentElement.dataset.page;el.style.backgroundImage=`url(${ICON[NI[k]]})`})}
/* ===================== 랭킹 ===================== */
function renderRank(){const best=Math.max(S.sword.lvl,...S.storage.map(s=>s.lvl));
  const me={name:'나',lvl:best,gold:S.gold,me:true,sw:S.sword.name};
  const all=[...RANK,me].sort((a,b)=>b.lvl-a.lvl||b.gold-a.gold);
  const row=(r,i)=>`<div class="li num ${i<3?'top'+(i+1):''} ${r.me?'me':''}"><span class="no">${i+1}</span><img src="${swordImg(r.lvl)}" alt=""><div class="t"><span>${esc(r.name)}${r.me?' <span class="muted">(나)</span>':''}</span><small><span class="lvl">+${r.lvl}</span> ${tierOf(r.lvl).name}${r.sw?' 「'+esc(r.sw)+'」':''}</small></div><div class="p"><b>${fmt(r.gold)}</b><small class="muted">GOLD</small></div></div>`;
  const mi=all.indexOf(me);
  $('rank').innerHTML=(mi>9?`<p class="desc" style="margin:0 0 4px">내 순위 <b class="lvl">${mi+1}위</b> / ${all.length}명</p>`:'')+all.map(row).join('');}

/* ===================== 탭 / 공통 ===================== */
// 페이지 전환은 React 라우터가 맡는다: 라우트가 바뀌면 setPage()가 불린다 (보이는 페이지·탭 표시는 React가 그림)
let page=initialPage;
document.body.dataset.page=page;
function setPage(next){if(next===page)return;page=next;document.body.dataset.page=page;window.scrollTo(0,0);renderAll()}
function renderAll(){renderForge();renderFeed();if(page==='trade')renderTrade();if(page==='shop')renderShop();if(page==='rank')renderRank()}
$('sellBtn').onclick=sellEquipped;$('jobBtn').onclick=job;
$('bellows').onclick=bellows;$('logBtn').onclick=addLog;$('waterBtn').onclick=water;
$('muteBtn').onclick=()=>{S.muted=!S.muted;save();renderHUD()};
// dev
$('devbtn').onclick=()=>{const on=$('dev').classList.toggle('on');$('devbtn').setAttribute('aria-expanded',on);if(on)renderSprites()};
$('devClose').onclick=()=>{$('dev').classList.remove('on');$('devbtn').setAttribute('aria-expanded',false)};
$('devState').onchange=e=>{F.forced=e.target.value;stepFurnace(0)};
$('devHeat').oninput=e=>{F.heat=+e.target.value;F.fuel=+e.target.value};
$('devGold').onclick=()=>{S.gold+=100000;save();renderAll()};
$('devUp').onclick=()=>{if(busy)return;S.sword.lvl=Math.min(20,S.sword.lvl+1);save();renderAll()};
$('devDown').onclick=()=>{if(busy)return;S.sword.lvl=Math.max(0,S.sword.lvl-1);save();renderAll()};
$('devSpeed').onclick=()=>{F.speed=F.speed===1?10:F.speed===10?60:1;$('devSpeed').textContent='시간 ×'+F.speed};
$('devGolden').onclick=()=>{F.golden=!F.golden;$('devGolden').textContent='정각 청염 '+(F.golden?'켜짐':'꺼짐');stepFurnace(0);renderForge()};
let auto=false,autoN={tries:0,succ:0,down:0,destroy:0,t0:0};
function setAuto(on,msg){auto=on;$('devAuto').textContent=on?'자동 강화 정지':'자동 강화 시작';$('devAuto').setAttribute('aria-pressed',on);if(msg)toast(msg)}
$('devAuto').onclick=()=>{if(!auto){autoN={tries:0,succ:0,down:0,destroy:0,t0:Date.now(),start:S.sword.lvl}}setAuto(!auto)};
function autoTick(){if(!auto||busy)return;const tg=+$('devTarget').value;
  if(S.sword.lvl>=tg){setAuto(false,`자동 강화 완료: +${tg} 도달 (${autoN.tries}회)`);return}
  if(S.gold<eff().cost){if($('devAutoGold').checked)S.gold+=100000;else{setAuto(false,'골드가 부족해 자동 강화를 멈췄습니다.');return}}
  const before=S.sword.lvl,stats={...S.stats};enhance();autoN.tries++;autoN.before=before;autoN.d0=stats.destroyed}
function autoStat(){if(!autoN.t0){return}$('devAutoStat').textContent=`시도 ${autoN.tries}회 · 성공 ${S.stats.succ-(autoN.s0??(autoN.s0=S.stats.succ))}회 · 파괴 ${S.stats.destroyed-(autoN.x0??(autoN.x0=S.stats.destroyed))}회 · ${Math.round((Date.now()-autoN.t0)/1000)}초`}
$('devReset').onclick=()=>confirmBox('저장 초기화','GOLD, 검, 아이템을 처음 상태로 되돌립니다.',()=>{S=DEF();save();renderAll()});

/* ===================== 검 교체 (보관함 ↔ 장착) ===================== */
function openSwap(){if(busy)return;
  const items=S.storage.map((sw,i)=>`<div class="li num"><img src="${swordImg(sw.lvl)}" alt=""><div class="t"><span>${swordLabel(sw)}</span><small>원가 ${fmt(price(sw.lvl))}G</small></div><div class="p"><button class="btn sm hot" data-swap="${i}">장착</button></div></div>`).join('');
  confirmBox('검 교체',`<p class="desc" style="margin:0 0 6px">지금 장착: <b class="lvl">${swordLabel(S.sword)}</b>. 고른 검과 자리를 바꿉니다.</p><div class="swaplist">${items||'<p class="desc">보관함이 비어 있습니다. 거래 탭에서 검을 사면 여기서 바꿀 수 있어요.</p>'}</div>`,null,true);
  $('mOk').style.display='none';$('mCancel').textContent='닫기';}
$('swapBtn').onclick=openSwap;
document.addEventListener('click',e=>{const b=e.target.closest('[data-swap]');if(!b||busy)return;const i=+b.dataset.swap;const tmp=S.sword;S.sword=S.storage[i];S.storage[i]=tmp;streak=0;
  $('modal').classList.remove('on');$('mOk').style.display='';$('mCancel').textContent='취소';sfx.blip();floatTxt(`${tierOf(S.sword.lvl).name} +${S.sword.lvl} 장착`,'var(--gold)');save();renderAll()});
$('mCancel').addEventListener('click',()=>{$('mOk').style.display='';$('mCancel').textContent='취소'});

/* ===================== 개발: 검 이미지 교체 ===================== */
function renderSprites(){$('sprites').innerHTML=TIERS.map(t=>`<div class="sp"><img src="${spriteSrc(t.id)}" alt="${t.name}"><span>${t.name}<br><span class="muted">~+${t.max}</span></span>
  <label class="btn sm" for="up-${t.id}">교체</label><input type="file" accept="image/*" id="up-${t.id}" data-up="${t.id}">${CUSTOM[t.id]?`<button class="btn sm" data-reset="${t.id}">기본</button>`:''}</div>`).join('')}
function keyWhite(x){const d=x.getImageData(0,0,64,64),a=d.data;const idx=(X,Y)=>(Y*64+X)*4;const c0=idx(0,0);if(a[c0+3]<10)return;
  const bg=[a[c0],a[c0+1],a[c0+2]];const near=i=>a[i+3]>0&&Math.abs(a[i]-bg[0])+Math.abs(a[i+1]-bg[1])+Math.abs(a[i+2]-bg[2])<=40;
  const st=[];for(let i=0;i<64;i++)st.push([i,0],[i,63],[0,i],[63,i]);const seen=new Uint8Array(4096);
  while(st.length){const [X,Y]=st.pop();if(X<0||Y<0||X>63||Y>63)continue;const k=Y*64+X;if(seen[k])continue;seen[k]=1;const i=k*4;if(!near(i))continue;a[i+3]=0;st.push([X+1,Y],[X-1,Y],[X,Y+1],[X,Y-1])}
  x.putImageData(d,0,0)}
document.addEventListener('change',e=>{const inp=e.target.closest('[data-up]');if(!inp||!inp.files[0])return;const id=inp.dataset.up;const fr=new FileReader();
  fr.onload=()=>{const im=new Image();im.onload=()=>{const cv=document.createElement('canvas');cv.width=64;cv.height=64;const x=cv.getContext('2d');x.imageSmoothingEnabled=false;
      const sc=Math.min(64/im.width,64/im.height),w=Math.round(im.width*sc),h=Math.round(im.height*sc);x.drawImage(im,Math.floor((64-w)/2),Math.floor((64-h)/2),w,h);keyWhite(x);
      CUSTOM[id]=cv.toDataURL('image/png');try{localStorage.setItem('forge-sprites',JSON.stringify(CUSTOM))}catch(err){toast('저장 공간이 부족해 이번 접속에만 적용됩니다.','bad')}
      loadSprite(id);renderSprites();renderAll();toast(`${TIERS.find(t=>t.id===id).name} 그림을 바꿨습니다`,'good')};im.onerror=()=>toast('이미지를 읽지 못했습니다. PNG나 JPG를 골라주세요.','bad');im.src=fr.result};
  fr.readAsDataURL(inp.files[0]);inp.value=''});
document.addEventListener('click',e=>{const b=e.target.closest('[data-reset]');if(!b)return;delete CUSTOM[b.dataset.reset];try{localStorage.setItem('forge-sprites',JSON.stringify(CUSTOM))}catch(err){}loadSprite(b.dataset.reset);renderSprites();renderAll()});

/* ===================== 집중 모드 ===================== */
const LORE={stick:'마당에서 주운 나뭇가지. 검이라 부르기엔 민망하지만, 모든 대장장이의 첫 검은 이것이었다.',
  wood:'단단한 참나무를 깎아 만든 목검. 연습용이지만 손에 익을수록 제법 묵직해진다.',
  iron:'화로에서 처음 제대로 두드려 낸 쇠검. 이제야 날이 서기 시작했다.',
  crystal:'청옥을 녹여 입힌 검. 청염 아래에서 두드리면 더 맑게 운다는 소문이 있다.',
  flame:'화로의 불을 그대로 품은 검. +20에 이른 자의 이름은 서버에 새겨진다.'};
const fcan=document.getElementById('fcan'),fc=fcan.getContext('2d');fc.imageSmoothingEnabled=false;
let focusOn=false;const FPT=[];
const FCEN=[80,80],FPIV=[-22,24],FLEN=77,F_REST=.10,F_UP=-.35,F_HIT=.502;
// 집중 모드: 3D 상자를 DOM에서 옮기지 않는다(옮기면 캔버스를 다시 붙이느라 첫 프레임이 크게 끊김).
// 대신 그 자리에서 position:fixed로 띄워, 집중 화면의 빈 자리(fstage)까지 크기·위치를 부드럽게 옮긴다.
const SB=document.getElementById('scenebox'),sbHold=document.createElement('div');sbHold.className='sbhold';
let floatT=0;
const placeRect=r=>{SB.style.left=r.left+'px';SB.style.top=r.top+'px';SB.style.width=r.width+'px';SB.style.height=r.height+'px'};
function floatTo(r){SB.classList.add('flyanim');placeRect(r)}
window.addEventListener('resize',()=>{if(focusOn&&G3)placeRect($('fstage').getBoundingClientRect())});
function openFocus(){if(focusOn)return;focusOn=true;$('focus').classList.add('on');document.body.classList.add('focusing');
  if(G3){clearTimeout(floatT);$('fstage').classList.add('g3');
    if(!SB.classList.contains('floating')){const r=SB.getBoundingClientRect();sbHold.style.height=r.height+'px';SB.before(sbHold);SB.classList.remove('flyanim');placeRect(r);SB.classList.add('floating')}
    requestAnimationFrame(()=>floatTo($('fstage').getBoundingClientRect()));SB.classList.add('blurbg');G3.goal=1}
  renderForge();setTimeout(()=>$('focus').focus({preventScroll:true}),0)}
function closeFocus(){if(!focusOn)return;focusOn=false;$('focus').classList.remove('on');document.body.classList.remove('focusing');FPT.length=0;
  if(G3){SB.classList.remove('blurbg');$('fstage').classList.remove('g3');G3.goal=0;floatTo(sbHold.getBoundingClientRect());
    clearTimeout(floatT);floatT=setTimeout(()=>{if(focusOn)return;SB.classList.remove('floating','flyanim');SB.style.left=SB.style.top=SB.style.width=SB.style.height='';sbHold.remove()},380)}}
scene.addEventListener('click',e=>{const r=scene.getBoundingClientRect();
  if(G3){const x=(e.clientX-r.left)/r.width*G3.W(),y=(e.clientY-r.top)/r.height*G3.H();if(G3.hitHammer(x,y)){G3.twirl();return}
    if(focusOn){const [sx,sy,sr]=G3.sw;if(Math.hypot(x-sx,y-sy)<sr*1.9)enhance();return}}
  if(focusOn)return;
  if(G3){const x=(e.clientX-r.left)/r.width*G3.W(),y=(e.clientY-r.top)/r.height*G3.H();const [sx,sy,sr]=G3.sw;if(Math.hypot(x-sx,y-sy)<sr*1.3)openFocus();return}
  const x=(e.clientX-r.left)/r.width*320,y=(e.clientY-r.top)/r.height*180;if(x>200&&x<290&&y>28&&y<116)openFocus()});
$('fClose').onclick=closeFocus;$('fInspect').onclick=()=>{if(G3)G3.inspect()};
fcan.addEventListener('click',()=>{if(focusOn&&!G3)enhance()});// 3D가 없을 때의 집중 화면
document.addEventListener('keydown',e=>{if(!focusOn||$('modal').classList.contains('on'))return;if((e.key===' '||e.key==='Enter')&&!e.target.closest('button,input,select,textarea')){e.preventDefault();enhance()}});
$('focus').addEventListener('click',e=>{if(e.target.id==='focus')closeFocus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&focusOn&&!$('modal').classList.contains('on'))closeFocus()});
function renderFocusInfo(n,t,e,st){if(!focusOn)return;
  $('fName').textContent=`${t.name} +${n}`;$('fEng').textContent=S.sword.name?`「${S.sword.name}」`:'';$('fLore').textContent=LORE[t.id];
  const nt=TIERS[TIERS.indexOf(t)+1];$('fNext').textContent=n>=20?'최고 단계에 도달한 검입니다.':nt?`+${t.max+1}이 되면 ${nt.name}(으)로 바뀝니다.`:`+20까지 ${20-n}단계 남았습니다.`;
  $('fRate').textContent=n>=20?'최고 단계':pct(e.succ);$('fRate').style.color=$('rate').style.color;$('fRateBase').textContent=$('rateBase').textContent;
  $('fCost').textContent=$('cost').textContent;$('fSwing').innerHTML=$('swing').innerHTML;$('fPrice').textContent=$('price').textContent;$('fSell').textContent=$('sell').textContent;
  const el=$('fState');el.querySelector('i').style.background=ST[F.state].pal[3];el.querySelector('span').textContent=`${st.name} · 열기 ${Math.round(F.heat)}`;}
function fSparks(n,big){const pal=F.pal.map(rgb);for(let i=0;i<n*1.4;i++){const a=rnd(-3.1,.2),sp=rnd(50,big?190:130);FPT.push({x:FCEN[0]+rnd(-4,4),y:FCEN[1]+rnd(-4,4),vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,g:240,life:rnd(.3,.9),c:pick([pal[3],pal[4],'#fff6cf']),s:Math.random()<.35?3:2})}}
function fDust(){for(let i=0;i<14;i++)FPT.push({x:FCEN[0]+rnd(-10,10),y:FCEN[1]+rnd(-4,6),vx:rnd(-30,30),vy:rnd(-20,-6),g:12,life:rnd(.4,.8),c:pick([IR[2],IR[3],NV[6]]),s:3})}
function fBreak(lvl){const sp=SPR[tierOf(lvl).id];if(!sp)return;for(const [x,y,col] of sp.px){if((x+y)%2)continue;const dx=x-32,dy=y-32;FPT.push({x:16+x*2,y:16+y*2,vx:dx*rnd(3,7)+rnd(-25,25),vy:dy*rnd(2,4)-rnd(40,110),g:300,life:rnd(.7,1.4),c:col,s:3})}}
function drawFocus(t,dt){const x=fc,pal=F.pal.map(rgb),n=S.sword.lvl,tid=tierOf(n).id;
  x.clearRect(0,0,160,160);x.save();if(shake>0)x.translate(ri(-3,3),ri(-3,2));
  // 스포트라이트: 디더링한 원 세 겹 (화로 색이 은은히 비침)
  const rings=[[74,NV[2],1],[60,NV[3],1],[44,pal[0],2]];
  for(const [r,col,st] of rings){x.fillStyle=col;for(let yy=FCEN[1]-r;yy<FCEN[1]+r;yy++){const w=Math.sqrt(r*r-(yy-FCEN[1])**2);for(let xx=Math.ceil(FCEN[0]-w);xx<FCEN[0]+w;xx++)if(st===1?(xx+yy)%2===0:(xx%2===0&&yy%2===0))x.fillRect(xx,yy,1,1)}}
  // 바닥 그림자
  x.fillStyle='#0e0d1b';for(let k=0;k<5;k++)x.fillRect(46+k*4,146-k,68-k*8,2);
  const bob=Math.round(Math.sin(t*2)*2);
  if(!(anim&&anim.broken)&&IMG[tid].complete){
    if(n>=12){const g=tint(tid,n>=16?'#f9a03c':'#2bd0bf');x.globalAlpha=.35+.25*Math.sin(t*4)+Math.min(.3,(n-12)*.04);for(const [ox,oy] of [[-2,0],[2,0],[0,-2],[0,2]])x.drawImage(g,16+ox,16+bob+oy,128,128);x.globalAlpha=1}
    x.drawImage(IMG[tid],16,16+bob,128,128);
    if(flash>0&&SPR[tid]){x.globalAlpha=flash>.25?1:.5;x.drawImage(SPR[tid].white,16,16+bob,128,128);x.globalAlpha=1}
    if(n>=12&&Math.random()<(n-10)*dt*1.6)FPT.push({x:rnd(30,140),y:rnd(20,130),vx:0,vy:-rnd(8,18),g:0,life:rnd(.5,1),c:n>=16?pick(['#ffe17d','#f8683c','#f9a03c']):pick(['#2bd0bf','#0fb3ba','#d8fff8']),s:2});
  }
  hammerOn(x,poseAng(hammerPose(vNow()),F_REST,F_UP,F_HIT),FPIV,FLEN,1.5);
  for(let i=FPT.length-1;i>=0;i--){const p=FPT[i];p.life-=dt;if(p.life<=0){FPT.splice(i,1);continue}p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.y>150&&p.g){p.y=150;p.vy*=-.3;p.vx*=.6}x.fillStyle=p.c;x.fillRect(Math.round(p.x),Math.round(p.y),p.s,p.s)}
  x.restore()}

/* ===================== 3D 복셀 대장간 (three.js) ===================== */
// 3D는 배경(벽·바닥·화로)과 전경(모루·검·망치) 두 장으로 나눠 그린다.
// 그 사이에 2D 불꽃 층이 끼고, 맨 위 2D 층에는 스파크·파편이 그려진다. 집중 모드에서는 배경 두 장만 흐려진다.
let G3=null;
const bg3=document.getElementById('bg3'),fg3=document.getElementById('fg3'),fl2=document.getElementById('fl2'),flx=fl2.getContext('2d');
const sbox=document.getElementById('scenebox');
function hasWebGL(){try{const cv=document.createElement('canvas');return !!(cv.getContext('webgl2')||cv.getContext('webgl'))}catch(e){return false}}
function init3D(T){
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  // --- 16×16 픽셀 텍스처 (검에서 뽑은 색만 사용, 시드 고정 난수) ---
  let seed=7;const rr=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  const tex=draw=>{const cv=document.createElement('canvas');cv.width=16;cv.height=16;const x=cv.getContext('2d');draw(x);const t=new T.CanvasTexture(cv);
    t.magFilter=T.NearestFilter;t.minFilter=T.NearestFilter;t.generateMipmaps=false;t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;return t};
  const P=(x,X,Y,c)=>{x.fillStyle=c;x.fillRect(X,Y,1,1)},R=(x,X,Y,W,H,c)=>{x.fillStyle=c;x.fillRect(X,Y,W,H)};
  const bricks=(x,mortar,face,hi,lo,noise)=>{R(x,0,0,16,16,mortar);for(let r=0;r<4;r++)for(let k=-1;k<2;k++){const X=k*8+(r%2?4:0),Y=r*4;R(x,X+1,Y,7,3,face);R(x,X+1,Y,7,1,hi);R(x,X+7,Y,1,3,lo)}
    for(let i=0;i<14;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),noise)};
  const TX={
    wall:tex(x=>bricks(x,NV[1],NV[4],NV[5],NV[3],NV[3])),
    stone:tex(x=>{R(x,0,0,16,16,IR[1]);for(let r=0;r<2;r++)for(let k=-1;k<2;k++){const X=k*8+(r?4:0),Y=r*8;R(x,X+1,Y+1,7,6,IR[3]);R(x,X+1,Y+1,7,1,IR[4]);R(x,X+7,Y+1,1,6,IR[2]);R(x,X+1,Y+6,7,1,IR[2])}
      for(let i=0;i<20;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),rr()<.5?IR[2]:IR[4])}),
    inner:tex(x=>bricks(x,'#0b0a16','#16152a','#1c1b33','#100f20','#0b0a16')),
    plank:tex(x=>{R(x,0,0,16,16,WD[2]);for(let r=0;r<4;r++){const Y=r*4;R(x,0,Y,16,1,WD[3]);R(x,0,Y+3,16,1,WD[1]);P(x,(r*5+3)%16,Y+1,WD[1]);P(x,(r*7+9)%16,Y+2,WD[3]);R(x,(r*6+2)%16,Y,1,4,WD[0])}}),
    logSide:tex(x=>{R(x,0,0,16,16,WD[1]);for(let X=0;X<16;X++){if(X%3===0)R(x,X,0,1,16,WD[0]);if(X%5===2)R(x,X,0,1,16,WD[2])}for(let i=0;i<10;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),WD[0])}),
    logTop:tex(x=>{R(x,0,0,16,16,WD[1]);R(x,1,1,14,14,WD[4]);R(x,3,3,10,10,WD[3]);R(x,5,5,6,6,WD[4]);R(x,7,7,2,2,WD[3])}),
    iron:tex(x=>{R(x,0,0,16,16,IR[3]);for(let i=0;i<26;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),rr()<.5?IR[2]:IR[4]);R(x,0,0,16,1,IR[4])}),
    ironTop:tex(x=>{R(x,0,0,16,16,IR[4]);for(let i=0;i<20;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),rr()<.5?IR[3]:IR[5]);R(x,0,0,16,1,IR[5])}),
    coal:tex(x=>{R(x,0,0,16,16,NV[1]);for(let i=0;i<9;i++){const X=Math.floor(rr()*14),Y=Math.floor(rr()*14);R(x,X,Y,2,2,IR[0]);P(x,X+1,Y,IR[1])}for(let i=0;i<10;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),rr()<.6?'#f8683c':'#ffe17d')}),
    wood:tex(x=>{R(x,0,0,16,16,WD[3]);for(let Y=0;Y<16;Y+=4)R(x,0,Y,16,1,WD[2]);for(let i=0;i<8;i++)P(x,Math.floor(rr()*16),Math.floor(rr()*16),WD[4])}),
  };
  const M={};for(const k in TX)M[k]=new T.MeshLambertMaterial({map:TX[k]});
  M.coal.emissive=new T.Color('#f8683c');M.coal.emissiveMap=TX.coal;M.coal.emissiveIntensity=.6;
  M.inner.color=new T.Color(0x3a3a48);M.inner.emissive=new T.Color('#c93333');M.inner.emissiveMap=TX.inner;M.inner.emissiveIntensity=.4;
  const logMats=[M.logSide,M.logSide,M.logTop,M.logTop,M.logSide,M.logSide];
  // --- 블록 헬퍼: 같은 재질은 인스턴스 한 번에 그림 ---
  const unit=new T.BoxGeometry(1,1,1);
  const blocks=(scene,mat,list)=>{if(!list.length)return;const m=new T.InstancedMesh(unit,mat,list.length);const o=new T.Object3D();list.forEach((p,i)=>{o.position.set(p[0],p[1],p[2]);o.updateMatrix();m.setMatrixAt(i,o.matrix)});scene.add(m);return m};
  // 크기가 다른 상자도 텍셀 밀도(블록당 16px)가 같도록 UV를 면 크기에 맞춘다
  const boxGeo=(sx,sy,sz)=>{const g=new T.BoxGeometry(sx,sy,sz);const uv=g.attributes.uv;const dims=[[sz,sy],[sz,sy],[sx,sz],[sx,sz],[sx,sy],[sx,sy]];
    for(let f=0;f<6;f++)for(let k=0;k<4;k++){const i=f*4+k;uv.setXY(i,uv.getX(i)*dims[f][0],uv.getY(i)*dims[f][1])}return g};
  const part=(parent,mat,x,y,z,sx,sy,sz)=>{const m=new T.Mesh(boxGeo(sx,sy,sz),mat);m.position.set(x,y,z);parent.add(m);return m};

  /* --- 배경 장면 --- */
  const bgS=new T.Scene();bgS.background=new T.Color(NV[0]);
  const L={floor:[],wall:[],stone:[],inner:[],coal:[]};
  for(let x=-10;x<=10;x++)for(let z=-4;z<=6;z++)L.floor.push([x,-.5,z]);
  for(let x=-10;x<=10;x++)for(let y=0;y<9;y++)L.wall.push([x,y+.5,-4]);
  for(let z=-3;z<=4;z++)for(let y=0;y<9;y++)L.wall.push([-10,y+.5,z]);
  blocks(bgS,M.plank,L.floor);blocks(bgS,M.wall,L.wall);
  // 최소·최대 좌표로 상자 하나 (블록당 16px 텍셀 유지)
  const box=(parent,mat,x0,y0,z0,x1,y1,z1)=>{const a=Math.min(x0,x1),b=Math.max(x0,x1),c0=Math.min(y0,y1),d=Math.max(y0,y1),e=Math.min(z0,z1),f=Math.max(z0,z1);return part(parent,mat,(a+b)/2,(c0+d)/2,(e+f)/2,b-a,d-c0,f-e)};
  M.stoneDark=M.stone.clone();M.stoneDark.color=new T.Color(0x9b98aa);M.ironDark=M.iron.clone();M.ironDark.color=new T.Color(0x77768a);
  M.leather=new T.MeshLambertMaterial({map:TX.logSide,color:new T.Color(0x8a5a48)});
  /* --- 화로: 받침 2단 · 기둥 · 아치형 화구 · 철 띠 모서리 · 계단식 처마 · 굴뚝 · 열린 철문 · 풀무 --- */
  const FX0=-6,FX1=-2,FZ0=-3.1,FZ1=-1.5,OX0=-5,OX1=-3,OY0=1.2,OY1=3.6;
  box(bgS,M.stoneDark,-6.7,0,-3.5,-1.3,.45,-.85);box(bgS,M.stone,-6.35,.45,-3.3,-1.65,.8,-1.15);
  box(bgS,M.ironDark,-4.7,.1,-.86,-3.3,.38,-.8);box(bgS,M.ironTop,-4.25,.2,-.8,-3.75,.28,-.72);
  box(bgS,M.stone,FX0,.8,FZ0,OX0,4.2,FZ1);box(bgS,M.stone,OX1,.8,FZ0,FX1,4.2,FZ1);
  box(bgS,M.stone,OX0,.8,FZ0,OX1,OY0,FZ1);box(bgS,M.stone,OX0,OY1,FZ0,OX1,4.2,FZ1);
  box(bgS,M.inner,OX0,OY0,FZ0,OX1,OY1,FZ0+.3);
  // 아치: 위 모서리를 계단처럼 깎음
  box(bgS,M.stone,OX0,OY1-.35,FZ1-.7,OX0+.4,OY1,FZ1);box(bgS,M.stone,OX1-.4,OY1-.35,FZ1-.7,OX1,OY1,FZ1);
  box(bgS,M.stone,OX0,OY1-.65,FZ1-.7,OX0+.18,OY1-.35,FZ1);box(bgS,M.stone,OX1-.18,OY1-.65,FZ1-.7,OX1,OY1-.35,FZ1);
  // 앞으로 튀어나온 모서리 기둥 + 철 띠 + 리벳
  for(const x of [FX0-.2,FX1-.25]){box(bgS,M.stoneDark,x,.8,FZ1-.1,x+.45,4.2,FZ1+.18);
    for(const y of [1.25,2.55,3.75]){box(bgS,M.ironDark,x-.03,y,FZ1-.12,x+.48,y+.15,FZ1+.21);box(bgS,M.ironTop,x+.19,y+.04,FZ1+.21,x+.26,y+.11,FZ1+.25)}}
  // 화구 둘레 쐐기돌 띠
  box(bgS,M.stoneDark,OX0-.15,OY1,FZ1,OX1+.15,OY1+.3,FZ1+.12);box(bgS,M.stoneDark,OX0-.15,OY0-.25,FZ1,OX1+.15,OY0,FZ1+.12);
  // 계단식 처마와 굴뚝
  box(bgS,M.stone,-6.6,4.2,-3.4,-1.4,4.5,-1.1);box(bgS,M.ironDark,-6.65,4.2,-1.12,-1.35,4.32,-1.05);
  box(bgS,M.stoneDark,-6.2,4.5,-3.25,-1.8,5.0,-1.4);box(bgS,M.stone,-5.6,5.0,-3.15,-2.4,5.4,-1.7);
  box(bgS,M.stone,-4.75,5.4,-3.05,-3.25,9.2,-2.0);
  for(const y of [6.3,7.7]){box(bgS,M.ironDark,-4.85,y,-3.1,-3.15,y+.18,-1.9);box(bgS,M.ironTop,-4.05,y+.05,-1.9,-3.95,y+.13,-1.86)}
  // 숯 (높낮이를 들쭉날쭉하게)
  for(let i=0;i<5;i++)box(bgS,M.coal,OX0+i*.4,OY0,FZ0+.3,OX0+i*.4+.4,OY0+.12+(i%2)*.07,FZ1-.05);
  // 바깥으로 활짝 열린 철문 두 짝 (경첩 + 작은 쇠창살 창 + 손잡이)
  const door=(hx,dir)=>{const g=new T.Group();g.position.set(hx,OY0+.05,FZ1+.05);g.rotation.y=dir*1.95;bgS.add(g);const w=1.0,h=OY1-OY0-.15,d=-dir;
    box(g,M.ironDark,0,0,-.04,d*w,h,.04);box(g,M.iron,d*.06,.06,.04,d*(w-.06),.14,.07);box(g,M.iron,d*.06,h-.14,.04,d*(w-.06),h-.06,.07);
    box(g,M.inner,d*.3,h*.55,.04,d*.7,h*.8,.05);for(let k=0;k<3;k++)box(g,M.ironTop,d*(.36+k*.13),h*.55,.05,d*(.4+k*.13),h*.8,.09);
    box(g,M.ironTop,d*(w-.2),h*.35,.04,d*(w-.12),h*.5,.14);
    for(const y of [.25,h-.4])box(g,M.ironDark,-.06*d,y,-.07,d*.14,y+.16,.07);};
  door(OX0,-1);door(OX1,1);
  // 풀무 (왼쪽 옆): 나무 판 두 장 사이 가죽 주름 + 쇠 노즐 + 손잡이
  box(bgS,M.wood,-7.9,.8,-2.75,-6.6,.9,-1.85);box(bgS,M.leather,-7.75,.9,-2.68,-6.7,1.12,-1.92);box(bgS,M.leather,-7.65,1.12,-2.62,-6.75,1.3,-1.98);
  {const top=box(bgS,M.wood,-7.9,1.3,-2.75,-6.6,1.4,-1.85);top.rotation.z=-.12}
  box(bgS,M.ironDark,-6.6,1.0,-2.38,-6.0,1.15,-2.22);box(bgS,M.wood,-8.6,1.32,-2.36,-7.9,1.42,-2.24);box(bgS,M.wood,-8.6,.82,-2.36,-7.9,.9,-2.24);
  // 그루터기(통나무) + 바닥 그림자 — 모루는 화로 바로 오른쪽 앞
  const ANX=-.4,ANZ=1.3,AS=1.35;
  const stump=new T.Mesh(unit,logMats);stump.position.set(ANX,.5,ANZ);stump.scale.set(AS,1,AS);bgS.add(stump);
  const shadow=new T.Mesh(new T.PlaneGeometry(1.8,1.4),new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.35}));shadow.rotation.x=-Math.PI/2;shadow.position.set(ANX+.2,.01,ANZ+.15);bgS.add(shadow);
  // 벽 선반과 도구
  part(bgS,M.wood,5,3.6,-3.3,2.6,.18,.6);part(bgS,M.wood,4,3.3,-3.45,.15,.5,.3);part(bgS,M.wood,6,3.3,-3.45,.15,.5,.3);
  part(bgS,M.iron,4.4,2.75,-3.42,.08,1.2,.08);part(bgS,M.iron,4.6,2.8,-3.42,.08,1.1,.08);part(bgS,M.iron,4.5,3.35,-3.42,.3,.08,.08);
  part(bgS,M.wood,7.2,1.6,-3.2,.16,3.2,.16);part(bgS,M.iron,7.2,3.3,-3.2,.5,.3,.3);
  part(bgS,M.wood,-8,.5,-3,1,1,1);part(bgS,M.wood,-8.1,1.5,-3.1,.9,1,.9);
  const furnaceLightPos=V(-4,2.2,-2.6);
  const bgLight=new T.PointLight(0xff8a3c,10,0,1.25);bgLight.position.copy(furnaceLightPos);bgS.add(bgLight);
  const bgAmb=new T.AmbientLight(0x9a96c0,1.25);bgS.add(bgAmb);const fill=new T.DirectionalLight(0xc8c4e0,.45);fill.position.set(2,6,9);bgS.add(fill);

  /* --- 전경 장면: 모루 + 검 + 망치 --- */
  const fgS=new T.Scene();
  const fgLight=bgLight.clone();fgS.add(fgLight);const fgAmb=bgAmb.clone();fgS.add(fgAmb);
  const key=new T.DirectionalLight(0xfff0e0,.55);key.position.set(6,9,8);fgS.add(key);
  const auraL=new T.PointLight(0x2bd0bf,0,3,1.5);fgS.add(auraL);
  // 모루: 작은 상자를 쌓아 만든 블록 모루 (긴 축 = x)
  const anvil=new T.Group();fgS.add(anvil);
  part(anvil,M.iron,0,.125,0,.75,.25,.75);part(anvil,M.iron,0,.3,0,.5,.1,.5);part(anvil,M.iron,0,.5,0,.3,.3,.4);
  const top=new T.Mesh(boxGeo(1.05,.32,.62),[M.iron,M.iron,M.ironTop,M.iron,M.iron,M.iron]);top.position.set(0,.81,0);anvil.add(top);
  part(anvil,M.iron,-.64,.86,0,.24,.2,.36);part(anvil,M.iron,-.8,.88,0,.12,.12,.2);
  anvil.position.set(ANX,1,ANZ);anvil.scale.setScalar(AS);
  const ANVIL_TOP=1+.97*AS;
  // 검: 스프라이트 픽셀을 한 칸씩 돌출시킨 복셀 (그림은 그대로)
  const swordG=new T.Group();fgS.add(swordG);const VX=1/34;
  const swordMat=new T.MeshLambertMaterial({color:0xffffff});swordMat.emissive=new T.Color(0xffffff);swordMat.emissiveIntensity=0;
  let swordMesh=null,swKey='',outMesh=null,outE=-1;
  // 아웃라인: 복셀마다 살짝 큰 상자를 안쪽 면만 그려(뒤집힌 껍질) 실루엣 바깥에 1픽셀 테두리가 빛나게 한다
  const outMat=new T.MeshBasicMaterial({color:0xfff6cf,side:T.BackSide,transparent:true,opacity:.95,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:8});
  const OUTC={stick:'#ffe17d',wood:'#ffe17d',iron:'#ffffff',crystal:'#5ff0e0',flame:'#ffc46b'};
  function setOutline(e){if(!outMesh||!SPR[tierOf(S.sword.lvl).id])return;outE=e;const o=new T.Object3D();
    SPR[tierOf(S.sword.lvl).id].px.forEach(([x,y],i)=>{o.position.set((x-31.5)*VX,(31.5-y)*VX,0);o.scale.set(VX+e,VX+e,VX*1.6+e);o.updateMatrix();outMesh.setMatrixAt(i,o.matrix)});outMesh.instanceMatrix.needsUpdate=true}
  function buildSword(){const tid=tierOf(S.sword.lvl).id,sp=SPR[tid];if(!sp)return;const k=tid+':'+sp.px.length+':'+(CUSTOM[tid]?CUSTOM[tid].length:0);if(k===swKey)return;swKey=k;
    if(swordMesh){swordG.remove(swordMesh);swordMesh.geometry.dispose()}
    swordMesh=new T.InstancedMesh(new T.BoxGeometry(VX*1.04,VX*1.04,VX*1.6),swordMat,sp.px.length);const o=new T.Object3D(),col=new T.Color();
    sp.px.forEach(([x,y,c],i)=>{o.position.set((x-31.5)*VX,(31.5-y)*VX,0);o.updateMatrix();swordMesh.setMatrixAt(i,o.matrix);swordMesh.setColorAt(i,col.setStyle(c))});
    swordMesh.instanceColor.needsUpdate=true;swordG.add(swordMesh);
    if(outMesh){swordG.remove(outMesh)}outMesh=new T.InstancedMesh(unit,outMat,sp.px.length);outMat.color.set(OUTC[tid]);swordG.add(outMesh);setOutline(outE<0?2*VX:outE)}
  // 망치: 자루 + 머리, 그룹 원점이 손잡이 끝(회전축). 머리는 -x 방향 끝에 있다
  const hammer=new T.Group();fgS.add(hammer);
  const handle=part(hammer,M.wood,-.5,0,0,1,.09,.09);const grip=part(hammer,M.logSide,-.08,0,0,.16,.11,.11);
  const head=new T.Group();hammer.add(head);part(head,M.iron,0,0,0,.26,.26,.52);part(head,M.ironTop,0,0,.27,.22,.22,.04);part(head,M.ironTop,0,0,-.27,.22,.22,.04);part(head,M.iron,0,0,0,.3,.06,.56);

  // 화구 앞 철창 (불꽃보다 앞에 보이도록 전경 층)
  {const gz=-1.5+.08;const fbox=(x0,y0,z0,x1,y1,z1,m)=>part(fgS,m,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0));
   for(let k=0;k<6;k++){const x=-4.85+k*.34;fbox(x-.035,1.2,gz-.035,x+.035,2.2,gz+.035,M.ironDark)}
   fbox(-5,2.12,gz-.05,-3,2.24,gz+.05,M.iron);fbox(-5,1.2,gz-.05,-3,1.3,gz+.05,M.iron);
   for(let k=0;k<6;k++){const x=-4.85+k*.34;fbox(x-.05,2.22,gz-.05,x+.05,2.32,gz+.05,M.ironTop)}}
  /* --- 카메라: 평소 = 비스듬히 내려다봄, 집중 = 모루 앞 1인칭 --- */
  const cam=new T.PerspectiveCamera(30,16/9,.1,100);
  const SW_MAIN=V(ANX,ANVIL_TOP+.8,ANZ+.05),SW_FOCUS=V(ANX+.02,ANVIL_TOP+VX*.8,ANZ+.02);
  const VIEW={
    main:{pos:V(-1.5,4.5,7.4),look:V(-1.95,2.3,-1.2),fov:39,
      hP:V(ANX+1.7,ANVIL_TOP+1.25,ANZ+.85),hT:SW_MAIN,rest:V(.35,.8,.2),up:V(.15,1.6,.25)},
    focus:{pos:V(ANX+.02,ANVIL_TOP+1.75,ANZ+2.45),look:V(ANX+.02,ANVIL_TOP-.12,ANZ-.2),fov:54,
      hP:V(ANX+1.15,ANVIL_TOP+1.2,ANZ+1.65),hT:V(ANX+.12,ANVIL_TOP+.04,ANZ),rest:V(.62,.78,.45),up:V(.12,1.7,.68)}};
  const dummy=new T.Object3D();dummy.position.copy(SW_MAIN);dummy.lookAt(VIEW.main.pos);const qMain=dummy.quaternion.clone();
  const qFocus=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,0,-Math.PI/4,'XYZ'));
  const tmp=V(0,0,0),tmp2=V(0,0,0),look=V(0,0,0),hP=V(0,0,0),hT=V(0,0,0),hR=V(0,0,0),hU=V(0,0,0),aim=V(0,0,0),dir=V(0,0,0),hTc=V(0,0,0),bx=V(0,0,0),by=V(0,0,0),bz=V(0,0,0),nrm=V(0,0,0),dU=V(0,0,0),dH=V(0,0,0),basis=new T.Matrix4();
  const HEAD_HALF=.29;const SHD=V(0,0,0),HND=V(0,0,0),ORG=V(0,0,0),TWC=V(0,0,0),qTw=new T.Quaternion();let tw=null;

  const rB=new T.WebGLRenderer({canvas:bg3,antialias:false,powerPreference:'low-power'});const rF=new T.WebGLRenderer({canvas:fg3,antialias:false,alpha:true,powerPreference:'low-power'});
  [rB,rF].forEach(r=>{r.setPixelRatio(1);r.outputColorSpace=T.SRGBColorSpace});rF.setClearColor(0x000000,0);
  // 버벅임 방지: 모든 캔버스 버퍼를 처음에 320×320으로 한 번만 잡고 다시는 바꾸지 않는다.
  // 화면 비율(평소 16:9, 집중 1:1)은 버퍼 위쪽 W×H 영역에만 그리고 CSS로 그 영역만 보이게 잘라서 바꾼다.
  const BW=320,BH=320;let W=320,H=180;
  rB.setSize(BW,BH,false);rF.setSize(BW,BH,false);scene.width=BW;scene.height=BH;fl2.width=BW;fl2.height=BH;c.imageSmoothingEnabled=false;flx.imageSmoothingEnabled=false;
  [rB,rF].forEach(r=>r.setScissorTest(true));
  const setVP=r=>{r.setViewport(0,BH-H,W,H);r.setScissor(0,BH-H,W,H)};
  // 보이는 영역: 가로로 긴 화면은 320폭, 정사각형에 가까우면 240폭(예전과 같은 픽셀 수)으로 그린다
  function resize(){const bw=sbox.clientWidth||320,bh=sbox.clientHeight||180,asp=bw/bh;const nw=asp>=1.2?320:240,nh=Math.max(90,Math.min(BH,Math.round(nw/asp)));
    if(nw===W&&nh===H)return;W=nw;H=nh;sbox.style.setProperty('--vw',W);sbox.style.setProperty('--vh',H);cam.aspect=W/H;cam.updateProjectionMatrix()}
  new ResizeObserver(resize).observe(sbox);resize();sbox.style.setProperty('--vw',W);sbox.style.setProperty('--vh',H);
  if(typeof FW!=='undefined'){FW=Math.max(FW,420);FH=Math.max(FH,316);fcv.width=FW;fcv.height=FH}// 불꽃 버퍼도 최대 크기로 미리
  // 흐림: 미리 만든 1/4 해상도 버퍼에 배경을 한 번 더 그려 부드럽게 키워 겹친다 (크기 변경 없음)
  const QW=BW/4,QH=BH/4,BLR=new T.WebGLRenderTarget(QW,QH,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});BLR.scissorTest=true;
  const qCam=new T.OrthographicCamera(-1,1,1,-1,0,1),quadMat=new T.MeshBasicMaterial({map:BLR.texture,transparent:true,depthTest:false,depthWrite:false});
  const quadS=new T.Scene();quadS.add(new T.Mesh(new T.PlaneGeometry(2,2),quadMat));
  const fsm=document.createElement('canvas');fsm.width=QW;fsm.height=QH;const fsx=fsm.getContext('2d');
  // 예열: 흐림용 셰이더·버퍼를 처음 집중할 때가 아니라 지금 미리 만들어 둔다 (첫 진입 끊김 방지)
  function prewarm(){try{rB.compile(bgS,cam);rB.compile(quadS,qCam);rF.compile(fgS,cam);rB.setRenderTarget(BLR);rB.compile(bgS,cam);rB.setRenderTarget(null);BLR.viewport.set(0,0,8,8);BLR.scissor.set(0,0,8,8);rB.setRenderTarget(BLR);rB.render(bgS,cam);rB.setRenderTarget(null);
    setVP(rB);quadMat.opacity=0;rB.autoClear=false;rB.render(quadS,qCam);rB.autoClear=true;fsx.drawImage(fl2,0,0,8,8,0,0,2,2);flx.globalAlpha=0;flx.drawImage(fsm,0,0,2,2,0,0,8,8);flx.globalAlpha=1}catch(e){}}
  const proj=v=>{tmp.copy(v).project(cam);return[(tmp.x+1)/2*W,(1-tmp.y)/2*H,tmp.z<1]};
  const sm=x=>x*x*(3-2*x);
  // 살펴보기(검 도발 모션): 들어 올려 눈앞에서 돌려 보고, 뒤집어 보고, 내려놓는다
  const INSP_DUR=2.9,qCamFace=new T.Quaternion(),qInsp=new T.Quaternion(),eI=new T.Euler(),qAlign=new T.Quaternion().setFromEuler(new T.Euler(0,0,-Math.PI/4)),pInsp=V(0,0,0),fwd=V(0,0,0),cUp=V(0,0,0),cRt=V(0,0,0);
  const KEYS=[[0,0,0,.12,0],[.28,.25,-.4,.28,.04],[.55,Math.PI,-.15,-.12,-.03],[.8,Math.PI*2,.45,.22,.03],[1,Math.PI*2,0,.12,0]];
  function inspPose(u){let i=0;while(i<KEYS.length-2&&u>KEYS[i+1][0])i++;const a=KEYS[i],b=KEYS[i+1],k=sm(Math.max(0,Math.min(1,(u-a[0])/(b[0]-a[0]))));return[lerp(a[1],b[1],k),lerp(a[2],b[2],k),lerp(a[3],b[3],k),lerp(a[4],b[4],k)]}
  let insp=null,iw=0,flipPlayed=false;
  G3={ft:0,goal:0,W:()=>BW,H:()=>BH,hit:[0,0],sw:[0,0,20],
    inspect(){if(busy||this.ft<.95)return;if(insp){this.cancelInspect();return}insp={t0:performance.now()/1000,end:INSP_DUR};flipPlayed=false;sfx.whoosh()},
    cancelInspect(){if(!insp)return;const e=performance.now()/1000-insp.t0;insp.end=Math.min(insp.end,e+.3)},
    inspecting:()=>!!insp,
    ham:[0,0,0,0],
    twirl(){if(busy||tw||insp)return;tw={t0:performance.now()/1000};sfx.whoosh();setTimeout(()=>sfx.ting(),620)},
    stopTwirl(){tw=null},
    hitHammer(x,y){const [ax,ay,bx2,by2]=this.ham,dx=bx2-ax,dy=by2-ay,L2=dx*dx+dy*dy||1;const u=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/L2));return Math.hypot(ax+u*dx-x,ay+u*dy-y)<Math.max(7,W*.035)},
    render(t,dt){
      // 살펴보기 가중치 (올리기 0.35초, 내리기 0.4초)
      if(insp){const e=performance.now()/1000-insp.t0;if(e>=insp.end||this.goal<1){insp=null;iw=0}else{iw=sm(Math.min(1,e/.35))*sm(Math.max(0,Math.min(1,(insp.end-e)/.4)));if(!flipPlayed&&e/INSP_DUR>.5){flipPlayed=true;sfx.ting()}}}else iw=0;
      // 집중 전환
      this.ft=Math.max(0,Math.min(1,this.ft+(this.goal>this.ft?1:-1)*dt*2.2));const s=sm(this.ft);
      const A=VIEW.main,B=VIEW.focus;
      cam.position.lerpVectors(A.pos,B.pos,s);look.lerpVectors(A.look,B.look,s);cam.fov=lerp(A.fov,B.fov,s)+14*iw-punch*punch*(6+4*s);cam.updateProjectionMatrix();
      if(shake>0){cam.position.x+=rnd(-.06,.06)*(1-s*.5);cam.position.y+=rnd(-.05,.05);shake-=dt}
      cam.lookAt(look);
      // 화로 빛: 팔레트 색 + 열기 + 일렁임
      const h=F.heat/100,pc=F.pal[3],fl=1+Math.sin(t*9)*.06+Math.sin(t*23)*.04;
      [bgLight,fgLight].forEach(l=>{l.color.setRGB(pc[0]/255,pc[1]/255,pc[2]/255,T.SRGBColorSpace);l.intensity=(7+24*h)*fl});
      M.coal.emissiveIntensity=.35+.9*h*fl;M.inner.emissiveIntensity=.15+.5*h;M.inner.emissive.setRGB(F.pal[1][0]/255,F.pal[1][1]/255,F.pal[1][2]/255,T.SRGBColorSpace);
      M.coal.emissive.setRGB(F.pal[3][0]/255,F.pal[3][1]/255,F.pal[3][2]/255,T.SRGBColorSpace);
      // 검
      buildSword();const n=S.sword.lvl;
      if(outMesh){outMesh.visible=!(anim&&anim.broken);const e=s>.5?.7*VX:2*VX;if(e!==outE)setOutline(e);outMat.opacity=.75+.25*Math.sin(t*3)}
      if(swordMesh){swordMesh.visible=!(anim&&anim.broken);
        swordG.position.lerpVectors(SW_MAIN,SW_FOCUS,s);swordG.position.y+=Math.sin(t*2)*.04*(1-s);swordG.quaternion.slerpQuaternions(qMain,qFocus,s);
        if(iw>0){const u=Math.min(1,(performance.now()/1000-insp.t0)/INSP_DUR),[rx,ry,rz,dy]=inspPose(u);
          fwd.subVectors(look,cam.position).normalize();cUp.set(0,1,0).applyQuaternion(cam.quaternion);cRt.set(1,0,0).applyQuaternion(cam.quaternion);
          pInsp.copy(cam.position).addScaledVector(fwd,1.9).addScaledVector(cUp,-.05+dy).addScaledVector(cRt,.04+Math.sin(u*Math.PI*2)*.06);
          eI.set(rx,ry,rz);qInsp.copy(cam.quaternion).multiply(qCamFace.setFromEuler(eI)).multiply(qAlign);
          swordG.position.lerp(pInsp,iw);swordG.quaternion.slerp(qInsp,iw)}
        swordMat.emissive.set(flashGold>0||critGlow>0?0xffc43c:0xffffff);swordMat.emissiveIntensity=Math.max(flash>0?(flash>.2?.9:.45):0,CFX&&CFX.phase==='slow'?critGlow*.95:0);}
      if(flashGold>0)flashGold-=dt;
      if(flash>0)flash-=dt;
      if(n>=12){auraL.position.copy(swordG.position);auraL.position.y+=.3;auraL.color.set(n>=16?'#f9a03c':'#2bd0bf');auraL.intensity=(1.5+Math.sin(t*4))*(1+(n-12)*.2)}else auraL.intensity=0;
      // 망치: 자세(-1 타격 ~ 0 쉼 ~ 1 치켜듦)를 겨눌 점으로 바꿔 그 방향으로 돌린다
      hP.lerpVectors(A.hP,B.hP,s);hT.lerpVectors(A.hT,B.hT,s);hR.lerpVectors(A.rest,B.rest,s).add(hT);if(iw>0)hR.add(tmp.set(.7,-.9,.5).multiplyScalar(iw));hU.lerpVectors(A.up,B.up,s).add(hT);
      // 타격 순간 머리의 '면'이 검에 닿도록: 머리 중심은 타격점보다 반 길이만큼 위, 머리 긴 축은 휘두르는 방향(휘두름 평면 안)
      hTc.copy(hT);hTc.y+=HEAD_HALF;
      const p=hammerPose(vNow());if(p>=0)aim.lerpVectors(hR,hU,p);else aim.lerpVectors(hR,hTc,-p);
      // 쥔 손: 평소 화면은 고정 축, 1인칭은 어깨와 망치 머리를 잇는 선 위에서 손잡이 길이만큼 몸쪽 (손이 화면 오른쪽 아래, 몸 가까이)
      cRt.set(1,0,0).applyQuaternion(cam.quaternion);cUp.set(0,1,0).applyQuaternion(cam.quaternion);fwd.set(0,0,-1).applyQuaternion(cam.quaternion);
      SHD.copy(cam.position).addScaledVector(cRt,.42).addScaledVector(cUp,-.6).addScaledVector(fwd,.12);
      // 손 기준점 = 예전 고정 축과 어깨의 중간. 손은 그 점과 머리를 잇는 선 위에 있어 각도가 함께 틀어진다
      ORG.lerpVectors(hP,SHD,.5*s);
      const Lm=tmp2.copy(hTc).sub(hP).length(),Lh=lerp(Lm,(Lm+1.45)/2,s);
      HND.copy(aim).sub(ORG).normalize().multiplyScalar(-Lh).add(aim);HND.lerpVectors(hP,HND,s);dir.copy(aim).sub(HND).normalize();
      dU.copy(hU).sub(ORG).normalize();dH.copy(hTc).sub(ORG).normalize();nrm.crossVectors(dU,dH);if(nrm.lengthSq()<1e-6)nrm.set(0,0,1);nrm.normalize();
      bx.copy(dir).negate();by.copy(nrm).addScaledVector(bx,-nrm.dot(bx)).normalize();bz.crossVectors(bx,by);
      basis.makeBasis(bx,by,bz);hammer.position.copy(HND);hammer.quaternion.setFromRotationMatrix(basis);
      handle.scale.x=Lh-.1;handle.position.x=-(Lh-.1)/2;head.position.x=-Lh;
      // 망치 돌리기: 자루 중간(머리 쪽 60%)을 축으로 공중에서 한 바퀴 뒤집으며 살짝 띄웠다가 다시 쥔다
      if(tw){const u=(performance.now()/1000-tw.t0)/.95;if(u>=1)tw=null;else{const k=u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;
        TWC.copy(HND).addScaledVector(dir,Lh*.6);TWC.y+=Math.sin(u*Math.PI)*.18;qTw.setFromAxisAngle(by,-k*Math.PI*2);
        hammer.position.sub(tmp2.copy(HND).addScaledVector(dir,Lh*.6)).applyQuaternion(qTw).add(TWC);hammer.quaternion.premultiply(qTw)}}
      // 배경: 집중 전환에 맞춰 선명 → 흐림을 부드럽게 섞는다
      const blur=sm(Math.max(0,Math.min(1,(this.ft-.1)/.7))),qw=Math.round(W/4),qh=Math.round(H/4);
      rB.setRenderTarget(null);setVP(rB);rB.autoClear=true;
      if(blur<.99)rB.render(bgS,cam);
      if(blur>0){BLR.viewport.set(0,0,qw,qh);BLR.scissor.set(0,0,qw,qh);rB.setRenderTarget(BLR);rB.render(bgS,cam);rB.setRenderTarget(null);setVP(rB);
        BLR.texture.repeat.set(qw/QW,qh/QH);quadMat.opacity=blur>=.99?1:blur;rB.autoClear=blur>=.99;rB.render(quadS,qCam);rB.autoClear=true}
      setVP(rF);rF.render(fgS,cam);
      // 화면 좌표: 타격점, 검 중심과 크기, 화구
      const hp=proj(hT);this.hit=[hp[0],hp[1]];
      const hp2=proj(hT);HIT[0]=hp2[0];HIT[1]=hp2[1];const sc=proj(swordG.position);tmp2.copy(swordG.position).add(V(.7,0,0));const se=proj(tmp2);this.sw=[sc[0],sc[1],Math.max(8,Math.hypot(se[0]-sc[0],se[1]-sc[1]))];this.vpx=this.sw[2]*VX/.7;{const g=proj(hammer.position);head.getWorldPosition(tmp2);const hh=proj(tmp2);this.ham=[g[0],g[1],hh[0],hh[1]]}
      const mL=proj(V(-5,1.25,-1.9)),mR=proj(V(-3,1.25,-1.9));
      flx.clearRect(0,0,W,H);
      if(mL[2]&&mR[2]){const wpx=Math.hypot(mR[0]-mL[0],mR[1]-mL[1]);const nf=Math.max(.3,Math.round(wpx/88*1.9*10)/10);if(nf!==FSC&&this.ft%1===0)FSC=nf;
        drawFlame(t,dt);
        // 불꽃은 화구(아치 모양) 안쪽에만 보이게 잘라낸다
        const q=[[-5,1.2],[-3,1.2],[-3,2.95],[-3.18,2.95],[-3.18,3.25],[-3.4,3.25],[-3.4,3.6],[-4.6,3.6],[-4.6,3.25],[-4.82,3.25],[-4.82,2.95],[-5,2.95]].map(([x,y])=>proj(V(x,y,-1.5)));
        flx.save();flx.beginPath();q.forEach((pt,i)=>i?flx.lineTo(pt[0],pt[1]):flx.moveTo(pt[0],pt[1]));flx.closePath();flx.clip();flx.imageSmoothingEnabled=false;
        flx.drawImage(fcv,Math.round((mL[0]+mR[0])/2-fcv.width/2),Math.round((mL[1]+mR[1])/2-fcv.height+4));flx.restore()}
      else drawFlame(t,dt);
      if(blur>0){fsx.clearRect(0,0,QW,QH);fsx.imageSmoothingEnabled=true;fsx.drawImage(fl2,0,0,W,H,0,0,qw,qh);if(blur>=.99)flx.clearRect(0,0,W,H);
        flx.save();flx.globalAlpha=blur>=.99?1:blur;flx.imageSmoothingEnabled=true;flx.drawImage(fsm,0,0,qw,qh,0,0,W,H);flx.restore()}
      // 맨 위 2D: 스파크·파편·반짝임
      c.clearRect(0,0,W,H);
      if(n>=12&&!(anim&&anim.broken)&&Math.random()<(n-10)*dt*1.4){const [x0,y0,r0]=this.sw;PT.push({x:x0+rnd(-r0,r0),y:y0+rnd(-r0*.8,r0*.6),vx:0,vy:-rnd(6,14),g:0,life:rnd(.5,1),c:n>=16?pick(['#ffe17d','#f8683c','#f9a03c']):pick(['#2bd0bf','#0fb3ba','#d8fff8']),s:1})}
      const floorY=proj(V(2,0,.6))[1];
      for(let i=PT.length-1;i>=0;i--){const q=PT[i];q.life-=dt;if(q.life<=0){PT.splice(i,1);continue}q.vy+=q.g*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;
        if(q.y>floorY&&q.g){q.y=floorY;q.vy*=-.3;q.vx*=.6}c.fillStyle=q.c;c.fillRect(Math.round(q.x),Math.round(q.y),q.s,q.s)}
      drawCritFx(c,W,H,this.sw[0],this.sw[1],dt0real());
      mx.clearRect(0,0,18,18);mx.imageSmoothingEnabled=false;mx.drawImage(fcv,fcv.width/2-40*FSC,fcv.height-90*FSC,80*FSC,90*FSC,0,0,18,18);
    }};
  prewarm();sbox.classList.add('g3');window.__forge={G3,openFocus,closeFocus};
}
if(hasWebGL())import('three').then(T=>{try{init3D(T)}catch(e){console.warn('3D 장면을 만들지 못해 2D로 표시합니다',e);G3=null;sbox.classList.remove('g3')}}).catch(e=>console.warn('three.js를 불러오지 못해 2D로 표시합니다',e));

/* ===================== 루프 ===================== */
let last=performance.now(),acc=0,uiAcc=0,fcAcc=0,DT0=0;const dt0real=()=>DT0;
function frame(now){const rdt=now-last,dt0=Math.min(.05,rdt/1000);last=now;
  DT0=dt0;vTick(Math.min(rdt,100));critStep(now);const dt=dt0*fxScale;
  acc+=dt0*F.speed;while(acc>=1){acc-=1;stepFurnace(1)}
  // palette ease toward target
  const tgt=furnaceTarget();const k=Math.min(1,dt/1.5*3);F.pal=F.pal.map((col,i)=>col.map((v,j)=>lerp(v,tgt[i][j],k)));
  if(G3){if(page==='forge'||focusOn)G3.render(now/1000,dt)}else{drawScene(now/1000,dt);if(focusOn)drawFocus(now/1000,dt)}updEnh();autoTick();if(auto)autoStat();
  uiAcc+=dt;if(uiAcc>.5){uiAcc=0;renderForge();checkListings();if(page==='shop')renderShop();if(Math.random()<.1)$('online').textContent=ri(470,505)}
  fcAcc+=dt;if(fcAcc>30&&Date.now()<S.forecastUntil){fcAcc=0;makeForecast()}
  requestAnimationFrame(frame)}
feed('대장간에 오신 것을 환영합니다. 화로 상태를 보며 강화 타이밍을 고르세요.','sys');
feed(`${names[0]}님이 +20 화염검을 보유하고 있습니다`);
if(Date.now()<S.forecastUntil)makeForecast();
renderAll();requestAnimationFrame(frame);
window.__dbg={cost,SHOP,enhance,get CFX(){return CFX},get tScale(){return tScale},get RINGS(){return RINGS},get S(){return S},get busy(){return busy}};

return { setPage };
}
