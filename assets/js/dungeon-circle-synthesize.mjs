import {showDungeonDialog,closeDungeonDialog} from './dungeon-ui-transitions.mjs?v=20261023.32';
import {MIN_DUNGEON_POWER,scaleDungeonPower} from './dungeon-magic-knowledge.mjs?v=20261031.268';
export {MIN_DUNGEON_POWER};

// Browser-only auto-synthesized magic circle generator.
// Patterns, spell variations, sigil geometry, and power scaling helpers are pure and CI-testable.
export const SYNTHESIZED_POWER_RATE=0.6;
export const SYNTHESIZED_FONT_FAMILY='"Yuji Mai", "Yu Mincho", Georgia, serif';

export function synthesizedPower(power,rate=SYNTHESIZED_POWER_RATE){
 if(!Number.isFinite(power)||power<=0||!Number.isFinite(rate)||rate<=0||rate>1)throw Error('自動合成魔法陣の威力が不正です。');
 return Math.round(scaleDungeonPower(power)*rate);
}

// Geometry builders for crisp, deterministic sigil polylines in normalized [-1, 1] space.
function regularPolygon(sides,radius=0.86,startDeg=-90,close=true){
 const pts=[];
 for(let i=0;i<sides;i++){
  const a=(startDeg+i*360/sides)*Math.PI/180;
  pts.push([Number((Math.cos(a)*radius).toFixed(4)),Number((Math.sin(a)*radius).toFixed(4))]);
 }
 if(close)pts.push(pts[0].slice());
 return pts;
}
function starPolygon(points,outer=0.92,inner=0.34,startDeg=-90){
 const pts=[];
 for(let i=0;i<points*2;i++){
  const a=(startDeg+i*180/points)*Math.PI/180;
  const r=i%2?inner:outer;
  pts.push([Number((Math.cos(a)*r).toFixed(4)),Number((Math.sin(a)*r).toFixed(4))]);
 }
 pts.push(pts[0].slice());
 return pts;
}
function pentagramStroke(radius=0.92,startDeg=-90){
 const v=regularPolygon(5,radius,startDeg,false);
 return [0,2,4,1,3,0].map(i=>v[i].slice());
}
function circleStroke(cx=0,cy=0,r=0.82,steps=64){
 const pts=[];
 for(let i=0;i<=steps;i++){
  const t=i*Math.PI*2/steps;
  pts.push([Number((cx+Math.cos(t)*r).toFixed(4)),Number((cy+Math.sin(t)*r).toFixed(4))]);
 }
 return pts;
}
function cloudStroke(steps=96){
 // Soft asymmetric rounded bubble contour inspired by the support test fixture.
 const pts=[];
 for(let i=0;i<=steps;i++){
  const t=i*Math.PI*2/steps;
  const r=0.72+0.075*Math.cos(2*t-0.5)+0.055*Math.sin(3*t+0.4)+0.03*Math.cos(5*t);
  pts.push([Number((Math.cos(t)*r).toFixed(4)),Number((Math.sin(t)*r).toFixed(4))]);
 }
 return pts;
}
function radialRays(angles,innerR=0.22,outerR=0.88){
 return angles.map((deg,i)=>{
  const a=deg*Math.PI/180;
  const end=Array.isArray(outerR)?outerR[i%outerR.length]:outerR;
  const start=Array.isArray(innerR)?innerR[i%innerR.length]:innerR;
  return [
   [Number((Math.cos(a)*start).toFixed(4)),Number((Math.sin(a)*start).toFixed(4))],
   [Number((Math.cos(a)*end).toFixed(4)),Number((Math.sin(a)*end).toFixed(4))]
  ];
 });
}
function quadraticPts(p0,p1,p2,steps=10){
 const out=[];
 for(let i=1;i<=steps;i++){
  const t=i/steps,u=1-t;
  out.push([
   Number((u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0]).toFixed(4)),
   Number((u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]).toFixed(4))
  ]);
 }
 return out;
}
function shieldStroke(){
 const topL=[-0.56,-0.74],topC=[0,-0.92],topR=[0.56,-0.74];
 const midR=[0.50,-0.02],bot=[0,0.88],midL=[-0.50,-0.02];
 return [
  topL,
  ...quadraticPts(topL,topC,topR,8),
  midR,
  ...quadraticPts(midR,[0.42,0.56],bot,8),
  ...quadraticPts(bot,[-0.42,0.56],midL,8),
  topL.slice()
 ];
}

