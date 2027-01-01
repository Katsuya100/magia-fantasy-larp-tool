import assert from 'node:assert/strict';
import {
 renderBattleCards,
 BATTLE_TOAST_DURATION_MS,
 battleSpellUnavailableReason,
 createBattleToastController
} from '../assets/js/dungeon-battle-cards.mjs';

function tile(){
 const flags=new Set(['equipped']);
 const button={disabled:false,attributes:{},classList:{
  toggle(name,enabled){if(enabled)flags.add(name);else flags.delete(name);},
  contains(name){return flags.has(name);}
 },setAttribute(name,value){this.attributes[name]=value;},
 removeAttribute(name){delete this.attributes[name];}};
 const cooldown={textContent:'発動'},mp={textContent:'MP:?'},power={textContent:'威力:?'};
 const image={src:'blob:stable',isConnected:true};
 let seal=null;
 const photo={
  image,
  querySelector(selector){return selector==='.battle-spell-seal'?seal:null;},
  insertAdjacentHTML(position,html){
   assert.equal(position,'beforeend');
   assert.match(html,/battle-spell-seal/);
   seal={remove(){seal=null;}};
  }
 };
 const parts={'button[data-cast]':button,'.tile-cooldown':cooldown,'.circle-card-mp':mp,
  '.circle-card-power':power,'.battle-spell-photo':photo};
 return {button,cooldown,mp,power,photo,querySelector(selector){return parts[selector]||null;}};
}
const cards=[tile(),null,tile(),null,null];
let writes=0,html='';
const container={dataset:{},
 get innerHTML(){return html;},
 set innerHTML(value){writes++;html=value;},
 querySelectorAll(){return cards.map(card=>card||{querySelector(){return null;}});}
};
const ready={disabled:false,sealed:false,label:'魔法陣 1',cooldown:'発動',mp:'MP:?',power:'威力:?'};
const states=[ready,null,ready,null,null];
renderBattleCards(container,'a|empty|b|empty|empty',()=>'<div>initial</div>',states);
assert.equal(writes,1,'first render creates the layout');
const image=cards[0].photo.image;
const changed={disabled:true,sealed:true,label:'魔法陣 1 封印',cooldown:'待機 2',mp:'MP:9',power:'威力:5000'};
renderBattleCards(container,'a|empty|b|empty|empty',()=>{throw Error('existing DOM must not be recreated');},
 [changed,null,ready,null,null]);
assert.equal(writes,1,'next turn must reuse the full card subtree');
assert.equal(cards[0].photo.image,image,'the original image node survives');
assert.equal(image.src,'blob:stable','the image source remains intact');
assert.equal(cards[0].button.disabled,false,'unavailable spell remains clickable so taps can show a reason toast');
assert.equal(cards[0].button.attributes['aria-disabled'],'true','unavailable spell exposes aria-disabled');
assert.equal(cards[0].button.classList.contains('unavailable'),true);
assert.equal(cards[0].button.classList.contains('equipped'),false);
assert.equal(cards[0].button.attributes['aria-label'],'魔法陣 1 封印');
assert.equal(cards[0].cooldown.textContent,'待機 2');
assert.equal(cards[0].mp.textContent,'MP:9','first-use reveal updates numbers without replacing the card');
assert.equal(cards[0].power.textContent,'威力:5000');
assert.ok(cards[0].photo.querySelector('.battle-spell-seal'),'seal mark appears in the existing photo frame');

renderBattleCards(container,'a|empty|b|empty|empty',()=>{throw Error('same layout');},
 [{...changed,disabled:false,sealed:false,cooldown:'発動'},null,ready,null,null]);
assert.equal(cards[0].button.disabled,false,'casting becomes enabled when restrictions clear');
assert.equal(cards[0].button.attributes['aria-disabled'],undefined,'aria-disabled clears when casting is allowed');
assert.equal(cards[0].button.classList.contains('equipped'),true);
assert.equal(cards[0].photo.querySelector('.battle-spell-seal'),null,'seal mark clears');
assert.equal(writes,1,'unsealing does not replace any card');

