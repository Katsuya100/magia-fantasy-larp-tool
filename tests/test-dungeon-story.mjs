import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {fakeDungeonBrowser} from './helpers/fake-dungeon-browser.mjs';
import {openStore,getProfile,allCircles,saveProfile} from '../assets/js/dungeon-store.mjs';
import * as G from '../assets/js/dungeon-core.mjs';
import {configure} from '../assets/js/dungeon-tuning.mjs';
import {
 STORY_STAGES,STORY_NPCS,STORY_SCENES,STORY_SCRIPTS,
 createInitialStoryState,isTutorialStoryActive,shouldStartTutorialStory,
 formatStoryText,remainingCirclesGuideLine,createMasterBattleUnit
} from '../assets/js/dungeon-story-data.mjs';
import {initStoryController} from '../assets/js/dungeon-story.mjs';
import {createForcedSynthesisRecipe} from '../assets/js/dungeon-circle-synthesize.mjs';
import {createHd2dAnimator} from '../assets/js/dungeon-hd2d-animator.mjs';
import {getStoryNpcSprite} from '../assets/js/dungeon-hd2d-config.mjs';

const csv=async name=>G.parseCsv(await readFile(new URL('../assets/data/dungeon-'+name+'.csv',import.meta.url),'utf8'));
const [balance,levels,floors,playerBase]=await Promise.all(['balance','levels','floors','player-base'].map(csv));
configure({balance,levels,floors,playerBase});

// --- 1. Pure unit tests: eligibility, formatting, forced recipe ---
assert.equal(shouldStartTutorialStory({name:''},[]),false,'unnamed profile never starts story');
assert.equal(shouldStartTutorialStory({name:'新米'},[]),true,'fresh named profile starts story');
assert.equal(shouldStartTutorialStory({name:'完了',tutorialStoryDone:true},[]),false,'completed story never repeats');
assert.equal(shouldStartTutorialStory({name:'継承',awaitingHeir:true},[]),false,'heir naming never starts story');
assert.equal(shouldStartTutorialStory({name:'二代目',permadeathGeneration:1},[]),false,'permadeath successor never starts story');
assert.equal(shouldStartTutorialStory({name:'既存',circles:[]},[{id:'c1'}]),false,'existing circles never start story');
assert.equal(shouldStartTutorialStory({name:'旧セーブ',tutorialDone:true},[]),false,'legacy tutorialDone never starts story');
assert.equal(shouldStartTutorialStory({name:'旧セーブ',initialCircleChoiceDone:true},[]),false,'legacy choiceDone never starts story');
assert.equal(shouldStartTutorialStory({name:'途中',tutorialStory:{stage:STORY_STAGES.CREATE_REMAINING,createdCount:1}},[{id:'c1'}]),true,'mid-story save resumes even with created circles');

assert.equal(isTutorialStoryActive({tutorialStory:createInitialStoryState(),tutorialStoryDone:false}),true);
assert.equal(isTutorialStoryActive({tutorialStory:createInitialStoryState(),tutorialStoryDone:true}),false);
assert.equal(isTutorialStoryActive({tutorialStory:null,tutorialStoryDone:false}),false);