// Six outer/inner circle styling patterns.
// Outer rims stay near 0.43 (86% diameter) with inner/outer ratios in 0.71..0.75
// so detectClosedPathsJs tracks them reliably without competing outer rings.
export const CIRCLE_PATTERNS=Object.freeze([
 Object.freeze({
  id:'classic',
  label:'古典墨輪',
  outerRadius:0.430,
  innerRadius:0.312,
  outerWidth:0.0062,
  innerWidth:0.0094,
  inkColor:'#241b15',
  accentColor:'#4a3829',
  wobbleAmp:0.00052,
  wobbleFreqA:17,
  wobbleFreqB:41,
  startAngleDeg:-90,
  fontScale:0.56,
  ornament:'none',
  sigilWidth:0.0115
 }),
 Object.freeze({
  id:'bold-seal',
  label:'重厚印章',
  outerRadius:0.428,
  innerRadius:0.308,
  outerWidth:0.0082,
  innerWidth:0.0108,
  inkColor:'#1d1714',
  accentColor:'#3d2f24',
  wobbleAmp:0.00038,
  wobbleFreqA:13,
  wobbleFreqB:29,
  startAngleDeg:-110,
  fontScale:0.55,
  ornament:'corner-marks',
  sigilWidth:0.0128
 }),
 Object.freeze({
  id:'iron-gall',
  label:'鉄胆古筆',
  outerRadius:0.432,
  innerRadius:0.316,
  outerWidth:0.0060,
  innerWidth:0.0088,
  inkColor:'#2d2016',
  accentColor:'#59412b',
  wobbleAmp:0.00068,
  wobbleFreqA:19,
  wobbleFreqB:47,
  startAngleDeg:-75,
  fontScale:0.56,
  ornament:'radial-ticks',
  sigilWidth:0.0112
 }),
 Object.freeze({
  id:'astral-dots',
  label:'星点紋章',
  outerRadius:0.426,
  innerRadius:0.314,
  outerWidth:0.0064,
  innerWidth:0.0090,
  inkColor:'#182236',
  accentColor:'#2d3f5e',
  wobbleAmp:0.00044,
  wobbleFreqA:23,
  wobbleFreqB:53,
  startAngleDeg:-95,
  fontScale:0.57,
  ornament:'outer-dots',
  sigilWidth:0.0118
 }),
 Object.freeze({
  id:'crimson-quill',
  label:'深朱羽筆',
  outerRadius:0.434,
  innerRadius:0.310,
  outerWidth:0.0066,
  innerWidth:0.0096,
  inkColor:'#381515',
  accentColor:'#632a24',
  wobbleAmp:0.00058,
  wobbleFreqA:15,
  wobbleFreqB:37,
  startAngleDeg:-120,
  fontScale:0.55,
  ornament:'cardinal-diamonds',
  sigilWidth:0.0120
 }),
 Object.freeze({
  id:'ancient-scroll',
  label:'蒼墨写本',
  outerRadius:0.422,
  innerRadius:0.305,
  outerWidth:0.0068,
  innerWidth:0.0092,
  inkColor:'#192b24',
  accentColor:'#2e4d41',
  wobbleAmp:0.00048,
  wobbleFreqA:21,
  wobbleFreqB:43,
  startAngleDeg:-85,
  fontScale:0.55,
  ornament:'outer-ticks-dots',
  sigilWidth:0.0116
 })
]);

