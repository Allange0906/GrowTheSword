// @ts-nocheck
/*
 * BADA Forge 게임 엔진.
 * 원래 index.html의 <script>를 옮긴 것으로, startGame()이 React가 화면(DOM)을 그린 뒤에 시작하고
 * React가 만든 요소를 id로 찾아 직접 갱신한다. 페이지 전환은 setPage()로 React 라우터가 알려 준다.
 * 밸런스 표는 balance.js에 따로 있다 (sim/sim.mjs가 같은 표로 시뮬레이션한다).
 * three.js는 npm 패키지에서 불러오고, 실패하거나 WebGL이 없으면 2D 픽셀 장면으로 그린다.
 */
import type { PageId } from '../routes';
import * as B from './balance.js';
import { enhance as serverEnhance, quickForge as serverQuickForge, finishTutorial,
  sellEquipped as serverSellEquipped, sellStored as serverSellStored, job as serverJob, claimAid as serverClaimAid, shopBuy as serverShopBuy,
  furnaceAction as serverFurnaceAction, getFurnace, subscribeFurnace,
  equip as serverEquip, listSword as serverListSword, cancelListing as serverCancelListing, buyListing as serverBuyListing,
  getMarket, MARKET_PAGE, getRecentTrades, getFeed, getRanking, takeNewSword, shopBuyMany, getBreaks, condole } from '../server/api';
import { loadServerState, type ServerState } from '../server/load';
import { BOOTH, BOOTH_MULT } from '../server/booth';

export interface GameHandle {
  setPage(page: PageId): void;
  /** 서버에서 읽은 내 골드·검·아이템으로 화면 상태를 바꾼다 */
  applyServer(state: ServerState): void;
  /** 가입이 끝났다 (닉네임을 반영하고 첫 튜토리얼을 연다) */
  accountReady(): void;
}

let handle: GameHandle | null = null;

/** 한 번만 시작한다 (개발 모드에서 effect가 두 번 불려도 안전). */
export function startGame(initialPage: PageId): GameHandle {
  if (!handle) handle = run(initialPage);
  return handle;
}

function run(initialPage) {
/* ===================== 밸런스 (src/game/balance.js) ===================== */
// 단계 S.sword.lvl은 0~116의 "스텝"이다. 화면에는 +강(1~20)과 등급(로마자)으로 보인다.
const {P,DRATE,DROP,CRIT,CRIT_CAP,JUMPS,MAXS,QUICK_TO,QUICK_FEE,price,cost,kangOf,gradeOf,roman,stepOf,GR,KSTART}=B;
const K20=KSTART[19];
// 감정: 팔 때마다 값이 흔들린다. 보통 ×0.7~1.4 안팎, 5% 대박(×2~3), 8% 헐값(×0.4~0.6)
const critMult=s=>s==='black'?3:s==='blue'?1.5:1;
const pickJump=()=>{let r=Math.random(),a=0;for(const [j,p] of JUMPS){a+=p;if(r<a)return j}return 2};
// 검 20종 (그림은 public/img/sword_1~20.png). fx = 이 검의 아우라·파티클 (6번째 검부터)
// 레이드 특수검 1~5(그림 sword_21~25.png)는 아래 SPECIALS. 검에 sp(1~5)가 있으면 그 모습을 쓴다
//  kind: rise 떠오르는 불티 · fall 떨어지는 잎/꽃잎 · spark 튀는 불꽃 · bolt 번개 · orbit 도는 별 · void 빨려드는 입자 · twinkle 반짝임 · rainbow 무지개
const SWORDS=[
  {name:'나뭇가지'},
  {name:'목검'},
  {name:'꽃무늬 과도'},
  {name:'철검'},
  {name:'강철 대검'},
  {name:'청옥검',fx:{kind:'rise',col:['#2bd0bf','#0fb3ba','#d8fff8'],aura:'#2bd0bf'}},
  {name:'화염검',fx:{kind:'rise',col:['#ffe17d','#f8683c','#f9a03c'],aura:'#f8683c'}},
  {name:'서리검',fx:{kind:'twinkle',col:['#8fd0ff','#5b8cff','#ffffff'],aura:'#5b8cff'}},// 이름 임시
  {name:'붉은 광선검',fx:{kind:'spark',col:['#ff6655','#ffb0a8','#ffffff'],aura:'#ff4040'}},
  {name:'무지개검',fx:{kind:'rainbow',col:['#ff6655','#f9a03c','#ffe17d','#a8c64a','#2bd0bf','#5b8cff','#b9a6e8'],aura:'#ffffff'}},
  {name:'숲의 거목검',fx:{kind:'fall',col:['#a8c64a','#6c7834','#d6e07a'],aura:'#a8c64a'}},
  {name:'서리 황금검',fx:{kind:'twinkle',col:['#ffe17d','#d8fff8','#ffffff'],aura:'#ffe17d'}},
  {name:'폭풍의 검',fx:{kind:'orbit',col:['#d8fff8','#a8e6e0','#ffffff'],aura:'#a8e6e0'}},// 이름 임시
  {name:'청룡검',fx:{kind:'bolt',col:['#5ff0e0','#8fd0ff','#ffffff'],aura:'#3aa0ff'}},
  {name:'홍련 초승검',fx:{kind:'fall',col:['#ff7fb0','#ff4f8f','#ffd0e0'],aura:'#ff4f8f'}},
  {name:'태양의 창',fx:{kind:'orbit',col:['#ffe17d','#fff6cf','#f9a03c'],aura:'#ffd84a'}},
  {name:'용암 대검',fx:{kind:'rise',col:['#ff4f1f','#f9a03c','#ffe17d','#7a1f2b'],aura:'#ff5a1f'}},
  {name:'성운 수정검',fx:{kind:'twinkle',col:['#b9a6e8','#8fd0ff','#ffffff','#ff9ff0'],aura:'#b98cff'}},
  {name:'심연의 검',fx:{kind:'void',col:['#7a52b8','#c7b0ff','#ffffff','#2e1d4a'],aura:'#8a5cff'}},
  {name:'태초의 별빛',fx:{kind:'twinkle',col:['#fff6cf','#f6c6a8','#e58aa0','#b98cff','#6b4fa8'],aura:'#c89cff'}},
].map((x,i)=>({...x,short:x.short||x.name,id:String(i+1),k:i+1}));
// 레이드 특수검: 파괴·하락 없이 +100까지, 감정 판매 불가 (서버와 같은 규칙)
const SPECIAL_MAX=120;
const SPECIALS=[
  {name:'만년 효자손'},{name:'천둥 뿅망치'},{name:'rm -rf 대검'},
  {name:'굉음의 전기톱'},{name:'종말의 도끼'},
].map((x,i)=>({name:x.name,short:x.name,id:String(21+i),k:21+i}));
const TIERS=SWORDS;
const tierOf=s=>SWORDS[kangOf(Math.max(0,Math.min(MAXS,s)))-1];
const FX_FROM=6;// 6강부터 검 색 이펙트
const fxOf=s=>{const t=tierOf(s);return t.fx&&t.k>=FX_FROM?t.fx:null};
// 이펙트 세기 0~1: 강이 높을수록, 같은 강 안에서도 등급이 높을수록 진해진다
const fxPow=s=>{const k=kangOf(s);if(k<FX_FROM)return 0;const g=(gradeOf(s)-1)/Math.max(1,GR[k-1]-1);return Math.min(1,.25+(k-FX_FROM)*.05+g*.12+(k>=20?.15+g*.2:0))};
// 화면 표시: 단계 하나가 1강 (+0 ~ +116). 로마자는 같은 검 안에서 몇 번째인지
const lvTxt=s=>'+'+s;
const grTxt=s=>roman(gradeOf(s));
const lvFull=lvTxt;
const isMax=s=>s>=MAXS;
const skin=(lvl,sp)=>sp?SPECIALS[sp-1]:tierOf(lvl);// 검의 모습(이름·그림)
const maxed=(lvl,sp)=>sp?lvl>=SPECIAL_MAX:isMax(lvl);
const done=()=>maxed(S.sword.lvl,S.sword.sp);// 장착한 검이 끝까지 갔는지
const fmt=n=>Math.round(n).toLocaleString('ko-KR');
const pct=x=>(Math.round(x*1000)/10)+'%';

/* ===================== 화로 상태 (기획안 2장) ===================== */
const ST={
  ember:{name:'잔불',succ:.75,destroy:.5,cost:.5,sell:1,pal:['#3a1426','#6b1f2a','#9a2a2e','#c93333','#f8683c'],desc:'성공률 ×0.75, 파괴 확률 ×0.5, 강화비 ×0.5'},
  steady:{name:'안정',succ:1,destroy:1,cost:1,sell:1,pal:['#7a1f2b','#c93333','#f8683c','#f9a03c','#ffe17d'],desc:'기본 상태'},
  blaze:{name:'맹렬',succ:1.12,destroy:1,cost:1.3,sell:1,pal:['#c93333','#f8683c','#f9a03c','#ffe17d','#fff6cf'],desc:'성공률 ×1.12, 강화비 ×1.3'},
  overheat:{name:'과열',succ:1.25,destroy:2,cost:1,sell:.85,pal:['#f8683c','#f9a03c','#ffe17d','#fff6cf','#ffffff'],desc:'성공률 ×1.25, 파괴 확률 ×2, 판매가 ×0.85'},
  blue:{name:'청염',succ:1.4,destroy:1,cost:2,sell:1.3,pal:['#2d477c','#207496','#0fb3ba','#2bd0bf','#d8fff8'],desc:'성공률 ×1.4, 판매가 ×1.3, 강화비 ×2, 대성공 ×1.5'},
  black:{name:'흑염',succ:.85,destroy:.5,cost:1,sell:1,pal:['#1a1226','#2e1d4a','#4b2f7a','#7a52b8','#c7b0ff'],desc:'성공률 ×0.85, 파괴 확률 ×0.5, 대성공 ×3'},
};
const ORDER=['ember','steady','blaze','overheat'];
const bandOf=h=>h<20?'ember':h<50?'steady':h<80?'blaze':'overheat';
const hex2=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const rgb=a=>`rgb(${a[0]|0},${a[1]|0},${a[2]|0})`;
const lerp=(a,b,t)=>a+(b-a)*t;
const rnd=(a,b)=>a+Math.random()*(b-a);
const ri=(a,b)=>Math.floor(rnd(a,b+1));
const pick=a=>a[Math.floor(Math.random()*a.length)];

// 화로 값(열기·연료·상태)은 서버가 정한다
const F={fuel:58,heat:46,pending:null,serverState:'steady',state:'steady',golden:true,
  pal:ST.steady.pal.map(hex2)};
function furnaceTarget(){
  const st=F.state, base=ST[st].pal.map(hex2);
  if(!ORDER.includes(st)) return base;
  const i=ORDER.indexOf(st), lo=[0,20,50,80][i], hi=[20,50,80,100][i];
  const f=Math.max(0,Math.min(1,(F.heat-lo)/(hi-lo)));
  const nx=ST[ORDER[Math.min(3,i+1)]].pal.map(hex2);
  return base.map((c,k)=>c.map((v,j)=>lerp(v,nx[k][j],f*.3)));
}
function refreshState(){const st=F.serverState;
  if(st!==F.state){const prev=F.state;F.state=st;onStateChange(prev,st)}}
function applyFurnace(t){
  F.heat=t.heat;F.fuel=t.fuel;F.serverState=t.state;
  refreshState()}
// 서버는 5초마다 화로 상태를 방송한다. 방송이 끊기면 직접 읽는다
let furnaceOn=false,furnaceAt=0;
async function readFurnace(){try{const f=await getFurnace();furnaceAt=Date.now();applyFurnace({heat:f.heat,fuel:f.fuel,state:f.state,pending:f.pending_event});renderForge()}catch(e){console.error(e)}}
function connectFurnace(){if(furnaceOn)return;furnaceOn=true;
  subscribeFurnace(t=>{furnaceAt=Date.now();applyFurnace(t)});readFurnace();
  setInterval(()=>{if(!document.hidden&&Date.now()-furnaceAt>12000+Math.random()*6000)readFurnace()},2000)}
function onStateChange(prev,st){
  if(st==='blue'||st==='black') toast(`화로: ${ST[st].name} (${ST[st].desc})`,st==='blue'?'cool':'','state');
  renderForge();
}

/* ===================== 저장 상태 ===================== */
let uid=1;
const newSword=(lvl=0)=>({id:'s'+Date.now().toString(36)+(uid++),lvl,name:''});
// 저장 키 v2: 단계가 +0~20에서 등급 스텝(0~116)으로 바뀌어 예전 저장(v1)과는 호환되지 않는다
const SAVE_KEY='forge-v2';
const DEF=()=>({gold:B.START_GOLD,sword:newSword(0),storage:[],items:{ticket:0,charmLo:0,charmHi:0},reached5:false,listings:[],trades:[],stats:{tries:0,succ:0,destroyed:0},muted:false,hide:{},tutDone:false});
let S=DEF();
try{const raw=localStorage.getItem(SAVE_KEY); if(raw){const o=JSON.parse(raw);S=Object.assign(DEF(),o);S.items=Object.assign(DEF().items,o.items||{});}}catch(e){}
try{localStorage.removeItem('forge-proto-v1')}catch(e){}
if(!S.reached5&&(S.sword.lvl>=QUICK_TO||S.storage.some(x=>x.lvl>=QUICK_TO)))S.reached5=true;
let saveT=0;function save(){clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem(SAVE_KEY,JSON.stringify(S))}catch(e){}},300)}
// 가입 정보 (React 가입 화면이 저장한다). 이름 대신 닉네임이 랭킹·소식에 보인다
const ACCT=()=>{try{return JSON.parse(localStorage.getItem('forge-account')||'null')}catch(e){return null}};
const myName=()=>(ACCT()&&ACCT().nick)||'나';

/* ===================== 더미 데이터 ===================== */
const STORE_MAX=9;// 보관함 칸 수 (장착 1칸을 더해 10칸). 서버의 private.slot_count와 맞춘다
let MARKET=[],mkPage=0,mkTotal=0;// 서버 장터의 지금 페이지 (거래 탭을 볼 때 읽는다)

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
function spriteSrc(id){return `img/sword_${id}.png`}
function loadSprite(id){const im=new Image();im.onload=()=>{const cv=document.createElement('canvas');cv.width=64;cv.height=64;const x=cv.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(im,0,0,64,64);
  // px = 불투명 픽셀(복셀이 됨), glow = 반투명 픽셀(빛 번짐: 3D에서 얇고 빛나는 층으로)
  const d=x.getImageData(0,0,64,64);const px=[],glow=[];for(let y=0;y<64;y++)for(let xx=0;xx<64;xx++){const i=(y*64+xx)*4,a=d.data[i+3];if(a>128)px.push([xx,y,`rgb(${d.data[i]},${d.data[i+1]},${d.data[i+2]})`]);else if(a>24)glow.push([xx,y,`rgb(${d.data[i]},${d.data[i+1]},${d.data[i+2]})`,a/255])}
  const w=document.createElement('canvas');w.width=64;w.height=64;const wx=w.getContext('2d');wx.drawImage(cv,0,0);wx.globalCompositeOperation='source-in';wx.fillStyle='#fff';wx.fillRect(0,0,64,64);
  SPR[id]={px,glow,white:w,v:(SPR[id]?SPR[id].v:0)+1};for(const k in TC)if(k.startsWith(id))delete TC[k];};im.src=spriteSrc(id);IMG[id]=im;}
[...TIERS,...SPECIALS].forEach(t=>loadSprite(t.id));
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
  // 장작더미 · 물통 · 풀무 (누르면 화로에 개입)
  for(const [x,y] of [[6,140],[18,140],[30,140],[12,130],[24,130],[18,120]]){pr(b,x,y,11,11,WD[1]);pr(b,x+1,y+1,9,9,WD[4]);pr(b,x+3,y+3,5,5,WD[3]);pr(b,x+5,y+5,1,1,WD[2])}
  pr(b,166,132,28,20,WD[2]);pr(b,166,132,28,2,WD[4]);pr(b,166,136,28,2,IR[2]);pr(b,166,146,28,2,IR[2]);pr(b,168,133,24,2,'#2d6fa8');pr(b,192,132,2,20,WD[1]);
  pr(b,4,108,26,4,WD[3]);pr(b,6,112,22,6,'#8a5a48');pr(b,6,113,22,1,'#5d3b27');pr(b,6,115,22,1,'#5d3b27');pr(b,4,118,26,4,WD[3]);pr(b,30,112,6,3,IR[2]);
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
const SLOW_MS=500;
let CFX=null,RINGS=[],RAYS=null,punch=0,critGlow=0,whiteOut=0,SLASH=[];
function slowSkip(){if(CFX&&CFX.phase==='slow'){CFX.until=0;return true}return false}
function critImpact(n,up){const big=up>=4;CFX={phase:'stop',until:performance.now()+80};tScale=0;fxScale=0;
  whiteOut=big?.9:.7;shake=big?.6:.45;punch=1;critGlow=0;flashGold=.8;sfx.impact(up);sparks(big?70:50,true);
  const col=big?((fxOf(Math.min(MAXS,n+up))||{}).aura||'#ffd84a'):'#ffd84a',k=big?3:up>=3?2:1;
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
    const r=Math.round(q.r+q.v*(q.full?1.6:1)*(1-Math.pow(1-k,2))*q.life),seg=Math.max(16,Math.min(140,Math.round(r*1.2))),ww=Math.max(q.w,Math.ceil(r*5.2/seg));x.globalAlpha=Math.min(1,(1-k)*1.4);x.fillStyle=q.col;
    // 화면 밖으로 나간 고리는 그리지 않는다. 큰 고리는 점 개수를 묶고 점을 키운다 (fillRect 수천 번 방지)
    if(r>Math.hypot(w,h)+8){x.globalAlpha=1;continue}
    for(let j=0;j<seg;j++){const a=j/seg*6.283,px=Math.round(cx+Math.cos(a)*r),py=Math.round(cy+Math.sin(a)*r*.82);if(px<-ww||py<-ww||px>w||py>h)continue;x.fillRect(px,py,ww,ww)}x.globalAlpha=1}
  // 화면을 가로지르는 베기 선 (발도): 순간 굵어졌다가 가늘어지며 사라진다
  for(let i=SLASH.length-1;i>=0;i--){const q=SLASH[i];q.t+=dt;const k=q.t/q.life;if(k>=1){SLASH.splice(i,1);continue}
    const th=q.w*(k<.12?k/.12:Math.pow(1-(k-.12)/.88,1.5)),L=Math.hypot(w,h),dx=Math.cos(q.a),dy=Math.sin(q.a),nx=-dy,ny=dx;
    for(const [ww,col,al] of [[th*2.4,q.col,.55],[th,'#ffffff',1]]){x.globalAlpha=al*(1-k*.5);x.fillStyle=col;x.beginPath();
      x.moveTo(q.x-dx*L,q.y-dy*L);x.lineTo(q.x+dx*L+nx*ww*.2,q.y+dy*L+ny*ww*.2);x.lineTo(q.x+dx*L+nx*ww,q.y+dy*L+ny*ww);x.lineTo(q.x-dx*L+nx*ww*.6,q.y-dy*L+ny*ww*.6);x.closePath();x.fill()}
    x.globalAlpha=1}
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
/* --- 검 이펙트 파티클 (6강부터, 검마다 모양·색이 다르다) ---
 * cx,cy = 검 중심, r = 검 반지름(화면 px), k = 픽셀 크기. 모든 장면(2D·집중·3D)이 같이 쓴다 */
function spawnFx(n,cx,cy,r,arr,k,dt,t){const fx=fxOf(n);if(!fx||(anim&&anim.broken))return;const pw=fxPow(n);
  let m=(3+pw*26)*dt;
  while(m>0){if(Math.random()>m)break;m-=1;
    const c=fx.kind==='rainbow'?fx.col[Math.floor(t*4+Math.random()*3)%fx.col.length]:pick(fx.col);
    const a=rnd(0,6.283),rr=r*Math.sqrt(Math.random()),big=Math.random()<pw*.35?2:1;
    switch(fx.kind){
      case 'fall':arr.push({x:cx+rnd(-r,r),y:cy-r*rnd(.3,1),vx:rnd(-4,4)*k,vy:rnd(7,14)*k,g:0,life:rnd(1,1.7),c,s:k*big,sw:9*k,ph:rnd(0,6)});break;
      case 'spark':arr.push({x:cx+Math.cos(a)*rr*.7,y:cy+Math.sin(a)*rr*.6,vx:Math.cos(a)*rnd(25,60)*k,vy:Math.sin(a)*rnd(25,60)*k-15*k,g:110*k,life:rnd(.18,.4),c,s:k});break;
      case 'bolt':{// 짧은 번개: 칼날 근처에 지그재그로 점을 찍는다
        let x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr*.8;const L=ri(4,7);for(let i=0;i<L;i++){arr.push({x,y,vx:0,vy:0,g:0,life:rnd(.08,.16),c:i%3?c:'#ffffff',s:k});x+=rnd(-2,2)*k;y+=rnd(1,2.5)*k*(Math.random()<.5?-1:1)}break}
      case 'orbit':{const R=r*1.05,sp=rnd(2,2.8);arr.push({x:cx+Math.cos(a)*R,y:cy+Math.sin(a)*R*.38,vx:-Math.sin(a)*R*sp,vy:Math.cos(a)*R*.38*sp,g:0,life:rnd(.25,.45),c,s:k*big});break}
      case 'void':{const R=r*rnd(1.3,1.8),life=rnd(.6,1.1),x=cx+Math.cos(a)*R,y=cy+Math.sin(a)*R*.8;arr.push({x,y,vx:(cx-x)/life,vy:(cy-y)/life,g:0,life,c,s:k*big});break}
      case 'twinkle':arr.push({x:cx+Math.cos(a)*rr,y:cy+Math.sin(a)*rr*.85,vx:0,vy:-2*k,g:0,life:rnd(.3,.7),c,s:k,star:big>1||Math.random()<.5});break;
      case 'rainbow':arr.push({x:cx+Math.cos(a)*rr,y:cy+Math.sin(a)*rr*.8,vx:rnd(-8,8)*k,vy:-rnd(6,14)*k,g:0,life:rnd(.6,1.1),c,s:k*big});break;
      default:arr.push({x:cx+Math.cos(a)*rr,y:cy+Math.sin(a)*rr*.8,vx:rnd(-3,3)*k,vy:-rnd(8,18)*k,g:0,life:rnd(.5,1.1),c,s:k*big});
    }}}
// 파티클 한 프레임: 움직이고 그린다 (floor 아래로는 튕긴다)
function stepPT(x,arr,dt,floor){for(let i=arr.length-1;i>=0;i--){const p=arr[i];p.life-=dt;if(p.life<=0){arr.splice(i,1);continue}p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
  if(p.sw)p.x+=Math.sin(p.life*5+p.ph)*p.sw*dt;
  if(p.y>floor&&p.g){p.y=floor;p.vy*=-.3;p.vx*=.6}x.fillStyle=p.c;const X=Math.round(p.x),Y=Math.round(p.y);x.fillRect(X,Y,p.s,p.s);
  if(p.star&&p.life>.15){x.fillRect(X-p.s,Y,p.s,p.s);x.fillRect(X+p.s,Y,p.s,p.s);x.fillRect(X,Y-p.s,p.s,p.s);x.fillRect(X,Y+p.s,p.s,p.s)}}}
// 2D 아우라: 검 실루엣을 아우라 색으로 칠해 사방 1칸씩 깔아 둔다
function aura2D(x,tid,n,X,Y,sz,t,o){const fx=fxOf(n);if(!fx||!SPR[tid])return;const g=tint(tid,fx.aura),pw=fxPow(n);x.globalAlpha=Math.min(.9,.2+.3*pw+.15*Math.sin(t*4));
  for(const [ox,oy] of [[-o,0],[o,0],[0,-o],[0,o]])x.drawImage(g,X+ox,Y+oy,sz,sz);x.globalAlpha=1}