assert.equal(formatStoryText('ようこそ、{playerName}！',{name:'アリア'}),'ようこそ、アリア！');
assert.equal(formatStoryText('ようこそ、{playerName}！',{}),'ようこそ、冒険者！');
assert.match(remainingCirclesGuideLine(1).text,/あと2つ/);
assert.match(remainingCirclesGuideLine(2).text,/あと1つ/);
assert.match(remainingCirclesGuideLine(1).text,/自動構築/);
assert.match(remainingCirclesGuideLine(1).text,/構築しよう/);
assert.equal(STORY_SCRIPTS.guideForcedSynthesizeOpen.text,'まずは一番手軽な『自動構築』を行なってみなさい。');
assert.equal(STORY_SCRIPTS.guideForcedSynthesizeConfirm.text,'構築の準備が整ったようだな。');
assert.equal(STORY_SCRIPTS.guideFirstReveal.text,'見事だ！初めての炎の魔法陣を構築できたようだな！では魔法陣を魔導書に刻みなさい。');
assert.equal(STORY_SCENES.atelier.stageLayer,'BG_MAGIC_ACADEMY_TRAINING');
assert.equal(STORY_SCENES.training_ground.stageLayer,'BG_MAGIC_ACADEMY_TRAINING');
const dungeonCss=await readFile(new URL('../assets/css/dungeon.css',import.meta.url),'utf8');
assert.equal(dungeonCss.includes('var(--story-bg-image'),false,'CSS must not use broken relative var(--story-bg-image)');
const storyOverlayZ=Number(dungeonCss.match(/\.story-overlay\{[^}]*z-index:(\d+)/)?.[1]);
assert.ok(storyOverlayZ>5000,`story-overlay z-index (${storyOverlayZ}) must sit above circle-ritual--reveal (5000)`);
assert.equal(STORY_SCRIPTS.afterFirstCircle.lines.length,2,'duplicate first line removed from afterFirstCircle');
assert.match(STORY_SCRIPTS.afterFirstCircle.lines[0].text,/自動構築/);
assert.match(STORY_SCRIPTS.afterFirstCircle.lines[0].text,/構築しなさい/);
for(const [name,script] of Object.entries(STORY_SCRIPTS)){
 const texts=script.lines?script.lines.map(l=>l.text):[script.text];
 for(const text of texts){
  assert.doesNotMatch(text,/自動合成/,name+' must use 自動構築');
  assert.doesNotMatch(text,/魔法陣の作成/,name+' must use 魔法陣の構築');
 }
}
assert.doesNotMatch(remainingCirclesGuideLine(1).text,/自動合成|魔法陣の作成/);

const forcedRecipe=createForcedSynthesisRecipe('flame','attack');
assert.equal(forcedRecipe.spell.attribute,'flame','forced recipe uses flame incantation');
assert.equal(forcedRecipe.sigil.role,'attack','forced recipe uses attack sigil');

// --- 2. Pure unit tests: Master sparring battle calibration (5-hit HP, ~1/6 player HP damage) ---
for(const [hp,mag,def,res,power] of [
 [90,8,5,5,300],
 [100,10,8,8,500],
 [110,12,10,10,800]
]){
 const hero=G.makeUnit({hp,mag,def,res},1,{},[{role:'attack',attribute:'flame',power},{role:'attack',attribute:'law',power:300}],'player');
 const master=createMasterBattleUnit(hero,G);
 assert.equal(master.id,STORY_NPCS.master.enemyId);
 const playerHit=G.damage(hero,master,hero.spells[0],()=>0.5);
 const hitsToKill=Math.ceil(master.stats.hp/playerHit);
 assert.equal(hitsToKill,5,`Master survives 4 hits and falls on the 5th (hp=${hp}, mag=${mag}, power=${power}, hit=${playerHit}, masterHp=${master.stats.hp})`);
 const masterHit=G.damage(master,hero,master.spells[0],()=>0.5);
 const targetHit=Math.round(hp/6);
 assert.ok(Math.abs(masterHit-targetHit)<=1,`Master deals ~1/6 hero HP (heroHp=${hp}, target=${targetHit}, actual=${masterHit})`);
}

