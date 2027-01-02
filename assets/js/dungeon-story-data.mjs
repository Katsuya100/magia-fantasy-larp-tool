// Placeholder NPC story data, dialogue scripts, state helpers, and sparring battle calibration.
// Designed so real NPC portraits and HD-2D sprites can be swapped in without touching flow logic.
import {ATTRS} from './dungeon-core.mjs?v=20261106.339';

export const STORY_STAGES=Object.freeze({
 INTRO:'intro',
 FORCED_SYNTH:'forced_synth',
 CREATE_REMAINING:'create_remaining',
 PRE_BATTLE:'pre_battle',
 BATTLE:'battle',
 VICTORY:'victory'
});

// To plug in real NPC artwork later:
//   - Set `portraits.<expression>` to an image path (e.g. 'assets/images/npc-master-normal.webp').
//   - To use a custom HD-2D battle sprite instead of `battleSpriteFallback`, add `npc_master`
//     to `assets/data/dungeon-hd2d-manifest.json` and `assets/hd2d/sprites/npc_master/`.
export const STORY_NPCS=Object.freeze({
 master:Object.freeze({
  id:'master',
  enemyId:'npc_master',
  name:'師匠',
  title:'大魔導師',
  battleSpriteFallback:'PC_WIZARD_M',
  portraits:Object.freeze({
   normal:'assets/images/npc-master-portrait.webp',
   smile:'assets/images/npc-master-portrait.webp',
   serious:'assets/images/npc-master-portrait.webp',
   proud:'assets/images/npc-master-portrait.webp'
  })
 })
});

// To plug in custom illustrated backgrounds later, set `bgImage` to an image URL.
export const STORY_SCENES=Object.freeze({
 atelier:Object.freeze({
  id:'atelier',
  label:'魔導工房',
  bgImage:'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp',
  stageLayer:'BG_MAGIC_ACADEMY_TRAINING'
 }),
 training_ground:Object.freeze({
  id:'training_ground',
  label:'迷宮の門前・試練場',
  bgImage:'assets/hd2d/backgrounds/BG_MAGIC_ACADEMY_TRAINING.webp',
  stageLayer:'BG_MAGIC_ACADEMY_TRAINING'
 })
});

const line=(expression,text)=>Object.freeze({speaker:'master',expression,text});