function litDither(arr,col,step){c.fillStyle=col;for(let i=0;i<arr.length;i+=2*step)c.fillRect(arr[i],arr[i+1],1,1)}
let tags2D=false;
function drawScene(t,dt){
  if(!tags2D){tags2D=true;const at=(id,x,y)=>{$(id).style.left=(x/320*100)+'%';$(id).style.top=(y/180*100)+'%'};at('tagLog',24,118);at('tagWater',180,124);at('tagBellows',18,96);at('heatG',152,60)}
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
  const n=S.sword.lvl,tid=skin(n,S.sword.sp).id;bob=Math.round(Math.sin(t*2)*1.5);
  pr(c,224,101,50,1,IR[2]);
  if(!(anim&&anim.broken)&&IMG[tid].complete){
    aura2D(c,tid,n,214,40+bob,64,t,1);
    c.drawImage(IMG[tid],214,40+bob,64,64);
    if(flash>0&&SPR[tid]){c.globalAlpha=Math.min(1,flash*2)>.5?1:.5;c.drawImage(SPR[tid].white,214,40+bob,64,64);c.globalAlpha=1;flash-=dt}
    spawnFx(n,246,72+bob,26,PT,1,dt,t);
  }
  drawHammer();
  stepPT(c,PT,dt,151);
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
function sparks(n,big,col){if(G3){G3.burst(n,big,col);return}if(focusOn&&!G3)fSparks(n,big);const pal=F.pal.map(rgb);for(let i=0;i<n;i++){const a=rnd(-3.0,-.1),s=rnd(40,big?150:110);PT.push({x:HIT[0]+rnd(-3,3),y:HIT[1]+rnd(-3,3),vx:Math.cos(a)*s,vy:Math.sin(a)*s,g:220,life:rnd(.3,.9),c:pick([pal[3],pal[4],'#fff6cf',pal[4]]),s:Math.random()<.3?2:1})}
  for(let i=0;i<(big?8:4);i++)PT.push({x:HIT[0],y:HIT[1],vx:rnd(-90,90),vy:-rnd(30,110),g:240,life:rnd(.4,.8),c:pal[3],s:2});}
function dust(){if(G3){G3.dust3();return}if(focusOn)fDust();for(let i=0;i<10;i++)PT.push({x:HIT[0]+rnd(-6,6),y:HIT[1]+rnd(-2,4),vx:rnd(-20,20),vy:rnd(-12,-4),g:10,life:rnd(.4,.8),c:pick([IR[2],IR[3],NV[6]]),s:2})}
function breakSword(lvl){if(G3){G3.shatter(lvl);return}if(focusOn)fBreak(lvl);const s=SPR[tierOf(lvl).id];if(!s)return;const k=G3?G3.vpx:1,ox=G3?G3.sw[0]-32*k:214,oy=G3?G3.sw[1]-32*k:40;for(const [x,y,col] of s.px){if((x+y)%2)continue;const dx=x-32,dy=y-32;PT.push({x:ox+x*k,y:oy+y*k,vx:dx*rnd(2,5)+rnd(-20,20),vy:dy*rnd(1,3)-rnd(30,90),g:260,life:rnd(.7,1.4),c:col,s:2})}}

/* ===================== 강화 ===================== */
const $=id=>document.getElementById(id);
const cur=()=>ST[F.state];
// 지금 장착한 검의 확률·비용. drop = 파괴가 아닐 때 한 등급 떨어질 확률
function eff(){const n=S.sword.lvl,st=BOOTH?ST.steady:cur(),mx=done(),safe=!!S.sword.sp;const succ=mx?0:Math.min(.99,P[n]*st.succ*(BOOTH?BOOTH_MULT:1));return{
  succ,base:mx?0:P[n],
  destroy:safe?0:Math.min(1,DRATE(n)*st.destroy),drop:safe?0:DROP(n),
  crit:mx?0:succ*Math.min(1,CRIT(n)*critMult(BOOTH?'steady':F.state)),
  cost:mx?0:Math.max(1,Math.round(cost(n)*st.cost)),
  sell:Math.round(price(n)*sellMult())}}
// 부적: 초급은 +5~14, 고급은 +15~20에서 하락을 막는다. 방지권은 +15~19에서 파괴를 막는다
const charmKey=n=>n<QUICK_TO?null:n<CRIT_CAP?'charmLo':'charmHi';
const ticketOk=n=>n>0&&S.items.ticket>=B.TICKET_NEED(n);
let busy=false,seq=0;
const lock=()=>{busy=true;seq++};
// 첫 등급(나뭇가지)은 감정 판매도 장터 등록도 할 수 없다. 서버(game_config.sell_min_step)와 같은 값
const EVOLVES=B.EVOLVES;// 이 단계로 올라갈 때 직전 검 한 자루를 재료로 쓴다 (서버와 같은 값)
const needsMaterial=n=>!S.sword.sp&&EVOLVES.includes(n+1),matMin=n=>KSTART[KSTART.indexOf(n+1)-1];// +n에서 강화할 때 재료의 가장 낮은 단계
const materials=()=>S.storage.filter(w=>!w.sp&&needsMaterial(S.sword.lvl)&&w.lvl>=matMin(S.sword.lvl)&&w.lvl<=S.sword.lvl).sort((a,b)=>a.lvl-b.lvl||(a.name?1:0)-(b.name?1:0));
const SORRY_MIN=80;// 서버(game_config.condole_min_step)와 같은 값
const SELL_MIN=KSTART[1],sellable=n=>n>=SELL_MIN;
// 강화 시간: 기본 1.5초, 불이 거셀수록 짧아져 과열(청염 포함)에서 0.5초
// 강화 시간: 0.4~0.5초. 잔불 0.5초, 불이 거셀수록 짧아져 과열·청염 0.4초
function swingMs(){const st=F.state;if(st==='overheat'||st==='blue')return 400;if(st==='ember')return 500;
  const h=Math.max(20,Math.min(80,F.heat));return Math.round((500-(h-20)/60*100)/10)*10}
const swTxt=sw=>`<span style="color:${sw<500?'var(--good)':'inherit'}">${(sw/1000).toFixed(2)}초</span>`;
// 판매가 배율: 청염 ×1.3, 과열 ×0.85, 그 밖에는 열기가 낮을수록 높다 (열기 50 이상 ×1, 열기 0이면 ×1.4)
const sellMult=()=>F.state==='blue'?1.3:F.state==='overheat'?.85:Math.round(B.heatSell(F.heat)*100)/100;
let queued=false;// 강화 선입력: 망치질 중에 한 번 더 누르면 끝나자마자 1회 이어서 강화
// 확률 판정은 서버가 한다. 서버 응답을 받은 뒤 그 결과대로 연출한다
function serverResult(r){switch(r.result){
  case 'up':return{k:'up',to:r.to,up:r.up,crit:r.crit};
  case 'down':return{k:'down',to:r.to,miss:r.miss};
  case 'charm':return{k:'charm',ck:r.charm_key==='lo'?'charmLo':'charmHi'};
  default:return{k:r.result}}}
// 서버가 거절했거나 통신이 끊겼다. 잠금을 풀고 서버의 값으로 화면을 되돌린다
function refused(error){
  if(error==='too_fast'){renderAll();return}
  if(error==='no_gold')toast('GOLD가 부족합니다.','bad','nogold');
  else if(error==='network')toast('서버에 연결하지 못했습니다.','bad');
  else if(error==='banned')toast('이용이 제한된 계정입니다.','bad');
  else if(error==='step_too_low')toast('+27 이상 검만 각인할 수 있습니다.','bad');
  else if(error==='bad_text')toast('사용할 수 없는 글입니다.','bad');
  else if(error==='no_material')toast('재료 검이 없습니다. 거래에서 구하거나 직접 만들어 보관하세요.','bad');
  else if(error==='night')toast('새벽 1시~7시에는 거래와 판매를 할 수 없습니다.','bad');
  else if(error==='job_cap')toast('잡일로는 6,000G까지만 벌 수 있습니다.','bad');
  else if(error==='not_sellable')toast('나뭇가지는 팔 수 없습니다.','bad');
  else if(error==='gone'){toast('이미 팔렸거나 없는 매물입니다.','bad');refreshTrade()}
  else if(error==='own_listing')toast('내 매물은 살 수 없습니다.','bad');
  else if(error==='slots_full')toast('보관함이 가득 찼습니다 (10칸).','bad');
  else if(error==='too_many')toast('매물은 5개까지 등록할 수 있습니다.','bad');
  else toast('서버 상태를 다시 불러왔습니다.','');
  renderAll();resync()}
function serverRefused(error){busy=false;queued=false;refused(error)}
// 망치질 중에 다시 읽으면 연출이 어긋나므로 그때는 건너뛴다 (다음 서버 응답이 값을 맞춘다)
async function resync(){try{const d=await loadServerState();if(d&&!busy){syncMine(d);save();renderAll()}}catch(e){console.error(e)}}
async function enhance(){
  if(G3&&G3.inspecting()&&!busy)G3.cancelInspect();if(G3&&!busy)G3.stopTwirl();
  if(busy){if(slowSkip())return;if(!done()&&!queued&&!(anim&&anim.broken)){queued=true;sfx.blip();updEnh()}return}if(done()){toast(`최고 단계(+${S.sword.sp?SPECIAL_MAX:MAXS})입니다.`,'good');return}
  if(quickReady()){quickForge();return}
  if(needsMaterial(S.sword.lvl)&&!materials().length){const m=matMin(S.sword.lvl);queued=false;toast(`재료가 필요합니다: 보관함에 ${tierOf(m).name}(+${m}~${S.sword.lvl}) 한 자루`,'bad');updEnh();return}
  ac();lock();renderForge();
  const r=await serverEnhance();
  if(!r.ok){serverRefused(r.error);return}
  if(r.material_id)S.storage=S.storage.filter(w=>w.id!==r.material_id);// 재료로 쓴 검
  const n=r.from,res=serverResult(r);S.sword.lvl=n;S.gold=r.gold;S.stats.tries++;
  // 대성공은 오른 단계 수만큼 연타한다 (타격마다 소리가 한 음씩 높아짐)
  const T0=r.swing_ms,hits=res.crit?res.up:1,cyc=res.crit?Math.max(260,Math.round(T0*.65)):T0,up=Math.round(cyc*.36),down=Math.max(50,Math.round(cyc*.08)),T=hits*cyc;
  anim={t0:vNow(),hits,T,seg:{up,down,hold:Math.round(cyc*.12),cycle:cyc}};
  renderForge();
  // 대성공: 첫 타격 직전(내려치기 55% 지점)부터 0.5초 동안 남은 거리를 아주 천천히 → 닿는 순간 히트스톱 + 파동
  if(res.crit){vAt(up+down*.55,()=>{CFX={phase:'slow',until:performance.now()+SLOW_MS};tScale=(down*.45)/SLOW_MS;fxScale=.12;critGlow=0;sfx.slowmo()});
    vAt(up+down,()=>{clang(1.05,1);critImpact(n,res.up)})}
  for(let i=res.crit?1:0;i<hits-1;i++)vAt(i*cyc+up+down,()=>{clang(1.05+i*.08,.9);shake=.18;sparks(26,false);flash=.12;smallRing();floatTxt(lvFull(n+i+1),'var(--gold)')});
  vAt((hits-1)*cyc+up+down,()=>{
    if(res.k==='up'&&res.crit){clang(1.1+hits*.08,1);sfx.crit(hits);shake=Math.max(shake,.3);sparks(44,true);if(hits>1)smallRing()}
    else if(res.k==='up'){clang(1+Math.min(streak,STREAK_CAP)*.025,1);shake=.22;punch=Math.max(punch,.45);sparks(40,true,(fxOf(res.to)||{}).aura)}
    else if(res.k==='destroy'){sfx.destroy();shake=.3;sparks(30,true)}
    else if(res.k==='down'){sfx.down();shake=.22;dust();sparks(14,false)}
    else if(res.k==='stay'){sfx.stay();shake=.12;dust();sparks(14,false)}
    else {sfx.save();shake=.15;sparks(18,false)}
    applyResult(n,res);
    if(res.k==='destroy'&&n>=SORRY_MIN)setTimeout(refreshFeed,1500);// 부서지는 연출 뒤에 공지
    S.items={ticket:r.ticket,charmLo:r.charm_lo,charmHi:r.charm_hi};save();renderAll()});
  // 파괴되면 부서지는 연출이 끝날 때까지(0.6초) 잠그고, 예약해 둔 연타도 버린다 (부서진 검이 계속 강화되던 버그)
  vAt(T+(res.k==='destroy'?600:30),()=>{busy=false;const broke=anim&&anim.broken;anim=null;renderForge();if(broke){queued=false;updEnh();return}if(queued){queued=false;enhance()}});
}
function applyResult(n,res){
  const nm=()=>skin(S.sword.lvl,S.sword.sp).name;
  switch(res.k){
    case 'up':{const tierChanged=!S.sword.sp&&kangOf(n)!==kangOf(res.to);// 특수검은 모습이 바뀌지 않는다
      S.sword.lvl=res.to;S.stats.succ++;streak++;gradeBurst(res.to,res.crit);
      if(res.crit){flash=.6;flashGold=Math.max(flashGold,.6);S.stats.crit=(S.stats.crit||0)+1;floatTxt(`대성공 ${lvFull(n)} → ${lvFull(res.to)}`,'var(--gold)');
        feed(`대성공 ${lvFull(n)} → ${lvFull(res.to)}`,'me')}
      else{flash=.35;sfx.success(streak);floatTxt(`성공 ${lvFull(res.to)}`+(streak>=2?` · ${streak}연속`:''),'var(--good)');
        if(kangOf(res.to)>=10&&tierChanged)feed(`내가 ${ST[F.state].name}에서 ${lvFull(res.to)} ${nm()} 강화에 성공했습니다`,'me')}
      }
      if(res.to===K20){toast(`+${K20} 달성. 여기부터는 아래로 떨어지지 않습니다.`,'good')}
      if(isMax(res.to))toast(`+${MAXS} 달성`,'good');
      break;
    case 'stay':floatTxt('실패 · 유지','var(--muted)');break;
    case 'charm':S.items[res.ck]-=B.CHARM_NEED(n);floatTxt(`${res.ck==='charmLo'?'초급':'고급'} 부적이 하락을 막음`,'var(--good)');break;
    case 'down':S.sword.lvl=res.to;floatTxt(res.miss?`부적이 못 막음 · ${lvFull(res.to)}`:`실패 · ${lvFull(res.to)}`,'var(--bad)');break;
    case 'saved':S.items.ticket-=B.TICKET_NEED(n);shake=.3;floatTxt('파괴 방지권 사용','var(--good)');feed(`파괴 방지권으로 ${lvFull(n)} 검의 파괴를 막았습니다`,'me');break;
    case 'destroy':shake=.45;breakSword(n);anim.broken=true;S.stats.destroyed++;
      floatTxt('파괴','var(--bad)');feed(`${lvFull(n)} ${tierOf(n).name} 파괴`,'me');
      // 검은 지금 바로 새 검으로 바꾼다 (화면에서만 0.6초 동안 부서진 모습). 예전에는 0.5초 뒤에 바꿔서, 그 사이 연타한 강화가 새 검에 덧붙었다
      S.sword={...newSword(0),id:S.sword.id};queued=false;break;
  }
  if(res.k!=='up')streak=0;
  save();renderAll();
}
// 빠른 단조: 한 번이라도 +5 I에 도달한 뒤에는 그보다 낮은 검을 두드리면 수수료를 내고 곧장 +5 I가 된다
const quickReady=()=>S.reached5&&S.sword.lvl<QUICK_TO;
async function quickForge(){
  if(busy||!quickReady())return;
  ac();lock();renderForge();
  const r=await serverQuickForge();
  if(!r.ok){serverRefused(r.error);return}
  S.gold=r.gold;S.sword.lvl=r.from;const from=r.from,k=Math.max(1,kangOf(QUICK_TO)-kangOf(from));
  anim={t0:vNow(),hits:k,seg:{up:110,down:50,hold:40,cycle:240}};
  for(let i=0;i<k;i++)setTimeout(()=>{clang(1+i*.06,.8);sparks(10,false);S.sword.lvl=i===k-1?QUICK_TO:Math.max(S.sword.lvl,stepOf(kangOf(from)+i+1));flash=.15;renderForge()},160+i*240);
  setTimeout(()=>{busy=false;anim=null;S.sword.lvl=QUICK_TO;sfx.success();floatTxt(`빠른 단조 ${lvFull(QUICK_TO)}`,'var(--good)');save();renderAll();if(queued){queued=false;enhance()}},k*240+120);
}
// 감정 판매: 기준가 × 감정 배율. 결과에 따라 연출이 달라진다
// 감정 결과(r)는 서버가 정한다
function showAppraisal(r){const n=r.step,got=r.got,a={k:r.kind,m:r.mult},L=lvFull(n);
  if(a.k==='jackpot'){sfx.crit(3);toast(`감정가 ×${a.m.toFixed(1)} (대박) +${fmt(got)}G`,'good');feed(`${L} 검을 ${fmt(got)}G에 팔았습니다 (감정가 ×${a.m.toFixed(1)}, 대박)`,kangOf(n)>=12?'pin':'me')}
  else if(a.k==='cheap'){sfx.down();toast(`감정가 ×${a.m.toFixed(1)} (헐값) +${fmt(got)}G`,'bad');feed(`${L} 검을 ${fmt(got)}G에 팔았습니다 (감정가 ×${a.m.toFixed(1)}, 헐값)`,'me')}
  else{sfx.coin();toast(`감정가 ×${a.m.toFixed(2)} +${fmt(got)}G`,'good','sell');feed(`${L} 검을 ${fmt(got)}G에 팔았습니다 (감정가 ×${a.m.toFixed(2)})`,'me')}}
function sellEquipped(){
  if(busy)return;const n=S.sword.lvl,v=eff().sell;
  if(S.sword.sp){toast('특수검은 감정사에게 팔 수 없습니다. 거래 탭에서 등록하세요.','bad');return}
  if(!sellable(n)){toast('나뭇가지는 팔 수 없습니다.','bad');return}
  const go=async()=>{
    if(busy)return;lock();renderForge();
    const r=await serverSellEquipped();
    if(!r.ok){serverRefused(r.error);return}
    busy=false;queued=false;S.gold=r.gold;S.sword={id:S.sword.id,lvl:0,name:''};showAppraisal(r);save();renderAll()};
  if(n>=21) confirmBox('판매',`${lvFull(n)} ${tierOf(n).name} 기준가 ${fmt(v)}G (판매가 ×${sellMult()}). 판매가는 감정 결과에 따라 보통 0.7~1.4배, 5% 확률로 2~3배, 8% 확률로 0.4~0.6배입니다.`,go,false,'sell-confirm'); else go();
}
let jobCd=0;
const JOB_CAP=6000;// 잡일로 벌 수 있는 보유 골드 한도 (서버 job()과 같은 값)
async function job(){if(performance.now()<jobCd)return;jobCd=performance.now()+1500;
  const r=await serverJob();
  if(!r.ok){refused(r.error);return}
  S.gold=r.gold;sfx.coin();save();renderAll()}
async function sellStoredSword(id){
  if(busy)return;lock();renderForge();
  const r=await serverSellStored(id);
  if(!r.ok){serverRefused(r.error);return}
  busy=false;queued=false;S.gold=r.gold;S.storage=S.storage.filter(x=>x.id!==id);showAppraisal(r);save();renderAll()}

/* 화로 개입: 장면 속 풀무·장작·물통을 눌러서 한다 */
const cd={bellows:0,log:0,water:0};
const FX3={log:0,water:0,bellows:0};// 3D 연출 시작 시각
const ACT={
  bellows:{name:'풀무',cd:B.BELLOWS_CD,sound:()=>sfx.whoosh(),msg:'풀무질 (열기 +0.3)'},
  log:{name:'장작',cd:B.LOG_CD,sound:()=>sfx.blip(),msg:'장작 투입 (연료 +3)'},
  water:{name:'물',cd:B.WATER_CD,sound:()=>sfx.whoosh(),msg:'물 투입 (열기 −5)'}};
async function furnace(kind){const now=Date.now(),a=ACT[kind];
  if(now<cd[kind]){toast(`${a.name}: ${Math.ceil((cd[kind]-now)/1000)}초 후 사용 가능`,'','cd');return}
  cd[kind]=now+a.cd;// 응답을 기다리는 동안 두 번 눌리지 않게 먼저 잠근다
  const r=await serverFurnaceAction(kind);
  if(!r.ok){
    if(r.error==='cooldown'){cd[kind]=Date.now()+r.left_ms;toast(`${a.name}: ${Math.ceil(r.left_ms/1000)}초 후 사용 가능`,'','cd')}
    else{cd[kind]=0;
      if(r.error==='keep_reserve')toast(`강화비 ${fmt(r.reserve)}G는 남겨 두어야 합니다.`,'bad','nogold');else refused(r.error)}
    return}
  S.gold=r.gold;applyFurnace({heat:r.heat,fuel:r.fuel,state:r.state});FX3[kind]=performance.now();a.sound();feed(a.msg,'me');save();renderAll()}
const bellows=()=>furnace('bellows'),addLog=()=>furnace('log'),water=()=>furnace('water');

/* ===================== 피드 & 토스트 & 모달 ===================== */
// FEED는 내 화면에만 남는 기록, serverFeed는 모두에게 보이는 소식
const FEED=[];let serverFeed=[];
const hm=d=>`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
function feed(msg,cls=''){FEED.unshift({at:Date.now(),msg,cls});if(FEED.length>40)FEED.pop();renderFeed()}
function renderFeed(){const el=$('feed');let h='';
  const top=serverFeed.find(f=>f.kind==='pin'&&Date.now()-f.at<30000)?.msg;
  if(top)h+=`<div class="pin">📢 ${esc(top)}</div>`;
  h+=[...FEED,...serverFeed].sort((a,b)=>b.at-a.at).slice(0,40).map(f=>`<div class="${f.cls}"><time>${hm(new Date(f.at))}</time>${esc(f.msg)}</div>`).join('');el.innerHTML=h}
// +80 이상 검이 깨지면 전체 공지를 띄우고, 1G를 보내 위로할 수 있다
const sorry=document.createElement('div');sorry.className='sorrybar';sorry.setAttribute('role','status');
sorry.innerHTML='<b>📢 전체 공지</b><span></span><div><button type="button" class="btn hot sm">1G 보내며 위로하기</button><button type="button" class="btn sm">닫기</button></div>';
const [sorryMsg,sorryBtns]=[sorry.children[1],sorry.children[2]],[sorryGive,sorryClose]=sorryBtns.children;
let breaks=[],sorrySending=false,myComforts=null;const closedBreaks=new Set();
const curBreak=()=>breaks.find(b=>Date.now()-b.at<60000&&!closedBreaks.has(b.id));
function renderSorry(){const b=curBreak();if(!b){sorry.remove();return}
  const msg=b.mine?`내 ${lvFull(b.step)} 검이 깨졌습니다${b.comforts?` · ${b.comforts}명이 위로했어요 (+${b.comforts}G)`:''}`
    :`${b.nickname}님의 ${lvFull(b.step)} 검이 깨졌습니다`+(b.sent?' · 위로를 보냈습니다':'');
  if(sorryMsg.textContent!==msg)sorryMsg.textContent=msg;
  sorryGive.hidden=b.mine||b.sent;sorryGive.disabled=sorrySending;
  if(!sorry.isConnected)$('toasts').prepend(sorry)}
async function refreshBreaks(){
  const rows=await getBreaks();breaks=rows.map(r=>({...r,at:Date.now()-r.age_ms}));
  const mine=breaks.find(b=>b.mine);
  if(mine){const had=myComforts&&myComforts.id===mine.id?myComforts.n:0;
    if(mine.comforts>had){toast(`위로 ${mine.comforts-had}G가 도착했습니다`,'good');resync()}
    myComforts={id:mine.id,n:mine.comforts}}
  renderSorry()}
sorryClose.onclick=()=>{const b=curBreak();if(b)closedBreaks.add(b.id);renderSorry()};
sorryGive.onclick=async()=>{const b=curBreak();if(!b||sorrySending)return;sorrySending=true;renderSorry();
  const r=await condole(b.id);sorrySending=false;
  if(r.ok){S.gold=r.gold;b.sent=true;sfx.coin();save();renderAll()}
  else if(r.error==='already_sent')b.sent=true;
  else if(r.error==='gone'){closedBreaks.add(b.id);toast('지나간 공지입니다.','')}
  else refused(r.error);
  renderSorry()};
let feedAt=0,feedBusy=false;
let rewardSeen=0;
async function refreshFeed(){
  if(!ready||feedBusy)return;feedBusy=true;feedAt=Date.now()+Math.random()*4000;// 모두가 같은 순간에 읽지 않게 흩뜨린다
  try{const rows=await getFeed(30);
    const nick=ACCT()?.nick,reward=nick&&rows.find(r=>r.message.startsWith(`${nick}님이 레이드 보상`)&&Date.now()-Date.parse(r.created_at)<600000);
    if(reward&&reward.id!==rewardSeen){rewardSeen=reward.id;toast('레이드 보상이 도착했습니다','good');resync()}
    serverFeed=rows.map(r=>({id:r.id,at:Date.parse(r.created_at),msg:r.message,kind:r.kind,cls:r.kind==='sys'?'sys':'pin'}));
    renderFeed();
    // 깨진 검 소식이 있을 때만 자세한 내용을 읽는다
    if(serverFeed.some(f=>f.kind==='broke'&&Date.now()-f.at<90000))await refreshBreaks();
    }catch(e){console.error(e)}finally{feedBusy=false}}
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
function renderHUD(){$('hudGold').textContent=fmt(S.gold);$('hudTicket').textContent=S.items.ticket;$('hudCharm').textContent=`초${S.items.charmLo} 고${S.items.charmHi}`;
  const st=cur(),col=ST[F.state].pal[3];[$('hudState'),$('sceneState')].forEach(el=>{el.querySelector('i').style.background=col;el.querySelector('span').textContent=st.name});
  $('muteBtn').textContent=S.muted?'소리 꺼짐':'소리 켜짐';$('muteBtn').setAttribute('aria-pressed',S.muted)}
function chip(label,m,invert){if(m===1)return'';const good=invert?m<1:m>1;return`<span class="chip ${good?'up':'down'}">${label} ×${m}</span>`}
// 실패 갈래: [유지, 하락, 파괴] 확률 (전체 시도 기준)
function failSplit(n,e){if(done())return[0,0,0];const f=1-e.succ,x=f*e.destroy,d=(f-x)*e.drop;return[Math.max(0,f-x-d),d,x]}
// 지금 검에서 파괴·하락을 한 번 막는 데 필요한 장수. 그 위험이 없는 단계면 0
const ticketNeed=()=>{const n=S.sword.lvl;return !S.sword.sp&&!isMax(n)&&DRATE(n)>0?B.TICKET_NEED(n):0};
const charmNeed=id=>{const n=S.sword.lvl;return !S.sword.sp&&!isMax(n)&&charmKey(n)===id&&DROP(n)>0?B.CHARM_NEED(n):0};
const itemNeed=id=>id==='ticket'?ticketNeed():charmNeed(id);
function renderNeed(){const row=(label,need,own,unit)=>need?`<span class="${own<need?'short':''}">${label} ${need}${unit} · 보유 ${own}</span>`:'';
  const ck=charmKey(S.sword.lvl);
  $('sceneNeed').innerHTML=(BOOTH?`<span class="cost">강화 비용 ${fmt(eff().cost)}G · 보유 ${fmt(S.gold)}G</span>`:'')+row('방지권',ticketNeed(),S.items.ticket,'장')+(ck?row(ck==='charmLo'?'초급 부적':'고급 부적',charmNeed(ck),S.items[ck],'개'):'')}
function renderForge(){
  renderHUD();renderNeed();const n=S.sword.lvl,sp=S.sword.sp,t=skin(n,sp),e=eff(),st=cur(),mx=done();
  $('sceneLvl').textContent=lvTxt(n);$('sceneName').textContent=S.sword.name?`「${S.sword.name}」 ${t.name}`:t.name;$('sceneGr').textContent=sp?'':grTxt(n);
  $('swName').innerHTML=`${esc(t.name)} <span class="lvl">${lvFull(n)}</span>`;$('swEng').textContent=S.sword.name?`각인: ${S.sword.name}`:'';
  {const k=kangOf(n),left=k<20?KSTART[k]-n:0;$('swGrade').textContent=mx?'최고 단계':sp?`특수검 · 파괴·하락 없음 · +${SPECIAL_MAX}까지 ${SPECIAL_MAX-n}강`:k<20?`다음 검까지 ${left}강`:`+${MAXS}까지 ${MAXS-n}강`}
  $('rate').textContent=mx?'최고 단계':pct(e.succ);$('rate').style.color=e.succ>e.base?'var(--good)':e.succ<e.base?'var(--bad)':'var(--ink)';
  $('rateBase').textContent=!mx&&e.succ!==e.base?`기본 ${pct(e.base)}`:'';
  {const [k,d,x]=failSplit(n,e);const ck=charmKey(n);
   const parts=[['o-c',e.crit,'대성공'],['o-s',e.succ-e.crit,'성공'],['o-k',k,'유지'],['o-d',d,'하락'],['o-x',x,'파괴']];
   const lg=mx?'':parts.filter(p=>p[1]>0).map(([c,v,l])=>`<span><i class="${c}"></i>${l} ${pct(v)}</span>`).join('')
     +(d>0&&ck&&S.items[ck]>0?` <span class="muted">${ck==='charmLo'?'초급':'고급'} 부적 ${B.CHARM_NEED(n)}개 ${S.items[ck]>=B.CHARM_NEED(n)?'사용':'필요'} (보유 ${S.items[ck]})</span>`:'')+(x>0&&S.items.ticket?` <span class="muted">파괴 방지권 ${B.TICKET_NEED(n)}장 ${ticketOk(n)?'사용':'필요'} (보유 ${S.items.ticket})</span>`:'')
     +(n>=CRIT_CAP&&!mx?` <span class="muted">+${CRIT_CAP}부터 대성공 없음</span>`:'')+(n>=K20&&!mx&&!sp?` <span class="muted">+${K20} 아래로는 안 떨어짐</span>`:'')
     +(EVOLVES.includes(n)&&n<K20?` <span class="muted">+${n} 아래로는 안 떨어짐</span>`:'')
     +(needsMaterial(n)?` <span class="muted">재료 필요: ${tierOf(matMin(n)).name} 1자루 (보유 ${materials().length}${materials().length?`, ${lvFull(materials()[0].lvl)}부터 사용`:''}) · 성공하면 사라짐</span>`:'');
   ['odds','fOdds'].forEach(id=>[...$(id).children].forEach((el,i)=>el.style.width=(parts[i][1]*100)+'%'));$('oddsl').innerHTML=lg;$('fOddsl').innerHTML=lg;}
  renderFocusInfo(n,t,e,st);
  $('cost').textContent=mx?'-':fmt(e.cost)+'G';$('price').textContent=fmt(price(n))+'G';$('sell').textContent=sellable(n)&&!sp?fmt(e.sell)+'G':'판매 불가';
  // 한 단계 올랐을 때의 감정 기준가 (지금 화로 배율 그대로)
  const ns=!mx&&!sp&&sellable(n+1)?Math.round(price(n+1)*sellMult()):0;
  $('nextPrice').textContent=ns?fmt(ns)+'G':'-';
  updEnh();
  $('sellBtn').disabled=busy||!sellable(n)||!!sp;$('freshTwig').classList.toggle('off',!!freshWhy());$('swapCnt').textContent=S.storage.length;$('swapBtn').disabled=busy;
  if(n>=QUICK_TO&&!S.reached5){S.reached5=true;save()}
  $('jobBtn').style.display=S.gold<JOB_CAP?'':'none';
  $('oTicket').textContent=S.items.ticket;$('oCharmLo').textContent=S.items.charmLo;$('oCharmHi').textContent=S.items.charmHi;const sw=swingMs();
  // 화로: 장면 속 열기 게이지와 장작·물·풀무 표시
  const h=F.heat;$('heatFill').style.height=h+'%';$('heatFill').style.background=ST[bandOf(h)].pal[3];$('heatTxt').textContent=Math.round(h);
  $('heatG').title=`열기 ${h.toFixed(1)} / 연료 ${F.fuel.toFixed(0)}`;$('heatG').setAttribute('aria-label',`화로 열기 ${Math.round(h)}, 연료 ${Math.round(F.fuel)}`);
  {const sw=swingMs();$('effects').innerHTML=(chip('성공률',st.succ)+chip('파괴',st.destroy,true)+chip('강화비',st.cost,true)+chip('판매가',sellMult())+chip('대성공',critMult(F.state)))+`<span class="chip ${sw<500?'up':''}">강화 ${(sw/1000).toFixed(2)}초</span>`}
  $('stateDesc').textContent=`화로 ${st.name}: ${st.desc}. 열기 ${Math.round(h)}, 연료 ${Math.round(F.fuel)}`;
  const now=Date.now();
  const tag=(id,k,label,pr)=>{const el=$(id),left=cd[k]-now;el.classList.toggle('cd',left>0);el.querySelector('b').textContent=label;el.querySelector('small').textContent=left>0?`${Math.ceil(left/1000)}초`:pr};
  tag('tagBellows','bellows','풀무','무료');tag('tagLog','log','장작',fmt(B.LOG_PRICE)+'G');tag('tagWater','water','물',fmt(B.WATER_PRICE)+'G');
  // golden hour
  const d=new Date(),m=d.getMinutes(),s=d.getSeconds();const g=$('golden');
  if(!F.golden){g.style.display='none'}else{g.style.display='';
    if(m<5){g.classList.add('live');$('goldenTxt').textContent=`청염 중, ${4-m}:${String(59-s).padStart(2,'0')} 남음`}
    else{g.classList.remove('live');const left=(59-m)*60+(60-s);$('goldenTxt').textContent=`정각까지 ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')} (정각부터 5분 청염)`}}
}