renderBattleCards(container,'different loadout',()=>'<div>new loadout</div>',states);
assert.equal(writes,2,'genuine loadout changes may rebuild the card grid');

// Unit tests for unavailable spell reasons
const mpCost=spell=>spell.mp;
const isSealed=(hero,spell)=>hero.sealedRoles.includes(spell.role);
const baseHero=overrides=>({
 mp:10,
 cooldowns:[0,0],
 sealedRoles:[],
 spells:[{role:'attack',mp:10},{role:'support',mp:20}],
 ...overrides
});
assert.equal(battleSpellUnavailableReason(baseHero(),0,{spellMpCost:mpCost,isSpellSealed:isSealed}),'','castable spell has no reason');
assert.equal(battleSpellUnavailableReason(baseHero({spells:[null]}),0,{spellMpCost:mpCost,isSpellSealed:isSealed}),'','empty spell has no reason');
assert.equal(battleSpellUnavailableReason(baseHero(),1,{spellMpCost:mpCost,isSpellSealed:isSealed}),'MP不足');
assert.equal(battleSpellUnavailableReason(baseHero({cooldowns:[2,0]}),0,{spellMpCost:mpCost,isSpellSealed:isSealed}),'リキャスト待機中');
assert.equal(battleSpellUnavailableReason(baseHero({sealedRoles:['attack']}),0,{spellMpCost:mpCost,isSpellSealed:isSealed}),'封印中');
assert.equal(battleSpellUnavailableReason(baseHero({cooldowns:[0,1]}),1,{spellMpCost:mpCost,isSpellSealed:isSealed}),'リキャスト待機中・MP不足');
assert.equal(battleSpellUnavailableReason(baseHero({sealedRoles:['support'],cooldowns:[0,1]}),1,{spellMpCost:mpCost,isSpellSealed:isSealed}),'封印中・リキャスト待機中・MP不足');

// Unit tests for battle toast controller
const timers=[];
let nextTimerId=1;
const toastEl={hidden:true,style:{animation:''},offsetWidth:0};
const messageEl={textContent:''};
const hideCalls=[];
const toast=createBattleToastController({
 element:toastEl,
 messageElement:messageEl,
 durationMs:BATTLE_TOAST_DURATION_MS,
 show:el=>{el.hidden=false;},
 hide:(el,opts)=>{hideCalls.push(opts);el.hidden=true;},
 setTimer:(fn,ms)=>{
  const entry={id:nextTimerId++,fn,ms,cancelled:false,unreffed:false,unref(){this.unreffed=true;}};
  timers.push(entry);
  return entry;
 },
 clearTimer:entry=>{entry.cancelled=true;}
});
toast.show('MP不足');
assert.equal(toastEl.hidden,false);
assert.equal(messageEl.textContent,'MP不足');
assert.equal(timers[0].ms,BATTLE_TOAST_DURATION_MS);
assert.equal(timers[0].unreffed,true,'toast timer must unref so Node exits cleanly');
toast.show('リキャスト待機中');
assert.equal(timers[0].cancelled,true,'repeat show cancels the previous timer');
assert.equal(messageEl.textContent,'リキャスト待機中');
timers[1].fn();
assert.equal(toastEl.hidden,true,'toast auto-dismisses after duration');

toast.show('封印中');
assert.equal(toastEl.hidden,false);
toast.hide({immediate:true});
assert.equal(timers[2].cancelled,true,'manual hide cancels active timer');
assert.equal(toastEl.hidden,true);
assert.equal(hideCalls.at(-1)?.reducedMotion,true,'immediate hide passes reducedMotion');

console.log('PASS battle cards retain photo DOM, expose aria-disabled, report concise reasons, and drive toast lifecycle');
