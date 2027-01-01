import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {PLAYER_AVATARS,DEFAULT_PLAYER_AVATAR_ID,normalizePlayerAvatarId,createDefaultHd2dConfig,HD2D_CONFIG,PLAYER_MIRROR_ENEMIES,getPlayerMirrorVariant} from '../assets/js/dungeon-hd2d-config.mjs';
import {createHd2dAnimator,computeFrameDurations,chooseNextAttack} from '../assets/js/dungeon-hd2d-animator.mjs';
import {createHd2dStageRenderer,computeCharacterMotion} from '../assets/js/dungeon-hd2d-renderer.mjs';
import * as G from '../assets/js/dungeon-core.mjs';

// 1. Config & avatar defaults
assert.equal(PLAYER_AVATARS.length,16,'all 16 player classes/genders are registered');
assert.equal(DEFAULT_PLAYER_AVATAR_ID,'PC_WIZARD_M');
assert.equal(normalizePlayerAvatarId('PC_PALADIN_F'),'PC_PALADIN_F');
assert.equal(normalizePlayerAvatarId('INVALID_ID'),'PC_WIZARD_M');
assert.equal(HD2D_CONFIG.animation.attackLungePx,0,'attack horizontal slide is temporarily disabled');
assert.equal(HD2D_CONFIG.animation.fatalAttackSpeed,3.0,'fatal enemy attack fast-forwards at 3x');
assert.equal(typeof HD2D_CONFIG.statusBadgeGapPct,'number','statusBadgeGapPct is defined');
for(const role of ['attack','basic','support','defense','debuff','buff']){
 assert.ok(HD2D_CONFIG.animation.attackTriggerRoles.includes(role),'attackTriggerRoles includes '+role);
}

// Headless renderer preload API safety check
const headlessStage=createHd2dStageRenderer({canvas:{getContext:()=>null,width:0,height:0},manifest:{players:{},enemies:{},fogColors:{}},animator:createHd2dAnimator({players:{},enemies:{}})});
assert.equal(typeof headlessStage.preloadEnemy,'function');
assert.equal(typeof headlessStage.waitForEnemyReady,'function');
assert.equal(typeof headlessStage.prepareFatalDefeat,'function');
headlessStage.preloadEnemy('foe_l001_1');
headlessStage.preloadEnemy('foe_l001_2',{idleOnly:true});
headlessStage.preloadBattle(1,'PC_WIZARD_M','foe_l001_1',['foe_l001_2',{id:'foe_l001_3',idleOnly:true}]);
await headlessStage.waitForEnemyReady(50);

// 2. Non-repeating attack selection
assert.equal(chooseNextAttack(['attack'],'attack',()=>0.5),'attack','single attack may repeat');
for(let i=0;i<50;i++){
 const pick=chooseNextAttack(['attack','attack2','attack3'],'attack2',()=>Math.random());
 assert.notEqual(pick,'attack2','multi-attack never repeats previous variant');
 assert.ok(['attack','attack2','attack3'].includes(pick));
}
assert.equal(chooseNextAttack(['attack','attack2'],'attack',()=>0),'attack2','2-variant toggles');
assert.equal(chooseNextAttack(['attack','attack2'],'attack2',()=>0.99),'attack','2-variant toggles back');

// 3. Speed & totalDurationMs customization
const curlDurations=computeFrameDurations({f:4,d:[150,150,150,750]},{totalDurationMs:500},1.0);
assert.equal(curlDurations.length,4);
const curlSum=curlDurations.reduce((a,b)=>a+b,0);
assert.ok(Math.abs(curlSum-500)<0.01,'totalDurationMs scales array delays proportionally');
assert.ok(curlDurations[3]>curlDurations[0]*4,'relative hold on final curl frame is preserved');
const fastDurations=computeFrameDurations({f:8,d:100},{totalDurationMs:400},2.0);
assert.ok(Math.abs(fastDurations.reduce((a,b)=>a+b,0)-200)<0.01,'globalSpeed=2.0 halves total duration');