// 7 aspects x 4 variations = 28 English incantations (fixed 4 unique words each).
// Crafted to align cleanly with AttributeScoringCore descriptions and avoid all forbidden lexicon words.
export const SPELL_VARIATIONS=Object.freeze([
 // flame
 Object.freeze({id:'flame-1',attribute:'flame',text:'BLAZING FLAME BURN HEAT'}),
 Object.freeze({id:'flame-2',attribute:'flame',text:'CRIMSON FIRE IGNITE INFERNO'}),
 Object.freeze({id:'flame-3',attribute:'flame',text:'RISING EMBER BLAZE FIRE'}),
 Object.freeze({id:'flame-4',attribute:'flame',text:'MOLTEN FLARE SCORCH WILDFIRE'}),
 // bolt
 Object.freeze({id:'bolt-1',attribute:'bolt',text:'FLASHING LIGHTNING THUNDER BOLT'}),
 Object.freeze({id:'bolt-2',attribute:'bolt',text:'ELECTRIC SPARK SUDDEN SHOCK'}),
 Object.freeze({id:'bolt-3',attribute:'bolt',text:'THUNDERBOLT SURGE PLASMA ENERGY'}),
 Object.freeze({id:'bolt-4',attribute:'bolt',text:'BRIGHT VOLTAGE RAPID CURRENT'}),
 // aqua
 Object.freeze({id:'aqua-1',attribute:'aqua',text:'FLOWING WATER GENTLE RAIN'}),
 Object.freeze({id:'aqua-2',attribute:'aqua',text:'DEEP OCEAN WAVE CALM'}),
 Object.freeze({id:'aqua-3',attribute:'aqua',text:'CLEAR RIVER STREAM FLOOD'}),
 Object.freeze({id:'aqua-4',attribute:'aqua',text:'FALLING FROST MIST SEA'}),
 // gravity
 Object.freeze({id:'gravity-1',attribute:'gravity',text:'HEAVY GRAVITY WEIGHT EARTH'}),
 Object.freeze({id:'gravity-2',attribute:'gravity',text:'FALLING MASS STELLAR ORBIT'}),
 Object.freeze({id:'gravity-3',attribute:'gravity',text:'SOLID STONE FORCE GROUND'}),
 Object.freeze({id:'gravity-4',attribute:'gravity',text:'COSMIC ATTRACTION METEOR PULL'}),
 // storm
 Object.freeze({id:'storm-1',attribute:'storm',text:'RAGING STORM WIND SKY'}),
 Object.freeze({id:'storm-2',attribute:'storm',text:'SWIRLING TEMPEST GALE RAIN'}),
 Object.freeze({id:'storm-3',attribute:'storm',text:'WILD CYCLONE CLOUD THUNDER'}),
 Object.freeze({id:'storm-4',attribute:'storm',text:'HURRICANE GUST WHIRLWIND AIR'}),
 // law
 Object.freeze({id:'law-1',attribute:'law',text:'SACRED ORDER BINDING LAW'}),
 Object.freeze({id:'law-2',attribute:'law',text:'DIVINE JUSTICE PURE BALANCE'}),
 Object.freeze({id:'law-3',attribute:'law',text:'HOLY CONTRACT TRUE JUDGMENT'}),
 Object.freeze({id:'law-4',attribute:'law',text:'RADIANT RULE PROTECT ORDER'}),
 // chaos
 Object.freeze({id:'chaos-1',attribute:'chaos',text:'WILD CHAOS DISORDER NOISE'}),
 Object.freeze({id:'chaos-2',attribute:'chaos',text:'TWIST REALITY RANDOM MADNESS'}),
 Object.freeze({id:'chaos-3',attribute:'chaos',text:'BREAK RULE PURE ENTROPY'}),
 Object.freeze({id:'chaos-4',attribute:'chaos',text:'FORBIDDEN CURSE DARK CONFUSION'})
]);