export const STORY_SCRIPTS=Object.freeze({
 opening:Object.freeze({
  mode:'modal',
  scene:'atelier',
  cta:'最終試験を始める',
  lines:Object.freeze([
   line('smile','よく来たな、{playerName}。ついに迷宮への扉をくぐる時が来たぞ。'),
   line('normal','お前の修行はもう十分だが、ギルドの掟でダンジョン探索の許可証を出すには最終試験が必要だ。'),
   line('serious','試験の内容は二つ。まず「魔導書」で魔法陣を3つ構築し、その後でわしと一戦交えることだ。'),
   line('normal','恐れることはない。最初の1つはわしが手取り足取り教えてやるから、安心してついてこい。'),
   line('smile','さあ、「魔導書」を開くぞ。準備はいいな？')
  ])
 }),
 guideForcedSynthesizeOpen:Object.freeze({
  mode:'overlay',
  ...line('normal','まずは一番手軽な『自動構築』を行なってみなさい。')
 }),
 guideForcedSynthesizeConfirm:Object.freeze({
  mode:'overlay',
  ...line('smile','構築の準備が整ったようだな。')
 }),
 guideFirstReveal:Object.freeze({
  mode:'overlay',
  ...line('smile','見事だ！初めての炎の魔法陣を構築できたようだな！では魔法陣を魔導書に刻みなさい。')
 }),
 afterFirstCircle:Object.freeze({
  mode:'overlay',
  cta:'了解した',
  lines:Object.freeze([
   line('normal','迷宮へ潜るには最低3つの魔法陣が必要だ。あと2つは「描く」「撮る」「自動構築」の3つから好きな方法で構築しなさい。'),
   line('smile','ちなみに手描きや撮影のほうが自動構築より高い威力になりやすい。色々試してみるといいぞ。')
  ])
 }),
 explainDrawFirst:Object.freeze({
  mode:'overlay',
  cta:'描き方を見る',
  lines:Object.freeze([
   line('normal','「魔法陣を描く」を選んだな。指で英語の呪文を書いてから、中央に紋を描くんだ。'),
   line('smile','このあと詳しい解説も開くから、よく見て描いてみるがいい。')
  ])
 }),
 explainPhotoFirst:Object.freeze({
  mode:'overlay',
  cta:'手順を見る',
  lines:Object.freeze([
   line('normal','「魔法陣を撮る」を選んだな。紙に外円・内円・英語の呪文・中央の紋を描いて撮影するんだ。'),
   line('smile','カメラを開く前に手順の解説を出すから、安心して準備するといいぞ。')
  ])
 }),
 explainSynthFreeFirst:Object.freeze({
  mode:'overlay',
  ...line('normal','今度は『組み直し』で好きな組み合わせを探せるぞ。気に入った魔法陣ができたら『決定』を押しなさい。')
 }),
 afterSecondCircle:Object.freeze({
  mode:'overlay',
  cta:'次へ',
  lines:Object.freeze([
   line('smile','これで2つ目だな！あと1つ、好きな方法で魔法陣を構築しなさい。')
  ])
 }),
 beforeBattle:Object.freeze({
  mode:'modal',
  scene:'training_ground',
  cta:'師匠に挑む',
  lines:Object.freeze([
   line('proud','おお、3つの魔法陣が揃ったな！よくぞここまで構築した、{playerName}。'),
   line('normal','その3つは術式スロットの1〜3番に組み込んでおいたぞ。迷宮でもこうして編成して戦うのだ。'),
   line('normal','最初は威力やMPが「？」になっているが、一度発動すれば正体が判明する。実際に撃って確かめるといい。'),
   line('serious','さあ、最終試験の締めくくりだ。わしを相手に実力を見せてみろ！')
  ])
 }),
 battleStartHint:Object.freeze({
  mode:'overlay',
  cta:'戦闘開始',
  lines:Object.freeze([
   line('normal','下の魔法陣をタップして攻撃しなさい。使った魔法陣は2ターン待機するから、他の術や通常攻撃も使い分けるんだぞ！')
  ])
 }),
 battleRetry:Object.freeze({
  mode:'overlay',
  cta:'再挑戦する',
  lines:Object.freeze([
   line('normal','むっ、今は少し勢いに押されたな。大丈夫、これは試験の手合わせだから傷は残らない。'),
   line('smile','HPとMPを全回復してやった。呼吸を整えて、もう一度挑んでみなさい！')
  ])
 }),
 victory:Object.freeze({
  mode:'modal',
  scene:'training_ground',
  cta:'冒険を始める',
  lines:Object.freeze([
   line('proud','……見事だ、{playerName}。わしの本気の模擬戦を乗り切ったな！'),
   line('smile','よし、正式にダンジョン探索の許可を出そう。お前はもう立派な魔導冒険者だ。'),
   line('normal','準備を整えたら迷宮へ潜り、魔導石や秘宝を集めてさらに強い魔法陣を育てていけ。'),
   line('proud','わしからの教えはここまでだ。さらばだ、{playerName}――お前の物語は今から始まるぞ！')
  ])
 })
});

export function createInitialStoryState(){
 return {
  stage:STORY_STAGES.INTRO,
  createdCount:0,
  guidedModes:{}
 };
}

export function isTutorialStoryActive(profile){
 return Boolean(profile?.tutorialStory&&!profile.tutorialStoryDone);
}