// 4. Animator state machine rules
const mockManifest={
 players:{
  PC_WIZARD_M:{
   fw:240,fh:210,bbox:[48,33,111,139],
   attacks:['attack','attack2','attack3'],
   motions:{idle:{f:8,d:120},attack:{f:8,d:100},attack2:{f:8,d:100},attack3:{f:8,d:100},defeat_kneel:{f:8,d:150},defeat_permadeath:{f:8,d:150}}
  }
 },
 enemies:{
  foe_l001_1:{
   size:'小',fw:200,fh:200,bbox:[50,70,150,140],
   attacks:['attack'],
   motions:{idle:{f:8,d:120},attack:{f:8,d:100},defeat:{f:8,d:150}}
  },
  boss_l100:{
   size:'ボス',fw:256,fh:256,bbox:[40,30,210,196],
   attacks:['attack','attack2','attack3'],
   motions:{idle:{f:8,d:120},attack:{f:8,d:100},attack2:{f:8,d:100},attack3:{f:8,d:100},defeat_suffer:{f:8,d:150},defeat_suffer_loop:{f:8,d:150},defeat_curl:{f:4,d:[150,150,150,750]},defeat_spread:{f:8,d:150}}
  }
 }
};

const cfg=createDefaultHd2dConfig();
const anim=createHd2dAnimator(mockManifest,cfg);
anim.setCharacter('hero','PC_WIZARD_M');
anim.setCharacter('enemy','foe_l001_1');

// Idle loops
assert.equal(anim.snapshot('hero').motion,'idle');
anim.advance(10000);
assert.equal(anim.snapshot('hero').motion,'idle');
assert.equal(anim.snapshot('hero').finished,false);

// Attack plays once then returns to idle, never repeating immediately
const a1=anim.triggerAttack('hero',()=>0);
const s1=anim.snapshot('hero');
assert.equal(s1.motion,a1);
anim.advance(559);
assert.equal(anim.snapshot('hero').motion,a1,'still playing right before end');
anim.advance(10);
assert.equal(anim.snapshot('hero').motion,'idle','returns to idle when attack finishes');
const a2=anim.triggerAttack('hero',()=>0);
assert.notEqual(a2,a1,'second consecutive attack differs from first');

// Buffered pre-input attack chaining at 308ms: fast-forward drain + compress next head 1/3
anim.resetToIdle('hero');
const c1=anim.triggerAttack('hero',()=>0);
anim.advance(308);
const c2=anim.triggerAttack('hero',()=>0);
assert.notEqual(c2,c1,'chained attack picks different variant');
assert.equal(anim.snapshot('hero').motion,c1,'does not hard-cut current attack on trigger');
let sawIdleBetween=false,transitionedAt=null,idleReturnedAt=null,seenC1Frames=new Set();
for(let t=16;t<=700;t+=16){
 anim.advance(16);
 const snap=anim.snapshot('hero');
 if(snap.motion===c1)seenC1Frames.add(snap.frameIndex);
 if(snap.motion===c2&&transitionedAt===null)transitionedAt=t;
 if(snap.motion==='idle'){
  if(transitionedAt===null)sawIdleBetween=true;
  else if(idleReturnedAt===null)idleReturnedAt=t;
 }
}
assert.equal(sawIdleBetween,false,'no idle flicker between drained attack and chained attack');
assert.ok(seenC1Frames.size>=2,'drains through remaining frames of first attack');
assert.ok(transitionedAt!==null&&transitionedAt<=110,'drain finishes within ~84-110ms window');
assert.ok(idleReturnedAt!==null&&Math.abs(idleReturnedAt-560)<=20,'total chained window aligns cleanly with ~560ms (got '+idleReturnedAt+')');

