// First-launch NPC story controller supporting two presentation patterns:
//   1. Modal with background scene & standing portrait (`playModal`)
//   2. Live-screen overlay speech window (`playOverlay` and non-blocking `showGuide`)
// Designed strictly with basic DOM APIs so headless Node tests run identically to browsers.
import {showUiOverlay,hideUiOverlay} from './dungeon-ui-transitions.mjs?v=20261106.339';
import {STORY_NPCS,STORY_SCENES,formatStoryText} from './dungeon-story-data.mjs?v=20270102.383';

const EXPRESSION_META={
 normal:{eyebrow:'M 38 42 Q 44 40 48 42 M 58 42 Q 62 40 68 42',mouth:'M 47 56 Q 53 58 59 56',glow:'#7fd0ff'},
 smile:{eyebrow:'M 38 41 Q 43 38 48 41 M 58 41 Q 63 38 68 41',mouth:'M 46 54 Q 53 61 60 54',glow:'#ffd87f'},
 serious:{eyebrow:'M 37 40 L 48 44 M 69 40 L 58 44',mouth:'M 47 57 L 59 56',glow:'#ff9b6b'},
 proud:{eyebrow:'M 38 40 Q 43 37 48 40 M 58 40 Q 63 37 68 40',mouth:'M 45 55 Q 53 62 61 54',glow:'#ffe39e'}
};

// Placeholder portrait SVG until real NPC art URLs are placed in STORY_NPCS.master.portraits.
export function npcPlaceholderPortraitSvg(expression='normal'){
 const key=Object.hasOwn(EXPRESSION_META,expression)?expression:'normal';
 const meta=EXPRESSION_META[key];
 return '<svg class="story-placeholder-svg" data-expression="'+key+'" viewBox="0 0 106 128" role="img" aria-label="師匠（仮イラスト）">'
  +'<defs>'
  +'<radialGradient id="storyAura-'+key+'" cx="50%" cy="38%" r="55%"><stop offset="0%" stop-color="'+meta.glow+'" stop-opacity="0.38"/><stop offset="100%" stop-color="'+meta.glow+'" stop-opacity="0"/></radialGradient>'
  +'<linearGradient id="storyRobe-'+key+'" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#35466d"/><stop offset="100%" stop-color="#141a2b"/></linearGradient>'
  +'</defs>'
  +'<circle cx="53" cy="52" r="46" fill="url(#storyAura-'+key+')"/>'
  +'<path d="M18 128 L24 84 Q53 72 82 84 L88 128 Z" fill="url(#storyRobe-'+key+')" stroke="#e6c47e" stroke-width="1.6"/>'
  +'<path d="M36 82 L53 108 L70 82" fill="none" stroke="#e6c47e" stroke-width="1.6" stroke-linejoin="round"/>'
  +'<circle cx="53" cy="96" r="5" fill="'+meta.glow+'" opacity="0.9"/>'
  +'<path d="M26 38 Q53 10 80 38 L86 44 Q53 34 20 44 Z" fill="#232c4d" stroke="#e6c47e" stroke-width="1.4"/>'
  +'<path d="M38 30 L53 5 L68 30 Z" fill="#2b3860" stroke="#e6c47e" stroke-width="1.4"/>'
  +'<ellipse cx="53" cy="50" rx="18" ry="20" fill="#f0d7b8" stroke="#c89f72" stroke-width="1"/>'
  +'<path d="M35 46 Q34 72 53 84 Q72 72 71 46 Q66 64 53 66 Q40 64 35 46 Z" fill="#e6e9f2" stroke="#b9c0d2" stroke-width="1"/>'
  +'<path d="'+meta.eyebrow+'" fill="none" stroke="#2c3144" stroke-width="2" stroke-linecap="round"/>'
  +'<circle cx="44" cy="47" r="2.2" fill="#252c44"/><circle cx="62" cy="47" r="2.2" fill="#252c44"/>'
  +'<path d="'+meta.mouth+'" fill="none" stroke="#6c4d3c" stroke-width="2" stroke-linecap="round"/>'
  +'</svg>';
}

function renderPortraitHtml(npc,expression='normal'){
 const url=npc?.portraits?.[expression]||npc?.portraits?.normal||null;
 if(url){
  const alt=String(npc?.name||'NPC');
  return '<img class="story-portrait-img" src="'+url+'" alt="'+alt+'">';
 }
 return npcPlaceholderPortraitSvg(expression);
}

