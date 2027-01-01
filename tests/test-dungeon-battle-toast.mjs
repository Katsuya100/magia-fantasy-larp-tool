import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fakeDungeonBrowser} from './helpers/fake-dungeon-browser.mjs';
import {openStore,getProfile,saveProfile,putCircle} from '../assets/js/dungeon-store.mjs';
import * as G from '../assets/js/dungeon-core.mjs';
import {configure} from '../assets/js/dungeon-tuning.mjs';

const csv=async name=>G.parseCsv(await readFile(new URL('../assets/data/dungeon-'+name+'.csv',import.meta.url),'utf8'));
const [balance,levels,floors,playerBase,enemies]=await Promise.all(
 ['balance','levels','floors','player-base','enemies'].map(csv));
configure({balance,levels,floors,playerBase});

const [html,css]=await Promise.all([
 readFile(new URL('../dungeon.html',import.meta.url),'utf8'),
 readFile(new URL('../assets/css/dungeon.css',import.meta.url),'utf8')
]);
assert.match(html,/<div id="battleToast" class="battle-toast" role="status" aria-live="polite" aria-atomic="true" hidden>/,
 'battle toast markup exists with live-region accessibility and starts hidden');
assert.match(css,/\.battle-toast\{[^}]*position:fixed;[^}]*left:50%;[^}]*top:50%;[^}]*transform:translate\(-50%,-50%\)/,
 'battle toast is centered in the viewport');
assert.match(css,/\.battle-spells button:disabled,\.battle-spells button\[aria-disabled="true"\]/,
 'aria-disabled spell buttons retain disabled dimming');

const wait=async(check,label)=>{
 const end=Date.now()+9000;
 while(!(await check())&&Date.now()<end)await new Promise(r=>setTimeout(r,25));
 assert.ok(await check(),label);
};
const btn=dataset=>({dataset,disabled:false,closest(){return this;}});

const env=fakeDungeonBrowser(),doc=env.document,$=id=>doc.getElementById(id);
const originalRandom=Math.random;
Math.random=()=>.5;
try{
 const db=await openStore(env.factory),profile=await getProfile(db);
 const spells=[
  {role:'attack',attribute:'flame',power:5000},
  {role:'support',attribute:'aqua',power:500},
  {role:'defense',attribute:'bolt',power:500},
  {role:'attack',attribute:'law',power:5000},
  null
 ];
 const ids=['t0','t1','t2','t3'];
 profile.name='トースト検証';
 profile.level=10;
 profile.returns=1;
 profile.slots=[...ids,null];
 for(let i=0;i<ids.length;i++){
  await putCircle(db,{
   id:ids[i],registeredAt:i+1,
   image:new Blob(['img-'+i],{type:'image/png'}),
   analysis:spells[i],revealed:true
  });
 }
 const hero=G.makeUnit(profile.base,profile.level,{},spells,'player');
 // Spell 0: MP insufficient (high power flame attack)
 // Spell 1: Cooldown only (support spell, low cost)
 // Spell 2: Sealed only (defense spell, low cost)
 // Spell 3: Cooldown + MP insufficient (high power law attack)
 const lowCost=G.spellMpCost(spells[1]);
 hero.mp=lowCost;
 hero.cooldowns=[0,2,0,3,0];
 hero.statuses=[{id:'debuff_law',kind:'debuff',attribute:'law',effect:'seal',sealedRoles:['defense'],sealedRole:'defense',turns:2}];
 const enemy=G.fromEnemy(enemies.find(row=>row.id==='boss_l010'),19);
 profile.run={
  floor:50,slotIds:[...profile.slots],hero,enemy,enemyName:'十層ボス',
  carry:[null,null,null],loot:[],xp:0,log:[],stage:'battle',battleTurns:0
 };
 await saveProfile(db,profile);

 const app=await import('../assets/js/dungeon-app.mjs?integration=battle-toast');
 await wait(()=>$('battle').hidden===false,'battle rendered');

 const markup=$('battleSpells').innerHTML;
 const button0=markup.match(/<button[^>]*data-cast="0"[^>]*>/)?.[0]||'';
 assert.match(button0,/aria-disabled="true"/,'unusable spell exposes aria-disabled="true"');
 assert.doesNotMatch(button0,/\sdisabled(?:=|\s|>)/,'unusable spell must not use native disabled attribute');

 // 1) MP不足 + tap-to-dismiss
 await doc.click(btn({cast:'0'}));
 assert.equal($('battleToast').hidden,false,'MP不足 opens toast');
 assert.equal($('battleToastMessage').textContent,'MP不足');
 assert.equal((await getProfile(db)).run.battleTurns,0,'unavailable tap must not consume a turn');
 await $('battleToast').fire('click',{stopPropagation(){}});
 assert.equal($('battleToast').hidden,true,'tapping toast dismisses it immediately');

 // 2) リキャスト待機中
 await doc.click(btn({cast:'1'}));
 assert.equal($('battleToast').hidden,false);
 assert.equal($('battleToastMessage').textContent,'リキャスト待機中');
 assert.equal((await getProfile(db)).run.battleTurns,0);

 // 3) 封印中
 await doc.click(btn({cast:'2'}));
 assert.equal($('battleToast').hidden,false);
 assert.equal($('battleToastMessage').textContent,'封印中');
 assert.equal((await getProfile(db)).run.battleTurns,0);

 // 4) Combined: リキャスト待機中・MP不足
 await doc.click(btn({cast:'3'}));
 assert.equal($('battleToast').hidden,false);
 assert.equal($('battleToastMessage').textContent,'リキャスト待機中・MP不足');
 assert.equal((await getProfile(db)).run.battleTurns,0);

 // 5) Switching view away from battle dismisses open toast
 await doc.click(btn({view:'home'}));
 assert.equal($('battleToast').hidden,true,'switching away from battle closes toast');
 await doc.click(btn({view:'dungeon'}));
 assert.equal($('battle').hidden,false);

 // 6) Performing a usable action (basic attack) dismisses an open toast and consumes turn
 await doc.click(btn({cast:'0'}));
 assert.equal($('battleToast').hidden,false);
 await doc.click(btn({cast:'-1'}));
 assert.equal($('battleToast').hidden,true,'usable action dismisses toast');
 assert.equal((await getProfile(db)).run.battleTurns,1,'basic attack still executes');

 // 7) Missing-image slot toast
 const current=await getProfile(db);
 current.run.slotIds[4]='missing-photo';
 await saveProfile(db,current);
 await app.refreshDungeonViewFromBackup();
 assert.match($('battleSpells').innerHTML,/data-spell-unavailable="画像なし"/,'missing-image tile carries toast reason');
 await doc.click({dataset:{spellUnavailable:'画像なし'},closest(selector){return selector==='[data-spell-unavailable]'?this:null;}});
 assert.equal($('battleToast').hidden,false);
 assert.equal($('battleToastMessage').textContent,'画像なし');

 console.log('PASS battle unavailable spell toast notifications (MP不足, リキャスト待機中, 封印中, combined, 画像なし, tap dismiss, view/action dismiss)');
}finally{
 Math.random=originalRandom;
 env.restore();
}
