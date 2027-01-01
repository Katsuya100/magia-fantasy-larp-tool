export const BATTLE_TOAST_DURATION_MS=2000;

export function battleSpellUnavailableReason(hero,index,{spellMpCost,isSpellSealed}={}){
 const spell=hero?.spells?.[index];
 if(!spell)return '';
 const reasons=[];
 if(isSpellSealed?.(hero,spell))reasons.push('封印中');
 if((hero.cooldowns?.[index]||0)>0)reasons.push('リキャスト待機中');
 if(typeof spellMpCost==='function'&&!(hero.mp>=spellMpCost(spell)))reasons.push('MP不足');
 return reasons.join('・');
}

export function createBattleToastController({
 element,
 messageElement,
 durationMs=BATTLE_TOAST_DURATION_MS,
 show=el=>{if(el)el.hidden=false;},
 hide=el=>{if(el)el.hidden=true;},
 setTimer=setTimeout,
 clearTimer=clearTimeout
}={}){
 let timer=null;
 const clear=()=>{
  if(timer!==null){clearTimer(timer);timer=null;}
 };
 const dismiss=({immediate=false}={})=>{
  clear();
  if(!element)return;
  hide(element,{reducedMotion:immediate});
 };
 const open=text=>{
  if(!element||!text)return;
  clear();
  const target=messageElement||element;
  target.textContent=text;
  if(!element.hidden&&element.style){
   element.style.animation='none';
   void element.offsetWidth;
   element.style.animation='';
  }
  show(element);
  timer=setTimer(()=>{
   timer=null;
   hide(element);
  },durationMs);
  timer?.unref?.();
 };
 return {show:open,hide:dismiss};
}

// Keep the equipped cards and their image nodes alive while a battle advances.
export function renderBattleCards(container,layout,buildMarkup,states){
 const frames=container.querySelectorAll?.(':scope > .battle-spell-frame');
 const reusable=container.dataset.battleCardLayout===layout
  &&frames?.length===states.length
  &&states.every((state,i)=>!state||(
   frames[i].querySelector('button[data-cast]')
   &&frames[i].querySelector('.tile-cooldown')
   &&frames[i].querySelector('.battle-spell-photo')
   &&frames[i].querySelector('.circle-card-mp')
   &&frames[i].querySelector('.circle-card-power')));
 if(!reusable){
  container.innerHTML=buildMarkup();
  container.dataset.battleCardLayout=layout;
  return;
 }
 states.forEach((state,i)=>{
  if(!state)return;
  const frame=frames[i],button=frame.querySelector('button[data-cast]');
  button.disabled=false;
  if(state.disabled)button.setAttribute('aria-disabled','true');
  else button.removeAttribute?.('aria-disabled');
  button.classList.toggle('unavailable',state.disabled);
  button.classList.toggle('equipped',!state.disabled);
  button.setAttribute('aria-label',state.label);
  frame.querySelector('.tile-cooldown').textContent=state.cooldown;
  frame.querySelector('.circle-card-mp').textContent=state.mp;
  frame.querySelector('.circle-card-power').textContent=state.power;
  const photo=frame.querySelector('.battle-spell-photo'),seal=photo.querySelector('.battle-spell-seal');
  if(state.sealed&&!seal)photo.insertAdjacentHTML('beforeend','<span class="battle-spell-seal" aria-hidden="true">封</span>');
  if(!state.sealed&&seal)seal.remove();
 });
}