// 강화 버튼 대신 상태 표시: 비용·예약·망치질 진행도
function updEnh(){['enhanceBtn','fEnh'].forEach(id=>{const b=$(id),n=S.sword.lvl;
  if(done()){b.textContent=S.sword.sp?`+${SPECIAL_MAX} 완성`:'+20 L 완성';b.classList.remove('cool');return}
  if(anim&&anim.broken){b.textContent='파괴됨';b.classList.remove('cool');return}
  if(quickReady()&&!busy){b.textContent=`빠른 단조 ${lvFull(n)}→${lvFull(QUICK_TO)} · ${fmt(QUICK_FEE)}G`;b.classList.remove('cool');return}
  const c=fmt(eff().cost);b.textContent=queued?`다음 강화 예약됨 · ${c}G`:id==='fEnh'?`강화 · ${c}G`:`집중 강화 · ${c}G`;
  if(busy&&anim&&anim.T){b.classList.add('cool');b.style.setProperty('--p',Math.min(100,Math.round(100*(vNow()-anim.t0)/anim.T))+'%');return}
  b.classList.remove('cool')});
  const fi=$('fInspect');if(fi){fi.disabled=busy||!G3;fi.style.display=G3?'':'none'}}
// 성공한 등급이 화면 가득 커지며 사라진다
function gradeBurst(to,crit){const el=document.createElement('div');el.className='gburst'+(crit?' crit':'');
  const fx=fxOf(to);if(fx)el.style.setProperty('--gc',fx.aura);
  el.innerHTML=`<b>${lvTxt(to)}</b><small>${esc(skin(to,S.sword.sp).name)} ${S.sword.sp?'':grTxt(to)}</small>`;$('bursts').replaceChildren(el);setTimeout(()=>el.remove(),900)}
/* ===================== 렌더: 거래 ===================== */
const swordImg=(l,sp)=>spriteSrc(skin(l,sp).id);
const swordLabel=s=>`${skin(s.lvl,s.sp).name} ${lvFull(s.lvl)}${s.name?' 「'+esc(s.name)+'」':''}`;
function renderTrade(){
  // slots
  const all=[{s:S.sword,eq:true},...S.storage.map((s,i)=>({s,i}))];
  let h='';for(let k=0;k<Math.max(STORE_MAX+1,all.length);k++){const it=all[k];if(!it){h+=`<div class="slot"><span class="muted">빈 칸</span></div>`;continue}
    const v=Math.round(price(it.s.lvl)*sellMult());
    h+=`<div class="slot ${it.eq?'eq':''}"><img src="${swordImg(it.s.lvl,it.s.sp)}" alt=""><span class="lvl">${lvFull(it.s.lvl)}</span><span>${it.eq?'장착 중':skin(it.s.lvl,it.s.sp).short}</span>
      ${it.eq?'':`<button class="btn sm" data-eq="${it.i}">장착</button>${sellable(it.s.lvl)&&!it.s.sp?`<button class="btn sm" data-sellst="${it.i}">판매 ${fmt(v)}G</button>`:'<span class="muted">판매 불가</span>'}`}</div>`}
  $('slots').innerHTML=h;
  // list select
  const sel=$('listSel'),prev=sel.value;sel.innerHTML=all.filter(it=>sellable(it.s.lvl)).map(it=>`<option value="${it.eq?'eq':it.i}">${swordLabel(it.s)}${it.eq?' (장착)':''}</option>`).join('');if([...sel.options].some(o=>o.value===prev))sel.value=prev;
  $('listBtn').disabled=!sel.options.length;
  if(!sel.options.length)sel.innerHTML='<option value="">등록할 수 있는 검이 없습니다</option>';
  updListPrice();
  $('myList').innerHTML=S.listings.length?`<div class="list num">${S.listings.map(l=>`<div class="li"><img src="${swordImg(l.sword.lvl,l.sword.sp)}" alt=""><div class="t"><span>${swordLabel(l.sword)}</span><small>판매 중 · ×${l.mult.toFixed(2)}</small></div><div class="p"><b>${fmt(l.price)}G</b><button class="btn sm" data-cancel="${l.id}">취소</button></div></div>`).join('')}</div>`:'<p class="desc" style="margin:0">등록한 매물이 없습니다.</p>';
  $('trades').innerHTML=S.trades.slice(0,10).map(t=>`<div class="li num"><img src="${swordImg(t.lvl,t.sp)}" alt=""><div class="t"><span><span class="lvl">${lvFull(t.lvl)}</span> ${skin(t.lvl,t.sp).name}</span><small>${esc(t.from)} → ${esc(t.to)}</small></div><div class="p"><b>${fmt(t.price)}G</b></div></div>`).join('');
  // market
  const pages=Math.max(1,Math.ceil(mkTotal/MARKET_PAGE));
  $('market').innerHTML=(MARKET.map(x=>`<div class="li num"><img src="${swordImg(x.lvl,x.sp)}" alt=""><div class="t"><span><span class="lvl">${lvFull(x.lvl)}</span> ${skin(x.lvl,x.sp).name}</span><small>${esc(x.seller)} · ${x.ago}분 전 · 원가 ${fmt(price(x.lvl))} ×${x.mult.toFixed(2)}</small></div>
    <div class="p"><b>${fmt(x.price)}G</b>${S.listings.some(l=>l.id===x.id)?'<small class="muted">내 매물</small>':`<button class="btn sm ${S.gold>=x.price?'good':''}" data-buy="${x.id}" ${S.gold>=x.price?'':'disabled'}>구매</button>`}</div></div>`).join('')||'<p class="desc">조건에 맞는 매물이 없습니다.</p>')
    +(pages>1?`<div class="row between num" style="margin-top:8px"><button class="btn sm" data-mkpage="${mkPage-1}" ${mkPage>0?'':'disabled'}>이전</button><span class="muted small">${mkPage+1} / ${pages} · 매물 ${mkTotal}개</span><button class="btn sm" data-mkpage="${mkPage+1}" ${mkPage+1<pages?'':'disabled'}>다음</button></div>`:'');
}
function selSword(){const v=$('listSel').value;return v==='eq'?S.sword:v===''?null:S.storage[+v]}
function updListPrice(){const m=+$('listMul').value,s=selSword();$('listMulTxt').textContent='×'+m.toFixed(2);$('listPrice').textContent=s?`${fmt(price(s.lvl)*m)}G (원가 ${fmt(price(s.lvl))}G)`:'-'}
$('listMul').oninput=updListPrice;$('listSel').onchange=updListPrice;
// 검이 오가는 일은 서버가 처리하고, 끝나면 내 검을 다시 읽는다
async function tradeAct(call,done){
  if(busy)return;lock();renderForge();
  const r=await call();
  if(!r.ok){serverRefused(r.error);return}
  let d=null;try{d=await loadServerState()}catch(e){console.error(e)}
  busy=false;queued=false;if(d)syncMine(d);done(r);save();renderAll();refreshTrade()}
$('listBtn').onclick=()=>{const s=selSword();if(!s)return;const m=+$('listMul').value;
  tradeAct(()=>serverListSword(s.id,m),r=>{toast(`${lvFull(r.step)} 검을 ${fmt(r.price)}G에 등록했습니다`,'','trade');sfx.blip()})};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.buy){const x=MARKET.find(m=>m.id===b.dataset.buy);if(!x)return;if(S.storage.length>=STORE_MAX){toast('보관함이 가득 찼습니다 (10칸).','bad');return}
    if(S.gold<x.price){toast('GOLD가 부족합니다.','bad');return}
    tradeAct(()=>serverBuyListing(x.id),r=>{MARKET=MARKET.filter(m=>m.id!==x.id);sfx.coin();
      feed(`내가 ${r.seller}님의 ${lvFull(r.step)} 검을 ${fmt(r.price)}G에 샀습니다`,'me');toast('보관함에 넣었습니다.','good','trade')})}
  if(b.dataset.eq!==undefined&&b.dataset.eq!==''){const s=S.storage[+b.dataset.eq];if(s)tradeAct(()=>serverEquip(s.id),()=>sfx.blip())}
  if(b.dataset.sellst!==undefined&&b.dataset.sellst!==''){const i=+b.dataset.sellst,s=S.storage[i],v=Math.round(price(s.lvl)*sellMult());
    confirmBox('감정사에게 판매',`보관함의 ${lvFull(s.lvl)} 검(기준가 ${fmt(v)}G)을 감정받아 팝니다. 보통 0.7~1.4배, 대박 5%, 헐값 8%.`,()=>sellStoredSword(s.id),false,'sell-confirm')}
  if(b.dataset.cancel){if(S.storage.length>=STORE_MAX){toast('보관함이 가득 차서 취소할 수 없습니다.','bad');return}
    tradeAct(()=>serverCancelListing(b.dataset.cancel),()=>{MARKET=MARKET.filter(m=>m.id!==b.dataset.cancel);sfx.blip()})}
  if(b.dataset.mkpage!==undefined){mkPage=Math.max(0,+b.dataset.mkpage);sfx.blip();refreshTrade()}
  if(b.dataset.shop){buy(b.dataset.shop,+b.dataset.count||1)}
});
$('mkFilter').onchange=$('mkSort').onchange=()=>{mkPage=0;refreshTrade()};
// 지원금: 강화도, 빠른 단조도 할 수 없고 검·보관함·매물을 팔아도 모자라면 1,000G까지 채워 준다 (3분에 한 번)
const AID=1000;
let ready=false,aidNext=0;// ready: 서버 상태를 불러온 뒤
async function checkAid(){if(!ready||busy||S.listings.length||S.storage.some(x=>sellable(x.lvl)&&!x.sp)||Date.now()<aidNext)return;const need=quickReady()?QUICK_FEE:eff().cost;if(S.gold>=need)return;
  if(sellable(S.sword.lvl)&&!S.sword.sp&&Math.round(price(S.sword.lvl)*sellMult())+S.gold>=need)return;
  aidNext=Date.now()+15000;// 거절되면 15초 뒤에 다시 물어본다
  const r=await serverClaimAid();
  if(!r.ok){if(r.error==='not_needed')resync();return}
  aidNext=Date.now()+180000;S.gold=r.gold;toast(`지원금 +${fmt(r.added)}G`,'good');sfx.coin();save();renderAll()}
// 거래 탭을 보는 동안에는 8초, 내 매물이 있으면 20초마다 서버에서 다시 읽는다
let tradeAt=0,refreshing=false;
async function refreshTrade(){
  if(!ready||refreshing)return;refreshing=true;tradeAt=Date.now()+Math.random()*3000;// 모두가 같은 순간에 읽지 않게 흩뜨린다
  const query=()=>[$('mkFilter').value,$('mkSort').value,mkPage],asked=query().join();
  try{
    if(page==='trade'){const [m,t]=await Promise.all([getMarket(...query()),getRecentTrades()]);
      if(!m.rows.length&&mkPage>0)mkPage=0;// 보던 페이지가 없어졌으면 처음으로
      mkTotal=m.total;MARKET=m.rows.map(x=>({id:x.id,lvl:x.step,sp:x.special,seller:x.seller_nickname,mult:Number(x.mult),price:x.price,ago:Math.max(0,Math.round((Date.now()-Date.parse(x.created_at))/60000))}));
      S.trades=t.map(x=>({lvl:x.step,sp:x.special,price:x.price,from:x.seller_nickname||'?',to:x.buyer_nickname||'?'}))}
    if(S.listings.length){const at=seq,d=await loadServerState();
      if(d&&!busy&&at===seq){const sold=S.listings.filter(l=>!d.listings.some(x=>x.id===l.id));syncMine(d);
        sold.forEach(l=>{feed(`내 ${lvFull(l.sword.lvl)} 검이 ${fmt(l.price)}G에 팔렸습니다`,'me');toast(`판매 완료 +${fmt(l.price)}G`,'good','trade');sfx.coin()})}}
    save();renderAll();
  }catch(e){console.error(e)}finally{refreshing=false}
  if(query().join()!==asked)refreshTrade()}// 읽는 사이에 페이지·조건을 바꿨으면 다시 읽는다
function checkListings(){checkAid();if(document.hidden)return;
  const every=page==='trade'?8000:S.listings.length?20000:0;if(every&&Date.now()-tradeAt>every)refreshTrade()}

/* ===================== 상점 ===================== */
// 12×12 픽셀 아이콘 (검 스프라이트와 같은 색)
const IPAL={a:'#3a3836',b:'#868481',c:'#cbc6c2',d:'#a6a4a1',w:'#5d3b27',x:'#9a6f55',y:'#c59367',r:'#c93333',o:'#f8683c',g:'#ffe17d',t:'#0fb3ba',u:'#2bd0bf',v:'#207496',l:'#a8c64a',k:'#6c7834',n:'#393750'};
const ICONS={
 shield:['..aaaaaaaa..','.abbbbbbbba.','.abccbbbbba.','.abcbbllbba.','.abbbllllba.','.abbbkllbba.','.abbbbllbba.','..abbbbbba..','..abbbbbba..','...abbbba...','....abba....','.....aa.....'],
 glove:['..x.x.x.....','.xyxyxyx....','.xyxyxyx....','.xyxyxyx.x..','.xyyyyyyxyx.','.xyyyyyyyyx.','.xyyyyyyyx..','.xxyyyyyx...','..xxxxxxx...','..ooooooo...','..orororo...','..ooooooo...'],
 hammer:['.aaaaaa.....','abdcccba....','abbbbbba....','.aaaxaaa....','....yx......','....xw......','...yx.......','...xw.......','..yx........','..xw........','.yx.........','.w..........'],
 charmHi:['...gggggg...','...goooog...','...gggggg...','...gtttug...','...gtggtg...','...gtttug...','...ggtggg...','...ggtggg...','...gtttug...','...gggggg...','...g.gg.g...','...g.gg.g...'],
 charm:['...yyyyyy...','...yxxxxy...','...yyyyyy...','...yrrrry...','...yryyry...','...yrrrry...','...yyryyy...','...yyryyy...','...yrrrry...','...yyyyyy...','...y.yy.y...','...y.yy.y...'],
 orb:['....aaaa....','..aavvttaa..','.avvttuutva.','.avttuucuta.','avttuuuuctta','avvttuutttva','.avvtttttva.','..aavvvvaa..','...wxxxxw...','..wxxyyxxw..','..wwwwwwww..','............'],
 chisel:['..........cb','.........cba','........cba.','.......cba..','......cba...','.....awa....','....xw......','...yx.......','..xw........','.yx.........','.w..........','............'],
 horn:['.........aa.','.......aabba','.....aabbdca','...aabbbbdca','.aabbbbbbdca','.abbbbbbbdca','.abbbbbbbdca','.aabbbbbbdca','...aaxbbbdca','....axaabbba','....axa..aa.','....aaa.....'],
};
Object.assign(ICONS,{
 coins:['..gggggg....','.goooooog...','.gggggggg...','..gggggg....','...gggggg...','..goooooog..','..gggggggg..','...gggggg...','....gggggg..','...goooooog.','...gggggggg.','....gggggg..'],
 bag:['....xxxx....','...x....x...','...x....x...','..wwwwwwww..','.wxxxxxxxxw.','.wxyyyyyyxw.','.wxyggggyxw.','.wxyggggyxw.','.wxyyyyyyxw.','.wxxxxxxxxw.','.wwwwwwwwww.','............'],
 crown:['............','............','.g...g...g..','.gg.ggg.gg..','.ggggggggg..','.goggrggog..','.ggggggggg..','.ooooooooo..','............','............','............','............'],
 skull:['.r........r.','.rr......rr.','..rccccccr..','..cccccccc..','.cccccccccc.','.cnnccccnnc.','.cnrccccrnc.','.ccccnncccc.','..cccccccc..','...cncncn...','...cccccc...','............']});
const ICON={};for(const k in ICONS){const cv=document.createElement('canvas');cv.width=12;cv.height=12;const x=cv.getContext('2d');ICONS[k].forEach((row,y)=>[...row.padEnd(12,'.').slice(0,12)].forEach((ch,xx)=>{if(IPAL[ch]){x.fillStyle=IPAL[ch];x.fillRect(xx,y,1,1)}}));ICON[k]=cv.toDataURL()}
const SHOP=[
  {id:'charmLo',name:'초급 하락 방지 부적',icon:'charm',price:()=>B.CHARM_LO(),get desc(){const n=Math.max(QUICK_TO,Math.min(CRIT_CAP-1,S.sword.lvl));return`+${QUICK_TO}~+${CRIT_CAP-1}에서 하락을 막습니다. 높은 검일수록 여러 개가 듭니다 (+${n}: ${B.CHARM_NEED(n)}개).`},limit:()=>''},
  {id:'charmHi',name:'고급 하락 방지 부적',icon:'charmHi',price:()=>B.CHARM_HI(),get desc(){const n=Math.max(CRIT_CAP,S.sword.lvl);return`+${CRIT_CAP} 이상에서 하락을 막습니다. 높은 검일수록 여러 개가 듭니다 (+${n}: ${B.CHARM_NEED(n)}개).`},limit:()=>''},
  {id:'ticket',name:'파괴 방지권',icon:'shield',price:()=>B.TICKET(),get desc(){return`파괴를 1번 막습니다. 높은 검일수록 여러 장이 듭니다 (지금 검: ${B.TICKET_NEED(S.sword.lvl)}장).`},limit:()=>''},
  {id:'engrave',name:'검 각인',icon:'chisel',price:()=>B.ENGRAVE_PRICE,desc:'+27 이상 검에 이름을 새깁니다. 랭킹과 소식에 표시됩니다.',limit:()=>S.sword.lvl<27?'+27 이상 검만 가능':''},
];
// 지금 검에 모자란 만큼만 사는 버튼
function needButton(id,p,own){const need=itemNeed(id);if(!need)return'';const lack=need-own;
  if(lack<=0)return`<button class="btn" disabled>지금 검에 충분</button>`;
  return`<button class="btn ${S.gold>=p*lack?'hot':''}" data-shop="${id}" data-count="${lack}" ${S.gold>=p*lack?'':'disabled'}>지금 검에 필요한 ${lack}개 · ${fmt(p*lack)}G</button>`}
function renderShop(){$('shop').innerHTML=SHOP.map(it=>{const p=it.price(),lim=it.limit();const can=!lim&&S.gold>=p;
  const own=it.id==='ticket'?S.items.ticket:it.id==='charmLo'?S.items.charmLo:it.id==='charmHi'?S.items.charmHi:null;
  return`<div class="px card"><img class="icon" src="${ICON[it.icon]}" alt=""><h3>${it.name}${own!==null?` <span class="muted small">보유 ${own}</span>`:''}</h3><div class="price num">${fmt(p)}G</div><p class="desc">${it.desc}</p>
  <div class="row"><button class="btn ${can?'hot':''}" data-shop="${it.id}" ${can?'':'disabled'}>구매</button>${own!==null?`<button class="btn ${S.gold>=p*10?'hot':''}" data-shop="${it.id}" data-count="10" ${S.gold>=p*10?'':'disabled'}>10개 · ${fmt(p*10)}G</button>`:''}${own!==null?needButton(it.id,p,own):''}<span class="desc">${lim||(S.gold<p?'GOLD 부족':'')}</span></div></div>`}).join('')}
let buying=false;
// 값을 치르고 물건을 주는 것은 서버가 한다. 성공하면 true
async function purchase(id,text,count=1){
  if(buying||busy)return false;buying=true;
  const r=count>1?await shopBuyMany(id,count):await serverShopBuy(id,text);buying=false;
  if(!r.ok){refused(r.error);return false}
  S.gold=r.gold;S.items={ticket:r.ticket,charmLo:r.charm_lo,charmHi:r.charm_hi};return true}