// --- 3. HD-2D real delivered NPC assets & training background integrity ---
const realManifest=JSON.parse(await readFile(new URL('../assets/data/dungeon-hd2d-manifest.json',import.meta.url),'utf8'));
assert.ok((await stat(new URL('../assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp',import.meta.url))).size>1000,'training background WebP exists');
const trainingFog=realManifest.extraFogColors?.BG_MAGIC_ACADEMY_TRAINING;
assert.ok(Array.isArray(trainingFog)&&trainingFog.length===3&&trainingFog.every(v=>v>=0&&v<=1),'training background fog color valid');
assert.ok(realManifest.npcs?.npc_master,'manifest.npcs.npc_master present');
assert.equal(Object.keys(realManifest.fogColors).length,100,'extra background does not alter 100-layer fogColors count');
assert.equal(Object.keys(realManifest.enemies).length,500,'NPC does not alter 500-enemy count');
assert.equal(Object.keys(realManifest.players).length,16,'NPC does not alter 16-player count');
for(const motion of Object.keys(realManifest.npcs.npc_master.motions)){
 assert.ok((await stat(new URL(`../assets/hd2d/sprites/npc_master/${motion}.webp`,import.meta.url))).size>100,`npc_master/${motion}.webp exists`);
}
assert.ok((await stat(new URL('../assets/images/npc-master-portrait.webp',import.meta.url))).size>100,'npc-master-portrait.webp exists');

const realAnim=createHd2dAnimator(realManifest);
realAnim.setCharacter('enemy','npc_master');
assert.equal(realAnim.snapshot('enemy').motion,'idle');
assert.equal(realAnim.snapshot('enemy').frameCount,8,'npc_master idle has 8 frames');
const realNpcAtk=realAnim.triggerAttack('enemy',()=>0);
assert.ok(['attack','attack2','attack3'].includes(realNpcAtk),'npc_master uses delivered attack variants');
assert.equal(realAnim.triggerDefeat('enemy'),'defeat_kneel','npc_master plays delivered defeat_kneel');
assert.equal(realAnim.snapshot('enemy').frameCount,9,'npc_master defeat_kneel has 9 frames');

// Verify fallback still works when a manifest lacks npcs.npc_master
const npcSprite=getStoryNpcSprite('npc_master');
assert.equal(npcSprite?.fallbackPlayerId,'PC_WIZARD_M');
const mockManifest={
 players:{
  PC_WIZARD_M:{
   fw:240,fh:210,bbox:[48,33,111,139],
   attacks:['attack','attack2'],
   motions:{idle:{f:8,d:120},attack:{f:8,d:100},attack2:{f:8,d:100},defeat_kneel:{f:8,d:150},defeat_permadeath:{f:8,d:150}}
  }
 },
 enemies:{}
};
const anim=createHd2dAnimator(mockManifest);
anim.setCharacter('enemy','npc_master');
assert.equal(anim.snapshot('enemy').motion,'idle');
const npcAtk=anim.triggerAttack('enemy',()=>0);
assert.ok(['attack','attack2'].includes(npcAtk),'npc_master uses fallback player attacks');
assert.equal(anim.triggerDefeat('enemy'),'defeat_kneel','npc_master kneels instead of missing enemy defeat sprite');