// 3 consecutive pre-input attacks at 308ms intervals stay drift-free and never repeat variants
anim.resetToIdle('hero');
let prevVar=anim.triggerAttack('hero',()=>0);
for(let k=0;k<3;k++){
 anim.advance(308);
 const nextVar=anim.triggerAttack('hero',()=>0.5);
 assert.notEqual(nextVar,prevVar,'consecutive chained attack differs');
 prevVar=nextVar;
}
anim.advance(900);
assert.equal(anim.snapshot('hero').motion,'idle','chained sequence settles cleanly back to idle');

// Defeat during active drain immediately cancels queued attack
anim.resetToIdle('hero');
anim.triggerAttack('hero',()=>0);
anim.advance(308);
anim.triggerAttack('hero',()=>0);
anim.triggerDefeat('hero',{permadeath:false});
assert.equal(anim.snapshot('hero').motion,'defeat_kneel','defeat cancels active drain immediately');
anim.advance(300);
assert.equal(anim.snapshot('hero').motion,'defeat_kneel','queued attack never overrides defeat');

// Hero casual vs permadeath defeat holds last frame
anim.triggerDefeat('hero',{permadeath:false});
assert.equal(anim.snapshot('hero').motion,'defeat_kneel');
anim.advance(5000);
assert.equal(anim.snapshot('hero').motion,'defeat_kneel');
assert.equal(anim.snapshot('hero').frameIndex,7,'holds final frame');
assert.equal(anim.snapshot('hero').finished,true);

anim.resetToIdle('hero');
anim.triggerDefeat('hero',{permadeath:true});
assert.equal(anim.snapshot('hero').motion,'defeat_permadeath');
anim.advance(5000);
assert.equal(anim.snapshot('hero').frameIndex,7);

// Hit-stop freezes animation clock
anim.resetToIdle('hero');
const beforeStop=anim.snapshot('hero').elapsedMs;
anim.advance(110,{hitStop:true});
assert.equal(anim.snapshot('hero').elapsedMs,beforeStop,'hit-stop freezes motion time');

// 100F boss staged defeat
anim.setCharacter('enemy','boss_l100');
anim.triggerDefeat('enemy',{bossTier:'final'});
assert.equal(anim.snapshot('enemy').motion,'defeat_suffer');
assert.equal(anim.snapshot('enemy').visible,true);
anim.advance(800);
assert.equal(anim.snapshot('enemy').motion,'defeat_suffer_loop');
anim.advance(700); // 1500ms
assert.equal(anim.snapshot('enemy').motion,'defeat_curl');
assert.equal(anim.snapshot('enemy').frameCount,4);
anim.advance(500); // 2000ms
assert.equal(anim.snapshot('enemy').motion,'defeat_spread');
anim.advance(900); // 2900ms
assert.equal(anim.snapshot('enemy').visible,false,'boss_l100 hides under whiteout after spread');

// 5. Real manifest & on-disk assets integrity
const manifest=JSON.parse(await readFile(new URL('../assets/data/dungeon-hd2d-manifest.json',import.meta.url),'utf8'));
const enemiesCsv=G.parseCsv(await readFile(new URL('../assets/data/dungeon-enemies.csv',import.meta.url),'utf8'));

assert.equal(Object.keys(manifest.fogColors||{}).length,100,'100 background fog colors');
for(let l=1;l<=100;l++){
 const bgPath=new URL(`../assets/hd2d/backgrounds/BG_L${String(l).padStart(3,'0')}.webp`,import.meta.url);
 assert.ok((await stat(bgPath)).size>1000,'background exists: '+l);
 const fog=manifest.fogColors[String(l)];
 assert.ok(Array.isArray(fog)&&fog.length===3&&fog.every(v=>v>=0&&v<=1),'valid fog RGB for layer '+l);
}

