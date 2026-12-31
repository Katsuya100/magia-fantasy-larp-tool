// Pure, headless-testable HD-2D sprite animation state machine.
// Rules:
// - idle: loops continuously
// - attack (1-3 variants): random without immediate repeat (when >=2 variants), plays once then returns to idle
// - defeat*: plays once and holds final frame
// - player permadeath: defeat_permadeath (casual: defeat_kneel)
// - boss_l100 defeat: 4-stage timeline synced to the 5.7s finale ceremony

import {getHd2dConfig} from './dungeon-hd2d-config.mjs';

function positiveOr(value,fallback){
 const n=Number(value);
 return Number.isFinite(n)&&n>0?n:fallback;
}

/**
 * Compute per-frame duration array in milliseconds.
 * Supports both scalar delay `d` and per-frame array `d` (e.g. boss_l100_defeat_curl: [150,150,150,750]).
 */
export function computeFrameDurations(motionMeta,motionConfig={},globalSpeed=1.0){
 const frameCount=Math.max(1,Math.trunc(Number(motionMeta?.f)||1));
 const rawDelay=motionMeta?.d;
 let base;
 if(Array.isArray(rawDelay)&&rawDelay.length>0){
  base=Array.from({length:frameCount},(_,i)=>positiveOr(rawDelay[Math.min(i,rawDelay.length-1)],120));
 }else{
  const scalar=positiveOr(rawDelay,120);
  base=Array.from({length:frameCount},()=>scalar);
 }
 const gSpeed=positiveOr(globalSpeed,1.0);
 const totalOverride=motionConfig?.totalDurationMs;
 if(Number.isFinite(totalOverride)&&totalOverride>0){
  const sum=base.reduce((acc,v)=>acc+v,0)||1;
  const target=totalOverride/gSpeed;
  return base.map(v=>Math.max(1,(v/sum)*target));
 }
 const mSpeed=positiveOr(motionConfig?.speed,1.0);
 const scale=1/(mSpeed*gSpeed);
 return base.map(v=>Math.max(1,v*scale));
}

/**
 * Select the next attack variant uniformly at random, avoiding consecutive repeats
 * whenever the character has 2 or more attack motions.
 */
export function chooseNextAttack(attacks,previousAttack=null,rng=Math.random){
 const list=Array.isArray(attacks)?attacks.filter(Boolean):[];
 if(list.length===0)return 'attack';
 if(list.length===1)return list[0];
 const pool=list.filter(name=>name!==previousAttack);
 const candidates=pool.length>0?pool:list;
 const r=Number(rng());
 const index=Math.min(candidates.length-1,Math.max(0,Math.floor((Number.isFinite(r)?r:0)*candidates.length)));
 return candidates[index];
}

function getCharacterMeta(manifest,side,characterId){
 if(!manifest||!characterId)return null;
 return (side==='hero'?manifest.players?.[characterId]:manifest.enemies?.[characterId])||null;
}

function frameIndexAt(durations,elapsedMs,loop){
 const count=durations.length;
 if(count<=1)return {frameIndex:0,finished:!loop};
 const total=durations.reduce((acc,v)=>acc+v,0)||1;
 if(loop){
  let t=((elapsedMs%total)+total)%total;
  for(let i=0;i<count;i++){
   if(t<durations[i])return {frameIndex:i,finished:false};
   t-=durations[i];
  }
  return {frameIndex:count-1,finished:false};
 }
 if(elapsedMs>=total)return {frameIndex:count-1,finished:true};
 let t=Math.max(0,elapsedMs);
 for(let i=0;i<count;i++){
  if(t<durations[i])return {frameIndex:i,finished:false};
  t-=durations[i];
 }
 return {frameIndex:count-1,finished:true};
}

function makeSideState(){
 return {
  characterId:null,
  motion:'idle',
  mode:'idle', // 'idle' | 'attack' | 'defeat' | 'boss100-defeat'
  elapsedMs:0,
  frameIndex:0,
  frameCount:1,
  loop:true,
  holdLast:false,
  finished:false,
  visible:true,
  lastAttack:null,
  motionConfigKey:'idle',
  boss100HideAfterMs:2800
 };
}