export function initStoryController(doc,{getProfile=()=>null}={}){
 const $=id=>doc.getElementById(id);
 const modal=$('storyModal');
 const modalSceneLabel=$('storyModalSceneLabel');
 const modalPortrait=$('storyModalPortrait');
 const modalSpeaker=$('storyModalSpeaker');
 const modalTitle=$('storyModalTitle');
 const modalProgress=$('storyModalProgress');
 const modalText=$('storyModalText');
 const modalNext=$('storyModalNext');

 const overlay=$('storyOverlay');
 const overlayHome=$('storyOverlayHome');
 const overlayAvatar=$('storyOverlayAvatar');
 const overlaySpeaker=$('storyOverlaySpeaker');
 const overlayText=$('storyOverlayText');
 const overlayNext=$('storyOverlayNext');
 const appRoot=$('dungeonApp');

 if(modal)modal.hidden=true;
 if(overlay){
  overlay.hidden=true;
  if(!overlay.parentNode&&overlayHome)overlayHome.appendChild(overlay);
 }

 let activeModal=null;
 let activeOverlay=null;
 let guideTargetEl=null;

 function clearTarget(){
  if(guideTargetEl?.dataset){
   delete guideTargetEl.dataset.storyTarget;
   delete guideTargetEl.dataset.storyFinger;
  }
  guideTargetEl=null;
 }

 function restoreOverlayHome(){
  if(overlay&&overlayHome&&overlay.parentNode!==overlayHome){
   overlayHome.appendChild(overlay);
  }
 }

 function setAppStoryFlag(){
  if(!appRoot?.dataset)return;
  const guiding=Boolean(overlay&&!overlay.hidden&&overlay.dataset?.mode==='guide');
  if(guiding)appRoot.dataset.storyActive='true';
  else delete appRoot.dataset.storyActive;
 }

 function paintModalLine(){
  if(!activeModal)return;
  const {script,index}=activeModal;
  const lines=script.lines||[];
  const item=lines[index];
  const npc=STORY_NPCS[item?.speaker]||STORY_NPCS.master;
  const scene=STORY_SCENES[script.scene]||STORY_SCENES.atelier;
  if(modal.dataset)modal.dataset.scene=scene.id;
  if(scene.bgImage)modal.style?.setProperty?.('--story-bg-image','url("'+scene.bgImage+'")');
  else modal.style?.removeProperty?.('--story-bg-image');
  if(modalSceneLabel)modalSceneLabel.textContent=scene.label;
  if(modalPortrait)modalPortrait.innerHTML=renderPortraitHtml(npc,item?.expression||'normal');
  if(modalSpeaker)modalSpeaker.textContent=npc.name;
  if(modalTitle)modalTitle.textContent=npc.title||'';
  if(modalProgress)modalProgress.textContent=(index+1)+' / '+lines.length;
  if(modalText)modalText.textContent=formatStoryText(item?.text||'',getProfile?.());
  if(modalNext)modalNext.textContent=index>=lines.length-1?(script.cta||'進む'):'次へ';
 }

 function finishModal(){
  const state=activeModal;
  if(!state)return;
  activeModal=null;
  hideUiOverlay(modal);
  appRoot?.removeAttribute?.('inert');
  state.resolve();
 }

 function advanceModal(){
  if(!activeModal)return;
  const lines=activeModal.script.lines||[];
  if(activeModal.index<lines.length-1){
   activeModal.index++;
   paintModalLine();
  }else{
   finishModal();
  }
 }

 function playModal(script){
  if(!modal||!script?.lines?.length)return Promise.resolve();
  clearTarget();
  if(activeOverlay)finishOverlay();
  if(overlay&&!overlay.hidden){
   hideUiOverlay(overlay);
   restoreOverlayHome();
   setAppStoryFlag();
  }
  if(activeModal)finishModal();
  return new Promise(resolve=>{
   activeModal={script,index:0,resolve};
   paintModalLine();
   appRoot?.setAttribute?.('inert','');
   showUiOverlay(modal);
   modalNext?.focus?.();
  });
 }

 function paintOverlayLine(){
  if(!activeOverlay)return;
  const {script,index}=activeOverlay;
  const lines=script.lines||[];
  const item=lines[index];
  const npc=STORY_NPCS[item?.speaker]||STORY_NPCS.master;
  if(overlay.dataset){
   overlay.dataset.mode='dialogue';
   overlay.dataset.expression=item?.expression||'normal';
  }
  if(overlayAvatar)overlayAvatar.innerHTML=renderPortraitHtml(npc,item?.expression||'normal');
  if(overlaySpeaker)overlaySpeaker.textContent=npc.name;
  if(overlayText)overlayText.textContent=formatStoryText(item?.text||'',getProfile?.());
  if(overlayNext){
   overlayNext.hidden=false;
   overlayNext.textContent=index>=lines.length-1?(script.cta||'次へ'):'次へ';
  }
  setAppStoryFlag();
 }

 function finishOverlay(){
  const state=activeOverlay;
  if(!state)return;
  activeOverlay=null;
  hideUiOverlay(overlay);
  restoreOverlayHome();
  setAppStoryFlag();
  state.resolve();
 }

 function advanceOverlay(){
  if(!activeOverlay)return;
  const lines=activeOverlay.script.lines||[];
  if(activeOverlay.index<lines.length-1){
   activeOverlay.index++;
   paintOverlayLine();
  }else{
   finishOverlay();
  }
 }

 function playOverlay(script,{host=null}={}){
  if(!overlay||!script?.lines?.length)return Promise.resolve();
  clearTarget();
  if(activeOverlay)finishOverlay();
  const targetHost=host||overlayHome;
  if(targetHost&&overlay.parentNode!==targetHost)targetHost.appendChild(overlay);
  return new Promise(resolve=>{
   activeOverlay={script,index:0,resolve};
   paintOverlayLine();
   showUiOverlay(overlay);
   overlayNext?.focus?.();
  });
 }

 function showGuide(line,{host=null,targetId=null,finger=false}={}){
  if(!overlay||!line)return;
  if(activeOverlay)finishOverlay();
  clearTarget();
  const npc=STORY_NPCS[line.speaker]||STORY_NPCS.master;
  const targetHost=host||overlayHome;
  if(targetHost&&overlay.parentNode!==targetHost)targetHost.appendChild(overlay);
  if(overlay.dataset){
   overlay.dataset.mode='guide';
   overlay.dataset.expression=line.expression||'normal';
  }
  if(overlayAvatar)overlayAvatar.innerHTML=renderPortraitHtml(npc,line.expression||'normal');
  if(overlaySpeaker)overlaySpeaker.textContent=npc.name;
  if(overlayText)overlayText.textContent=formatStoryText(line.text||'',getProfile?.());
  if(overlayNext)overlayNext.hidden=true;
  if(targetId){
   const target=$(targetId);
   if(target?.dataset){
    target.dataset.storyTarget='true';
    if(finger)target.dataset.storyFinger='true';
    guideTargetEl=target;
   }
  }
  showUiOverlay(overlay);
  setAppStoryFlag();
 }

 function clearGuide(){
  if(activeOverlay)return;
  clearTarget();
  if(overlay&&!overlay.hidden)hideUiOverlay(overlay);
  restoreOverlayHome();
  setAppStoryFlag();
 }

 function reset(){
  if(activeModal){
   const state=activeModal;
   activeModal=null;
   hideUiOverlay(modal);
   appRoot?.removeAttribute?.('inert');
   state.resolve();
  }else if(modal&&!modal.hidden){
   hideUiOverlay(modal);
   appRoot?.removeAttribute?.('inert');
  }
  if(activeOverlay){
   const state=activeOverlay;
   activeOverlay=null;
   hideUiOverlay(overlay);
   restoreOverlayHome();
   state.resolve();
  }else if(overlay&&!overlay.hidden){
   hideUiOverlay(overlay);
   restoreOverlayHome();
  }
  clearTarget();
  setAppStoryFlag();
 }

 modalNext?.addEventListener('click',advanceModal);
 modal?.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){
   event.preventDefault();
   advanceModal();
  }
 });
 overlayNext?.addEventListener('click',advanceOverlay);

 return {
  playModal,
  playOverlay,
  showGuide,
  clearGuide,
  reset,
  isOpen:()=>Boolean((modal&&!modal.hidden)||(overlay&&!overlay.hidden&&overlay.dataset?.mode==='dialogue'))
 };
}