// --- 3b. Unit tests: HD-2D stage sync, continuous animation across lines, tap-to-advance/dismiss ---
{
 const env=fakeDungeonBrowser(),doc=env.document,$=id=>doc.getElementById(id);
 const calls={setLayer:[],setHero:[],setEnemy:[],setEnemyDefeated:[],setActive:[],preloadBattle:[]};
 const mockStage={
  setLayer:v=>calls.setLayer.push(v),
  setHero:v=>calls.setHero.push(v),
  setEnemy:v=>calls.setEnemy.push(v),
  setEnemyDefeated:v=>calls.setEnemyDefeated.push(v),
  setActive:v=>calls.setActive.push(v),
  preloadBattle:(...a)=>calls.preloadBattle.push(a)
 };
 const ctrl=initStoryController(doc,{
  getProfile:()=>({name:'テスト',avatarId:'PC_CLERIC_F'}),
  getHeroId:()=>'PC_CLERIC_F',
  createStage:()=>mockStage
 });
 const modalPromise=ctrl.playModal(STORY_SCRIPTS.opening);
 assert.equal($('storyModalBgImg').src,'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp');
 assert.equal($('storyModalBackdropImg').src,'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp');
 assert.deepEqual(calls.setLayer,['BG_MAGIC_ACADEMY_TRAINING']);
 assert.deepEqual(calls.setHero,['PC_CLERIC_F']);
 assert.deepEqual(calls.setEnemy,['npc_master']);
 assert.deepEqual(calls.setEnemyDefeated,[false]);
 assert.deepEqual(calls.setActive,[true]);
 for(let i=1;i<STORY_SCRIPTS.opening.lines.length;i++){
  await $('storyModalBox').fire('click');
 }
 assert.equal(calls.setHero.length,1,'advancing lines in same scene does not reset hero animation');
 assert.equal(calls.setEnemy.length,1,'advancing lines in same scene does not reset enemy animation');
 await $('storyModalBox').fire('click');
 await modalPromise;
 assert.deepEqual(calls.setActive,[true,false],'closing modal stops HD-2D stage loop');

 const overlayPromise=ctrl.playOverlay(STORY_SCRIPTS.afterFirstCircle);
 for(let i=0;i<STORY_SCRIPTS.afterFirstCircle.lines.length;i++){
  await $('storyOverlayCard').fire('click');
 }
 await overlayPromise;
 assert.equal($('storyOverlay').hidden,true,'tapping overlay card advances and closes dialogue');

 const host=$('circleSynthesizeDialog');
 ctrl.showGuide(STORY_SCRIPTS.guideForcedSynthesizeConfirm,{host,targetId:'circleSynthesizeConfirm',finger:true,fingerPos:'above',placement:'top'});
 assert.equal($('storyOverlay').hidden,false);
 assert.equal($('storyOverlay').dataset.placement,'top');
 assert.equal(host.dataset.storyGuideTop,'true');
 assert.equal($('circleSynthesizeConfirm').dataset.storyFingerPos,'above');
 await $('storyOverlayCard').fire('click');
 assert.equal($('storyOverlay').hidden,true,'tapping guide card dismisses speech window');
 assert.equal(host.dataset.storyGuideTop,undefined,'dismissing guide card clears top offset on host dialog');
 assert.equal($('circleSynthesizeConfirm').dataset.storyTarget,'true','target highlight stays active after dismissing guide card');
 assert.equal($('circleSynthesizeConfirm').dataset.storyFinger,'true','finger stays active after dismissing guide card');
 ctrl.reset();
 env.restore();
}

// --- 4. Helper for driving UI tests ---
const wait=async(check,msg)=>{
 const end=Date.now()+9000;
 while(Date.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20));}
 throw Error('Timeout: '+msg);
};
async function advanceModal($,expectedMax=10){
 let steps=0;
 while(!$('storyModal').hidden){
  assert.ok(++steps<=expectedMax,'story modal should finish within '+expectedMax+' clicks');
  await $('storyModalNext').fire('click');
 }
}
async function advanceOverlay($,expectedMax=10){
 let steps=0;
 while(!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue'){
  assert.ok(++steps<=expectedMax,'story overlay should finish within '+expectedMax+' clicks');
  await $('storyOverlayNext').fire('click');
 }
}