// 4 roles x 4 designs = 16 sigils in normalized [-1, 1] coordinates.
// Scaled strictly inside innerRadius * 0.86 so closed shapes never touch the inner boundary.
export const SIGIL_DESIGNS=Object.freeze([
 // attack: sharp stars, intersecting acute polygons, spear silhouette
 Object.freeze({
  id:'attack-hexagram',
  role:'attack',
  strokes:Object.freeze([
   regularPolygon(3,0.90,-90,true),
   regularPolygon(3,0.90,90,true)
  ])
 }),
 Object.freeze({
  id:'attack-pentagram',
  role:'attack',
  strokes:Object.freeze([
   pentagramStroke(0.92,-90)
  ])
 }),
 Object.freeze({
  id:'attack-octastar',
  role:'attack',
  strokes:Object.freeze([
   starPolygon(8,0.94,0.38,-78)
  ])
 }),
 Object.freeze({
  id:'attack-spear',
  role:'attack',
  strokes:Object.freeze([
   [[0,-0.92],[0.58,-0.02],[0.24,-0.02],[0.24,0.84],[-0.24,0.84],[-0.24,-0.02],[-0.58,-0.02],[0,-0.92]]
  ])
 }),
 // defense: broad polygons and shields
 Object.freeze({
  id:'defense-hexagon',
  role:'defense',
  strokes:Object.freeze([
   regularPolygon(6,0.86,-90,true)
  ])
 }),
 Object.freeze({
  id:'defense-shield',
  role:'defense',
  strokes:Object.freeze([
   shieldStroke(),
   [[0,-0.68],[0,0.68]]
  ])
 }),
 Object.freeze({
  id:'defense-pentagon',
  role:'defense',
  strokes:Object.freeze([
   regularPolygon(5,0.86,-90,true)
  ])
 }),
 Object.freeze({
  id:'defense-hex-cross',
  role:'defense',
  strokes:Object.freeze([
   regularPolygon(6,0.86,-60,true),
   [[0,-0.56],[0,0.56]],
   [[-0.48,0],[0.48,0]]
  ])
 }),
 // support: smooth circles and rounded cloud
 Object.freeze({
  id:'support-circle-cross',
  role:'support',
  strokes:Object.freeze([
   circleStroke(0,0,0.82,64),
   [[0,-0.66],[0,0.66]],
   [[-0.66,0],[0.66,0]]
  ])
 }),
 Object.freeze({
  id:'support-double-ring',
  role:'support',
  strokes:Object.freeze([
   circleStroke(0,0,0.84,64),
   circleStroke(0,0,0.46,48)
  ])
 }),
 Object.freeze({
  id:'support-cloud',
  role:'support',
  strokes:Object.freeze([
   cloudStroke(96)
  ])
 }),
 Object.freeze({
  id:'support-tri-seal',
  role:'support',
  strokes:Object.freeze([
   circleStroke(0,0,0.88,64),
   circleStroke(0,-0.32,0.30,36),
   circleStroke(-0.30,0.24,0.28,36),
   circleStroke(0.30,0.24,0.28,36)
  ])
 }),
 // debuff: open disconnected straight lines & crossing arrows
 Object.freeze({
  id:'debuff-eight-rays',
  role:'debuff',
  strokes:Object.freeze(radialRays([8,53,98,143,188,233,278,323],0.16,[0.86,0.66,0.90,0.70,0.84,0.64,0.88,0.72]))
 }),
 Object.freeze({
  id:'debuff-cross-arrows',
  role:'debuff',
  strokes:Object.freeze([
   [[-0.86,-0.22],[0.86,-0.22]],
   [[-0.86,-0.22],[-0.68,-0.38]],
   [[-0.86,-0.22],[-0.68,-0.06]],
   [[0.86,-0.22],[0.68,-0.38]],
   [[0.86,-0.22],[0.68,-0.06]],
   [[0,-0.80],[0,0.84]],
   [[0,0.84],[-0.16,0.64]],
   [[0,0.84],[0.16,0.64]],
   [[0,-0.22],[-0.70,0.68]],
   [[0,-0.22],[0.70,0.68]]
  ])
 }),
 Object.freeze({
  id:'debuff-z-rune',
  role:'debuff',
  strokes:Object.freeze([
   [[-0.58,-0.62],[0.58,-0.62],[-0.58,0.62],[0.58,0.62]],
   [[-0.82,-0.16],[-0.34,0.32]],
   [[0.82,0.16],[0.34,-0.32]]
  ])
 }),
 Object.freeze({
  id:'debuff-six-spokes',
  role:'debuff',
  strokes:Object.freeze([
   ...radialRays([-90,-30,30,90,150,210],0.26,[0.88,0.74,0.86,0.78,0.86,0.74]),
   [[-0.36,-0.66],[0,-0.28],[0.36,-0.66]]
  ])
 })
]);

function pick(list,random){
 const value=Number(random());
 const safe=Number.isFinite(value)?Math.max(0,Math.min(0.999999999,value)):0;
 return list[Math.floor(safe*list.length)];
}

export function createSynthesisRecipe(random=Math.random,previous=null){
 let pattern,spell,sigil,recipeId;
 for(let attempt=0;attempt<12;attempt++){
  pattern=pick(CIRCLE_PATTERNS,random);
  spell=pick(SPELL_VARIATIONS,random);
  sigil=pick(SIGIL_DESIGNS,random);
  recipeId=pattern.id+'|'+spell.id+'|'+sigil.id;
  if(!previous||recipeId!==previous.recipeId)break;
 }
 const rawSeed=Number(random());
 const seed=Math.floor((Number.isFinite(rawSeed)?Math.abs(rawSeed):0.5)*1e9)%2147483647||1;
 return {pattern,spell,sigil,seed,recipeId};
}