function buy(id,count=1){const it=SHOP.find(x=>x.id===id);if(!it||it.limit())return;
  if(id==='engrave'){confirmBox('검 각인',`<label for="engIn" class="desc">새길 이름 (8자 이내)</label><input type="text" id="engIn" maxlength="8" value="${esc(S.sword.name)}">`,async()=>{const v=$('engIn').value.trim();if(!v){toast('이름을 입력하세요.','bad');return}if(!await purchase(id,v))return;S.sword.name=v;feed(`내 ${lvFull(S.sword.lvl)} 검에 「${v}」를 새겼습니다`,'me');sfx.save();save();renderAll()},true);return}
  purchase(id,undefined,count).then(ok=>{if(!ok)return;sfx.coin();toast(`${it.name}${count>1?` ${count}개`:''} 구매`,'good','shop');save();renderAll()})}

// 헤더: 파괴 방지권·부적에 상점과 같은 픽셀 아이콘
$('hiTicket').style.backgroundImage=`url(${ICON.shield})`;$('hiCharm').style.backgroundImage=`url(${ICON.charm})`;
{const NI={forge:'hammer',trade:'coins',shop:'bag',rank:'crown',raid:'skull'};document.querySelectorAll('.ni').forEach(el=>{const k=el.parentElement.dataset.page;el.style.backgroundImage=`url(${ICON[NI[k]]})`})}
/* ===================== 랭킹 ===================== */
// 랭킹: 강화(최고 단계 순) / 골드(보유 GOLD 순) 두 가지
let rankMode='lvl',rankData=null,rankAt=0,rankBusy=false,rankFailed=false;
async function refreshRank(){
  if(!ready||rankBusy)return;rankBusy=true;rankAt=Date.now()+Math.random()*3000;const mode=rankMode;
  try{const d=await getRanking(mode==='lvl'?'step':'gold',50);if(mode===rankMode){rankData={mode,d};rankFailed=false}}
  catch(e){console.error(e);rankFailed=true}
  finally{rankBusy=false;if(page==='rank')renderRank();if(mode!==rankMode)refreshRank()}}
function renderRank(){
  const byLvl=rankMode==='lvl',d=rankData&&rankData.mode===rankMode?rankData.d:null;
  document.querySelectorAll('[data-rank]').forEach(b=>b.setAttribute('aria-selected',b.dataset.rank===rankMode));
  $('rankDesc').textContent=byLvl?'최고 강화 단계 순 (같으면 GOLD 순)':'보유 GOLD 순';
  if(!d){$('rank').innerHTML=`<p class="desc">${rankFailed?'랭킹을 불러오지 못했습니다.':'불러오는 중…'}</p>`;return}
  const row=r=>`<div class="li num ${r.rank<4?'top'+r.rank:''} ${r.me?'me':''}"><span class="no">${r.rank}</span><img src="${swordImg(r.step)}" alt=""><div class="t"><span>${esc(r.nickname)}${r.me?' <span class="muted">(나)</span>':''}</span><small>${byLvl?'':'최고 '}<span class="lvl">${lvFull(r.step)}</span> ${tierOf(r.step).name}${r.engraved_name?' 「'+esc(r.engraved_name)+'」':''}</small></div>`
    +(byLvl?`<div class="p"><b class="lvl">${lvFull(r.step)}</b><small class="muted">${fmt(r.gold)}G</small></div>`:`<div class="p"><b>${fmt(r.gold)}</b><small class="muted">GOLD</small></div>`)+`</div>`;
  const mine=d.me&&d.me.rank>10?`<p class="desc" style="margin:0 0 4px">내 순위 <b class="lvl">${d.me.rank}위</b> / ${d.total}명</p>`:'';
  $('rank').innerHTML=mine+(d.top.map(row).join('')||'<p class="desc">아직 순위가 없습니다.</p>')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-rank]');if(!b)return;rankMode=b.dataset.rank;sfx.blip();renderRank();refreshRank()});

/* ===================== 탭 / 공통 ===================== */
// 페이지 전환은 React 라우터가 맡는다: 라우트가 바뀌면 setPage()가 불린다 (보이는 페이지·탭 표시는 React가 그림)
let page=initialPage;
document.body.dataset.page=page;
function setPage(next){if(next===page)return;page=next;document.body.dataset.page=page;window.scrollTo(0,0);renderAll();refreshPage()}
function refreshPage(){if(ready&&!busy&&(page==='forge'||page==='trade'))resync();if(page==='trade')refreshTrade();if(page==='rank')refreshRank();if(page==='forge')refreshFeed()}
function renderAll(){renderForge();renderFeed();if(page==='trade')renderTrade();if(page==='shop')renderShop();if(page==='rank')renderRank()}
$('sellBtn').onclick=sellEquipped;$('jobBtn').onclick=job;
$('muteBtn').onclick=()=>{S.muted=!S.muted;save();renderHUD()};
/* ===================== 검 교체 (보관함 ↔ 장착) ===================== */
// 새 나뭇가지를 받을 수 없는 까닭 (받을 수 있으면 빈 글)
const freshWhy=()=>S.sword.lvl===0?'지금 장착한 검이 새 나뭇가지입니다.':S.storage.length>=STORE_MAX?'보관함이 가득 찼습니다. 검을 팔거나 등록해 빈 칸을 만드세요.':'';
function takeFresh(){if(busy)return;const why=freshWhy();if(why){toast(why,'');return}
  tradeAct(()=>takeNewSword(),()=>{streak=0;sfx.blip();floatTxt('새 나뭇가지 장착','var(--gold)')})}
// 장면 오른쪽 구석에 세워 둔 나뭇가지
$('freshTwig').onclick=takeFresh;
function openSwap(){if(busy)return;
  const items=S.storage.map((sw,i)=>`<div class="li num"><img src="${swordImg(sw.lvl,sw.sp)}" alt=""><div class="t"><span>${swordLabel(sw)}</span><small>원가 ${fmt(price(sw.lvl))}G</small></div><div class="p"><button class="btn sm hot" data-swap="${i}">장착</button></div></div>`).join('');
  // 지금 검을 남겨 두고 처음부터 다시 키우고 싶을 때
  const why=freshWhy();
  const fresh=`<button class="btn hot wide" data-newsword ${why?'disabled':''}>새 나뭇가지 받기 (무료)</button><p class="desc" style="margin:4px 0 0">${why||'지금 검은 보관함에 들어갑니다.'}</p>`;
  confirmBox('검 교체',`<p class="desc" style="margin:0 0 6px">지금 장착: <b class="lvl">${swordLabel(S.sword)}</b>. 고른 검과 자리를 바꿉니다.</p><div class="swaplist">${items||'<p class="desc">보관함이 비어 있습니다. 거래 탭에서 검을 사면 여기서 바꿀 수 있어요.</p>'}</div>${fresh}`,null,true);
  $('mOk').style.display='none';$('mCancel').textContent='닫기';}
$('swapBtn').onclick=openSwap;
// 전체 확률표: 화로 '안정' 상태 기준. 지금 단계를 강조하고 그 줄이 보이게 연다
function openOdds(){
  const now=S.sword.lvl,pc=v=>v>0?(v*100).toFixed(1):'-';
  let rows='';for(let n=0;n<MAXS;n++){
    const p=Math.min(.99,P[n]),x=(1-p)*Math.min(1,DRATE(n)),d=(1-p-x)*DROP(n),mat=EVOLVES.includes(n+1);
    rows+=`<tr${n===now?' class="now"':''}><th>+${n}${mat?'<i>재</i>':''}</th><td>${pc(p)}</td><td>${pc(x)}</td><td>${pc(d)}</td><td>${fmt(cost(n))}</td></tr>`}
  confirmBox('강화 확률표',`<p class="desc" style="margin:0">화로 '안정' 기준(%). 성공에는 대성공 포함, 남는 확률은 유지입니다. <b>재</b>: 직전 종류 검이 재료로 필요. 특수검은 파괴·하락이 없습니다.</p><div class="odt num"><table><thead><tr><th>단계</th><th>성공</th><th>파괴</th><th>하락</th><th>비용(G)</th></tr></thead><tbody>${rows}</tbody></table></div>`,null,true);
  $('mOk').style.display='none';$('mCancel').textContent='닫기';
  const box=document.querySelector('#mBody .odt'),row=box.querySelector('tr.now');if(row)box.scrollTop=row.offsetTop-box.clientHeight/2}
$('oddsBtn').onclick=openOdds;
document.addEventListener('click',e=>{const b=e.target.closest('[data-newsword]');if(!b||b.disabled||busy)return;
  $('modal').classList.remove('on');$('mOk').style.display='';$('mCancel').textContent='취소';takeFresh()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-swap]');if(!b||busy)return;const sw=S.storage[+b.dataset.swap];if(!sw)return;
  $('modal').classList.remove('on');$('mOk').style.display='';$('mCancel').textContent='취소';
  tradeAct(()=>serverEquip(sw.id),()=>{streak=0;sfx.blip();floatTxt(`${skin(S.sword.lvl,S.sword.sp).name} ${lvFull(S.sword.lvl)} 장착`,'var(--gold)')})});
$('mCancel').addEventListener('click',()=>{$('mOk').style.display='';$('mCancel').textContent='취소'});

/* ===================== 집중 모드 ===================== */
const fcan=document.getElementById('fcan'),fc=fcan.getContext('2d');fc.imageSmoothingEnabled=false;
let focusOn=false;const FPT=[];
const FCEN=[80,80],FPIV=[-22,24],FLEN=77,F_REST=.10,F_UP=-.35,F_HIT=.502;
// 집중 모드: 3D 상자를 DOM에서 옮기지 않는다(옮기면 캔버스를 다시 붙이느라 첫 프레임이 크게 끊김).
// 대신 그 자리에서 position:fixed로 띄워, 집중 화면의 빈 자리(fstage)까지 크기·위치를 부드럽게 옮긴다.
const SB=document.getElementById('scenebox'),sbHold=document.createElement('div');sbHold.className='sbhold';
let floatT=0;
const placeRect=r=>{SB.style.left=r.left+'px';SB.style.top=r.top+'px';SB.style.width=r.width+'px';SB.style.height=r.height+'px'};
function floatTo(r){SB.classList.add('flyanim');placeRect(r)}
window.addEventListener('resize',()=>{if(focusOn){setHudH();if(G3)requestAnimationFrame(()=>placeRect($('fstage').getBoundingClientRect()))}});
// 집중 화면에서도 헤더(GOLD·아이템)는 맨 위에 보인다: 헤더 높이만큼 집중 화면을 내려 그린다
const setHudH=()=>document.documentElement.style.setProperty('--hudh',($('hudBox')?$('hudBox').offsetHeight:0)+'px');
function openFocus(){if(focusOn)return;focusOn=true;document.body.classList.add('focusing');setHudH();$('focus').classList.add('on');
  if(G3){clearTimeout(floatT);$('fstage').classList.add('g3');
    if(!SB.classList.contains('floating')){const r=SB.getBoundingClientRect();sbHold.style.height=r.height+'px';SB.before(sbHold);SB.classList.remove('flyanim');placeRect(r);SB.classList.add('floating')}
    requestAnimationFrame(()=>floatTo($('fstage').getBoundingClientRect()));SB.classList.add('blurbg');G3.goal=1}
  renderForge();setTimeout(()=>$('focus').focus({preventScroll:true}),0)}
function closeFocus(){if(!focusOn)return;focusOn=false;$('focus').classList.remove('on');document.body.classList.remove('focusing');FPT.length=0;
  if(G3){SB.classList.remove('blurbg');$('fstage').classList.remove('g3');G3.goal=0;floatTo(sbHold.getBoundingClientRect());
    clearTimeout(floatT);floatT=setTimeout(()=>{if(focusOn)return;SB.classList.remove('floating','flyanim');SB.style.left=SB.style.top=SB.style.width=SB.style.height='';sbHold.remove()},380)}}
const PROP_ACT={log:addLog,water:water,bellows:bellows};
// 2D 장면(3D가 없을 때)의 소품 자리: [x0,y0,x1,y1] (320×180 기준)
const PROP2D={log:[4,126,44,152],water:[164,128,196,152],bellows:[2,100,34,124]};
document.addEventListener('click',e=>{const b=e.target.closest('[data-ft]');if(!b||focusOn)return;PROP_ACT[b.dataset.ft]()});
scene.addEventListener('click',e=>{if(BOOTH)return;const r=scene.getBoundingClientRect();
  if(G3){const x=(e.clientX-r.left)/r.width*G3.W(),y=(e.clientY-r.top)/r.height*G3.H();if(G3.hitHammer(x,y)){G3.twirl();return}
    if(!focusOn){const pk=G3.hitProp(x,y);if(pk){PROP_ACT[pk]();return}}
    if(focusOn){const [sx,sy,sr]=G3.sw;if(Math.hypot(x-sx,y-sy)<sr*1.9)enhance();return}}
  if(focusOn)return;
  if(G3){const x=(e.clientX-r.left)/r.width*G3.W(),y=(e.clientY-r.top)/r.height*G3.H();const [sx,sy,sr]=G3.sw;if(Math.hypot(x-sx,y-sy)<sr*1.3)openFocus();return}
  const x=(e.clientX-r.left)/r.width*320,y=(e.clientY-r.top)/r.height*180;
  for(const k in PROP2D){const [a,b2,c2,d]=PROP2D[k];if(x>=a&&x<=c2&&y>=b2&&y<=d){PROP_ACT[k]();return}}
  if(x>200&&x<290&&y>28&&y<116)openFocus()});
$('fClose').onclick=closeFocus;
// 아래 강화 막대: 집중 화면에서는 누르면 강화, 평소 화면에서는 집중 화면을 연다
$('fEnh').onclick=()=>{if(focusOn)enhance()};$('enhanceBtn').onclick=()=>{if(BOOTH)return;if(!focusOn)openFocus()};
for(const id of ['fEnh','enhanceBtn'])$(id).addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$(id).click()}});$('fInspect').onclick=()=>{if(G3)G3.inspect()};
fcan.addEventListener('click',()=>{if(focusOn&&!G3)enhance()});// 3D가 없을 때의 집중 화면
// 부스 모드: 엔터를 누르면 바로 강화 (부모 페이지에서 누른 엔터도 메시지로 온다)
if(BOOTH){document.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.repeat&&!e.target.closest('input,textarea')){e.preventDefault();enhance()}});
  window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===window.parent&&e.data&&e.data.booth==='key')enhance()})}