// --- 5. Full E2E flow #1: forced flame-attack synth + Draw (Master -> lesson) + Photo (Master -> 5-page) + Master retry + Victory ---
{
 const env=fakeDungeonBrowser(),doc=env.document,$=id=>doc.getElementById(id);
 const parchment=$('circleDrawingParchment');parchment.naturalWidth=256;parchment.decode=async()=>{};
 const oldRandom=Math.random;Math.random=()=>0.5;
 try{
  await import('../assets/js/dungeon-app.mjs?integration=story-full');
  await wait(()=>$('aiNoticeDialog').open,'ai notice');
  await $('confirmAiNotice').fire('click');
  await wait(()=>$('backupSetupDialog').open,'backup setup');
  await $('setupWithoutBackup').fire('click');
  await wait(()=>$('nameDialog').open,'name dialog');
  $('playerNameInput').value='見習い';
  $('permadeathInput').value='permadeath'; // Verify Master defeat never triggers permadeath!
  await $('nameForm').fire('submit');

  // Step 1-2: Opening modal (Pattern 1)
  await wait(()=>!$('storyModal').hidden,'opening modal opens');
  assert.equal($('storyModal').dataset.scene,'atelier');
  assert.equal($('storyModalBgImg').src,'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp');
  assert.equal($('storyModalBackdropImg').src,'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp');
  assert.match($('storyModalText').textContent,/見習い/);
  await advanceModal($);

  // Step 3: Forced auto-synthesis guide inside #circleFirstChoiceDialog (Pattern 2 + finger)
  await wait(()=>$('library').hidden===false&&$('circleFirstChoiceDialog').open&&!$('storyOverlay').hidden,'grimoire, choice dialog & forced guide visible');
  assert.equal($('storyOverlay').dataset.mode,'guide');
  assert.equal($('storyOverlay').dataset.placement,'top','choice dialog guide docks at top');
  assert.equal($('circleFirstChoiceDialog').dataset.storyGuideTop,'true');
  assert.equal($('storyOverlay').parentNode,$('circleFirstChoiceDialog'),'forced guide mounts inside choice dialog');
  assert.equal($('circleFirstChoiceSynthesize').dataset.storyFinger,'true','finger points at auto-construct button');
  assert.equal($('circleFirstChoiceSynthesize').dataset.storyFingerPos,'above','finger points downward above button');
  assert.equal($('circleFirstChoiceDraw').disabled,true,'draw locked during forced synth');
  assert.equal($('circleFirstChoicePhoto').disabled,true,'camera locked during forced synth');
  assert.equal($('closeCircleFirstChoice').hidden,false,'close button remains visible during tutorial');
  assert.equal($('closeCircleFirstChoice').disabled,true,'close button disabled (grayed out) during forced synth');
  await $('closeCircleFirstChoice').fire('click');
  assert.equal($('circleFirstChoiceDialog').open,true,'clicking disabled close keeps dialog open');

  // Step 4: Locked synth dialog -> forced Flame Attack even if analyzer outputs aqua/防御
  env.analyzerState.attribute='aqua';
  env.analyzerState.role='防御';
  env.analyzerState.power='300';
  await $('circleFirstChoiceSynthesize').fire('click');
  assert.equal($('circleFirstChoiceDialog').open,false);
  assert.equal($('circleSynthesizeDialog').open,true);
  assert.equal($('circleSynthesizeClose').disabled,true,'close disabled in forced synth');
  assert.equal($('circleSynthesizeShuffle').disabled,true,'shuffle disabled in forced synth');
  assert.equal($('storyOverlay').parentNode,$('circleSynthesizeDialog'),'overlay mounts inside native dialog Top Layer');
  assert.equal($('storyOverlay').dataset.placement,'top','synth guide docks at top away from confirm button');
  assert.equal($('circleSynthesizeDialog').dataset.storyGuideTop,'true');
  assert.equal($('circleSynthesizeConfirm').dataset.storyFinger,'true','finger points at confirm');
  assert.equal($('circleSynthesizeConfirm').dataset.storyFingerPos,'above','finger points downward above confirm');
  await $('storyOverlayCard').fire('click');
  assert.equal($('storyOverlay').hidden,true,'tapping guide card dismisses speech window');
  assert.equal($('circleSynthesizeConfirm').dataset.storyTarget,'true','confirm stays highlighted after dismissing guide');
  assert.equal($('circleSynthesizeConfirm').dataset.storyFinger,'true','confirm finger stays active after dismissing guide');
  await $('circleSynthesizeConfirm').fire('click');

  const db=await openStore(env.factory);
  await wait(async()=>(await allCircles(db)).length===1,'first forced circle saved');
  const first=(await allCircles(db))[0];
  assert.equal(first.analysis.attribute,'flame','forced first circle is guaranteed flame');
  assert.equal(first.analysis.role,'attack','forced first circle is guaranteed attack');
  assert.equal(first.origin,'synthesized');
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','afterFirstCircle overlay');
  assert.equal($('storyOverlay').parentNode,$('storyOverlayHome'),'overlay returns to home after confirm');
  await advanceOverlay($);

  // Step 5a: Circle #2 via Draw -> opens choice dialog directly (no grimoire detour)
  await wait(()=>$('circleFirstChoiceDialog').open,'choice dialog opens directly for circle 2');
  assert.equal($('storyOverlay').dataset.mode,'guide');
  assert.equal($('storyOverlay').dataset.placement,'top','remaining guide docks at top of choice dialog');
  assert.equal($('storyOverlay').parentNode,$('circleFirstChoiceDialog'));
  assert.match($('storyOverlayText').textContent,/あと2つ/);
  assert.equal($('closeCircleFirstChoice').hidden,false,'close button visible during CREATE_REMAINING');
  assert.equal($('closeCircleFirstChoice').disabled,true,'close button disabled during CREATE_REMAINING');
  await $('closeCircleFirstChoice').fire('click');
  assert.equal($('circleFirstChoiceDialog').open,true,'disabled close button cannot close tutorial choice dialog');
  assert.equal($('circleFirstChoiceDraw').disabled,false,'draw unlocked for circle 2');
  assert.equal($('circleFirstChoicePhoto').disabled,false,'photo unlocked for circle 2');
  env.analyzerState.attribute='bolt';
  env.analyzerState.role='攻撃';
  env.analyzerState.power='500';
  const drawClick=$('circleFirstChoiceDraw').fire('click');
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','Master draw explanation appears first');
  assert.match($('storyOverlayText').textContent,/魔法陣を描く/);
  assert.equal($('circleDrawingDialog').open,false,'drawing waits until Master finishes speaking');
  await advanceOverlay($);
  await drawClick;
  await wait(()=>$('circleDrawingDialog').open&&$('circleDrawingLessonDialog').open,'traditional drawing lesson opens right after Master');
  await $('circleDrawingLessonStart').fire('click');
  const pad=$('circleDrawingPad');
  const ptr=(id,x,y)=>({pointerId:id,clientX:x,clientY:y,pointerType:'touch',preventDefault(){}});
  pad.fire('pointerdown',ptr(1,80,80));pad.fire('pointermove',ptr(1,160,180));pad.fire('pointerup',ptr(1,160,180));
  await $('circleDrawingConfirm').fire('click');
  if($('circleDrawingLessonDialog').open){
   assert.equal($('tutorialTitle').textContent,'紋を書きましょう','first sigil entry also opens traditional sigil lesson');
   await $('circleDrawingLessonStart').fire('click');
  }
  pad.fire('pointerdown',ptr(2,90,90));pad.fire('pointermove',ptr(2,170,190));pad.fire('pointerup',ptr(2,170,190));
  await $('circleDrawingConfirm').fire('click');
  await wait(async()=>(await allCircles(db)).length===2,'second circle saved');
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','afterSecondCircle overlay');
  await advanceOverlay($);
  assert.match($('storyOverlayText').textContent,/あと1つ/);

  // Step 5b: Circle #3 via Camera -> opens choice dialog directly (no grimoire detour)
  await wait(()=>$('circleFirstChoiceDialog').open,'choice dialog opens directly for circle 3');
  assert.equal($('storyOverlay').parentNode,$('circleFirstChoiceDialog'));
  assert.equal($('storyOverlay').dataset.placement,'top');
  assert.equal($('closeCircleFirstChoice').disabled,true,'close button stays disabled for circle 3');
  env.analyzerState.attribute='aqua';
  env.analyzerState.role='回復';
  env.analyzerState.power='500';
  const photoClick=$('circleFirstChoicePhoto').fire('click');
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','Master photo explanation appears first');
  assert.match($('storyOverlayText').textContent,/魔法陣を撮る/);
  await advanceOverlay($);
  await photoClick;
  await wait(()=>$('tutorialOverlay').hidden===false,'traditional 5-page tutorial opens right after Master');
  await $('tutorialSkip').fire('click');
  await wait(()=>$('circleCameraDialog').open&&!$('cameraCapture').disabled,'camera opens after traditional tutorial');
  await $('cameraCapture').fire('click');
  await wait(async()=>(await allCircles(db)).length===3,'third circle saved');

  // Step 6: beforeBattle modal -> Master exam battle
  await wait(()=>!$('storyModal').hidden,'beforeBattle modal opens');
  assert.equal($('storyModal').dataset.scene,'training_ground');
  await advanceModal($);
  await wait(()=>$('battle').hidden===false&&!$('storyOverlay').hidden,'battle starts with battleStartHint overlay');
  assert.equal($('floorLabel').textContent,'最終試験');
  assert.equal($('battleEncounterLabel').textContent,'師匠との手合わせ');
  assert.equal($('enemyName').textContent,'師匠');
  await advanceOverlay($);
  let p=await getProfile(db);
  assert.equal(p.attempts,0,'Master exam does not count as a dungeon attempt');
  assert.equal(p.run.isTutorialBattle,true);
  assert.equal(p.run.enemy.id,'npc_master');

  // Verify permadeath-safe retry when hero HP would drop to 0
  p.run.hero.hp=1;
  await saveProfile(db,p);
  const dmgBtn={disabled:false,dataset:{cast:'-1'},closest(){return this;}};
  // Force reload-equivalent in-memory state via refreshDungeonViewFromBackup
  const appMod=await import('../assets/js/dungeon-app.mjs?integration=story-full');
  await appMod.refreshDungeonViewFromBackup();
  await doc.click(dmgBtn);
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','retry overlay appears on defeat');
  assert.match($('storyOverlayText').textContent,/試験の手合わせ/);
  await advanceOverlay($);
  await wait(async()=>(await getProfile(db)).run?.stage==='battle','retry restores battle stage');
  p=await getProfile(db);
  assert.equal(p.permadeathGeneration||0,0,'Master defeat never triggers permadeath');
  assert.equal(p.awaitingHeir||false,false,'no heir prompt on Master defeat');
  assert.equal(p.run.hero.hp,p.run.hero.stats.hp,'hero HP fully restored on retry');
  assert.equal(p.run.enemy.hp,p.run.enemy.stats.hp,'Master HP fully restored on retry');

  // Step 7-8: Defeat Master -> Victory modal -> Main game unlocked
  p.run.enemy.hp=1;
  await saveProfile(db,p);
  await appMod.refreshDungeonViewFromBackup();
  await doc.click({disabled:false,dataset:{cast:'0'},closest(){return this;}});
  await wait(()=>!$('storyModal').hidden,'victory modal opens');
  assert.match($('storyModalText').textContent,/見事だ/);
  await advanceModal($);
  await wait(()=>$('prepare').hidden===false,'main game prepare view opens');
  p=await getProfile(db);
  assert.equal(p.tutorialStoryDone,true);
  assert.equal(p.tutorialStory,null);
  assert.equal(p.run,null);
  assert.equal($('startAttack').disabled,false,'3 circles remain equipped and ready to dive');
  assert.equal($('tab-prepare').disabled,false,'tabs unlocked after story');
  assert.equal($('storyOverlay').hidden,true);
  assert.equal($('storyModal').hidden,true);
 }finally{
  Math.random=oldRandom;
  env.restore();
 }
}