function makeRng(seed){
 let s=(seed>>>0)||263119;
 return ()=>{
  s=(Math.imul(s,1664525)+1013904223)>>>0;
  return s/4294967296;
 };
}

// Deterministic warm parchment fallback matching dungeon-circle-draw.mjs.
function paintParchment(ctx,size,seed=263119){
 ctx.fillStyle='#f2e4c6';ctx.fillRect(0,0,size,size);
 const light=ctx.createRadialGradient(size*.38,size*.28,size*.06,size*.51,size*.55,size*.78);
 light.addColorStop(0,'rgba(255,252,235,.62)');
 light.addColorStop(1,'rgba(166,122,73,.13)');
 ctx.fillStyle=light;ctx.fillRect(0,0,size,size);
 const rand=makeRng(seed);
 for(let i=0;i<Math.round(size*1.3);i++){
  const x=rand()*size,y=rand()*size;
  ctx.fillStyle=i%3===0?'rgba(115,77,40,.11)':'rgba(255,252,238,.24)';
  ctx.fillRect(x,y,Math.max(.6,size*.0013)*(.4+rand()),Math.max(.5,size*.0009)*(.4+rand()));
 }
}

function brushCircle(ctx,size,radius,width,pattern){
 const steps=240,center=size/2,rad=size*radius;
 ctx.beginPath();
 for(let i=0;i<=steps;i++){
  const t=i*Math.PI*2/steps;
  const waviness=(Math.sin(t*pattern.wobbleFreqA+2)+Math.sin(t*pattern.wobbleFreqB-1)*.5)*size*pattern.wobbleAmp;
  const x=center+(rad+waviness)*Math.cos(t),y=center+(rad+waviness)*Math.sin(t);
  if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
 }
 ctx.closePath();ctx.lineCap='round';ctx.lineJoin='round';
 ctx.lineWidth=size*width;
 ctx.globalAlpha=.92;ctx.strokeStyle=pattern.inkColor;ctx.stroke();
 ctx.globalAlpha=.16;ctx.strokeStyle=pattern.accentColor;ctx.lineWidth=size*width*.68;ctx.stroke();
 ctx.globalAlpha=1;
}