export function createHd2dAnimator(manifest=null,configOverride=null){
 let activeManifest=manifest;
 const sides={hero:makeSideState(),enemy:makeSideState()};
 const cfg=()=>configOverride||getHd2dConfig();
 const animCfg=()=>cfg()?.animation||{};

 function resolveMotionMeta(side,characterId,motion){
  const meta=getCharacterMeta(activeManifest,side,characterId);
  return meta?.motions?.[motion]||meta?.motions?.idle||{f:1,d:120};
 }

 function resolveMotionTiming(side,state){
  const a=animCfg();
  const motions=a.motions||{};
  if(state.mode==='boss100-defeat'){
   const stages=Array.isArray(a.boss100DefeatStages)?a.boss100DefeatStages:[];
   const gSpeed=positiveOr(a.globalSpeed,1.0);
   const scaledElapsed=Math.max(0,state.elapsedMs)*gSpeed;
   if(stages.length>0){
    const chosen=stages.find(s=>scaledElapsed>=s.startMs&&scaledElapsed<s.endMs)||stages.at(-1);
    const meta=resolveMotionMeta(side,state.characterId,chosen.motion);
    const durations=computeFrameDurations(meta,{speed:1.0,totalDurationMs:chosen.totalDurationMs},1.0);
    const localElapsed=Math.max(0,scaledElapsed-chosen.startMs);
    const {frameIndex,finished}=frameIndexAt(durations,localElapsed,Boolean(chosen.loop));
    const hideAfter=Number.isFinite(a.boss100DefeatHideAfterMs)?a.boss100DefeatHideAfterMs:2800;
    return {
     motion:chosen.motion,
     frameIndex,
     frameCount:durations.length,
     finished:scaledElapsed>=hideAfter||(chosen===stages.at(-1)&&finished),
     visible:scaledElapsed<hideAfter,
     stageElapsedMs:localElapsed,
     totalScaledMs:scaledElapsed
    };
   }
  }
  const mCfg=motions[state.motionConfigKey]||{speed:1.0,totalDurationMs:null};
  const meta=resolveMotionMeta(side,state.characterId,state.motion);
  const durations=computeFrameDurations(meta,mCfg,a.globalSpeed);
  const {frameIndex,finished}=frameIndexAt(durations,state.elapsedMs,state.loop);
  return {
   motion:state.motion,
   frameIndex,
   frameCount:durations.length,
   finished,
   visible:state.visible
  };
 }

 function syncDerived(side,reducedMotion=false){
  const state=sides[side];
  if(!state.characterId)return;
  if(reducedMotion){
   if(state.mode==='idle'){
    const meta=resolveMotionMeta(side,state.characterId,'idle');
    state.motion='idle';
    state.frameCount=Math.max(1,Math.trunc(Number(meta.f)||1));
    state.frameIndex=0;
    state.finished=false;
    return;
   }
   if(state.mode==='attack'){
    state.mode='idle';
    state.motion='idle';
    state.motionConfigKey='idle';
    state.loop=true;
    state.holdLast=false;
    state.elapsedMs=0;
    const meta=resolveMotionMeta(side,state.characterId,'idle');
    state.frameCount=Math.max(1,Math.trunc(Number(meta.f)||1));
    state.frameIndex=0;
    state.finished=false;
    return;
   }
   if(state.mode==='boss100-defeat'){
    const stages=animCfg().boss100DefeatStages||[];
    const lastStage=stages.at(-1)||{motion:'defeat_spread'};
    const meta=resolveMotionMeta(side,state.characterId,lastStage.motion);
    state.motion=lastStage.motion;
    state.frameCount=Math.max(1,Math.trunc(Number(meta.f)||1));
    state.frameIndex=state.frameCount-1;
    state.finished=true;
    return;
   }
   const meta=resolveMotionMeta(side,state.characterId,state.motion);
   state.frameCount=Math.max(1,Math.trunc(Number(meta.f)||1));
   state.frameIndex=state.frameCount-1;
   state.finished=true;
   return;
  }
  const info=resolveMotionTiming(side,state);
  if(state.mode==='attack'&&info.finished){
   state.mode='idle';
   state.motion='idle';
   state.motionConfigKey='idle';
   state.loop=true;
   state.holdLast=false;
   state.elapsedMs=0;
   const idleInfo=resolveMotionTiming(side,state);
   state.frameIndex=idleInfo.frameIndex;
   state.frameCount=idleInfo.frameCount;
   state.finished=false;
   return;
  }
  state.motion=info.motion;
  state.frameIndex=info.frameIndex;
  state.frameCount=info.frameCount;
  state.finished=info.finished;
  state.visible=info.visible;
 }

 function setCharacter(side,characterId){
  const state=sides[side];
  if(!state)return;
  if(state.characterId===characterId)return;
  state.characterId=characterId||null;
  state.lastAttack=null;
  resetToIdle(side);
 }

 function resetToIdle(side){
  const state=sides[side];
  if(!state)return;
  state.mode='idle';
  state.motion='idle';
  state.motionConfigKey='idle';
  state.loop=true;
  state.holdLast=false;
  state.elapsedMs=0;
  state.finished=false;
  state.visible=true;
  syncDerived(side,false);
 }

 function triggerAttack(side,rng=Math.random){
  const state=sides[side];
  if(!state||!state.characterId)return null;
  if(state.mode==='defeat'||state.mode==='boss100-defeat')return null;
  const meta=getCharacterMeta(activeManifest,side,state.characterId);
  const available=Array.isArray(meta?.attacks)&&meta.attacks.length?meta.attacks:['attack'];
  const chosen=chooseNextAttack(available,state.lastAttack,rng);
  state.lastAttack=chosen;
  state.mode='attack';
  state.motion=chosen;
  state.motionConfigKey='attack';
  state.loop=false;
  state.holdLast=false;
  state.elapsedMs=0;
  state.finished=false;
  state.visible=true;
  syncDerived(side,false);
  return chosen;
 }

 function triggerDefeat(side,{permadeath=false,bossTier='none'}={}){
  const state=sides[side];
  if(!state||!state.characterId)return null;
  state.elapsedMs=0;
  state.finished=false;
  state.visible=true;
  state.loop=false;
  state.holdLast=true;
  if(side==='hero'){
   state.mode='defeat';
   const motion=permadeath?'defeat_permadeath':'defeat_kneel';
   state.motion=motion;
   state.motionConfigKey=permadeath?'defeatPlayerPermadeath':'defeatPlayerKneel';
   syncDerived(side,false);
   return motion;
  }
  if(state.characterId==='boss_l100'){
   state.mode='boss100-defeat';
   state.motion=animCfg().boss100DefeatStages?.[0]?.motion||'defeat_suffer';
   state.motionConfigKey='boss100';
   syncDerived(side,false);
   return state.motion;
  }
  state.mode='defeat';
  state.motion='defeat';
  state.motionConfigKey=bossTier&&bossTier!=='none'?'defeatBoss':'defeat';
  syncDerived(side,false);
  return 'defeat';
 }

 function advance(dtMs,{hitStop=false,reducedMotion=false}={}){
  const dt=Math.max(0,Number(dtMs)||0);
  for(const side of ['hero','enemy']){
   const state=sides[side];
   if(!state.characterId)continue;
   if(!hitStop&&!reducedMotion)state.elapsedMs+=dt;
   syncDerived(side,reducedMotion);
  }
 }

 function snapshot(side){
  const state=sides[side];
  if(!state)return null;
  return {
   characterId:state.characterId,
   motion:state.motion,
   mode:state.mode,
   elapsedMs:state.elapsedMs,
   frameIndex:state.frameIndex,
   frameCount:state.frameCount,
   finished:state.finished,
   visible:state.visible,
   lastAttack:state.lastAttack
  };
 }

 return {
  setManifest(next){activeManifest=next;},
  setCharacter,
  resetToIdle,
  triggerAttack,
  triggerDefeat,
  advance,
  snapshot
 };
}