// --- 6. Full E2E flow #2: 3x Auto-Synth, then Draw & Camera AFTER story only show traditional dialogs ---
{
 const env=fakeDungeonBrowser(),doc=env.document,$=id=>doc.getElementById(id);
 const parchment=$('circleDrawingParchment');parchment.naturalWidth=256;parchment.decode=async()=>{};
 const oldRandom=Math.random;Math.random=()=>0.5;
 try{
  const appMod=await import('../assets/js/dungeon-app.mjs?integration=story-synth-only');
  await wait(()=>$('aiNoticeDialog').open,'ai notice 2');
  await $('confirmAiNotice').fire('click');
  await wait(()=>$('backupSetupDialog').open,'backup setup');
  await $('setupWithoutBackup').fire('click');
  await wait(()=>$('nameDialog').open,'name dialog');
  $('playerNameInput').value='構築弟子';
  await $('nameForm').fire('submit');
  await wait(()=>!$('storyModal').hidden,'opening modal');
  await advanceModal($);

  const db=await openStore(env.factory);
  for(let i=1;i<=3;i++){
   await wait(()=>$('circleFirstChoiceDialog').open,'choice dialog '+i);
   await $('circleFirstChoiceSynthesize').fire('click');
   await wait(()=>$('circleSynthesizeDialog').open,'synth dialog '+i);
   if(i===1)assert.equal($('circleSynthesizeShuffle').disabled,true);
   else assert.equal($('circleSynthesizeShuffle').disabled,false,'free synth allows shuffle');
   await $('circleSynthesizeConfirm').fire('click');
   await wait(async()=>(await allCircles(db)).length===i,'circle '+i+' saved');
   if(i<3){
    await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','after circle '+i);
    await advanceOverlay($);
   }
  }
  await wait(()=>!$('storyModal').hidden,'beforeBattle modal');
  await advanceModal($);
  await wait(()=>!$('storyOverlay').hidden&&$('storyOverlay').dataset.mode==='dialogue','battle start hint');
  await advanceOverlay($);
  const p=await getProfile(db);
  p.run.enemy.hp=1;
  await saveProfile(db,p);
  await appMod.refreshDungeonViewFromBackup();
  await doc.click({disabled:false,dataset:{cast:'0'},closest(){return this;}});
  await wait(()=>!$('storyModal').hidden,'victory modal');
  await advanceModal($);
  await wait(()=>$('prepare').hidden===false,'story complete');

  // After story finishes, open Draw & Camera for the FIRST time: ONLY traditional dialogs appear!
  await doc.click({disabled:false,dataset:{view:'library'},closest(){return this;}});
  await $('openCircleCreate').fire('click');
  assert.equal($('closeCircleFirstChoice').disabled,false,'close button re-enabled after tutorial');
  await $('circleFirstChoiceDraw').fire('click');
  assert.equal($('storyOverlay').hidden,true,'Master never speaks on post-story first Draw');
  assert.equal($('storyModal').hidden,true,'Master modal never opens after story');
  assert.equal($('circleDrawingDialog').open,true);
  assert.equal($('circleDrawingLessonDialog').open,true,'traditional draw lesson still shows');
  await $('circleDrawingLessonStart').fire('click');
  await $('circleDrawingClose').fire('click');
  assert.equal($('circleFirstChoiceDialog').open,true,'closing post-story draw returns to choice dialog');

  await $('circleFirstChoicePhoto').fire('click');
  assert.equal($('storyOverlay').hidden,true,'Master never speaks on post-story first Camera');
  assert.equal($('storyModal').hidden,true,'Master modal never opens after story');
  assert.equal($('tutorialOverlay').hidden,false,'traditional 5-page paper tutorial still shows');
  await $('tutorialSkip').fire('click');
  await wait(()=>$('circleCameraDialog').open,'camera opens normally');
  await $('cameraStop').fire('click');
  if($('circleFirstChoiceDialog').open)await $('closeCircleFirstChoice').fire('click');

  // Re-check after simulated reload
  await appMod.refreshDungeonViewFromBackup();
  assert.equal($('storyModal').hidden,true,'Master never returns on reload');
  assert.equal($('storyOverlay').hidden,true,'Master overlay never returns on reload');
 }finally{
  Math.random=oldRandom;
  env.restore();
 }
}

console.log('PASS NPC tutorial story (unit, Master 5-hit/1-6th balance, HD-2D fallback, full E2E, post-story traditional-only)');