function paintOrnaments(ctx,size,pattern){
 const c=size/2,outer=size*pattern.outerRadius;
 ctx.strokeStyle=pattern.accentColor;ctx.fillStyle=pattern.accentColor;
 ctx.lineCap='round';ctx.lineJoin='round';
 if(pattern.ornament==='radial-ticks'||pattern.ornament==='outer-ticks-dots'){
  const count=pattern.ornament==='radial-ticks'?24:16;
  ctx.globalAlpha=.72;ctx.lineWidth=Math.max(1,size*.0032);
  for(let i=0;i<count;i++){
   const t=i*Math.PI*2/count;
   const r0=outer+size*.018,r1=outer+size*(i%2===0?.036:.026);
   ctx.beginPath();
   ctx.moveTo(c+r0*Math.cos(t),c+r0*Math.sin(t));
   ctx.lineTo(c+r1*Math.cos(t),c+r1*Math.sin(t));
   ctx.stroke();
  }
  if(pattern.ornament==='outer-ticks-dots'){
   for(let i=0;i<count;i++){
    const t=(i+.5)*Math.PI*2/count,r=outer+size*.026;
    ctx.beginPath();ctx.arc(c+r*Math.cos(t),c+r*Math.sin(t),Math.max(1.2,size*.0045),0,Math.PI*2);ctx.fill();
   }
  }
  ctx.globalAlpha=1;
 }else if(pattern.ornament==='outer-dots'){
  ctx.globalAlpha=.72;
  for(let i=0;i<36;i++){
   const t=i*Math.PI*2/36,r=outer+size*.024;
   ctx.beginPath();ctx.arc(c+r*Math.cos(t),c+r*Math.sin(t),Math.max(1.2,size*(i%3===0?.0055:.0032)),0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
 }else if(pattern.ornament==='cardinal-diamonds'){
  ctx.globalAlpha=.76;
  const d=size*.016,r=outer+size*.034;
  for(let i=0;i<4;i++){
   const t=i*Math.PI/2,px=c+r*Math.cos(t),py=c+r*Math.sin(t);
   ctx.beginPath();ctx.moveTo(px,py-d);ctx.lineTo(px+d*.7,py);ctx.lineTo(px,py+d);ctx.lineTo(px-d*.7,py);ctx.closePath();ctx.fill();
  }
  ctx.globalAlpha=1;
 }else if(pattern.ornament==='corner-marks'){
  ctx.globalAlpha=.55;ctx.lineWidth=Math.max(1.2,size*.004);
  const pad=size*.065,arm=size*.075;
  const corners=[[pad,pad,1,1],[size-pad,pad,-1,1],[size-pad,size-pad,-1,-1],[pad,size-pad,1,-1]];
  for(const [x,y,dx,dy] of corners){
   ctx.beginPath();ctx.moveTo(x,y+dy*arm);ctx.lineTo(x,y);ctx.lineTo(x+dx*arm,y);ctx.stroke();
  }
  ctx.globalAlpha=1;
 }
}

function strokePolyline(ctx,points,transform,width,color){
 if(!points.length)return;
 ctx.beginPath();
 const p0=transform(points[0]);
 ctx.moveTo(p0.x,p0.y);
 for(let i=1;i<points.length;i++){
  const p=transform(points[i]);
  ctx.lineTo(p.x,p.y);
 }
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
 ctx.stroke();
}

function paintBrushStroke(ctx,points,transform,width,pattern){
 if(!points.length)return;
 ctx.globalAlpha=.92;
 strokePolyline(ctx,points,transform,width,pattern.inkColor);
 ctx.globalAlpha=.16;
 const jittered=points.map((p,i)=>{
  const q=transform(p),n=width*.14;
  return [q.x+Math.sin(i*2.71+p[0]*13)*n,q.y+Math.cos(i*2.37+p[1]*9)*n];
 });
 strokePolyline(ctx,jittered,q=>({x:q[0],y:q[1]}),width*.42,pattern.accentColor);
 ctx.globalAlpha=1;
}

function paintRingSpell(ctx,size,pattern,spellText,seed){
 const text=String(spellText||'').trim();
 if(!text)return;
 const c=size/2;
 const bandWidth=(pattern.outerRadius-pattern.innerRadius)*size;
 const ringRadius=((pattern.outerRadius+pattern.innerRadius)/2)*size;
 const fontSize=bandWidth*pattern.fontScale;
 ctx.font='400 '+fontSize.toFixed(2)+'px '+SYNTHESIZED_FONT_FAMILY;
 ctx.fillStyle=pattern.inkColor;
 ctx.textAlign='center';
 ctx.textBaseline='middle';
 const chars=[...text];
 const widths=chars.map(ch=>{
  if(ch===' ')return fontSize*.52;
  const m=ctx.measureText?.(ch)?.width;
  return Number.isFinite(m)&&m>0?m:fontSize*.64;
 });
 const gap=fontSize*.07;
 const totalAdvance=widths.reduce((sum,w)=>sum+w+gap,0);
 const maxArc=Math.PI*2*ringRadius*.90;
 const scale=totalAdvance>maxArc?maxArc/totalAdvance:1;
 const rand=makeRng(seed^0x5a5a5a);
 let cursor=-totalAdvance*scale/2;
 const startRad=pattern.startAngleDeg*Math.PI/180;
 for(let i=0;i<chars.length;i++){
  const step=(widths[i]+gap)*scale;
  const centerArc=cursor+step/2;
  cursor+=step;
  const ch=chars[i];
  if(ch===' ')continue;
  const angle=startRad+centerArc/ringRadius;
  const rJitter=(rand()-.5)*bandWidth*.035;
  const rotJitter=(rand()-.5)*.045;
  const r=ringRadius+rJitter;
  const x=c+Math.cos(angle)*r,y=c+Math.sin(angle)*r;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle+Math.PI/2+rotJitter);
  ctx.globalAlpha=.93;
  ctx.fillText(ch,0,0);
  ctx.restore();
 }
 ctx.globalAlpha=1;
}

export function paintSynthesizedCircle(canvas,recipe,{size=512,parchmentImage=null}={}){
 if(!recipe?.pattern||!recipe?.spell||!recipe?.sigil)throw Error('自動合成レシピが不正です。');
 if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size;}
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('魔法陣を描画できません。');
 ctx.clearRect(0,0,size,size);
 if(parchmentImage?.naturalWidth>0)ctx.drawImage(parchmentImage,0,0,size,size);
 else paintParchment(ctx,size,recipe.seed);
 const {pattern,spell,sigil,seed}=recipe;
 paintOrnaments(ctx,size,pattern);
 brushCircle(ctx,size,pattern.outerRadius,pattern.outerWidth,pattern);
 brushCircle(ctx,size,pattern.innerRadius,pattern.innerWidth,pattern);
 paintRingSpell(ctx,size,pattern,spell.text,seed);
 // Scale sigil strictly within 86% of the inner ring so closed shapes never clip the boundary.
 const sigilScale=pattern.innerRadius*.86*size;
 const transform=([x,y])=>({x:size/2+x*sigilScale,y:size/2+y*sigilScale});
 const strokeWidth=size*pattern.sigilWidth;
 for(const stroke of sigil.strokes){
  paintBrushStroke(ctx,stroke,transform,strokeWidth,pattern);
 }
}