assert.equal(Object.keys(manifest.players||{}).length,16,'all 16 players present');
for(const avatar of PLAYER_AVATARS){
 const entry=manifest.players[avatar.id];
 assert.ok(entry,'player manifest entry: '+avatar.id);
 assert.ok(Array.isArray(entry.idleBbox)&&entry.idleBbox.length===4,'player idleBbox: '+avatar.id);
 assert.ok(
  entry.idleBbox[0]<=entry.bbox[0]&&entry.idleBbox[1]<=entry.bbox[1]&&
  entry.idleBbox[2]>=entry.bbox[2]&&entry.idleBbox[3]>=entry.bbox[3],
  'player idleBbox encloses frame-0 bbox: '+avatar.id
 );
 for(const m of ['idle','attack','attack2','attack3','defeat_kneel','defeat_permadeath']){
  assert.ok(entry.motions?.[m],'player motion: '+avatar.id+' '+m);
  const p=new URL(`../assets/hd2d/sprites/${avatar.id}/${m}.webp`,import.meta.url);
  assert.ok((await stat(p)).size>100,'player sprite exists: '+avatar.id+'/'+m);
 }
}

assert.equal(Object.keys(manifest.enemies||{}).length,500,'all 500 enemies present');
for(const row of enemiesCsv){
 const entry=manifest.enemies[row.id];
 assert.ok(entry,'enemy manifest entry matches CSV: '+row.id);
 if(entry.mirrorPlayer){
  assert.equal(entry.mirrorVariant,getPlayerMirrorVariant(row.id),'mirror variant matches config: '+row.id);
  const oldDir=new URL(`../assets/hd2d/sprites/${row.id}`,import.meta.url);
  await assert.rejects(()=>stat(oldDir),'old doppelganger sprite dir removed: '+row.id);
  continue;
 }
 assert.ok(entry.motions?.idle&&entry.motions?.attack,'enemy has idle and attack: '+row.id);
 if(row.id==='boss_l100'){
  for(const m of ['defeat_suffer','defeat_suffer_loop','defeat_curl','defeat_spread']){
   assert.ok(entry.motions[m],'boss_l100 staged defeat motion: '+m);
  }
 }else{
  assert.ok(entry.motions.defeat,'enemy has defeat: '+row.id);
 }
 for(const m of Object.keys(entry.motions)){
  const p=new URL(`../assets/hd2d/sprites/${row.id}/${m}.webp`,import.meta.url);
  assert.ok((await stat(p)).size>100,'enemy sprite exists: '+row.id+'/'+m);
 }
}
assert.deepEqual(PLAYER_MIRROR_ENEMIES,{foe_l055_1:'dark',foe_l097_2:'exact'},'both doppelganger enemies mirror the player avatar');