document.addEventListener('keydown',e=>{if(!focusOn||$('modal').classList.contains('on'))return;if((e.key===' '||e.key==='Enter')&&!e.target.closest('button,input,select,textarea')){e.preventDefault();enhance()}});
$('focus').addEventListener('click',e=>{if(e.target.id==='focus')closeFocus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&focusOn&&!$('modal').classList.contains('on'))closeFocus()});
function renderFocusInfo(n,t,e,st){if(!focusOn)return;
  $('fName').innerHTML=`${esc(t.name)} <span class="lvl">${lvFull(n)}</span>`;$('fEng').textContent=S.sword.name?`「${S.sword.name}」`:'';
  const nt=TIERS[t.k];$('fNext').textContent=isMax(n)?'최고 단계입니다.':nt?`+${KSTART[t.k]}부터 ${nt.name}`:`+${MAXS}까지 ${MAXS-n}강`;
  $('fRate').textContent=isMax(n)?'최고 단계':pct(e.succ);$('fRate').style.color=$('rate').style.color;$('fRateBase').textContent=$('rateBase').textContent;
  $('fCost').textContent=$('cost').textContent;$('fNextPrice').textContent=$('nextPrice').textContent;$('fPrice').textContent=$('price').textContent;$('fSell').textContent=$('sell').textContent;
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
    aura2D(x,tid,n,16,16+bob,128,t,2);
    x.drawImage(IMG[tid],16,16+bob,128,128);
    if(flash>0&&SPR[tid]){x.globalAlpha=flash>.25?1:.5;x.drawImage(SPR[tid].white,16,16+bob,128,128);x.globalAlpha=1}
    spawnFx(n,80,80+bob,52,FPT,2,dt,t);
  }
  hammerOn(x,poseAng(hammerPose(vNow()),F_REST,F_UP,F_HIT),FPIV,FLEN,1.5);
  stepPT(x,FPT,dt,150);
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
  // 부스(특수 강화) 화면 전용: 신화 속 대장간 — 벽의 마법진, 바닥의 룬 원, 푸른 불꽃 화로 기둥
  if(BOOTH){
    const blue=new T.MeshBasicMaterial({color:0x4cc4ff}),pale=new T.MeshBasicMaterial({color:0xbff0ff}),silverM=new T.MeshLambertMaterial({color:0xe9eff9,emissive:0x3a4256});
    const dot=(m,x,y,z,sx,sy,sz)=>part(bgS,m,x,y,z,sx,sy,sz);
    const CX=.6,CY=2.9,CZ=-3.12;
    for(let i=0;i<64;i++){const a=i/64*Math.PI*2;dot(i%8===0?pale:blue,CX+Math.cos(a)*1.55,CY+Math.sin(a)*1.55,CZ,i%8===0?.12:.07,i%8===0?.12:.07,.05)}   // 바깥 원
    for(let i=0;i<40;i++){const a=i/40*Math.PI*2;dot(blue,CX+Math.cos(a)*1.25,CY+Math.sin(a)*1.25,CZ,.06,.06,.05)}                                  // 안쪽 원
    for(let k=0;k<8;k++){const a0=k*Math.PI/4,a1=a0+3*Math.PI/4;                                                                                  // 여덟 꼭짓점 별
      for(let t=0;t<=12;t++){const u=t/12,x=CX+Math.cos(a0)*1.25*(1-u)+Math.cos(a1)*1.25*u,y=CY+Math.sin(a0)*1.25*(1-u)+Math.sin(a1)*1.25*u;dot(blue,x,y,CZ+.01,.05,.05,.04)}}
    dot(pale,CX,CY,CZ+.02,.2,.2,.06);
    for(let i=0;i<48;i++){const a=i/48*Math.PI*2;dot(i%6===0?pale:blue,ANX+Math.cos(a)*1.3,.03,ANZ+.1+Math.sin(a)*1.3,.07,.02,.07)}                  // 모루 둘레 바닥 룬 원
    for(let i=0;i<32;i++){const a=i/32*Math.PI*2;dot(blue,ANX+Math.cos(a)*.95,.03,ANZ+.1+Math.sin(a)*.95,.05,.02,.05)}
    for(const bx of [2.3,-1.9]){                                                                                                                      // 푸른 불꽃 화로 기둥
      box(bgS,M.stoneDark,bx-.25,0,-3.3,bx+.25,1.9,-2.8);box(bgS,silverM,bx-.3,1.2,-3.35,bx+.3,1.32,-2.75);box(bgS,silverM,bx-.3,.3,-3.35,bx+.3,.4,-2.75);
      box(bgS,M.ironDark,bx-.4,1.9,-3.4,bx+.4,2.05,-2.7);box(bgS,silverM,bx-.42,2.05,-3.42,bx+.42,2.12,-2.68);
      dot(blue,bx,2.2,-3.05,.34,.2,.3);dot(pale,bx,2.38,-3.05,.2,.22,.18);dot(blue,bx,2.55,-3.05,.1,.18,.1)}
    const bl=new T.PointLight(0x3fa8ff,5,0,1.25);bl.position.set(CX,2.6,-2.3);bgS.add(bl);
  }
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
  if(BOOTH){
    const silverA=new T.MeshLambertMaterial({color:0xe9eff9,emissive:0x3a4256}),runeA=new T.MeshBasicMaterial({color:0x4cc4ff});
    part(anvil,silverA,0,.985,0,1.08,.03,.65);part(anvil,silverA,0,.27,0,.8,.05,.8);part(anvil,silverA,0,.62,0,.34,.04,.44);           // 은색 띠
    part(anvil,runeA,0,.8,.315,.55,.05,.02);part(anvil,runeA,0,.8,-.315,.55,.05,.02);part(anvil,runeA,0,.125,.38,.5,.04,.02);            // 파란 룬
    part(anvil,runeA,.2,.8,.318,.04,.16,.02);part(anvil,runeA,-.2,.8,.318,.04,.16,.02);
    const al=new T.PointLight(0x3fa8ff,2.2,0,1.5);al.position.set(0,1.6,1.4);anvil.add(al);
  }
  anvil.position.set(ANX,1,ANZ);anvil.scale.setScalar(AS);
  const ANVIL_TOP=1+.97*AS;
  /* --- 검: 스프라이트 픽셀을 복셀로 세우되, 두께를 픽셀마다 다르게 준다 ---
   * 각 픽셀에서 가장 가까운 빈칸까지의 거리(거리 변환)를 재서 가운데일수록 두껍게: 칼날은 등줄기가 솟고 날 끝은 얇아지며,
   * 넓은 칼날·용 몸통처럼 큰 덩어리는 둥글게 부푼다. 앞뒤로 대칭이라 돌려 봐도 판처럼 보이지 않는다.
   * 반투명 픽셀(빛 번짐)은 따로 얇고 빛나는 층으로 그린다. */
  const swordG=new T.Group();fgS.add(swordG);const VX=1/34;
  const swordMat=new T.MeshLambertMaterial({color:0xffffff});swordMat.emissive=new T.Color(0xffffff);swordMat.emissiveIntensity=0;
  const glowMat=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.55,depthWrite:false,blending:T.AdditiveBlending});
  let swordMesh=null,glowMesh=null,swKey='',outMesh=null,haloMesh=null,outE=-1;
  // 아웃라인: 복셀마다 살짝 큰 상자를 안쪽 면만 그려(뒤집힌 껍질) 실루엣 바깥에 1픽셀 테두리가 빛나게 한다. 후광 = 더 큰 껍질을 더해 그린다
  const outMat=new T.MeshBasicMaterial({color:0xfff6cf,side:T.BackSide,transparent:true,opacity:.95,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:8});
  const haloMat=new T.MeshBasicMaterial({color:0xffffff,side:T.BackSide,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending});
  const thickOf=sp=>{if(sp.th)return sp.th;const D=new Float32Array(4096),idx=new Map();sp.px.forEach(([x,y],i)=>idx.set(y*64+x,i));
    for(let i=0;i<4096;i++)D[i]=idx.has(i)?1e9:0;const at=(x,y)=>x<0||y<0||x>63||y>63?0:D[y*64+x];
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=y*64+x;if(!D[i])continue;D[i]=Math.min(D[i],at(x-1,y)+1,at(x,y-1)+1,at(x-1,y-1)+1.414,at(x+1,y-1)+1.414)}
    for(let y=63;y>=0;y--)for(let x=63;x>=0;x--){const i=y*64+x;if(!D[i])continue;D[i]=Math.min(D[i],at(x+1,y)+1,at(x,y+1)+1,at(x+1,y+1)+1.414,at(x-1,y+1)+1.414)}
    // 두께(복셀 수): 테두리 1.2 → 안쪽으로 갈수록 완만하게 늘어 최대 5.5
    // 테두리 복셀(옆에 빈칸이 있는 픽셀)만 아웃라인을 두른다: 안쪽까지 두르면 두꺼운 복셀의 껍질이 얇은 이웃 위로 튀어나와 격자처럼 보인다
    sp.edge=[];sp.px.forEach(([x,y],i)=>{if(!idx.has(y*64+x-1)||!idx.has(y*64+x+1)||!idx.has(y*64+x-64)||!idx.has(y*64+x+64)||x===0||x===63)sp.edge.push(i)});
    return sp.th=sp.px.map(([x,y])=>Math.min(5.5,1.2+1.15*Math.pow(Math.max(0,D[y*64+x]-1),.8)))};
  function setOutline(e){const sp=SPR[skin(S.sword.lvl,S.sword.sp).id];if(!outMesh||!sp)return;outE=e;const o=new T.Object3D(),th=thickOf(sp);
    sp.edge.forEach((i,j)=>{const [x,y]=sp.px[i];o.position.set((x-31.5)*VX,(31.5-y)*VX,0);o.scale.set(VX+e,VX+e,th[i]*VX+e*.5);o.updateMatrix();outMesh.setMatrixAt(j,o.matrix);
      o.scale.set(VX+e*2.6,VX+e*2.6,th[i]*VX+e);o.updateMatrix();haloMesh.setMatrixAt(j,o.matrix)});outMesh.instanceMatrix.needsUpdate=true;haloMesh.instanceMatrix.needsUpdate=true}
  function buildSword(){const tid=skin(S.sword.lvl,S.sword.sp).id,sp=SPR[tid];if(!sp)return;const k=tid+':'+sp.v;if(k===swKey)return;swKey=k;
    for(const m of [swordMesh,glowMesh,outMesh,haloMesh])if(m){swordG.remove(m);if(m.geometry!==unit)m.geometry.dispose();m.dispose()}
    const th=thickOf(sp),o=new T.Object3D(),col=new T.Color();
    swordMesh=new T.InstancedMesh(new T.BoxGeometry(VX*1.04,VX*1.04,1),swordMat,sp.px.length);
    sp.px.forEach(([x,y,c],i)=>{o.position.set((x-31.5)*VX,(31.5-y)*VX,0);o.scale.set(1,1,th[i]*VX);o.updateMatrix();swordMesh.setMatrixAt(i,o.matrix);swordMesh.setColorAt(i,col.setStyle(c))});
    swordMesh.instanceColor.needsUpdate=true;swordG.add(swordMesh);voxDirty=false;
    glowMesh=null;if(sp.glow.length){glowMesh=new T.InstancedMesh(new T.BoxGeometry(VX,VX,VX*.6),glowMat,sp.glow.length);
      sp.glow.forEach(([x,y,c,a],i)=>{o.position.set((x-31.5)*VX,(31.5-y)*VX,0);o.scale.set(1,1,1);o.updateMatrix();glowMesh.setMatrixAt(i,o.matrix);glowMesh.setColorAt(i,col.setStyle(c).multiplyScalar(.4+a))});
      glowMesh.instanceColor.needsUpdate=true;glowMesh.renderOrder=2;swordG.add(glowMesh)}
    outMesh=new T.InstancedMesh(unit,outMat,sp.edge.length);haloMesh=new T.InstancedMesh(unit,haloMat,sp.edge.length);haloMesh.renderOrder=1;swordG.add(haloMesh);swordG.add(outMesh);setOutline(outE<0?2*VX:outE)}
  /* --- 살펴보기 연출: 검 복셀을 하나씩 움직이고 색을 바꾼다 ---
   * d = 손잡이(0)에서 칼끝(1)까지 위치. glint 빛이 훑고 지나감, wave 검 색 물결, ripple 칼날이 물결치듯 출렁임,
   * explode 조각으로 흩어짐(swirl 소용돌이), dissolve 칼끝부터 빛으로 녹아 사라짐 */
  const vO=new T.Object3D(),vC=new T.Color(),vW=new T.Color(1,1,1),vWave=new T.Color();let voxDirty=false,voxPos=false;
  const hash=i=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)};
  function voxAnim(A){const sp=SPR[skin(S.sword.lvl,S.sword.sp).id];if(!swordMesh||!sp)return;const th=thickOf(sp);
    if(!sp.cols){sp.cols=sp.px.map(q=>new T.Color().setStyle(q[2]));sp.hr=sp.px.map((q,i)=>hash(i))}if(A.waveCol)vWave.set(A.waveCol);
    const MA=swordMesh.instanceMatrix.array,CA=swordMesh.instanceColor.array,posFx=!!(A.ripple||A.explode>0||A.dissolve>0),doPos=posFx||voxPos;
    for(let i=0;i<sp.px.length;i++){const [x,y]=sp.px[i],bx=(x-31.5)*VX,by=(31.5-y)*VX,d=(x+63-y)/126,r=sp.hr[i];
      vC.copy(sp.cols[i]);
      if(doPos){let px=bx,py=by,pz=0,sc=1,rot=0;
      if(A.ripple)pz+=Math.sin(d*22-A.t*14)*VX*2.4*A.ripple;
      if(A.explode>0){const e=A.explode,L=Math.hypot(bx,by)||1,R=(.15+.55*r)*e;const ex=bx/L*R*(1+r),ey=by/L*R,ez=(r-.5)*1.3*e;
        const a=(A.swirl||0)*e*(.6+r),cs=Math.cos(a),sn=Math.sin(a),qx=px+ex,qy=py+ey;px=qx*cs-qy*sn;py=qx*sn+qy*cs;pz+=ez;rot=e*r*7}
      if(A.dissolve>0){const k=Math.max(0,Math.min(1,(A.dissolve*1.35-(d*.75+r*.25))/.25));sc*=1-k}
      sc=Math.max(1e-4,sc);const sz=Math.max(1e-4,th[i]*VX*sc);
      if(rot){vO.position.set(px,py,pz);vO.rotation.set(rot,rot*.7,rot*.3);vO.scale.set(sc,sc,sz);vO.updateMatrix();swordMesh.setMatrixAt(i,vO.matrix)}
      else{const o=i*16;MA[o]=sc;MA[o+1]=0;MA[o+2]=0;MA[o+3]=0;MA[o+4]=0;MA[o+5]=sc;MA[o+6]=0;MA[o+7]=0;MA[o+8]=0;MA[o+9]=0;MA[o+10]=sz;MA[o+11]=0;MA[o+12]=px;MA[o+13]=py;MA[o+14]=pz;MA[o+15]=1}}
      if(A.glint>-.5){const w=Math.exp(-Math.pow((d-A.glint)/.06,2));if(w>.01)vC.lerp(vW,w*.85)}
      if(A.wave>0&&A.waveCol){const w=Math.pow(Math.max(0,Math.sin((d*3-A.t*3)*Math.PI)),6)*A.wave;if(w>.01)vC.lerp(vWave,w)}
      CA[i*3]=vC.r;CA[i*3+1]=vC.g;CA[i*3+2]=vC.b}
    if(doPos)swordMesh.instanceMatrix.needsUpdate=true;voxPos=posFx;swordMesh.instanceColor.needsUpdate=true;voxDirty=true}
  function voxReset(){if(!voxDirty)return;voxDirty=false;voxAnim({t:0,glint:-1,wave:0,ripple:0,explode:0,dissolve:0})}
  // 칼끝 복셀 (손잡이에서 가장 먼 픽셀) - 잔상이 여기서 나온다
  const tipOf=sp=>{if(sp.tip!=null)return sp.tip;let best=0,bd=-1;sp.px.forEach(([x,y],i)=>{const d=x+63-y;if(d>bd){bd=d;best=i}});return sp.tip=best};
  /* --- 화로 곁 소품: 장작더미(장작 넣기) · 물통(물 끼얹기) · 풀무(풀무질) — 누르면 화로에 개입한다 --- */
  const PROPS={};
  {// 장작더미: 화로 왼쪽 앞 바닥에 통나무를 삼각형으로 쌓는다
    const g=new T.Group();g.position.set(-5.55,0,-.3);g.rotation.y=.25;bgS.add(g);const lm=[M.logSide,M.logSide,M.logTop,M.logTop,M.logSide,M.logSide];
    [[-.42,.16],[0,.16],[.42,.16],[-.21,.5],[.21,.5],[0,.84]].forEach(([x,y],i)=>{const m=new T.Mesh(boxGeo(.34,.34,1.15),lm);m.position.set(x,y,0);m.rotation.z=(i%2?.08:-.06);g.add(m)});
    box(g,M.ironDark,-.7,0,-.62,.7,.06,.62);
    PROPS.log={g,c:V(-5.55,.55,-.3),r:.75};}
  {// 물통: 나무 통 + 쇠테 + 물
    const g=new T.Group();g.position.set(-1.55,0,-.55);bgS.add(g);
    const tub=new T.Mesh(boxGeo(.7,.62,.7),M.wood);tub.position.y=.31;g.add(tub);
    for(const y of [.12,.48])box(g,M.ironDark,-.37,y,-.37,.37,y+.07,.37);
    const wat=new T.Mesh(new T.BoxGeometry(.6,.04,.6),new T.MeshLambertMaterial({color:0x2d6fa8,emissive:new T.Color('#1d4f7a'),emissiveIntensity:.5}));wat.position.y=.56;g.add(wat);
    const ladle=new T.Group();ladle.position.set(.18,.6,.1);g.add(ladle);box(ladle,M.wood,-.03,0,-.03,.03,.55,.03);box(ladle,M.iron,-.1,-.08,-.1,.1,0,.1);ladle.rotation.z=-.5;
    PROPS.water={g,c:V(-1.55,.4,-.55),r:.6,wat,ladle};}
  PROPS.bellows={c:V(-7.25,1.15,-2.3),r:.75};
  // 풀무 윗판 (밟으면 내려간다) — 위에서 만든 풀무 윗판을 찾아 둔다
  bgS.traverse(o=>{if(o.isMesh&&o.rotation.z===-.12)PROPS.bellows.top=o});
  // 날아가는 장작 (장작을 넣으면 화구로 포물선을 그리며 들어간다)
  const flyLog=new T.Mesh(boxGeo(.3,.3,.9),[M.logSide,M.logSide,M.logTop,M.logTop,M.logSide,M.logSide]);flyLog.visible=false;bgS.add(flyLog);
  const STEAM=[];
  /* --- 3D 이펙트: 작은 정육면체(복셀) 파티클 ---
   * glow = 빛나는 입자(덧셈 합성: 검 이펙트·불꽃), solid = 조명을 받는 조각(먼지·부서진 검 조각).
   * 검 이펙트는 검 복셀 위치에서 생겨나고, 같은 검 안에서 로마자 단계가 오를수록 많아진다. */
  const FXN=1400,SHN=700,fxGeo=new T.BoxGeometry(1,1,1);
  // 자동 품질: 프레임이 느려지면(약한 노트북, 그래픽 가속이 꺼진 브라우저) 입자 수·후광을 줄이고, 다시 빨라지면 되돌린다
  // 폰·태블릿(손가락 입력)은 처음부터 한 단계 낮은 품질로 시작하고 그 위로는 올리지 않는다
  const PQMAX=matchMedia('(pointer:coarse)').matches?.75:1;
  let PQ=PQMAX,fEma=1/60;const Q=n=>Math.max(1,Math.round(n*PQ));
  const mkPool=(mat,n)=>{const m=new T.InstancedMesh(fxGeo,mat,n);m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(n*3),3);m.count=0;m.frustumCulled=false;fgS.add(m);return m};
  const glowPool=mkPool(new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),FXN);glowPool.renderOrder=4;
  const solidPool=mkPool(new T.MeshLambertMaterial({color:0xffffff}),SHN);
  const GP=[],SP=[],pO=new T.Object3D(),pC=new T.Color(),pV=V(0,0,0);
  // 입자 하나: p 위치, v 속도, g 중력, life/max 수명, sz 크기, c 색, drag 감속, sw 좌우 흔들림, orb 궤도, grow 커졌다 작아짐
  // 색은 문자열을 한 번만 해석해 Color로 둔다 (매 프레임 문자열 해석은 느리다). 가득 차면 새 입자는 버린다
  const CC=new Map(),colOf=c=>{if(typeof c!=='string')return c;let v=CC.get(c);if(!v){v=new T.Color(c);CC.set(c,v)}return v};
  const addP=(arr,max,o)=>{o.max=o.life;o.c=colOf(o.c);if(arr.length<max)arr.push(o);return o};
  const pickVox=()=>{const sp=SPR[skin(S.sword.lvl,S.sword.sp).id];if(!sp||!sp.px.length)return null;const i=Math.floor(Math.random()*sp.px.length),[x,y]=sp.px[i],th=sp.th?sp.th[i]:1;
    return pV.set((x-31.5)*VX,(31.5-y)*VX,(Math.random()-.5)*th*VX).applyMatrix4(swordG.matrixWorld).clone()};
  // 검 색 이펙트 (6번째 검부터). 같은 검 안에서 단계(로마자)가 하나 오를 때마다 입자 수가 늘어난다
  function swordFx(dt,t){const n=S.sword.lvl,fx=fxOf(n);if(!fx||(anim&&anim.broken)||insp)return;const g=gradeOf(n),k=kangOf(n),pw=fxPow(n);
    let m=PQ*(5+Math.min(g,5)*4.5+(k-FX_FROM)*.8+(k===20?Math.min(g,50)*.25:0))*dt;// 무형검은 등급이 50개라 늘어나는 폭을 줄였다swordG.updateMatrixWorld();
    while(m>0){if(Math.random()>m)break;m-=1;const p=pickVox();if(!p)return;
      const c=fx.kind==='rainbow'?fx.col[Math.floor(t*4+Math.random()*3)%fx.col.length]:pick(fx.col),sz=VX*rnd(2.2,3.4)*(1+pw*.5),o={p,c,sz,life:rnd(.6,1.2),v:V(0,0,0),g:0,drag:0};
      switch(fx.kind){
        case 'fall':o.p.y+=rnd(.15,.45);o.v.set(rnd(-.1,.1),-rnd(.25,.45),rnd(-.1,.1));o.sw=.25;o.ph=rnd(0,6);o.life=rnd(1.2,1.9);o.sz*=1.3;break;
        case 'spark':o.v.set(rnd(-1,1),rnd(.2,1.4),rnd(-1,1)).multiplyScalar(rnd(.8,1.6));o.g=-3.5;o.life=rnd(.2,.45);o.sz*=.8;break;
        case 'bolt':{o.life=rnd(.08,.16);const d=V(rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize().multiplyScalar(VX*1.6);for(let i=0;i<5;i++){const q=o.p.clone().addScaledVector(d,i).add(V(rnd(-1,1),rnd(-1,1),rnd(-1,1)).multiplyScalar(VX*.8));addP(GP,FXN,{p:q,v:V(0,0,0),g:0,drag:0,c:i%2?c:'#ffffff',sz:o.sz*.9,life:o.life})}continue}
        case 'orbit':o.orb={c:swordG.position.clone(),r:rnd(.32,.48),a:rnd(0,6.28),w:rnd(3,4.5),y:rnd(-.08,.12)};o.life=rnd(.5,.9);break;
        case 'void':{const c0=swordG.position,a=rnd(0,6.28),R=rnd(.45,.7);o.p.set(c0.x+Math.cos(a)*R,c0.y+rnd(-.2,.3),c0.z+Math.sin(a)*R);o.life=rnd(.6,1);o.v.copy(c0).sub(o.p).divideScalar(o.life);break}
        case 'twinkle':o.v.set(0,.05,0);o.life=rnd(.35,.7);o.grow=1;o.sz*=1.6;break;
        case 'rainbow':o.v.set(rnd(-.15,.15),rnd(.2,.45),rnd(-.15,.15));break;
        default:o.v.set(rnd(-.06,.06),rnd(.25,.55),rnd(-.06,.06));
      }
      addP(GP,FXN,o)}}
  // 망치가 닿는 순간: 불꽃 조각이 사방으로 튀고, 모루 위로 충격파 고리와 섬광
  const ringMat=new T.MeshBasicMaterial({color:0xffe17d,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  const ring=new T.Mesh(new T.RingGeometry(.82,1,40),ringMat);ring.rotation.x=-Math.PI/2;ring.visible=false;fgS.add(ring);let ringT=-1,ringBig=false;
  const flashL=new T.PointLight(0xffd27a,0,4,1.6);fgS.add(flashL);
  const HITW=V(0,0,0);
  function burst(n,big,col){const pal=F.pal.map(rgb),fx=fxOf(S.sword.lvl);
    for(let i=0;i<n*1.6*PQ;i++){const a=rnd(0,6.283),up=rnd(.1,1),sp=rnd(2,big?6:4.2);
      addP(GP,FXN,{p:HITW.clone().add(V(rnd(-.05,.05),rnd(0,.04),rnd(-.05,.05))),v:V(Math.cos(a)*sp*(1-up*.5),up*sp*.8,Math.sin(a)*sp*(1-up*.5)),g:-9,drag:1.6,life:rnd(.25,big?.75:.5),sz:VX*rnd(1.3,big?2.8:2.2),c:col&&Math.random()<.45?col:pick([pal[2],pal[3],pal[3],pal[4],'#fff6cf'])})}
    if(big&&fx)for(let i=0;i<n*.6;i++){const a=rnd(0,6.283),sp=rnd(.8,2.2);addP(GP,FXN,{p:HITW.clone(),v:V(Math.cos(a)*sp,rnd(.3,1.4),Math.sin(a)*sp),g:-2,drag:1.5,life:rnd(.4,.9),sz:VX*rnd(2.4,4),c:pick(fx.col)})}
    ring.position.copy(HITW);ring.position.y-=.02;ringT=0;ringBig=big;ringMat.color.set(col||'#ffe17d');flashL.position.copy(HITW);flashL.position.y+=.25;flashL.intensity=big?9:5}
  function dust3(){for(let i=0;i<14;i++){const a=rnd(0,6.283),sp=rnd(.2,.7);addP(SP,SHN,{p:HITW.clone(),v:V(Math.cos(a)*sp,rnd(.2,.6),Math.sin(a)*sp),g:-1.2,drag:2,life:rnd(.4,.8),sz:VX*rnd(2.4,4),c:pick([IR[2],IR[3],NV[6]])})}}
  // 파괴: 검 복셀이 그대로 조각나 흩어지고 바닥에서 튄다
  function shatter(lvl){const sp=SPR[tierOf(lvl).id];if(!sp)return;swordG.updateMatrixWorld();const c0=swordG.position,step=Math.max(1,Math.floor(sp.px.length/450));
    for(let i=0;i<sp.px.length;i+=step){const [x,y,col]=sp.px[i];const p=V((x-31.5)*VX,(31.5-y)*VX,0).applyMatrix4(swordG.matrixWorld);const d=p.clone().sub(c0);
      addP(SP,SHN,{p,v:d.multiplyScalar(rnd(3,6)).add(V(rnd(-.6,.6),rnd(1,2.6),rnd(-.6,.6))),g:-8,drag:.4,life:rnd(1,1.8),sz:VX*rnd(1.6,2.4),c:col,floor:true})}}
  function stepPool(arr,pool,dt,t){let n=0;const M=pool.instanceMatrix.array,Cl=pool.instanceColor.array;
    for(let i=0;i<arr.length;i++){const q=arr[i];q.life-=dt;if(q.life<=0)continue;arr[n]=q;
      if(q.fn)q.fn(q,dt);else if(q.orb){q.orb.a+=q.orb.w*dt;q.p.set(q.orb.c.x+Math.cos(q.orb.a)*q.orb.r,q.orb.c.y+q.orb.y,q.orb.c.z+Math.sin(q.orb.a)*q.orb.r*.6)}
      else{q.v.y+=q.g*dt;if(q.drag)q.v.multiplyScalar(Math.max(0,1-q.drag*dt));q.p.addScaledVector(q.v,dt);if(q.sw)q.p.x+=Math.sin(q.life*5+q.ph)*q.sw*dt;
        if(q.floor&&q.p.y<.03){q.p.y=.03;q.v.y*=-.35;q.v.x*=.6;q.v.z*=.6}}
      const k=q.life/q.max,sc=Math.max(1e-4,q.sz*(q.grow?Math.sin(Math.PI*(1-k)):Math.min(1,k*2.2)));
      // 회전 없이 크기+위치만 바로 써 넣는다 (Object3D 합성보다 훨씬 싸다)
      const o=n*16;M[o]=sc;M[o+1]=0;M[o+2]=0;M[o+3]=0;M[o+4]=0;M[o+5]=sc;M[o+6]=0;M[o+7]=0;M[o+8]=0;M[o+9]=0;M[o+10]=sc;M[o+11]=0;M[o+12]=q.p.x;M[o+13]=q.p.y;M[o+14]=q.p.z;M[o+15]=1;
      const c3=n*3;Cl[c3]=q.c.r;Cl[c3+1]=q.c.g;Cl[c3+2]=q.c.b;n++}
    arr.length=n;pool.count=n;pool.instanceMatrix.needsUpdate=true;if(pool.instanceColor)pool.instanceColor.needsUpdate=true}
  function fx3(dt,t){swordFx(dt,t);stepPool(GP,glowPool,dt,t);stepPool(SP,solidPool,dt,t);
    if(ringT>=0){ringT+=dt;const k=ringT/(ringBig?.38:.28);if(k>=1){ring.visible=false;ringT=-1}else{ring.visible=true;ring.scale.setScalar(.05+k*(ringBig?.9:.6));ringMat.opacity=(1-k)*.9}}
    flashL.intensity=Math.max(0,flashL.intensity-dt*28)}
  // 망치: 자루 + 머리, 그룹 원점이 손잡이 끝(회전축). 머리는 -x 방향 끝에 있다
  const hammer=new T.Group();fgS.add(hammer);
  const handle=part(hammer,M.wood,-.5,0,0,1,.09,.09);const grip=part(hammer,M.logSide,-.08,0,0,.16,.11,.11);
  const head=new T.Group();hammer.add(head);part(head,M.iron,0,0,0,.26,.26,.52);part(head,M.ironTop,0,0,.27,.22,.22,.04);part(head,M.ironTop,0,0,-.27,.22,.22,.04);part(head,M.iron,0,0,0,.3,.06,.56);
  // 부스(특수 강화) 화면 전용: 금띠와 불씨 룬이 박힌 전투 망치. 일반 게임 화면의 망치는 그대로
  if(BOOTH){
    const gold=new T.MeshLambertMaterial({color:0xf0bd3e}),rune=new T.MeshBasicMaterial({color:0x4cc4ff}),silver=new T.MeshLambertMaterial({color:0xe9eff9,emissive:0x3a4256}),flame=new T.MeshBasicMaterial({color:0x8fe3ff});
    part(head,M.ironTop,0,0,.3,.34,.34,.07);part(head,M.ironTop,0,0,-.3,.34,.34,.07);          // 양끝 타격면을 크게
    part(head,gold,0,0,.17,.33,.33,.04);part(head,gold,0,0,-.17,.33,.33,.04);                   // 금띠
    part(head,M.ironDark,0,.19,0,.1,.07,.44);part(head,M.ironDark,0,-.19,0,.1,.07,.44);        // 위아래 돌기
    part(head,rune,0,.158,0,.07,.02,.2);part(head,rune,0,-.158,0,.07,.02,.2);                   // 파란 불꽃 룬
    part(head,rune,.158,0,0,.02,.07,.2);part(head,rune,-.158,0,0,.02,.07,.2);
    part(head,silver,0,0,.235,.35,.35,.03);part(head,silver,0,0,-.235,.35,.35,.03);             // 은색 띠
    part(head,silver,0,0,.04,.32,.32,.025);part(head,silver,0,0,-.04,.32,.32,.025);
    part(head,flame,0,.27,0,.1,.12,.1);part(head,rune,0,.36,0,.06,.1,.06);part(head,flame,0,.43,0,.03,.08,.03); // 머리 위 파란 불꽃
    part(head,M.ironTop,.13,0,0,.14,.16,.16);part(head,gold,.2,0,0,.04,.19,.19);                // 자루 연결 고리
    part(hammer,gold,.03,0,0,.08,.16,.16);                                                       // 손잡이 끝 마개
    part(hammer,M.logSide,-.2,0,0,.05,.125,.125);part(hammer,M.logSide,-.32,0,0,.05,.125,.125); // 가죽 감개
    head.scale.setScalar(1.45);                                                                  // 머리를 더 묵직하게
  }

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
  // 256 이상으로 잡아야 브라우저가 GPU 캔버스로 만든다 (작은 캔버스는 CPU 캔버스라 매 프레임 GPU→CPU 복사로 멈칫한다)
  const fsm=document.createElement('canvas');fsm.width=256;fsm.height=256;const fsx=fsm.getContext('2d');
  // 예열: 흐림용 셰이더·버퍼를 처음 집중할 때가 아니라 지금 미리 만들어 둔다 (첫 진입 끊김 방지)
  function prewarm(){try{rB.compile(bgS,cam);rB.compile(quadS,qCam);
    // 숨겨 둔 것(검기 궤적·날아가는 검기·고리)도 셰이더를 미리 만든다: 처음 살펴볼 때 멈칫하지 않게
    const hid=[];fgS.traverse(o=>{if(!o.visible){hid.push(o);o.visible=true}});rF.compile(fgS,cam);hid.forEach(o=>o.visible=false);rB.setRenderTarget(BLR);rB.compile(bgS,cam);rB.setRenderTarget(null);BLR.viewport.set(0,0,8,8);BLR.scissor.set(0,0,8,8);rB.setRenderTarget(BLR);rB.render(bgS,cam);rB.setRenderTarget(null);
    setVP(rB);quadMat.opacity=0;rB.autoClear=false;rB.render(quadS,qCam);rB.autoClear=true;fsx.drawImage(fl2,0,0,8,8,0,0,2,2);flx.globalAlpha=0;flx.drawImage(fsm,0,0,2,2,0,0,8,8);flx.globalAlpha=1}catch(e){}}
  const proj=v=>{tmp.copy(v).project(cam);return[(tmp.x+1)/2*W,(1-tmp.y)/2*H,tmp.z<1]};
  const sm=x=>x*x*(3-2*x);
  // 살펴보기(검 도발 모션): 들어 올려 눈앞에서 돌려 보고, 뒤집어 보고, 내려놓는다
  const qCamFace=new T.Quaternion(),qInsp=new T.Quaternion(),eI=new T.Euler(),qAlign=new T.Quaternion().setFromEuler(new T.Euler(0,0,-Math.PI/4)),pInsp=V(0,0,0),fwd=V(0,0,0),cUp=V(0,0,0),cRt=V(0,0,0);
  /* ===== 살펴보기: 검을 실제로 휘두른다 =====
   * 검은 손잡이(쥔 곳)를 축으로 돈다. 자세 = 손 위치 g[오른쪽, 위, 카메라 쪽] + 칼날 각도
   *   r: 화면 안에서 칼날 방향(도, 0=오른쪽, 90=위), y: 칼날이 화면 안쪽(+)/바깥쪽(-)으로 눕는 정도, w: 칼날 축 비틀기
   * 동작 = [목표 자세, 걸리는 시간(초), 이징, 표시...]  표시 s = 베기(칼끝이 지나간 자리에 검기가 남음), imp = 내려찍는 충격
   * 콤보의 마지막 베기에서 검기가 날아가고 절정 연출이 터진다. 검이 높을수록 콤보가 길고 검기가 굵고 화려하다. */
  const P_=(g,r,y=0,w=0)=>({g,r,y,w});
  const MV={
    diag:[[P_([-.35,-.1,-.05],150,-20,10),.26,'out'],[P_([.3,-.75,.2],-45,25,0),.11,'in','s'],[P_([.35,-.8,.05],-75,30,0),.22,'out']],
    rdiag:[[P_([.35,-.7,-.05],-60,20,0),.22,'out'],[P_([-.35,-.05,.2],165,-25,0),.11,'in','s'],[P_([-.4,0,.05],195,-30,0),.22,'out']],
    horiz:[[P_([-.5,-.4,-.1],170,55,80),.26,'out'],[P_([.3,-.35,.25],-5,-35,80),.12,'in','s'],[P_([.4,-.4,.05],-25,-65,80),.22,'out']],
    rhoriz:[[P_([.4,-.4,-.1],10,-55,80),.24,'out'],[P_([-.3,-.35,.25],185,35,80),.12,'in','s'],[P_([-.45,-.4,.05],205,65,80),.22,'out']],
    up:[[P_([.05,-.62,-.05],-110,0,0),.24,'out'],[P_([-.05,0,.2],85,0,0),.11,'in','s'],[P_([-.05,.1,.05],105,0,0),.22,'out']],
    slam:[[P_([-.15,.05,-.15],115,0,0),.48,'out'],[P_([.05,-.62,.25],-40,0,0),.1,'in','s','imp'],[P_([.05,-.63,.25],-43,0,0),.22,'lin']],
    spin:[[P_([-.1,-.4,0],0,0,0),.14,'out'],[P_([-.1,-.4,.12],-360,0,0),.36,'io','s'],[P_([-.1,-.4,0],-385,0,0),.16,'out']],
    thrust:[[P_([-.75,-.5,-.35],20,55,0),.26,'out'],[P_([-.15,-.45,.45],20,15,0),.1,'in','s'],[P_([-.15,-.45,.45],20,15,0),.16,'lin']],
    flip:[[P_([-.3,-.5,.05],40,0,0),.1,'out'],[P_([-.3,-.45,.1],40,0,720),.42,'io'],[P_([-.3,-.5,0],40,0,720),.1,'out']],
  };
  /* --- 검마다 고유 동작 (6번 청옥검부터) ---
   * 표시: s 베기, imp 내려찍기, tr 느려도 궤적을 남김, tremble 무게로 떨림, blink 순간이동(검이 사라졌다 나타남),
   *       relhere 마무리 연출을 베는 순간이 아니라 이 자세에서, !이름 = 이 자세에 도착할 때 고유 연출, ~이름 = 이 구간 동안 계속 나오는 연출 */
  const deg=x=>x*180/Math.PI;
  // 곡선 동작: fn(u) 0→1 자세를 n조각으로. 칼날 각도는 끊기지 않게 이어 붙인다
  function pathMove(n,d,fn,o={}){const out=[[fn(0),o.wind||.22,'io',...(o.first||[])]];let pr=out[0][0].r;
    for(let i=1;i<=n;i++){const q=fn(i/n);while(q.r-pr>180)q.r-=360;while(q.r-pr<-180)q.r+=360;pr=q.r;out.push([q,d/n,'lin',...(o.flags||[]),...(i===n?o.last||[]:[])])}return out}
  // 손은 작은 8자, 칼은 위를 향한 채 좌우로 크게 흔들려 칼끝이 넓은 8자(물결)를 그린다
  const E8=u=>{const a=2*Math.PI*u;return P_([.3*Math.sin(a),-.45+.12*Math.sin(2*a),.08+.08*Math.cos(a)],90-62*Math.sin(a)-22*Math.cos(2*a),18*Math.cos(a),0)};
  // 별 그리기: 꼭짓점을 144도씩 건너뛰며 다섯 번 긋는다 (꼭짓점마다 별이 남는다)
  const STAR=(()=>{const vx=k=>{const a=(90+144*k)*Math.PI/180;return[-.05+.42*Math.cos(a),-.3+.42*Math.sin(a)]},out=[];let pr=null;
    for(let k=1;k<=5;k++){const a=vx(k-1),b=vx(k);let r=deg(Math.atan2(b[1]-a[1],b[0]-a[0]));if(pr!==null){while(r-pr>180)r-=360;while(r-pr<-180)r+=360}pr=r;
      out.push([P_([a[0],a[1],.12],r,0,0),k===1?.25:.07,'out']);out.push([P_([b[0],b[1],.12],r,0,0),.15,'in','tr','!star',...(k===5?['s']:[])])}
    out.push([P_([-.05,-.3,.12],90,0,0),.3,'io','relhere','!constellation']);return out})();
  Object.assign(MV,{
    // 6 청옥검: 물 흐르듯 8자를 그리고, 칼을 세워 멈추면 물결이 퍼진다
    eight:[...pathMove(22,1.5,E8,{flags:['tr','~drops']}),[P_([-.05,-.3,.12],90,0,0),.3,'io','!ripple'],[P_([-.05,-.29,.12],90,0,0),.25,'lin']],
    // 8 파란 장검: 허리춤에 칼을 붙이고 숨을 고른 뒤 한 번에 뽑아 베고, 멈춘 다음에야 베인 선이 터진다 (발도)
    iai:[[P_([-.6,-.55,-.1],205,40,80),.3,'out'],[P_([-.62,-.57,-.1],207,40,80),.5,'lin','~charge'],[P_([.55,-.28,.25],-8,-30,80),.06,'in','s'],[P_([.57,-.29,.24],-12,-32,80),.5,'lin','relhere','!iai']],
    // 9 붉은 광선검: 손목으로 칼을 프로펠러처럼 돌린다
    prop:pathMove(24,.8,u=>{const e=sm(u),a=e*Math.PI*2;return P_([-.12+.08*Math.cos(a),-.32+.08*Math.sin(a),.15],40-e*1080,0,0)},{wind:.18,flags:['tr'],first:['!hum']}),
    // 10 무지개검: 왼쪽 아래에서 머리 위를 지나 오른쪽까지 크게 반원 (칼끝이 무지개를 그린다)
    rainbowArc:[...pathMove(18,.95,u=>{const th=Math.PI*(1-u);return P_([.42*Math.cos(th)-.02,-.62+.5*Math.sin(th),.1+.1*Math.sin(th)],deg(th),0,0)},{wind:.3,flags:['tr'],last:['s']}),[P_([.4,-.62,.1],-4,0,0),.3,'lin']],
    // 11 숲의 거목검 · 17 용암 대검: 무거워서 떨며 들어 올렸다가 내리찍는다
    heave:[[P_([-.12,.02,-.12],110,0,0),.7,'io','tremble'],[P_([-.1,.1,-.15],104,0,0),.2,'lin','tremble']],
    slamH:[[P_([.05,-.62,.25],-45,0,0),.09,'in','s','imp'],[P_([.05,-.64,.25],-47,0,0),.35,'lin']],
    // 12 서리 황금검: 높이를 바꿔 세 번 빠르게 찌른다. 찌른 자리에 얼음 결정이 걸린다
    stabA:[[P_([-.7,-.25,-.35],12,50,0),.16,'out'],[P_([-.1,-.25,.45],12,10,0),.06,'in','s','!frost'],[P_([-.1,-.25,.45],12,10,0),.08,'lin']],
    stabB:[[P_([-.7,-.5,-.35],0,50,0),.14,'out'],[P_([-.1,-.5,.45],0,10,0),.06,'in','s','!frost'],[P_([-.1,-.5,.45],0,10,0),.08,'lin']],
    stabC:[[P_([-.7,-.05,-.35],25,50,0),.14,'out'],[P_([-.1,-.05,.45],25,10,0),.06,'in','s','!frost'],[P_([-.1,-.05,.45],25,10,0),.08,'lin']],
    // 13 회오리검: 나선을 그리며 솟아오르며 칼이 계속 돈다. 주위로 회오리가 감긴다
    cyclone:pathMove(30,1.15,u=>{const a=u*Math.PI*5;return P_([.16*Math.cos(a)-.05,-.7+.75*u,.08*Math.sin(a)+.1],-deg(a)-30,25*Math.sin(a),0)},{wind:.2,flags:['tr','~tornado']}),
    // 14 청룡검: 용이 헤엄치듯 S자로 물결치며 나아간다
    serpent:pathMove(24,1,u=>{const w=u*3*Math.PI;return P_([-.55+u,-.42+.18*Math.sin(w),.1+.08*Math.sin(u*2*Math.PI)],deg(Math.atan2(.18*3*Math.PI*Math.cos(w),1)),20*Math.sin(w),0)},{wind:.25,flags:['tr','~scales']}),
    // 16 태양의 창: 창끝을 하늘로 들어 해를 모았다가 내리꽂는다
    raise:[[P_([-.02,-.32,0],90,0,0),.3,'out'],[P_([0,-.28,0],90,0,0),.65,'lin','~sun']],
    sunfall:[[P_([.05,-.6,.3],-70,0,0),.1,'in','s','imp'],[P_([.05,-.61,.3],-72,0,0),.3,'lin']],
    // 17 용암 대검: 칼끝을 바닥에 긁으며 끌고 간다 (용암이 튄다)
    drag:[[P_([.5,-.22,.05],-120,35,0),.3,'out'],[P_([-.5,-.28,.15],-60,-35,0),.6,'io','tr','~lava']],
    // 18 성운 수정검: 허공에 별을 그린다
    star:STAR,
    // 19 심연의 검: 사라졌다가 다른 곳에서 나타나 벤다
    blinkA:[[P_([.45,.12,0],30,-15,0),.05,'lin','blink'],[P_([.42,.1,0],32,-15,0),.1,'lin','!wisp'],[P_([-.3,-.75,.2],225,20,0),.09,'in','s'],[P_([-.33,-.8,.05],255,25,0),.14,'out']],
    blinkB:[[P_([-.42,.12,0],150,15,0),.05,'lin','blink'],[P_([-.4,.1,0],148,15,0),.1,'lin','!wisp'],[P_([.3,-.75,.2],-45,-20,0),.09,'in','s'],[P_([.33,-.8,.05],-75,-25,0),.14,'out']],
    blinkC:[[P_([.55,-.38,-.1],10,-55,80),.05,'lin','blink'],[P_([.5,-.4,-.1],10,-55,80),.1,'lin','!wisp'],[P_([-.3,-.35,.25],185,35,80),.1,'in','s'],[P_([-.45,-.4,.05],205,65,80),.16,'out']],
    gather:[[P_([-.05,-.3,.1],90,0,0),.25,'io'],[P_([-.05,-.28,.1],90,0,0),.55,'lin','~implode']],
  });
  // 검마다 콤보 (마지막 동작의 베기가 마무리 일격). '이름*속도!연출' = 그 동작을 속도 배로, 베는 순간 연출 추가
  const ROUT=[['diag'],['diag','rdiag'],['thrust','flip','thrust'],['diag','horiz'],['slam'],
    ['eight','horiz'],                                    // 6 청옥검
    ['diag*.6!embers','rdiag*.6!embers','diag*.6!embers','up!pillar'],// 7 화염검: 불꽃 연타 뒤 불기둥
    ['rdiag','iai'],                                      // 8 파란 장검
    ['prop','diag*.75','rdiag*.75!xcross'],               // 9 붉은 광선검: X자 검기
    ['diag','rainbowArc!rainbow'],                        // 10 무지개검
    ['horiz*1.15!leaves','heave','slamH!quake'],          // 11 숲의 거목검
    ['stabA','stabB','stabC','thrust!frostburst'],        // 12 서리 황금검
    ['cyclone','spin!vortex'],                            // 13 회오리검
    ['serpent','up!dragon'],                              // 14 청룡검
    ['horiz!moon','rhoriz!moon','up!lotus'],              // 15 홍련 초승검: 초승달 검기, 마지막에 연꽃
    ['thrust*.7','thrust*.7','raise','sunfall!flare'],    // 16 태양의 창
    ['drag','slam!erupt','heave','slamH!erupt'],          // 17 용암 대검
    ['star'],                                             // 18 성운 수정검
    ['blinkA','blinkB','blinkC','gather','spin!abyss'],   // 19 심연의 검
    ['eight','prop','diag*.8','rdiag*.8','cyclone','horiz','rhoriz','slamH!formless']];// 20 무형검: 앞선 검들의 동작을 모두
  const REST=P_([-.45,-.5,0],35,0,0),ISC=.46,GS=.58;// ISC 검 크기, GS 손 이동 폭
  /* 연출 단계 (검이 높을수록 화려하다)
   *  0 (검 1~5)   가는 흰 궤적
   *  1 (6~10)     검 색 궤적 + 흰 심, 마지막 일격에 작은 검기, 칼날 위로 흐르는 색 물결
   *  2 (11~15)    굵고 오래 남는 궤적, 베는 순간 불꽃, 마지막 일격에 큰 검기와 섬광, 배경 어둡게
   *  3 (16~19)    시네마틱: 검은 띠, 카메라 회전, 궤적이 칼날보다 길게 뻗고, 베기마다 검기가 날아감, 이름 자막
   *  4 (20 무형검) 빛으로 녹았다가 다시 맺힌 뒤 긴 콤보, 검 색이 섞인 거대한 궤적, 베기마다 검기, 마지막에 세 겹 검기와 충격파.
   *               같은 검 안에서 등급(로마자)이 오를수록 궤적·검기가 더 굵고 길다 */
  const inspTier=()=>{const n=S.sword.lvl,k=kangOf(n),g=gradeOf(n),gi=GR[k-1]>1?(g-1)/(GR[k-1]-1):0;return{L:k<=5?0:k<=10?1:k<=15?2:k<=19?3:4,gi,k}};
  const SPD=[1.15,1,.92,.86,.8],INTRO=[.25,.3,.45,.9,1.7];
  const bell=(u,a,b,c)=>u<a||u>c?0:u<b?sm((u-a)/(b-a)):sm((c-u)/(c-b));
  const EASE={in:k=>Math.pow(k,1.7),out:k=>1-Math.pow(1-k,3),io:sm,lin:k=>k};
  // 콤보를 시간표(키 자세 목록)로 만든다. 각도는 앞 자세와 가장 가깝게 360도씩 옮겨 붙인다 (빙글 도는 동작 뒤에 되감기지 않게)
  function buildRoutine(tr){const list=ROUT[tr.k-1]||['diag'],spd=SPD[tr.L],K=[{t:0,...REST,ease:'lin',f:[]}],intro=INTRO[tr.L]+(tr.L===4?tr.gi*.4:0);
    K.push({t:intro,...P_([-.45,-.4,0],40,0,0),ease:'io',f:[]});
    list.forEach((ent,mi)=>{const [m0,...ex]=ent.split('!'),[m,sx]=m0.split('*'),mv=MV[m],ms=sx?+sx:1;
      const last=mi===list.length-1,prev=K[K.length-1],first=mv[0][0],relHere=mv.some(x=>x.includes('relhere'));
      const off=Math.round((prev.r-first.r)/360)*360,offw=Math.round((prev.w-first.w)/360)*360;
      for(const [ps,d,e,...f] of mv){const fl=[...f],sk=fl.includes('s');
        if(sk)ex.forEach(x=>fl.push('!'+x));
        if(last&&(relHere?fl.includes('relhere'):sk))fl.push('rel');
        K.push({t:K[K.length-1].t+d*spd*ms,g:ps.g,r:ps.r+off,y:ps.y,w:ps.w+offw,ease:e,f:fl});
        if(fl.includes('rel')&&tr.L>=2){const q=K[K.length-1];K.push({...q,t:q.t+.22,ease:'lin',f:[]})}}});
    const lp=K[K.length-1],off=Math.round((lp.r-REST.r)/360)*360;K.push({t:lp.t+.55,...REST,r:REST.r+off,ease:'io',f:[]});
    return{K,intro}}
  const qR=new T.Quaternion(),qY=new T.Quaternion(),qW=new T.Quaternion(),AX=V(1,0,0),AY=V(0,1,0),AZ=V(0,0,1),pg=[0,0,0];
  // tt초의 자세: 손 위치 W(월드)와 검 방향 q(월드)
  function poseAt(I,tt,W,q){const K=I.K;let i=0;while(i<K.length-2&&tt>K[i+1].t)i++;I.si=i;const a=K[i],b=K[i+1],k=EASE[b.ease](Math.max(0,Math.min(1,(tt-a.t)/(b.t-a.t||1))));
    for(let j=0;j<3;j++)pg[j]=lerp(a.g[j],b.g[j],k);
    let r=lerp(a.r,b.r,k),y=lerp(a.y,b.y,k),w=lerp(a.w,b.w,k);
    if(b.f.includes('tremble')){pg[0]+=Math.sin(tt*71)*.012;pg[1]+=Math.sin(tt*53)*.012;r+=Math.sin(tt*61)*1.5}
    if(tt<I.intro)pg[1]+=Math.sin(tt*5)*.015;
    W.copy(I.anchor).addScaledVector(I.r0,pg[0]*GS).addScaledVector(I.u0,pg[1]*GS).addScaledVector(I.f0,-pg[2]*GS);
    q.copy(I.q0).multiply(qR.setFromAxisAngle(AZ,r*Math.PI/180)).multiply(qY.setFromAxisAngle(AY,y*Math.PI/180)).multiply(qW.setFromAxisAngle(AX,w*Math.PI/180)).multiply(qAlign)}
  /* --- 검기 궤적: 칼날이 지나간 자리를 띠(리본)로 그린다 --- */
  const TRN=200;
  function mkTrail(){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(TRN*2*3),3).setUsage(T.DynamicDrawUsage));g.setAttribute('color',new T.BufferAttribute(new Float32Array(TRN*2*4),4).setUsage(T.DynamicDrawUsage));
    const idx=[];for(let i=0;i<TRN-1;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}g.setIndex(idx);
    const m=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}));m.frustumCulled=false;m.renderOrder=5;m.visible=false;fgS.add(m);return m}
  const TRL=[mkTrail(),mkTrail(),mkTrail()],TS=[];const tq=new T.Quaternion(),tW=V(0,0,0),tA=V(0,0,0),tB=V(0,0,0),tC=new T.Color();
  // 단계별 궤적 층: bf/tf = 칼날의 어디서부터 어디까지(손잡이 0, 칼끝 1), life = 남는 시간, a = 밝기, c = 색
  function trailLayers(I){const L=I.tr.L,gi=I.tr.gi,fx=I.fx,au=fx?fx.aura:'#ffe17d',cols=fx?fx.col:['#ffe17d'],x=1+gi*.3;
    if(I.tr.k===10)return[{bf:.3,tf:1.1*x,life:.3,a:.9,c:j=>cols[Math.floor(j/5)%cols.length]},{bf:.75,tf:1.02,life:.14,a:.8,c:()=>'#ffffff'}];
    if(L===0)return[{bf:.55,tf:1,life:.12,a:.55,c:()=>'#fff6cf'}];
    if(L===1)return[{bf:.45,tf:1.04,life:.17,a:.75,c:()=>au},{bf:.8,tf:1,life:.1,a:.7,c:()=>'#ffffff'}];
    if(L===2)return[{bf:.35,tf:1.1*x,life:.24*x,a:.85,c:()=>au},{bf:.7,tf:1.04,life:.15,a:.85,c:()=>'#ffffff'},{bf:.2,tf:.6,life:.2,a:.3,c:j=>cols[j%cols.length]}];
    if(L===3)return[{bf:.3,tf:1.35*x,life:.32*x,a:.9,c:()=>au},{bf:.65,tf:1.2*x,life:.2,a:.9,c:()=>'#ffffff'},{bf:.15,tf:1.5*x,life:.4*x,a:.35,c:j=>cols[Math.floor(j/3)%cols.length]}];
    return[{bf:.2,tf:1.6*x,life:.45*x,a:1,c:j=>cols[Math.floor(j/2)%cols.length]},{bf:.6,tf:1.4*x,life:.28*x,a:1,c:()=>'#ffffff'},{bf:.05,tf:1.9*x,life:.6*x,a:.4,c:()=>au}]}
  function drawTrail(I,now){const layers=I.layers;
    for(let li=0;li<TRL.length;li++){const m=TRL[li],ly=li>=2&&PQ<.6?null:layers[li];if(!ly){m.visible=false;continue}
      const P=m.geometry.attributes.position.array,C=m.geometry.attributes.color.array;let n=0;
      const first=Math.max(0,TS.length-TRN);
      for(let i=first;i<TS.length;i++){const s=TS[i],age=now-s.t,lf=ly.life*(s.m||1);if(age>lf)continue;
        const f=Math.pow(1-age/lf,1.4)*s.a*ly.a*iw;
        tA.copy(I.bl).multiplyScalar(ly.bf).applyQuaternion(s.q).add(s.W);tB.copy(I.bl).multiplyScalar(ly.tf).applyQuaternion(s.q).add(s.W);
        tC.copy(colOf(ly.c(i)));const o=n*6,c=n*8;P[o]=tA.x;P[o+1]=tA.y;P[o+2]=tA.z;P[o+3]=tB.x;P[o+4]=tB.y;P[o+5]=tB.z;
        C[c]=tC.r;C[c+1]=tC.g;C[c+2]=tC.b;C[c+3]=f*.12;C[c+4]=tC.r;C[c+5]=tC.g;C[c+6]=tC.b;C[c+7]=f;n++}
      m.visible=n>1;m.geometry.setDrawRange(0,Math.max(0,(n-1)*6));m.geometry.attributes.position.needsUpdate=true;m.geometry.attributes.color.needsUpdate=true}}
  /* --- 날아가는 검기: 칼끝이 그린 원호 모양의 빛이 앞으로 날아가며 커지고 사라진다 --- */
  const PJ=[];for(let i=0;i<10;i++){const grp=new T.Group(),mk=(ri,ro)=>{const m=new T.Mesh(new T.RingGeometry(ri,ro,40,1,-1.3,1.3),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,side:T.DoubleSide}));m.renderOrder=6;grp.add(m);return m};
    PJ.push({grp,outer:mk(.74,1),inner:mk(.9,.98),t:-1});grp.visible=false;fgS.add(grp)}
  const pjM=new T.Matrix4(),pX=V(0,0,0),pY=V(0,0,0),pZ=V(0,0,0);
  function launch(I,W,q,vel,size,col,life){const p=PJ.find(x=>x.t<0)||PJ.reduce((a,b)=>a.t>b.t?a:b);
    pX.copy(I.bl).applyQuaternion(q).normalize();pY.copy(vel).addScaledVector(pX,-vel.dot(pX));if(pY.lengthSq()<1e-6)pY.copy(I.u0);pY.normalize();pZ.crossVectors(pX,pY);
    pjM.makeBasis(pX,pY,pZ);p.grp.quaternion.setFromRotationMatrix(pjM);p.grp.position.copy(W);p.s0=I.bl.length()*size;p.grp.scale.setScalar(p.s0);
    p.vel=I.f0.clone().multiplyScalar(3.5+I.tr.L).addScaledVector(pY,1.2);p.t=0;p.life=life;p.outer.material.color.set(col);p.inner.material.color.set('#ffffff');p.grp.visible=true}
  function stepPJ(dt){for(const p of PJ){if(p.t<0)continue;p.t+=dt;const k=p.t/p.life;if(k>=1){p.t=-1;p.grp.visible=false;continue}
    p.grp.position.addScaledVector(p.vel,dt);p.grp.scale.setScalar(p.s0*(1+k*1.6));p.outer.material.opacity=Math.pow(1-k,1.2)*.95;p.inner.material.opacity=Math.pow(1-k,2)}}
  // 좌우 대칭 원호 검기 (무지개·연꽃·X자 등 고유 연출용). py 쪽으로 볼록하다
  const PJ2=[];for(let i=0;i<20;i++){const grp=new T.Group(),mk=(ri,ro)=>{const m=new T.Mesh(new T.RingGeometry(ri,ro,40,1,Math.PI/2-1.15,2.3),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,side:T.DoubleSide}));m.renderOrder=6;grp.add(m);return m};
    PJ2.push({grp,outer:mk(.8,1),inner:mk(.92,.98),t:-1,w:0});grp.visible=false;fgS.add(grp)}
  function launchB(W,px,py,vel,s0,col,life,wait=0){const p=PJ2.find(x=>x.t<0)||PJ2.reduce((a,b)=>a.t>b.t?a:b);
    pX.copy(px).normalize();pY.copy(py).addScaledVector(pX,-py.dot(pX)).normalize();pZ.crossVectors(pX,pY);pjM.makeBasis(pX,pY,pZ);p.grp.quaternion.setFromRotationMatrix(pjM);
    p.grp.position.copy(W);p.s0=s0;p.grp.scale.setScalar(s0);p.vel=vel.clone();p.t=0;p.w=wait;p.life=life;p.outer.material.color.set(col);p.inner.material.color.set('#ffffff');p.grp.visible=false}
  function stepPJ2(dt){for(const p of PJ2){if(p.t<0)continue;if(p.w>0){p.w-=dt;continue}p.grp.visible=true;p.t+=dt;const k=p.t/p.life;if(k>=1){p.t=-1;p.grp.visible=false;continue}
    p.grp.position.addScaledVector(p.vel,dt);p.grp.scale.setScalar(p.s0*(1+k*1.4));p.outer.material.opacity=Math.pow(1-k,1.2)*.95;p.inner.material.opacity=Math.pow(1-k,2)}}
  // 퍼지는 고리: flat = 바닥과 나란히(물결·충격파), 아니면 화면을 마주 봄
  const RG=[];for(let i=0;i<10;i++){const m=new T.Mesh(new T.RingGeometry(.86,1,48),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}));m.visible=false;m.renderOrder=6;fgS.add(m);RG.push({m,on:false,t:0})}
  function ring3(pos,flat,col,r0,r1,life,wait=0,a=1){const p=RG.find(x=>!x.on)||RG[0];p.on=true;p.t=-wait;p.r0=r0;p.r1=r1;p.life=life;p.a=a;p.m.position.copy(pos);
    if(flat)p.m.rotation.set(-Math.PI/2,0,0);else p.m.quaternion.copy(cam.quaternion);p.m.material.color.set(col);p.m.visible=false}
  function stepRG(dt){for(const p of RG){if(!p.on)continue;p.t+=dt;if(p.t<0)continue;const k=p.t/p.life;if(k>=1){p.on=false;p.m.visible=false;continue}
    p.m.visible=true;p.m.scale.setScalar(lerp(p.r0,p.r1,1-Math.pow(1-k,2)));p.m.material.opacity=Math.pow(1-k,1.3)*p.a}}
  const emitR=(rate,dt,fn)=>{let m=rate*Math.min(dt,.05)*PQ;while(m>0){if(Math.random()>m)break;m-=1;fn()}};
  const rv=s=>V(rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize().multiplyScalar(s);
  // 고유 연출. I = 살펴보기 상태, I.lastTip = 칼끝(월드), swordG.position = 검 중심
  const SIG={
    ripple(I){const c=swordG.position.clone();c.y-=.15;const au=I.fx.aura;for(let j=0;j<3;j++)ring3(c,true,j===1?'#ffffff':au,.08,.75+j*.2,1,j*.16,.9);
      for(let i=0;i<Q(22);i++){const q=pickVox();if(q)addP(GP,FXN,{p:q,v:V(rnd(-.2,.2),rnd(-.1,.3),rnd(-.2,.2)),g:-3,drag:.5,life:rnd(.5,.9),sz:VX*rnd(1,1.6),c:pick(I.fx.col)})}sfx.ting()},
    embers(I){for(let i=0;i<Q(26);i++)addP(GP,FXN,{p:I.lastTip.clone(),v:rv(rnd(.6,1.6)).add(V(0,.6,0)),g:1.8,drag:1.5,life:rnd(.3,.6),sz:VX*rnd(1.2,2.2),c:pick(I.fx.col)})},
    pillar(I){const c=I.lastTip.clone();for(let i=0;i<Q(90);i++){const a=rnd(0,6.28),R=rnd(0,.16);addP(GP,FXN,{p:V(c.x+Math.cos(a)*R,c.y-rnd(.1,.5),c.z+Math.sin(a)*R),v:V(rnd(-.15,.15),rnd(1.8,4),rnd(-.15,.15)),g:-.5,drag:.6,life:rnd(.5,1),sz:VX*rnd(1.6,3),c:pick(I.fx.col)})}
      ring3(c,true,I.fx.aura,.1,.9,.6);flashL.position.copy(c);flashL.intensity=10;shake=Math.max(shake,.3)},
    charge(I){},
    iai(I){const a=proj(swordG.position);SLASH.push({x:a[0],y:a[1],a:-.14,w:Math.max(2,W*.012),col:I.fx.aura,t:0,life:.55});whiteOut=Math.max(whiteOut,.35);shake=Math.max(shake,.35);clang(1.4,.8);
      const c=swordG.position;for(let i=0;i<Q(50);i++)addP(GP,FXN,{p:c.clone().addScaledVector(I.r0,rnd(-.8,.8)),v:rv(rnd(.3,1.2)),g:0,drag:2,life:rnd(.3,.6),sz:VX*rnd(1,2),c:pick(I.fx.col)})},
    hum(I){glide(140,90,.9,'sawtooth',.03)},
    xcross(I){const d=tA.copy(I.bl).applyQuaternion(tq).normalize(),L=I.tr.L,v=I.f0.clone().multiplyScalar(3.5+L);
      for(const s of [1,-1]){const px=d.clone().applyAxisAngle(I.f0,s*Math.PI/4),py=d.clone().applyAxisAngle(I.f0,s*Math.PI/4+Math.PI/2);launchB(swordG.position,px,py,v,I.bl.length()*1.1,s>0?I.fx.aura:'#ffffff',.7)}},
    rainbow(I){const cols=I.fx.col;for(let j=0;j<cols.length;j++)launchB(swordG.position,I.r0,I.u0,I.f0.clone().multiplyScalar(2.6).addScaledVector(I.u0,.4),I.bl.length()*(1+j*.13),cols[j],1,j*.035)},
    leaves(I){const c=swordG.position;for(let i=0;i<Q(40);i++)addP(GP,FXN,{p:c.clone().add(rv(.3)),v:rv(rnd(.5,1.4)).add(V(0,.5,0)),g:-1.2,drag:1.2,sw:.5,ph:rnd(0,6),life:rnd(1,1.8),sz:VX*rnd(1.4,2.4),c:pick(I.fx.col)})},
    quake(I){const c=I.lastTip.clone();shake=Math.max(shake,.7);punch=1;HITW.copy(c);dust3();dust3();ring3(c,true,I.fx.aura,.1,1.4,.8);ring3(c,true,'#d6e07a',.1,1,.6,.12);SIG.leaves(I);sfx.impact(4)},
    frost(I){for(let i=0;i<Q(14);i++)addP(GP,FXN,{p:I.lastTip.clone(),v:rv(rnd(.4,1)),g:-.4,drag:5,life:rnd(1,1.6),sz:VX*rnd(1.2,2),c:pick(I.fx.col)});sfx.ting()},
    frostburst(I){const c=I.lastTip.clone();for(let i=0;i<Q(70);i++)addP(GP,FXN,{p:c.clone(),v:rv(rnd(1.2,3)),g:-.6,drag:3,life:rnd(.8,1.5),sz:VX*rnd(1.2,2.4),c:pick(I.fx.col)});
      ring3(c,true,'#d8fff8',.1,1.2,.8);ring3(c,false,I.fx.aura,.1,.8,.5);whiteOut=Math.max(whiteOut,.25)},
    vortex(I){const d=tA.copy(I.bl).applyQuaternion(tq).normalize();for(let j=0;j<3;j++){const a=j*2.094,px=d.clone().applyAxisAngle(I.f0,a),py=d.clone().applyAxisAngle(I.f0,a+Math.PI/2);launchB(swordG.position,px,py,I.f0.clone().multiplyScalar(4),I.bl.length()*.9,pick(I.fx.col),.8,j*.06)}
      ring3(swordG.position,true,I.fx.aura,.1,1.1,.7);for(let i=0;i<Q(50);i++)SIGT.tornado(I,0,1)},
    dragon(I){const C=swordG.position.clone(),cols=I.fx.col;
      for(let i=0;i<Q(42);i++){const lag=i*.022;addP(GP,FXN,{p:C.clone(),v:V(0,0,0),g:0,drag:0,life:1.6+lag,sz:VX*(i===0?4:Math.max(1.2,3.2-i*.05)),c:i===0?'#ffffff':cols[i%cols.length],
        fn:(q,dt)=>{const s=Math.max(0,q.max-q.life-lag);q.p.copy(C).addScaledVector(I.r0,.45*Math.sin(5*s)*(1-.2*s)).addScaledVector(I.u0,-.2+1.4*s).addScaledVector(I.f0,-.25+.3*Math.cos(5*s))}})}
      glide(300,900,.6,'sawtooth',.03)},
    moon(I){launch(I,tW,tq,tB.copy(I.lastTip).sub(I.prevTip),1.15,I.fx.aura,.75)},
    lotus(I){const C=swordG.position;for(let j=0;j<8;j++){const a=j*Math.PI/4,rad=I.r0.clone().multiplyScalar(Math.cos(a)).addScaledVector(I.u0,Math.sin(a)),tan=I.r0.clone().multiplyScalar(-Math.sin(a)).addScaledVector(I.u0,Math.cos(a));
        launchB(C,tan,rad,rad.clone().multiplyScalar(2).addScaledVector(I.f0,1.2),I.bl.length()*.8,j%2?I.fx.aura:I.fx.col[0],.9,.05)}
      for(let i=0;i<Q(50);i++)addP(GP,FXN,{p:C.clone().add(rv(.4)),v:rv(.4),g:-.8,drag:1,sw:.4,ph:rnd(0,6),life:rnd(1,1.8),sz:VX*rnd(1.4,2.2),c:pick(I.fx.col)})},
    flare(I){const c=I.lastTip.clone();RAYS={t:0,life:1.2,n:20,a0:Math.random()*6.28};whiteOut=Math.max(whiteOut,.7);shake=Math.max(shake,.5);
      for(let j=0;j<3;j++)ring3(swordG.position,false,j?'#fff6cf':I.fx.aura,.1,1+j*.3,.8,j*.1);for(let i=0;i<Q(100);i++)addP(GP,FXN,{p:c.clone(),v:rv(rnd(1,3.2)),g:-1,drag:1.6,life:rnd(.5,1),sz:VX*rnd(1.2,2.4),c:pick(I.fx.col)});sfx.crit(4)},
    erupt(I,K){const c=I.lastTip.clone(),big=K.f.includes('rel'),n=big?110:45;for(let i=0;i<n;i++)addP(GP,FXN,{p:c.clone(),v:V(rnd(-1.2,1.2),rnd(2,big?4.8:3.4),rnd(-1.2,1.2)),g:-7,drag:.3,life:rnd(.7,1.3),sz:VX*rnd(1.4,2.8),c:pick(I.fx.col)});
      for(let i=0;i<Q(big?20:8);i++)addP(SP,SHN,{p:c.clone(),v:V(rnd(-1,1),rnd(1.5,3.5),rnd(-1,1)),g:-8,drag:.3,life:rnd(.8,1.4),sz:VX*rnd(1.6,2.6),c:pick(['#3a1426','#7a1f2b','#1a1418'])});
      ring3(c,true,I.fx.aura,.1,big?1.5:.9,.8);shake=Math.max(shake,big?.6:.35);sfx.impact(big?4:2)},
    star(I){I.stars=I.stars||[];const c=I.lastTip.clone();I.stars.push(c);addP(GP,FXN,{p:c.clone(),v:V(0,0,0),g:0,drag:0,life:2.4,sz:VX*4,grow:1,c:'#ffffff'});
      for(let i=0;i<Q(8);i++)addP(GP,FXN,{p:c.clone(),v:rv(rnd(.3,.8)),g:0,drag:3,life:rnd(.4,.8),sz:VX*rnd(1,1.6),c:pick(I.fx.col)});sfx.ting()},
    constellation(I){const S_=I.stars||[];if(S_.length<2)return;const ctr=V(0,0,0);S_.forEach(p=>ctr.add(p));ctr.divideScalar(S_.length);
      for(let k=0;k<S_.length;k++){const a=S_[k],b=S_[(k+1)%S_.length];for(let j=0;j<12;j++)addP(GP,FXN,{p:a.clone().lerp(b,j/12),v:V(0,0,0),g:0,drag:0,life:rnd(.7,1),sz:VX*1.4,c:pick(I.fx.col)})}
      for(let i=0;i<Q(70);i++)addP(GP,FXN,{p:ctr.clone().add(rv(rnd(.1,.55))),v:rv(rnd(.05,.25)),g:0,drag:.5,life:rnd(1.2,2),sz:VX*rnd(2.4,4.5),grow:1,c:pick(I.fx.col)});
      ring3(ctr,false,I.fx.aura,.1,1.2,.9);whiteOut=Math.max(whiteOut,.3)},
    wisp(I){const c=swordG.position;for(let i=0;i<Q(24);i++)addP(GP,FXN,{p:c.clone().add(rv(.25)),v:rv(rnd(.2,.7)),g:0,drag:2,life:rnd(.3,.6),sz:VX*rnd(1.2,2.2),c:pick(I.fx.col)})},
    abyss(I){const c=swordG.position.clone();for(let i=0;i<Q(140);i++)addP(GP,FXN,{p:c.clone(),v:rv(rnd(1,3.4)),g:0,drag:1.4,life:rnd(.5,1),sz:VX*rnd(1.2,2.6),c:pick(I.fx.col)});
      ring3(c,false,'#2e1d4a',.1,1.6,.9,0,1);ring3(c,false,I.fx.aura,.1,1.2,.7,.08);ring3(c,true,'#c7b0ff',.1,1.2,.8);I.dark=.5;shake=Math.max(shake,.5)},
    formless(I){SIG.lotus(I);SIG.flare(I)},
  };
  // 구간 동안 계속 나오는 연출 (r = 초당 개수 배율)
  const SIGT={
    drops(I,dt){emitR(30,dt,()=>addP(GP,FXN,{p:I.lastTip.clone(),v:V(rnd(-.2,.2),rnd(-.3,0),rnd(-.2,.2)),g:-3,drag:.5,life:rnd(.35,.6),sz:VX*rnd(1,1.5),c:pick(I.fx.col)}))},
    charge(I,dt){emitR(90,dt,()=>{const q=pickVox();if(!q)return;const p=q.clone().add(rv(rnd(.3,.6))),life=rnd(.3,.5);addP(GP,FXN,{p,v:q.clone().sub(p).divideScalar(life),g:0,drag:0,life,sz:VX*rnd(1,1.6),c:pick(I.fx.col)})})},
    tornado(I,dt,one){const go=()=>{const C=I.anchor.clone(),a0=rnd(0,6.28),h0=rnd(-.6,-.2),w=rnd(6,9);addP(GP,FXN,{p:C.clone(),v:V(0,0,0),g:0,drag:0,life:rnd(.7,1.1),sz:VX*rnd(1,1.8),c:pick(I.fx.col),
      fn:q=>{const s=q.max-q.life,a=a0+w*s,h=h0+.9*s,R=.2+.35*(h+.6);q.p.copy(C).addScaledVector(I.r0,Math.cos(a)*R).addScaledVector(I.f0,Math.sin(a)*R*.7).addScaledVector(I.u0,h)}})};if(one)go();else emitR(110,dt,go)},
    scales(I,dt){emitR(60,dt,()=>addP(GP,FXN,{p:I.lastTip.clone().add(rv(VX*3)),v:V(0,0,0),g:0,drag:0,life:rnd(.08,.18),sz:VX*rnd(1,1.8),c:Math.random()<.4?'#ffffff':pick(I.fx.col)}))},
    sun(I,dt){I.sunK=Math.min(1,(I.sunK||0)+dt*1.5);const tip=I.lastTip;
      emitR(130,dt,()=>{const p=tip.clone().add(rv(rnd(.4,.8))),life=rnd(.25,.4);addP(GP,FXN,{p,v:tip.clone().sub(p).divideScalar(life),g:0,drag:0,life,sz:VX*rnd(1,1.6),c:pick(I.fx.col)})});
      emitR(25,dt,()=>addP(GP,FXN,{p:tip.clone(),v:V(0,0,0),g:0,drag:0,life:.25,sz:VX*(2+5*I.sunK),grow:1,c:'#fff6cf'}))},
    lava(I,dt){emitR(70,dt,()=>addP(GP,FXN,{p:I.lastTip.clone(),v:V(rnd(-.6,.6),rnd(.6,1.8),rnd(-.6,.6)),g:-6,drag:.3,life:rnd(.4,.8),sz:VX*rnd(1.2,2.2),c:pick(I.fx.col)}))},
    implode(I,dt){const c=swordG.position;emitR(130,dt,()=>{const p=c.clone().add(rv(rnd(.5,.9))),life=rnd(.35,.5);addP(GP,FXN,{p,v:c.clone().sub(p).divideScalar(life),g:0,drag:0,life,sz:VX*rnd(1.2,2),c:pick(I.fx.col)})});I.dark=Math.max(I.dark||0,.25)},
  };
  // 7 화염검은 살펴보는 내내 칼날에서 불이 타오른다
  const SIGA={7:(I,dt)=>emitR(55,dt,()=>{const q=pickVox();if(q)addP(GP,FXN,{p:q,v:V(rnd(-.1,.1),rnd(.5,1.1),rnd(-.1,.1)),g:1,drag:.5,life:rnd(.3,.55),sz:VX*rnd(1.2,2),c:pick(I.fx.col)})})};
  const cineEl=$('cine'),dimEl=sbox.querySelector('.dimmer');
  function climax(I){const L=I.tr.L,gi=I.tr.gi,fx=I.fx,cols=fx?fx.col:['#ffe17d','#fff6cf','#ffffff'],c0=swordG.position;
    const n=Q([10,30,55,90,110][L]+(L===4?gi*40:0));
    for(let i=0;i<n;i++){const a=rnd(0,6.283),b=rnd(-1,1),sp=rnd(1.2,2.4+L*.9);addP(GP,FXN,{p:c0.clone(),v:V(Math.cos(a)*sp*Math.sqrt(1-b*b),b*sp,Math.sin(a)*sp*Math.sqrt(1-b*b)),g:-1.5,drag:1.4,life:rnd(.4,.8+L*.12),sz:VX*rnd(1,1.8+L*.25),c:pick(cols)})}
    if(L>=1){ring.position.copy(c0);ringT=0;ringBig=L>=2;ringMat.color.set(fx?fx.aura:'#ffe17d')}flashL.position.copy(c0);flashL.intensity=3+L*4;
    shake=Math.max(shake,.15+L*.08);punch=Math.max(punch,L>=2?1:.5);
    if(L>=2)RINGS.push({r:2,v:200+L*30,delay:0,life:.8,w:3,col:fx?fx.aura:'#ffe17d'});
    if(L>=3){RAYS={t:0,life:.9+L*.1,n:12+L*2,a0:Math.random()*6.28};whiteOut=L>=4?.8:.5;RINGS.push({r:2,v:280,delay:.08,life:1,w:2,col:'#fff3b0',full:true})}
    if(L>=4){for(let k=1;k<=1+Math.round(gi*3);k++)RINGS.push({r:2,v:240+k*60,delay:k*.12,life:1.1,w:2,col:pick(cols),full:true});
      if(gi>=.98)setTimeout(()=>{whiteOut=.9;RAYS={t:0,life:1.4,n:24,a0:Math.random()*6.28};sfx.crit(5)},350)}
    if(L<=1)sfx.ting();else if(L===2){clang(1.2,.7);sfx.ting()}else{sfx.impact(Math.min(5,L+1));sfx.crit(L)}
    if(I.cine){$('cineName').textContent=skin(S.sword.lvl,S.sword.sp).name;$('cineSub').textContent=`+${S.sword.lvl}${L===4?' · '+roman(gradeOf(S.sword.lvl)):''}`;cineEl.classList.remove('title');void cineEl.offsetWidth;cineEl.classList.add('title')}}
  // 베기 하나가 끝난 순간: 내려찍기 충격, 검기 발사(시네마틱 단계는 베기마다, 1단계부터는 마무리 일격에)
  function strikeEnd(I,K,tt){const L=I.tr.L,fx=I.fx,au=fx?fx.aura:'#ffe17d',rel=K.f.includes('rel');poseAt(I,tt,tW,tq);
    const v=tB.copy(I.lastTip).sub(I.prevTip);
    if(K.f.includes('imp')){shake=Math.max(shake,.25+L*.05);HITW.copy(I.lastTip);burst(10+L*6,L>=2,au);dust3()}
    if(rel){if(L>=1){const sz=[0,.9,1.1,1.25,1.45][L]*(1+I.tr.gi*.3);launch(I,tW,tq,v,sz,au,.6+L*.12);
        if(L>=4){launch(I,tW,tq.clone().multiply(qR.setFromAxisAngle(AZ,.5)),v,sz*1.15,pick(fx?fx.col:[au]),.9);launch(I,tW,tq.clone().multiply(qR.setFromAxisAngle(AZ,-.5)),v,sz*1.3,'#ffffff',1)}}
      sndAt('beam');climax(I)}
    else if(L>=3){launch(I,tW,tq,v,.8+I.tr.gi*.2,au,.45);sndAt('beam')}
    else if(L>=2)punch=Math.max(punch,.35)}
  const sndAt=k=>k==='ting'?sfx.ting():k==='clang'?clang(.8,.6):k==='beam'?glide(1400,300,.35,'sawtooth',.035):sfx.whoosh();
  function inspEnd(){voxReset();cineEl.classList.remove('on','title');dimEl.style.opacity='';for(const p of PJ2){p.t=-1;p.grp.visible=false}hammer.visible=true;TS.length=0;for(const m of TRL)m.visible=false}
  let insp=null,iw=0,miniT=-1;
  G3={ft:0,goal:0,W:()=>BW,H:()=>BH,hit:[0,0],sw:[0,0,20],islow:1,// islow: 살펴보기 재생 속도 (테스트용)
    inspDur:()=>insp?insp.dur:0,
    quality:()=>PQ,
    inspect(){if(busy||this.ft<.95)return;if(insp){this.cancelInspect();return}
      const tr=inspTier(),sp=SPR[skin(S.sword.lvl,S.sword.sp).id];if(!sp||!sp.px.length)return;
      // 시작할 때의 카메라를 기준으로 휘두를 자리(anchor)를 잡는다. 시네마틱에서는 카메라가 이 자리를 중심으로 돈다
      const q0=cam.quaternion.clone(),f0=V(0,0,-1).applyQuaternion(q0),u0=V(0,1,0).applyQuaternion(q0),r0=V(1,0,0).applyQuaternion(q0);
      const anchor=cam.position.clone().addScaledVector(f0,1.75).addScaledVector(u0,.12).addScaledVector(r0,.08);// 모루보다 카메라 쪽 (모루에 가리지 않게)
      // 손잡이(손잡이 끝에서 칼끝 쪽으로 14%)와 칼끝: 그림에서 왼쪽 아래 끝과 오른쪽 위 끝
      let hi=0,ti=0,hd=1e9,td=-1;sp.px.forEach(([x,y],i)=>{const d=x+63-y;if(d<hd){hd=d;hi=i}if(d>td){td=d;ti=i}});
      // 휘두를 때는 검을 줄여(ISC) 화면 안에서 원을 그리게 한다. gl/bl은 줄인 크기 기준
      const loc=i=>V((sp.px[i][0]-31.5)*VX,(31.5-sp.px[i][1])*VX,0),gl=loc(hi).lerp(loc(ti),.14).multiplyScalar(ISC),bl=loc(ti).sub(loc(hi).lerp(loc(ti),.14)).multiplyScalar(ISC);
      const {K,intro}=buildRoutine(tr),dur=K[K.length-1].t,relK=K.find(k=>k.f.includes('rel'));
      insp={t0:performance.now()/1000,dur,end:dur,tr,K,intro,cine:tr.L>=3,anchor,cam0:cam.position.clone(),q0,f0,u0,r0,fx:fxOf(S.sword.lvl),gl,bl,ev:1,tPrev:0,relT:relK?relK.t:dur*.7,lastTip:V(0,0,0),prevTip:V(0,0,0)};
      insp.layers=trailLayers(insp);poseAt(insp,0,tW,tq);insp.lastTip.copy(bl).applyQuaternion(tq).add(tW);insp.prevTip.copy(insp.lastTip);TS.length=0;
      if(insp.cine){cineEl.classList.remove('title');cineEl.classList.add('on')}sfx.whoosh()},
    cancelInspect(){if(!insp)return;const e=(performance.now()/1000-insp.t0)*this.islow;insp.end=Math.min(insp.end,e+.3)},
    inspecting:()=>!!insp,
    ham:[0,0,0,0],
    twirl(){if(busy||tw||insp)return;tw={t0:performance.now()/1000};sfx.whoosh();setTimeout(()=>sfx.ting(),620)},
    stopTwirl(){tw=null},
    burst,dust3,shatter,
    hitProp(x,y){for(const k in PROPS){const q=PROPS[k].scr;if(q&&Math.hypot(x-q[0],y-q[1])<q[2])return k}return null},
    hitHammer(x,y){const [ax,ay,bx2,by2]=this.ham,dx=bx2-ax,dy=by2-ay,L2=dx*dx+dy*dy||1;const u=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/L2));return Math.hypot(ax+u*dx-x,ay+u*dy-y)<Math.max(7,W*.035)},
    render(t,dt){
      {const d=Math.min(.1,dt);fEma+=(d-fEma)*.1;if(fEma>.024)PQ=Math.max(.3,PQ-d*1.2);else if(fEma<.019)PQ=Math.min(PQMAX,PQ+d*.08)}
      // 살펴보기 가중치 (올리기 0.35초, 내리기 0.4초)
      let tt=0;
      if(insp){const e=(performance.now()/1000-insp.t0)*this.islow;if(e>=insp.end||this.goal<1||(anim&&anim.broken)){insp=null;iw=0;inspEnd()}else{iw=sm(Math.min(1,e/.35))*sm(Math.max(0,Math.min(1,(insp.end-e)/.4)));tt=e;
        // 자세가 바뀌는 순간마다: 다음이 베기면 휙 소리, 지나간 게 베기면 그 끝 처리(검기·충격)
        while(insp.ev<insp.K.length&&tt>=insp.K[insp.ev].t){const Kp=insp.K[insp.ev];if(Kp.f.includes('s')||Kp.f.includes('rel'))strikeEnd(insp,Kp,Kp.t);
          for(const f of Kp.f)if(f[0]==='!'&&SIG[f.slice(1)]){poseAt(insp,Kp.t,tW,tq);SIG[f.slice(1)](insp,Kp)}const nx=insp.K[insp.ev+1];if(nx&&nx.f.includes('s'))sfx.whoosh();insp.ev++}}}else iw=0;
      // 집중 전환
      // 목표에 닿으면 멈춘다 (예전엔 1과 1-dt*2.2 사이를 매 프레임 오가서 집중 화면 카메라가 덜덜 떨렸다)
      {const d=dt*2.2;this.ft=this.goal>this.ft?Math.min(this.goal,this.ft+d):Math.max(this.goal,this.ft-d)}const s=sm(this.ft);
      const A=VIEW.main,B=VIEW.focus;
      cam.position.lerpVectors(A.pos,B.pos,s);look.lerpVectors(A.look,B.look,s);cam.fov=lerp(A.fov,B.fov,s)+14*iw-punch*punch*(6+4*s);cam.updateProjectionMatrix();
      if(shake>0){cam.position.x+=rnd(-.06,.06)*(1-s*.5);cam.position.y+=rnd(-.05,.05);shake-=dt}
      cam.lookAt(look);
      // 시네마틱: 카메라가 검 주위를 돈다 (16~19번 검은 반원, 무형검은 한 바퀴)
      // 카메라는 도입부(무형검은 녹았다 맺히는 동안)에만 돌고, 휘두르기 전에 정면으로 돌아온다 (검기가 카메라 쪽으로 오지 않게)
      if(insp&&insp.cine&&iw>0){const L=insp.tr.L,k=Math.min(1,tt/(insp.intro+.15)),ang=L>=4?sm(k)*Math.PI*2:Math.sin(Math.PI*k)*.8;
        tmp.copy(insp.cam0).sub(insp.anchor).applyAxisAngle(AY,ang);tmp.y+=Math.sin(Math.PI*k)*.35;tmp.multiplyScalar(1+.1*Math.sin(Math.PI*k));
        cam.position.lerp(tmp.add(insp.anchor),iw);tmp2.lerpVectors(look,insp.anchor,iw);cam.lookAt(tmp2)}
      // 화로 빛: 팔레트 색 + 열기 + 일렁임
      const h=F.heat/100,pc=F.pal[3],fl=1+Math.sin(t*9)*.06+Math.sin(t*23)*.04;
      [bgLight,fgLight].forEach(l=>{l.color.setRGB(pc[0]/255,pc[1]/255,pc[2]/255,T.SRGBColorSpace);l.intensity=(7+24*h)*fl});
      M.coal.emissiveIntensity=.35+.9*h*fl;M.inner.emissiveIntensity=.15+.5*h;M.inner.emissive.setRGB(F.pal[1][0]/255,F.pal[1][1]/255,F.pal[1][2]/255,T.SRGBColorSpace);
      M.coal.emissive.setRGB(F.pal[3][0]/255,F.pal[3][1]/255,F.pal[3][2]/255,T.SRGBColorSpace);
      // 검
      buildSword();const n=S.sword.lvl;
      const fx=fxOf(n),pw=fxPow(n),broken=!!(anim&&anim.broken);
      if(outMesh){outMesh.visible=!broken;haloMesh.visible=!broken&&PQ>.6;const e=s>.5?.7*VX:2*VX;if(e!==outE)setOutline(e);
        // 테두리: 6강부터 검 색(아우라 색)으로 빛나고, 강이 높을수록 더 진하게 맥동한다. 후광은 그 바깥으로 은은히
        outMat.color.set(fx?fx.aura:'#fff6cf');outMat.opacity=fx?Math.min(1,.7+.3*Math.sin(t*(3+pw*3))):.55+.2*Math.sin(t*3);
        haloMat.color.set(fx?(fx.kind==='rainbow'?SWORDS[10].fx.col[Math.floor(t*3)%7]:fx.aura):'#000000');haloMat.opacity=fx?(.06+.16*pw)*(1+.35*Math.sin(t*4)):0}
      if(glowMesh){glowMesh.visible=!broken;glowMat.opacity=.45+.15*Math.sin(t*5)}
      if(swordMesh){swordMesh.visible=!broken;
        swordG.position.lerpVectors(SW_MAIN,SW_FOCUS,s);swordG.position.y+=Math.sin(t*2)*.04*(1-s);swordG.quaternion.slerpQuaternions(qMain,qFocus,s);if(iw<=0)swordG.scale.setScalar(1);
        if(iw>0){const I=insp;poseAt(I,tt,tW,tq);
          // 손잡이를 축으로: 검 위치 = 손 위치 - (검 방향으로 돌린 손잡이 좌표)
          pInsp.copy(I.gl).applyQuaternion(tq).negate().add(tW);swordG.position.lerp(pInsp,iw);swordG.quaternion.slerp(tq,iw);swordG.scale.setScalar(lerp(1,ISC,iw));swordG.updateMatrixWorld();
          // 궤적 표본: 지난 프레임부터 지금까지를 6번 나눠 자세를 다시 계산한다 (빠른 베기도 매끄러운 원호가 되게)
          const SUB=6,dtj=(tt-I.tPrev)/SUB;let spMax=0;
          for(let j=1;j<=SUB;j++){const tj=I.tPrev+dtj*j,W2=V(0,0,0),q2=new T.Quaternion();poseAt(I,tj,W2,q2);const tip=V(0,0,0).copy(I.bl).applyQuaternion(q2).add(W2),sf=I.K[I.si+1].f;
            const v=dtj>0?tip.distanceTo(I.lastTip)/dtj:0;spMax=Math.max(spMax,v);I.prevTip.copy(I.lastTip);I.lastTip.copy(tip);let a=Math.min(1,Math.max(0,(v-3)/9));
            let m=1;if(sf.includes('blink')){a=0;if(TS.length)TS[TS.length-1].a=0}else if(sf.includes('tr')){a=Math.max(a,.75);m=3}TS.push({t:tj,W:W2,q:q2,a,m})}
          // 지금 구간의 계속 연출(~이름)과 검마다 내내 나오는 연출
          {const sf=I.K[I.si+1].f;for(const f of sf)if(f[0]==='~'&&SIGT[f.slice(1)])SIGT[f.slice(1)](I,dt*iw);if(SIGA[I.tr.k])SIGA[I.tr.k](I,dt*iw)}
          if(I.dark>0)I.dark=Math.max(0,I.dark-dt*1.2);
          I.tPrev=tt;if(TS.length>400)TS.splice(0,TS.length-300);drawTrail(I,tt);
          // 복셀 연출: 처음에 빛이 칼날을 훑고, 칼날 위로 검 색 물결, 2단계부터 처음에 칼날이 출렁임, 무형검은 처음에 빛으로 녹았다가 다시 맺힘
          const L=I.tr.L,gi=I.tr.gi,fx2=I.fx,it=I.intro;
          const A={t,glint:tt>.05&&tt<it+.25?(tt-.05)/(it+.2)*1.3-.15:L>=2&&tt>I.relT&&tt<I.relT+.5?(tt-I.relT)/.5*1.3-.15:-1,
            wave:L>=1?(.3+.15*L):0,waveCol:fx2?fx2.aura:'#ffe17d',ripple:L>=2?(L>=3?1:.6)*bell(tt,0,it*.4,it):0,explode:0,
            dissolve:L===4?(tt<it*.1?0:tt<it*.4?(tt-it*.1)/(it*.3):tt<it*.6?1:Math.max(0,1-(tt-it*.6)/(it*.35))):0};
          {const K=I.K,i=I.si;let bv=0;// 순간이동하는 동안 검이 사라진다 (앞뒤 0.05초는 흐려짐)
            if(K[i+1].f.includes('blink'))bv=1;else{if(K[i+2]&&K[i+2].f.includes('blink'))bv=Math.max(bv,1-(K[i+1].t-tt)/.05);if(i>0&&K[i].f.includes('blink'))bv=Math.max(bv,1-(tt-K[i].t)/.05)}
            if(bv>0)A.dissolve=Math.max(A.dissolve,Math.min(1,bv))}
          voxAnim(A);const hideEdge=A.dissolve>.02;outMesh.visible=!broken&&!hideEdge;haloMesh.visible=!broken&&!hideEdge&&PQ>.6;if(glowMesh)glowMesh.visible=!broken&&!hideEdge;
          const cols=fx2?fx2.col:['#fff6cf','#ffe17d'];
          const emit=(rate,fn)=>{let m=rate*Math.min(dt,.05)*iw*PQ;while(m>0){if(Math.random()>m)break;m-=1;fn()}};
          // 2단계부터 빠르게 베는 동안 칼끝에서 불꽃이 흩날린다
          if(L>=2&&spMax>8){const dir=V(0,0,0).copy(I.lastTip).sub(I.prevTip).normalize();emit(40+L*30,()=>addP(GP,FXN,{p:I.lastTip.clone().add(V(rnd(-1,1),rnd(-1,1),rnd(-1,1)).multiplyScalar(VX*2)),v:dir.clone().multiplyScalar(rnd(.5,2)).add(V(rnd(-.4,.4),rnd(-.2,.5),rnd(-.4,.4))),g:-2,drag:2,life:rnd(.2,.45),sz:VX*rnd(.9,1.7),c:pick(cols)}))}
          if(A.dissolve>0&&A.dissolve<1)emit(100,()=>{const q=pickVox();if(q)addP(GP,FXN,{p:q,v:V(rnd(-.4,.4),rnd(.1,.8),rnd(-.4,.4)),g:0,drag:1.5,life:rnd(.35,.7),sz:VX*rnd(1,1.8),c:pick(cols)})});
          if(L===4&&A.dissolve>=.98)emit(80+gi*80,()=>addP(GP,FXN,{p:swordG.position.clone(),v:V(0,0,0),g:0,drag:0,life:rnd(.4,.8),sz:VX*rnd(1,2),c:pick(cols),orb:{c:swordG.position.clone(),r:rnd(.08,.6),a:rnd(0,6.28),w:rnd(5,9),y:rnd(-.35,.35)}}));
          {const o=(Math.min(1,.42+[0,.08,.18,.38,.5][L]*iw+(I.dark||0))).toFixed(2);if(dimEl.style.opacity!==o)dimEl.style.opacity=o}hammer.visible=iw<.2}
        swordMat.emissive.set(flashGold>0||critGlow>0?0xffc43c:0xffffff);swordMat.emissiveIntensity=Math.max(flash>0?(flash>.2?.9:.45):0,CFX&&CFX.phase==='slow'?critGlow*.95:0);}
      if(flashGold>0)flashGold-=dt;
      if(flash>0)flash-=dt;
      if(fx&&!broken){auraL.position.copy(swordG.position);auraL.position.y+=.3;auraL.color.set(fx.aura);auraL.intensity=(1.2+Math.sin(t*4)*.6)*(1+pw*4)}else auraL.intensity=0;
      // 화로 소품 연출: 날아가는 장작 · 물 뜨는 국자 · 눌리는 풀무
      {const now=performance.now(),lt=(now-FX3.log)/650;if(lt>=0&&lt<1){flyLog.visible=true;const a=PROPS.log.c,b=tmp2.set(-4,1.5,-2.2);flyLog.position.lerpVectors(a,b,lt);flyLog.position.y+=Math.sin(lt*Math.PI)*1.1;flyLog.rotation.set(lt*5,lt*2,0)}
        else if(flyLog.visible){flyLog.visible=false;for(let i=0;i<26;i++){const m=proj(V(-4+rnd(-.6,.6),1.6,-1.6));PT.push({x:m[0],y:m[1],vx:rnd(-40,40),vy:-rnd(40,120),g:120,life:rnd(.4,1),c:pick(['#ffe17d','#f9a03c','#f8683c']),s:Math.random()<.3?2:1})}}
        const wt=(now-FX3.water)/1200,W0=PROPS.water;W0.ladle.rotation.z=wt>=0&&wt<1?-.5-Math.sin(wt*Math.PI)*1.6:-.5;W0.wat.position.y=.56-(Date.now()<cd.water?.14:0);
        if(wt>.3&&wt<1.6&&Math.random()<dt*40){const m=proj(V(-4+rnd(-.8,.8),rnd(1.3,2.2),-1.5));STEAM.push({x:m[0],y:m[1],vx:rnd(-6,6),vy:-rnd(14,30),g:0,life:rnd(.8,1.6),c:pick(['#cbc6c2','#e8e4f0','#9a96ad']),s:2})}
        const bt=(now-FX3.bellows)/500;if(PROPS.bellows.top){const q=bt>=0&&bt<1?Math.sin(bt*Math.PI):0;PROPS.bellows.top.position.y=1.35-q*.22;PROPS.bellows.top.rotation.z=-.12+q*.1;
          if(bt>.3&&bt<.8&&Math.random()<dt*50){const m=proj(V(-6.1,1.08,-2.3));PT.push({x:m[0],y:m[1],vx:rnd(20,60),vy:-rnd(5,20),g:0,life:rnd(.2,.5),c:'#cbc6c2',s:1})}}}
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
      HITW.copy(hT);fx3(dt,t);stepPJ(dt);stepPJ2(dt);stepRG(dt);
      setVP(rF);rF.render(fgS,cam);
      // 화면 좌표: 타격점, 검 중심과 크기, 화구
      const hp=proj(hT);this.hit=[hp[0],hp[1]];
      const hp2=proj(hT);HIT[0]=hp2[0];HIT[1]=hp2[1];const sc=proj(swordG.position);tmp2.copy(swordG.position).add(V(.7,0,0));const se=proj(tmp2);this.sw=[sc[0],sc[1],Math.max(8,Math.hypot(se[0]-sc[0],se[1]-sc[1]))];this.vpx=this.sw[2]*VX/.7;{const g=proj(hammer.position);head.getWorldPosition(tmp2);const hh=proj(tmp2);this.ham=[g[0],g[1],hh[0],hh[1]]}
      const mL=proj(V(-5,1.25,-1.9)),mR=proj(V(-3,1.25,-1.9));
      flx.clearRect(0,0,W,H);
      if(mL[2]&&mR[2]){const wpx=Math.hypot(mR[0]-mL[0],mR[1]-mL[1]);// 불꽃 크기: 평소 범위(최대 2.6배, 미리 잡아 둔 불꽃 캔버스 크기)로 묶고, 살펴보기 중(카메라가 도는 동안)에는 바꾸지 않는다.
        // 예전엔 카메라가 돌 때 화구가 화면에 크게 잡혀 불꽃 캔버스가 수천 픽셀로 커지고 매 프레임 그만큼 다시 그려 무형검 살펴보기가 끊겼다
        const nf=Math.max(.3,Math.min(2.6,Math.round(wpx/88*1.9*10)/10));if(nf!==FSC&&this.ft%1===0&&!insp)FSC=nf;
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
      const floorY=proj(V(2,0,.6))[1];
      if(this.ft<.99)stepPT(c,STEAM,dt,1e9);else STEAM.length=0;
      stepPT(c,PT,dt,floorY);
      // 장면 위 HTML(소품 이름표·열기 게이지)이 따라붙을 화면 위치 (보이는 W×H 기준 비율)
      {const pl=(v,id,dy=0)=>{const q=proj(v);const el=$(id);el.style.left=(q[0]/W*100)+'%';el.style.top=((q[1]+dy)/H*100)+'%'};
        pl(V(-5.55,1.25,-.3),'tagLog');pl(V(-1.55,1.05,-.55),'tagWater');pl(V(-7.25,1.85,-2.3),'tagBellows');pl(V(-2.5,2.75,-1.35),'heatG');
        for(const k in PROPS){const q=proj(PROPS[k].c),e=proj(tmp2.copy(PROPS[k].c).add(V(PROPS[k].r,0,0)));PROPS[k].scr=[q[0],q[1],Math.hypot(e[0]-q[0],e[1]-q[1])]}}
      drawCritFx(c,W,H,this.sw[0],this.sw[1],dt0real());
      if(t-miniT>.16){miniT=t;mx.clearRect(0,0,18,18);mx.imageSmoothingEnabled=false;mx.drawImage(fcv,fcv.width/2-40*FSC,fcv.height-90*FSC,80*FSC,90*FSC,0,0,18,18);}
    }};
  window.__gx={glowPool,TRL,PJ,PJ2,RG,get halo(){return haloMesh},get out(){return outMesh},get glow(){return glowMesh},get sw(){return swordMesh}};prewarm();sbox.classList.add('g3');window.__forge={G3,openFocus,closeFocus};
}
if(hasWebGL())import('three').then(T=>{try{init3D(T)}catch(e){console.warn('3D 장면을 만들지 못해 2D로 표시합니다',e);G3=null;sbox.classList.remove('g3')}}).catch(e=>console.warn('three.js를 불러오지 못해 2D로 표시합니다',e));