export function shouldStartTutorialStory(profile,circles=[]){
 if(!profile||!String(profile.name||'').trim())return false;
 if(profile.tutorialStoryDone)return false;
 if(profile.awaitingHeir||Number(profile.permadeathGeneration)>0)return false;
 if(profile.tutorialStory&&typeof profile.tutorialStory==='object')return true;
 return !profile.initialCircleChoiceDone
  &&!profile.tutorialDone
  &&!(Array.isArray(circles)&&circles.length>0)
  &&!profile.attempts
  &&!profile.returns
  &&!profile.run;
}

export function formatStoryText(text,profile){
 const name=String(profile?.name||'').trim()||'冒険者';
 return String(text||'').replace(/\{playerName\}/g,name);
}

export function remainingCirclesGuideLine(createdCount){
 const safe=Math.max(0,Math.min(3,Math.trunc(Number(createdCount)||0)));
 const remaining=Math.max(1,3-safe);
 return {
  speaker:'master',
  expression:'normal',
  text:'最終試験：魔法陣をあと'+remaining+'つ構築しよう（'+safe+' / 3）。「描く」「撮る」「自動構築」から自由に選べるぞ。'
 };
}

export function createMasterBattleUnit(hero,G){
 const heroHp=Math.max(60,Number(hero?.stats?.hp)||100);
 const neutralResists=Object.fromEntries(ATTRS.map(attr=>[attr,1]));
 const dummy={
  id:'npc_master_probe',
  level:1,
  base:{hp:100,mag:10,def:0,res:10},
  stats:{hp:100,mag:10,def:0,res:10},
  hp:100,
  maxMp:999,
  mp:999,
  spells:[],
  cooldowns:[],
  statuses:[],
  reviveArmed:false,
  reviveUsed:false,
  resists:neutralResists
 };
 const attackSpells=(hero?.spells||[]).filter(spell=>spell&&spell.role==='attack');
 let refDamage=0;
 if(attackSpells.length&&hero?.stats&&typeof G?.damage==='function'){
  const damages=attackSpells.map(spell=>G.damage(hero,dummy,spell,()=>0.5)).filter(d=>d>0);
  if(damages.length)refDamage=Math.max(...damages);
 }
 if(!(refDamage>0))refDamage=Math.max(15,Math.round(heroHp*0.35));
 // Calibrated so ~4 hits leave Master standing and the 5th hit defeats Master.
 const masterHp=Math.max(50,Math.round(refDamage*4.85));

 // Calibrated so Master's attack deals ~1/6 of the player's max HP.
 const targetDmg=Math.max(1,Math.round(heroHp/6));
 const heroDef=Math.max(0,Number(hero?.stats?.def)||0);
 const rawPower=100*(((targetDmg*(100+heroDef))/100)/20)**2;
 let spellPower=Math.max(1,Math.round(rawPower));
 const makeUnitWithPower=power=>({
  id:STORY_NPCS.master.enemyId,
  level:1,
  base:{hp:masterHp,mag:10,def:0,res:10},
  stats:{hp:masterHp,mag:10,def:0,res:10},
  hp:masterHp,
  maxMp:999,
  mp:999,
  spells:[
   {role:'attack',attribute:'law',power},
   {role:'attack',attribute:'flame',power},
   {role:'attack',attribute:'storm',power}
  ],
  cooldowns:[0,0,0],
  statuses:[],
  reviveArmed:false,
  reviveUsed:false,
  resists:{...neutralResists}
 });
 let unit=makeUnitWithPower(spellPower);
 if(hero?.stats&&typeof G?.damage==='function'){
  const measure=p=>{
   const probe=makeUnitWithPower(p);
   return G.damage(probe,hero,probe.spells[0],()=>0.5);
  };
  let bestPower=spellPower;
  let bestDiff=Math.abs(measure(bestPower)-targetDmg);
  for(let delta=-5;delta<=5;delta++){
   const candidate=Math.max(1,spellPower+delta);
   const diff=Math.abs(measure(candidate)-targetDmg);
   if(diff<bestDiff){bestDiff=diff;bestPower=candidate;}
  }
  if(bestPower!==spellPower){
   spellPower=bestPower;
   unit=makeUnitWithPower(spellPower);
  }
 }
 return unit;
}