// Verify doppelganger enemies dynamically mirror the currently selected player avatar
const mirrorAnim=createHd2dAnimator(manifest);
const mirrorStage=createHd2dStageRenderer({canvas:{getContext:()=>null,width:0,height:0},manifest,animator:mirrorAnim});
mirrorStage.setHero('PC_PALADIN_M');
const paladinBounds=mirrorStage.getUnitScreenBounds('hero');
mirrorStage.setEnemy('foe_l055_1');
const doppelBounds=mirrorStage.getUnitScreenBounds('enemy');
assert.ok(Math.abs(doppelBounds.topPct-paladinBounds.topPct)<0.01,'dark doppelganger topPct matches PC_PALADIN_M');
assert.ok(Math.abs(doppelBounds.bottomPct-paladinBounds.bottomPct)<0.01,'dark doppelganger bottomPct matches PC_PALADIN_M');
assert.ok(doppelBounds.centerXPct>65,'dark doppelganger stands on enemy side');
const dm1=mirrorAnim.triggerAttack('enemy',()=>0);
const dm2=mirrorAnim.triggerAttack('enemy',()=>0);
assert.notEqual(dm2,dm1,'doppelganger rotates player attack variants without consecutive repeat');
assert.equal(mirrorAnim.triggerDefeat('enemy',{bossTier:'none'}),'defeat_permadeath','doppelganger plays player defeat_permadeath motion');
mirrorStage.setEnemy('foe_l097_2');
mirrorStage.setHero('PC_WIZARD_M');
const wizardBounds=mirrorStage.getUnitScreenBounds('hero');
const phantomBounds=mirrorStage.getUnitScreenBounds('enemy');
assert.ok(Math.abs(phantomBounds.topPct-wizardBounds.topPct)<0.01,'phantom doppelganger dynamically tracks hero avatar change to PC_WIZARD_M');
assert.ok(Math.abs(phantomBounds.bottomPct-wizardBounds.bottomPct)<0.01,'phantom doppelganger bottomPct matches PC_WIZARD_M');
// Verify pixel-level head heights drive status badge placement across all sizes
const boundsStage=createHd2dStageRenderer({canvas:{getContext:()=>null,width:0,height:0},manifest,animator:createHd2dAnimator(manifest)});
boundsStage.setHero('PC_WIZARD_M');
const hTop=boundsStage.getUnitScreenBounds('hero').topPct;
boundsStage.setEnemy('foe_l001_1');
const slimeTop=boundsStage.getUnitScreenBounds('enemy').topPct;
boundsStage.setEnemy('boss_l001');
const oniTop=boundsStage.getUnitScreenBounds('enemy').topPct;
boundsStage.setEnemy('boss_l100');
const demonTop=boundsStage.getUnitScreenBounds('enemy').topPct;
assert.ok(demonTop<oniTop&&oniTop<hTop&&hTop<slimeTop,'status anchor topPct follows exact pixel heights: boss_l100 < boss_l001 < wizard < slime');
assert.ok(HD2D_CONFIG.animation.enemyDeathFade.startRatio>0&&HD2D_CONFIG.animation.enemyDeathFade.startRatio<HD2D_CONFIG.animation.enemyDeathFade.endRatio&&HD2D_CONFIG.animation.enemyDeathFade.endRatio<=1,'enemyDeathFade window is valid');
const enemyDeathCue={kind:'death-normal',startMs:0,duration:1120};
const dStart=computeCharacterMotion('enemy',enemyDeathCue,300,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.equal(dStart.opacity,1,'enemy remains opaque during initial collapse');
assert.equal(dStart.shadowAlpha,1,'enemy shadow remains opaque during initial collapse');
const dMid=computeCharacterMotion('enemy',enemyDeathCue,850,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.ok(dMid.opacity>0&&dMid.opacity<1,'enemy fades smoothly during final phase');
assert.equal(dMid.shadowAlpha,dMid.opacity,'enemy shadow fades in sync with sprite');
const dEnd=computeCharacterMotion('enemy',enemyDeathCue,1090,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.equal(dEnd.opacity,0,'enemy reaches full transparency before removal');
assert.equal(dEnd.shadowAlpha,0,'enemy shadow reaches full transparency before removal');
const hEnd=computeCharacterMotion('hero',enemyDeathCue,1090,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.equal(hEnd.opacity,1,'hero defeat pose stays visible without fading out');
assert.equal(hEnd.shadowAlpha,1,'hero shadow stays visible on defeat');

// When awaitAnimation is active, enemy sprite stays opaque until defeat animation finishes
const awaitedNormal={kind:'death-normal',startMs:0,duration:1120,awaitAnimation:true,fadeStartMs:null};
assert.equal(computeCharacterMotion('enemy',awaitedNormal,700,false,0,HD2D_CONFIG.animation.enemyDeathFade).opacity,1,'normal enemy stays opaque while defeat animation plays');
const latchedNormal={...awaitedNormal,fadeStartMs:640};
const normalMid=computeCharacterMotion('enemy',latchedNormal,850,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.ok(normalMid.opacity>0&&normalMid.opacity<1,'normal enemy fades smoothly after animation completes');
assert.equal(normalMid.shadowAlpha,normalMid.opacity,'shadow fades with normal enemy after animation completes');
assert.equal(computeCharacterMotion('enemy',latchedNormal,1080,false,0,HD2D_CONFIG.animation.enemyDeathFade).opacity,0,'normal enemy finishes fading out before ceremony ends');

const awaitedBoss={kind:'death-boss',bossTier:'boss',startMs:0,duration:2150,awaitAnimation:true,fadeStartMs:null};
assert.equal(computeCharacterMotion('enemy',awaitedBoss,1000,false,0,HD2D_CONFIG.animation.enemyDeathFade).opacity,1,'boss stays opaque while defeat animation plays');
const latchedBoss={...awaitedBoss,fadeStartMs:1200};
const bossMid=computeCharacterMotion('enemy',latchedBoss,1600,false,0,HD2D_CONFIG.animation.enemyDeathFade);
assert.ok(bossMid.opacity>0&&bossMid.opacity<1,'boss fades smoothly after animation completes');
assert.equal(computeCharacterMotion('enemy',latchedBoss,2000,false,0,HD2D_CONFIG.animation.enemyDeathFade).opacity,0,'boss reaches full transparency before ceremony ends');

// Fatal enemy attack fast-forwards at 3x directly into defeat with zero idle flicker
anim.setCharacter('enemy','foe_l001_1');
anim.resetToIdle('enemy');
anim.triggerAttack('enemy',()=>0);
anim.queueDefeat('enemy',{bossTier:'none'});
assert.equal(anim.snapshot('enemy').motion,'attack','fatal attack plays through at 3x rather than cutting immediately');
assert.equal(anim.triggerAttack('enemy',()=>0),null,'new attack ignored while defeat is queued');
let fatalSawIdle=false,fatalDefeatAt=null;
for(let t=16;t<=300;t+=16){
 anim.advance(16);
 const snap=anim.snapshot('enemy');
 if(snap.motion==='idle')fatalSawIdle=true;
 if(snap.mode==='defeat'&&fatalDefeatAt===null){
  fatalDefeatAt=t;
  break;
 }
}
assert.equal(fatalSawIdle,false,'no idle frame between 3x fatal attack and defeat');
assert.ok(fatalDefeatAt!==null&&fatalDefeatAt<=200,'full 560ms fatal attack reaches defeat in ~187ms at 3x (got '+fatalDefeatAt+')');
const elapsedBeforeCeremony=anim.snapshot('enemy').elapsedMs;
anim.advance(40);
const elapsedAtCeremony=anim.snapshot('enemy').elapsedMs;
assert.ok(elapsedAtCeremony>elapsedBeforeCeremony,'defeat animation advances normally after transition');
anim.triggerDefeat('enemy',{bossTier:'none',keepIfActive:true});
assert.equal(anim.snapshot('enemy').elapsedMs,elapsedAtCeremony,'keepIfActive preserves ongoing defeat progress');

// Mid-attack enemy with queued follow-up discards queued attack and finishes at 3x
anim.resetToIdle('enemy');
anim.triggerAttack('enemy',()=>0);
anim.advance(308);
anim.triggerAttack('enemy',()=>0); // queues follow-up attack
anim.queueDefeat('enemy',{bossTier:'none'});
let midSawIdle=false,midDefeatAt=null;
for(let t=16;t<=200;t+=16){
 anim.advance(16);
 const snap=anim.snapshot('enemy');
 if(snap.motion==='idle')midSawIdle=true;
 if(snap.mode==='defeat'&&midDefeatAt===null){
  midDefeatAt=t;
  break;
 }
}
assert.equal(midSawIdle,false,'no idle frame on mid-attack fatal transition');
assert.ok(midDefeatAt!==null&&midDefeatAt<=100,'remaining 252ms finishes in ~84ms at 3x (got '+midDefeatAt+')');

// Idle enemy enters defeat immediately on queueDefeat
anim.resetToIdle('enemy');
anim.queueDefeat('enemy',{bossTier:'none'});
assert.equal(anim.snapshot('enemy').mode,'defeat','idle enemy switches to defeat immediately');
assert.equal(anim.snapshot('enemy').motion,'defeat');

console.log('PASS HD-2D config, animator state machine, 100 backgrounds, 16 players, and 500 enemies verified');
