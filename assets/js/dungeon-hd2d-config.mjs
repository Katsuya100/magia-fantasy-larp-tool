// Central tunable configuration for HD-2D battle stage compositing and animations.
// Values can be edited here or overridden at runtime via globalThis.DUNGEON_HD2D_CONFIG
// (or updateHd2dConfig({...})) without touching renderer or battle logic.

export const DEFAULT_PLAYER_AVATAR_ID='PC_WIZARD_M';

export const PLAYER_MIRROR_ENEMIES=Object.freeze({
 foe_l055_1:'dark',
 foe_l097_2:'exact'
});

export function getPlayerMirrorVariant(enemyId){
 return typeof enemyId==='string'&&Object.hasOwn(PLAYER_MIRROR_ENEMIES,enemyId)?PLAYER_MIRROR_ENEMIES[enemyId]:null;
}

// Placeholder sprite fallback for story-only NPC combatants when dedicated sprites are absent.
export const STORY_NPC_SPRITES=Object.freeze({
 npc_master:Object.freeze({
  fallbackPlayerId:'PC_WIZARD_M',
  defeatMotion:'defeat_kneel'
 })
});

export function getStoryNpcSprite(charId){
 return typeof charId==='string'&&Object.hasOwn(STORY_NPC_SPRITES,charId)?STORY_NPC_SPRITES[charId]:null;
}

export const PLAYER_AVATARS=Object.freeze([
 Object.freeze({id:'PC_WIZARD_M',classKey:'wizard',gender:'m',label:'ウィザード（男）'}),
 Object.freeze({id:'PC_WIZARD_F',classKey:'wizard',gender:'f',label:'ウィザード（女）'}),
 Object.freeze({id:'PC_PALADIN_M',classKey:'paladin',gender:'m',label:'パラディン（男）'}),
 Object.freeze({id:'PC_PALADIN_F',classKey:'paladin',gender:'f',label:'パラディン（女）'}),
 Object.freeze({id:'PC_CLERIC_M',classKey:'cleric',gender:'m',label:'クレリック（男）'}),
 Object.freeze({id:'PC_CLERIC_F',classKey:'cleric',gender:'f',label:'クレリック（女）'}),
 Object.freeze({id:'PC_PRIEST_M',classKey:'priest',gender:'m',label:'プリースト（男）'}),
 Object.freeze({id:'PC_PRIEST_F',classKey:'priest',gender:'f',label:'プリースト（女）'}),
 Object.freeze({id:'PC_ELEMENTALIST_M',classKey:'elementalist',gender:'m',label:'エレメンタリスト（男）'}),
 Object.freeze({id:'PC_ELEMENTALIST_F',classKey:'elementalist',gender:'f',label:'エレメンタリスト（女）'}),
 Object.freeze({id:'PC_ANIMIST_M',classKey:'animist',gender:'m',label:'アニミスト（男）'}),
 Object.freeze({id:'PC_ANIMIST_F',classKey:'animist',gender:'f',label:'アニミスト（女）'}),
 Object.freeze({id:'PC_ALCHEMIST_M',classKey:'alchemist',gender:'m',label:'アルケミスト（男）'}),
 Object.freeze({id:'PC_ALCHEMIST_F',classKey:'alchemist',gender:'f',label:'アルケミスト（女）'}),
 Object.freeze({id:'PC_WARLOCK_M',classKey:'warlock',gender:'m',label:'ウォーロック（男）'}),
 Object.freeze({id:'PC_WARLOCK_F',classKey:'warlock',gender:'f',label:'ウォーロック（女）'})
]);

const AVATAR_ID_SET=new Set(PLAYER_AVATARS.map(avatar=>avatar.id));

export function normalizePlayerAvatarId(id){
 return typeof id==='string'&&AVATAR_ID_SET.has(id)?id:DEFAULT_PLAYER_AVATAR_ID;
}