/* ===================== 루프 ===================== */
let last=performance.now(),acc=0,uiAcc=0,fcAcc=0,DT0=0;const dt0real=()=>DT0;
// 120Hz 화면(갤럭시 S20 등)에서도 초당 60번만 그린다: 프레임당 시간이 8ms로 줄어 들쭉날쭉 끊기던 것을 막는다
const FRAME_MIN=1000/64;let fpsEl=null,fpsN=0,fpsT=0;
if(/[?&#]fps/.test(location.href)){fpsEl=document.createElement('div');fpsEl.style.cssText='position:fixed;left:4px;bottom:4px;z-index:999;background:#000c;color:#7f7;font:12px monospace;padding:2px 6px;pointer-events:none';document.body.appendChild(fpsEl)}
function frame(now){if(now-last<FRAME_MIN){requestAnimationFrame(frame);return}
  const rdt=now-last,dt0=Math.min(.05,rdt/1000);last=now;
  if(fpsEl){fpsN++;if(now-fpsT>500){fpsEl.textContent=`${Math.round(fpsN*1000/(now-fpsT))} fps · 품질 ${G3&&G3.quality?Math.round(G3.quality()*100):100}%`;fpsN=0;fpsT=now}}
  DT0=dt0;vTick(Math.min(rdt,100));critStep(now);const dt=dt0*fxScale;
  // palette ease toward target
  const tgt=furnaceTarget();const k=Math.min(1,dt/1.5*3);F.pal=F.pal.map((col,i)=>col.map((v,j)=>lerp(v,tgt[i][j],k)));
  if(G3){if(page==='forge'||focusOn)G3.render(now/1000,dt)}else{drawScene(now/1000,dt);if(focusOn)drawFocus(now/1000,dt)}updEnh();
  uiAcc+=dt;if(uiAcc>.5){uiAcc=0;renderForge();renderSorry();checkListings();if(page==='shop')renderShop();
    if(!document.hidden){if(Date.now()-feedAt>10000)refreshFeed();if(page==='rank'&&Date.now()-rankAt>15000)refreshRank()}}
  requestAnimationFrame(frame)}
renderAll();requestAnimationFrame(frame);

/* ===================== 튜토리얼 (첫 접속) =====================
 * 짧게 6장: 검 → 등급 → 열기 → 장작·풀무 → 물 → 판매·상점.
 * 설명하는 곳만 스포트라이트로 밝히고 나머지는 어둡게, 팝업과 그 자리를 픽셀 선으로 잇는다. */
const sceneToClient=(x,y,w,h)=>{const r=scene.getBoundingClientRect(),bw=G3?G3.W():320,bh=G3?G3.H():180;return{left:r.left+x/bw*r.width,top:r.top+y/bh*r.height,width:w/bw*r.width,height:h/bh*r.height}};
const elRect=id=>{const r=$(id).getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height}};
const unionR=(a,b)=>{const l=Math.min(a.left,b.left),t=Math.min(a.top,b.top);return{left:l,top:t,width:Math.max(a.left+a.width,b.left+b.width)-l,height:Math.max(a.top+a.height,b.top+b.height)-t}};
const TUT=[
  {title:'강화',body:'모루 위 검을 누르면 강화합니다. 성공하면 1강 오르고, 정해진 강에 도달하면 다음 검으로 바뀝니다. 실패하면 유지되거나 1강 떨어지고(+12부터), 강화할 때마다 0.5% 확률로 파괴됩니다.',
    scroll:'scenebox',rect:()=>{if(G3){const [x,y,r]=G3.sw;return sceneToClient(x-r*1.2,y-r*1.2,r*2.4,r*2.4)}return sceneToClient(212,38,68,68)}},
  {title:'현재 단계',body:`큰 숫자가 지금 강입니다. 검 이름 뒤의 로마자는 같은 검 안에서 몇 번째 단계인지 나타냅니다. 최고 단계는 +${MAXS}입니다.`,scroll:'scenebox',rect:()=>unionR(elRect('sceneLvl'),elRect('sceneTierBox'))},
  {title:'화로 열기',body:'화로는 모든 플레이어가 함께 씁니다. 열기가 낮으면 판매가가 오르고, 잔불(열기 20 미만)에서는 파괴가 없고 강화비가 절반이지만 성공률이 낮습니다. 열기가 높으면 맹렬이나 과열이 되어 성공률이 오르고, 과열은 파괴 확률이 2배입니다. 매시 정각부터 5분은 청염입니다.',scroll:'scenebox',rect:()=>elRect('heatG')},
  {title:'열기 올리기',body:`장작(${fmt(B.LOG_PRICE)}G)을 넣으면 연료가 늘어 열기가 천천히 오릅니다. 풀무질은 무료이고 열기가 조금 오릅니다. 이름표나 소품을 누르면 됩니다.`,scroll:'scenebox',rect:()=>unionR(elRect('tagLog'),elRect('tagBellows'))},
  {title:'열기 내리기',body:`물(${fmt(B.WATER_PRICE)}G)을 부으면 열기가 바로 5 내려갑니다. 3분에 한 번 쓸 수 있습니다.`,scroll:'scenebox',rect:()=>elRect('tagWater')},
  {title:'GOLD와 상점',body:'검을 팔면 GOLD를 받습니다(나뭇가지는 팔 수 없습니다). 판매가는 감정 결과에 따라 달라집니다. GOLD로 상점에서 하락 방지 부적과 파괴 방지권을 살 수 있고, 거래 탭에서 다른 플레이어와 검을 사고팔 수 있습니다.',rect:()=>unionR(elRect('sellBtn'),elRect('tab-shop'))},
];
let tutOn=false,tutI=0,tutRaf=0;
const tline=$('tutLine'),tlx=tline.getContext('2d'),TPX=3;
// 튜토리얼 중에는 화면이 스크롤되지 않는다 (휠·터치 스크롤을 막고, 설명할 곳은 엔진이 화면 가운데로 옮긴다)
const blockScroll=e=>{if(tutOn)e.preventDefault()};
$('tut').addEventListener('wheel',blockScroll,{passive:false});$('tut').addEventListener('touchmove',blockScroll,{passive:false});
document.addEventListener('keydown',e=>{if(tutOn&&['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)&&!e.target.closest('button'))e.preventDefault()});
function startTutorial(force){if(tutOn||(!force&&S.tutDone))return;if(focusOn)closeFocus();if(page!=='forge'&&window.location.hash!=='#/forge'){window.location.hash='#/forge'}
  tutOn=true;tutI=0;document.documentElement.classList.add('tutoring');document.body.classList.add('tutoring');$('tut').classList.add('on');showTut();loopTut();setTimeout(()=>$('tutNext').focus({preventScroll:true}),0)}
function endTutorial(){tutOn=false;cancelAnimationFrame(tutRaf);$('tut').classList.remove('on');document.documentElement.classList.remove('tutoring');document.body.classList.remove('tutoring');S.tutDone=true;save();sfx.blip();finishTutorial()}
function showTut(){const st=TUT[tutI],last=tutI===TUT.length-1;$('tutTitle').textContent=st.title;$('tutBody').textContent=st.body;$('tutStep').textContent=`${tutI+1}/${TUT.length}`;$('tutNext').textContent=last?'시작':'다음';
  $('tutSkip').hidden=last;
  // 설명할 곳이 화면 밖이면 가운데로 (장면은 장면 상자째로)
  const sc=st.scroll?$(st.scroll):null;if(sc)sc.scrollIntoView({block:'center',behavior:'instant'});else window.scrollTo(0,0);
  $('tutPop').classList.remove('pop');void $('tutPop').offsetWidth;$('tutPop').classList.add('pop')}
$('tutNext').onclick=()=>{sfx.blip();if(tutI<TUT.length-1){tutI++;showTut()}else endTutorial()};
$('tutSkip').onclick=endTutorial;
document.addEventListener('keydown',e=>{if(!tutOn)return;if(e.key==='Escape'){e.preventDefault();endTutorial()}});
// 픽셀 선: TPX 크기 칸으로 브레젠햄
function pxLine(x0,y0,x1,y1){x0=Math.round(x0/TPX);y0=Math.round(y0/TPX);x1=Math.round(x1/TPX);y1=Math.round(y1/TPX);const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy,n=0;
  for(let k=0;k<2000;k++){if(n++%4<3)tlx.fillRect(x0*TPX,y0*TPX,TPX,TPX);if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}}
function loopTut(){if(!tutOn)return;tutRaf=requestAnimationFrame(loopTut);
  // 화면 크기는 매 프레임 다시 잰다 (창 크기·확대 배율이 바뀌어도 맞게). 손가락 확대 중이면 보이는 영역(visualViewport) 안에 둔다
  const vw=document.documentElement.clientWidth||window.innerWidth,vh=window.innerHeight,st=TUT[tutI];let r;try{r=st.rect()}catch(e){r={left:vw/2-40,top:vh/2-40,width:80,height:80}}
  const V2=window.visualViewport,ox=V2?V2.offsetLeft:0,oy=V2?V2.offsetTop:0,ow=V2?V2.width:vw,oh=V2?V2.height:vh;
  const pad=6,hole=$('tutHole');const L=Math.max(4,r.left-pad),T=Math.max(4,r.top-pad),Wd=Math.max(8,Math.min(vw-8-L,r.width+pad*2)),Ht=Math.max(8,Math.min(vh-8-T,r.height+pad*2));
  hole.style.left=L+'px';hole.style.top=T+'px';hole.style.width=Wd+'px';hole.style.height=Ht+'px';
  // 팝업: 대상 아래에 자리가 있으면 아래, 아니면 위. 가로는 대상 가운데에 맞추고 보이는 영역 안으로
  const pop=$('tutPop'),pw=pop.offsetWidth,ph=pop.offsetHeight,gap=34,top0=oy+8,bot=oy+oh-8;let py=T+Ht+gap+ph>bot?T-gap-ph:T+Ht+gap;if(py<top0)py=Math.max(top0,Math.min(bot-ph,T+Ht+gap));
  const px=Math.max(ox+8,Math.min(ox+ow-pw-8,L+Wd/2-pw/2));pop.style.left=px+'px';pop.style.top=py+'px';
  if(tline.width!==vw||tline.height!==vh){tline.width=vw;tline.height=vh}tlx.clearRect(0,0,vw,vh);
  // 선: 팝업 가장자리(대상 쪽) → 스포트라이트 가장자리
  const above=py<T,ax=Math.max(px+14,Math.min(px+pw-14,L+Wd/2)),ay=above?py+ph:py,bx=L+Wd/2,by=above?T:T+Ht;
  tlx.fillStyle='#0e0d1b';pxLine(ax+TPX,ay+TPX,bx+TPX,by+TPX);tlx.fillStyle='#ffe17d';pxLine(ax,ay,bx,by);
  tlx.fillRect(Math.round(bx/TPX)*TPX-TPX,Math.round(by/TPX)*TPX-TPX,TPX*3,TPX*3);tlx.fillRect(Math.round(ax/TPX)*TPX-TPX,Math.round(ay/TPX)*TPX-TPX,TPX*3,TPX*3)}
function accountReady(){const a=ACCT();$('hudNick').textContent=a?a.nick:'';$('hudNick').title=a?`${a.nick} (${a.sid})`:'';renderAll();setTimeout(()=>startTutorial(false),700)}
// 서버 값이 정답이다. 이 브라우저에 저장돼 있던 골드·검·아이템은 덮어쓴다.
// 거래 내역은 거래 탭을 열 때 읽는다.
function syncMine(d){
  S.gold=d.gold;S.sword=d.sword;S.storage=d.storage;S.items=d.items;S.reached5=d.reached5;S.stats=d.stats;S.listings=d.listings}
function applyServer(d){
  syncMine(d);S.tutDone=d.tutDone;S.trades=[];ready=true;connectFurnace();save();renderAll();refreshPage()}

return { setPage, accountReady, applyServer };
}