function loadYujiMai(text){
 if(typeof document==='undefined'||typeof document.fonts?.load!=='function')return Promise.resolve();
 const load=Promise.resolve().then(()=>document.fonts.load('64px "Yuji Mai"',String(text||''))).catch(()=>{});
 const timeout=new Promise(resolve=>setTimeout(resolve,2500));
 return Promise.race([load,timeout]);
}

function canvasBlob(canvas,type,quality){
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size?resolve(blob):reject(Error('魔法陣画像を作成できません。')),type,quality));
}

export function initCircleSynthesizer(doc,{onSave}={}){
 const get=id=>doc.getElementById(id);
 const dialog=get('circleSynthesizeDialog');
 const preview=get('circleSynthesizePreview');
 const status=get('circleSynthesizeStatus');
 const closeBtn=get('circleSynthesizeClose');
 const shuffleBtn=get('circleSynthesizeShuffle');
 const confirmBtn=get('circleSynthesizeConfirm');
 const parchment=get('circleDrawingParchment');
 let recipe=createSynthesisRecipe();
 let busy=false,previousFocus=null,fontToken=0;

 const message=text=>{status.textContent=text;};
 function syncButtons(){
  closeBtn.disabled=busy;
  shuffleBtn.disabled=busy;
  confirmBtn.disabled=busy;
  confirmBtn.textContent=busy?'登録中…':'決定';
 }
 function repaint(){
  paintSynthesizedCircle(preview,recipe,{size:512,parchmentImage:parchment});
  syncButtons();
 }
 function refreshFont(){
  const token=++fontToken;
  const text=recipe.spell.text;
  void loadYujiMai(text).then(()=>{
   if(token===fontToken&&dialog.open)repaint();
  });
 }
 parchment.addEventListener('load',()=>{if(dialog.open)repaint();});
 parchment.addEventListener('error',()=>{if(dialog.open)message('羊皮紙の背景画像を読み込めませんでした。');});

 function shuffle(){
  if(busy)return;
  recipe=createSynthesisRecipe(Math.random,recipe);
  message('');
  repaint();
  refreshFont();
 }
 async function confirm(){
  if(busy)return;
  busy=true;message('魔法陣を封印しています…');syncButtons();
  try{
   await loadYujiMai(recipe.spell.text);
   if(typeof parchment.decode==='function')await parchment.decode();
   if(!(parchment.naturalWidth>0))throw Error('羊皮紙の背景画像を読み込めませんでした。');
   const canvas=doc.createElement('canvas');
   paintSynthesizedCircle(canvas,recipe,{size:1024,parchmentImage:parchment});
   const image=await canvasBlob(canvas,'image/jpeg',.92);
   closeDungeonDialog(dialog);
   await onSave(image);
  }catch(error){
   message('登録できませんでした：'+String(error?.message||error));
  }finally{
   busy=false;syncButtons();
  }
 }
 function close(){
  if(busy||!dialog.open)return;
  closeDungeonDialog(dialog);
 }
 closeBtn.addEventListener('click',close);
 shuffleBtn.addEventListener('click',shuffle);
 confirmBtn.addEventListener('click',()=>void confirm());
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',()=>{previousFocus?.focus?.();});

 function present(){
  busy=false;message('');
  if(!dialog.open)showDungeonDialog(dialog);
  repaint();
  confirmBtn.focus();
  refreshFont();
 }
 return {
  open(){
   recipe=createSynthesisRecipe(Math.random,recipe);
   previousFocus=doc.activeElement;
   present();
  },
  // Analysis cancellation retains the current synthesized circle.
  resume(){present();}
 };
}