export function createDefaultHd2dConfig(){
 return {
  stageWidth:1672,
  stageHeight:941,
  // Matches the creator's approved composite placement (後編_composite_finishing_SKILL.md):
  // hero standing left facing right, enemy standing right facing left, both at feet Y≈797.
  spriteScale:3.7,
  maxSpriteHeightRatio:0.62,
  heroPos:{x:420,feetY:797},
  enemyPos:{x:1180,feetY:797},
  // Vertical gap (%) between each character's pixel-level head top (bbox[1]) and the status badge row bottom.
  statusBadgeGapPct:1.2,
  // Shadow defaults to 平行投影・奥 (projection / back).
  // Supported styles: 'projection' (direction 'back' | 'front') or 'round'.
  shadow:{
   style:'projection',
   direction:'back',
   flat:0.30,
   dx:0.38,
   alpha:0.65,
   blur:2,
   roundWidthRatio:0.95,
   roundAspect:0.30,
   roundAlpha:0.50,
   roundBlur:6
  },
  // Top-to-bottom sprite-only atmospheric fog (NO depth map).
  charFog:{
   strength:0.24,
   reach:0.92
  },
  // Visual darkening for ドッペルゲンガー (foe_l055_1); 幻影ドッペルゲンガー (foe_l097_2) stays identical.
  mirrorDark:{
   tint:[0.38,0.34,0.44],
   desaturate:0.45
  },
  // Screen-space bottom-of-screen blur (NO depth map).
  bottomBlur:{
   start:0.78,
   full:0.995,
   maxRadius:6
  },
  // Animation speed & total duration knobs.
  // - globalSpeed multiplies playback speed for every motion (2.0 = twice as fast).
  // - Per-motion totalDurationMs overrides the motion's total length in ms (null = native GIF timing / speed).
  animation:{
   globalSpeed:1.0,
   attackTriggerRoles:['attack','basic','support','defense','debuff','buff'],
   // Horizontal forward lunge in 1672x941 stage px during attack (0 = in-place only, e.g. 96 restores slide).
   attackLungePx:0,
   // Normal enemy death fade window (fraction of the 1120ms death ceremony).
   enemyDeathFade:{startRatio:0.56,endRatio:0.96,fadeDurationMs:420},
   // Speed multiplier to fast-forward a fatally defeated enemy's attack before switching directly into defeat.
   fatalAttackSpeed:3.0,
   // Smooth attack chaining when a follow-up triggers mid-attack (e.g., buffered input at 308ms):
   // fast-forward the remaining frames of the current attack, then compress the first 1/3 of the next.
   chain:{
    drainSpeed:3.0,
    maxDrainMs:110,
    headFraction:1/3,
    minHeadScale:0.40
   },
   motions:{
    idle:{speed:1.0,totalDurationMs:null},
    attack:{speed:1.0,totalDurationMs:560},
    defeat:{speed:1.0,totalDurationMs:760},
    defeatBoss:{speed:1.0,totalDurationMs:1200},
    defeatPlayerKneel:{speed:1.0,totalDurationMs:960},
    defeatPlayerPermadeath:{speed:1.0,totalDurationMs:1050}
   },
   // 100F final boss defeat stages aligned with the 5.7s ceremony timeline.
   // 0-700ms: suffer (plays once), 700-1400ms: suffer_loop (loops),
   // 1400-1900ms: curl (plays once), 1900-2800ms: spread (plays once before whiteout).
   boss100DefeatStages:[
    {motion:'defeat_suffer',startMs:0,endMs:700,loop:false,totalDurationMs:700},
    {motion:'defeat_suffer_loop',startMs:700,endMs:1400,loop:true,totalDurationMs:700},
    {motion:'defeat_curl',startMs:1400,endMs:1900,loop:false,totalDurationMs:500},
    {motion:'defeat_spread',startMs:1900,endMs:2800,loop:false,totalDurationMs:900}
   ],
   // Duration in ms for the final boss defeat sprite sequence before hiding under whiteout.
   boss100DefeatHideAfterMs:2800
  }
 };
}

export const HD2D_CONFIG=createDefaultHd2dConfig();

function isPlainObject(value){
 return Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
}

function mergeDeep(target,patch){
 if(!isPlainObject(patch))return target;
 for(const [key,value] of Object.entries(patch)){
  if(key==='__proto__'||key==='constructor'||key==='prototype')continue;
  if(isPlainObject(value)&&isPlainObject(target[key])){
   mergeDeep(target[key],value);
  }else if(value!==undefined){
   target[key]=Array.isArray(value)?value.map(item=>isPlainObject(item)?{...item}:item):value;
  }
 }
 return target;
}

export function getHd2dConfig(){
 if(isPlainObject(globalThis?.DUNGEON_HD2D_CONFIG)){
  const merged=createDefaultHd2dConfig();
  mergeDeep(merged,HD2D_CONFIG);
  mergeDeep(merged,globalThis.DUNGEON_HD2D_CONFIG);
  return merged;
 }
 return HD2D_CONFIG;
}

export function updateHd2dConfig(patch){
 return mergeDeep(HD2D_CONFIG,patch);
}
