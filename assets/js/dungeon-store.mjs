import {startingBase,XP_SCALE,nextXp} from './dungeon-core.mjs?v=20261106.339';
import {applySavedUpgrade} from './dungeon-upgrades.mjs';
import {recordFingerprint,photoDescriptors,photoEvidence,profilePhotoEvidence,digestPhoto,verifyLocalSnapshot} from './dungeon-cloud-integrity.mjs';
import {prepareProfilePhotoRefs,restoreProfilePhotoRefs} from './dungeon-profile-photo-refs.mjs';
const DB_NAME='magia-dungeon-v1';
// v3 blocks old v2 game tabs from reopening after conversion.
const DB_VERSION=3;
const STORES=['circles','settings'];
// Modules can be imported with and without cache keys; preserve one listener bus.
const changes=globalThis[Symbol.for('magia-dungeon-save-changes')]??=new WeakMap();
// Keep a stale caller's DB handle usable without changing the public store API.
const connections=globalThis[Symbol.for('magia-dungeon-connections')]??=new WeakMap();
async function liveConnection(db){
 const state=connections.get(db);
 if(!state)return validateDatabase(db);
 if(state.current)return validateDatabase(state.current);
 if(!state.opening){
  state.opening=openStore(state.factory,state).finally(()=>{state.opening=null;});
 }
 return state.opening;
}
function checkedTransaction(db,stores,mode){
 try{return db.transaction(stores,mode);}
 catch(error){
  if(error?.name==='InvalidStateError'&&/closing|closed|connection/i.test(String(error.message||''))){
   const retryable=new Error(error.message,{cause:error});
   retryable.name=error.name;retryable.closedConnection=true;
   throw retryable;
  }
  throw error;
 }
}
async function withLiveDatabase(db,operation){
 const state=connections.get(db);
 const current=await liveConnection(db);
 try{return await operation(current);}
 catch(error){
  // Retry only a synchronous transaction-open failure, never an in-flight
  // write/abort whose commit status could be ambiguous.
  if(!error?.closedConnection||!state)throw error;
  if(state.current===current){
   state.current=null;
   try{current.close();}catch{}
  }
  return operation(await liveConnection(db));
 }
}
// A successor name is stored separately so naming never rewrites large Blob
// values nested inside permadeath legacies. The signed profile is assembled
// from the canonical profile plus this small overlay when read.
const HEIR_NAME_KEY='heirNameOverride';
export const XP_INTEGER_VERSION=1;
// Reject fractional EXP writes in current saves.
function assertWholeXp(profile){
 if(profile?.xpIntegerVersion!==XP_INTEGER_VERSION)return;
 const values=[['profile.xp',profile.xp]];
 if(profile.run)values.push(['run.xp',profile.run.xp??0]);
 if(profile.pendingReturn){
  values.push(['pendingReturn.gained',profile.pendingReturn.gained??0]);
  if(profile.pendingReturn.before)values.push(['pendingReturn.before.xp',profile.pendingReturn.before.xp]);
 }
 for(const [label,value] of values)
  if(!Number.isSafeInteger(value)||value<0)
   throw Error(label+' は整数EXPで保存してください。');
}
const thumbnailKey=id=>'circleThumbnail:'+id;
function applyHeirName(profile,overlay){
 return profile&&overlay?{...profile,...overlay}:profile;
}
// One random identity for the entire save history, including permadeath heirs.
function withPlayId(profile){
 if(!profile.playId){
  if(!globalThis.crypto?.randomUUID)throw Error('プレイの識別には安全なHTTPS接続が必要です。');
  profile.playId=globalThis.crypto.randomUUID();
 }
 return profile;
}
function notifyDungeonDataChange(db){
 for(const cb of changes.get(db)||[])try{cb();}catch(error){console.error('セーブ変更通知の失敗',error);}
}
export function onDungeonDataChange(db,cb){
 if(!changes.has(db))changes.set(db,new Set());
 changes.get(db).add(cb);
 return ()=>changes.get(db)?.delete(cb);
}
export function validateDatabase(db){
  if(!db||typeof db.transaction!=='function')throw Error('ブラウザの保存領域を開けませんでした。通常モードでページを開き直してください。');
  if(!STORES.every(name=>db.objectStoreNames?.contains(name)))throw Error('魔導書の保存領域が不完全です。ブラウザのサイトデータ設定を確認してください。');
  return db;
}
export function openStore(factory=globalThis.indexedDB,existingState=null){
  return new Promise((resolve,reject)=>{
    if(!factory?.open){reject(Error('このブラウザでは魔導書を保存できません（IndexedDB非対応）。'));return;}
    let settled=false;
    const fail=e=>{if(!settled){settled=true;reject(e instanceof Error?e:Error(String(e)));}};
    let q;
    try{q=factory.open(DB_NAME,DB_VERSION);}catch(e){fail(e);return;}
    q.onupgradeneeded=()=>{const db=q.result;if(!db)throw Error('保存データベースの初期化に失敗');for(const name of STORES)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,name==='circles'?{keyPath:'id'}:undefined);};
    q.onsuccess=event=>{
      let db;
      try{db=validateDatabase(event?.target?.result||q.result);}
      catch(e){fail(e);return;}
      if(!settled){
       settled=true;
       const state=existingState||{factory,current:null,opening:null};
       state.current=db;
       connections.set(db,state);
       db.onversionchange=()=>{if(state.current===db)state.current=null;db.close();};
       db.onclose=()=>{if(state.current===db)state.current=null;};
       resolve(db);
      }
    };
    q.onerror=()=>fail(q.error||Error('魔導書の保存領域を開けませんでした。'));
    q.onblocked=()=>fail(Error('別のタブで魔導書を開いています。ほかのタブを閉じて再度お試しください。'));
  });
}
function request(db,store,mode,op,{silent=false}={}){
  return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  let result,tx;
  try{
   tx=checkedTransaction(live,store,mode);
   tx.oncomplete=()=>{if(mode==='readwrite'&&!silent)notifyDungeonDataChange(db);resolve(result);};
   tx.onerror=()=>reject(tx.error||Error('保存に失敗しました。'));
   tx.onabort=()=>reject(tx.error||Error('保存が中断されました。'));
   const q=op(tx.objectStore(store));
   q.onsuccess=()=>{result=q.result;};
   q.onerror=()=>reject(q.error||Error('保存データにアクセスできません。'));
  }catch(error){reject(error);}
 }));
}
// Read and verify the previous seal BEFORE applying writes. A missing record
// cannot be silently legitimized by a later (unrelated) profile update.
function mutate(db,perform,overrides={},profileHashes=null,{writesProfile=false,photoWrites=new Map(),expectedRevision=null}={}){
  return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  let tx,committedAt;
  try{
   tx=checkedTransaction(live,STORES,'readwrite');
   const settings=tx.objectStore('settings'),items=tx.objectStore('circles');
   const previousProfile=settings.get('profile'),previousCircles=items.getAll(),previousSeal=settings.get('integrity');
   const previousName=settings.get(HEIR_NAME_KEY);
   let reads=0;
   const missingPhotos=new Set();
   const ready=()=>{
    if(++reads!==4+photoWrites.size)return;
    try{
     const p=applyHeirName(previousProfile.result,previousName.result),c=previousCircles.result,seal=previousSeal.result;
     const sourceRecords=p?recordFingerprint({profile:p,circles:c}):null;
     if(seal?.version===1){
      if(!p||seal.records!==sourceRecords||seal.savedAt===undefined)throw Error('保存データの整合性が一致しません。復元が必要です。');
     }
     // Detect stale in-memory profiles within the same write transaction.
     if(writesProfile&&expectedRevision!==null){
      const actual=Number.isSafeInteger(p?.saveRevision)?p.saveRevision:0;
      if(actual!==expectedRevision)throw Error('別のタブでセーブが更新されました。進捗を保護するため保存を停止しました。再読み込みしてください。');
     }
     perform(settings,items,c);
     // Store only newly encountered historical photos, atomically with the
     // metadata and integrity seal. Ordinary equipment saves never rewrite them.
     for(const [id,{circle}] of photoWrites)if(missingPhotos.has(id))items.put(circle);
     // A subsequent normal profile write incorporates the virtual name.
     // Delete the overlay atomically so stale names never override it.
     if(writesProfile)settings.delete(HEIR_NAME_KEY);
     const nextProfile=settings.get('profile'),nextCircles=items.getAll();
     let after=0;
     const stamp=()=>{
      if(++after!==2)return;
      const next={profile:applyHeirName(nextProfile.result,writesProfile?null:previousName.result),circles:nextCircles.result};
      if(!next.profile)return;
      const desc=photoDescriptors(next.circles),old=seal?.photos||{};
      const photos=Object.fromEntries(next.circles.map(circle=>[circle.id,
       Object.hasOwn(overrides,circle.id)?overrides[circle.id]:
       photoWrites.has(circle.id)?photoWrites.get(circle.id).hash:
       Object.hasOwn(old,circle.id)?old[circle.id]:
       desc[circle.id]===null?null:'unknown'
      ]));
      const savedAt=Math.max(Date.now(),Number(seal?.savedAt||0)+1);
      committedAt=savedAt;
      settings.put({version:1,records:recordFingerprint(next),photos,profilePhotos:profileHashes||seal?.profilePhotos||{},savedAt,
       legacy:Boolean(seal?.legacy||(!seal&&Boolean(p||c.length))||Object.values(photos).includes('unknown'))},'integrity');
     };
     nextProfile.onsuccess=stamp;nextCircles.onsuccess=stamp;
    }catch(error){
     try{tx.abort?.();}catch{}
     reject(error);
    }
   };
   previousProfile.onsuccess=ready;previousCircles.onsuccess=ready;previousSeal.onsuccess=ready;previousName.onsuccess=ready;
   for(const id of photoWrites.keys()){
    // getKey checks existence without deserializing or rewriting an image.
    const existing=items.getKey(id);
    existing.onsuccess=()=>{if(existing.result===undefined)missingPhotos.add(id);ready();};
   }
   tx.oncomplete=()=>{notifyDungeonDataChange(db);resolve(committedAt);};
   tx.onerror=()=>reject(tx.error||Error('セーブの保存に失敗しました。'));
   tx.onabort=()=>reject(tx.error||Error('セーブの整合性を確認できませんでした。'));
  }catch(error){reject(error);}
 }));
}
// Lost magic stays in 'circles'; only its ownership changes across characters.
function lostCircleIds(profile){
 const lost=new Set();
 const scan=legacy=>{
  for(const circle of legacy?.circles||[])if(circle?.id)lost.add(circle.id);
  for(const reward of legacy?.loot||[])if(reward?.type==='legacy')scan(reward.legacy);
 };
 for(const legacy of profile?.legacies||[])scan(legacy);
 for(const reward of profile?.run?.loot||[])if(reward?.type==='legacy')scan(reward.legacy);
 return lost;
}
export async function allCircles(db){
 const [circles,profile]=await Promise.all([
  request(db,'circles','readonly',s=>s.getAll()),
  request(db,'settings','readonly',s=>s.get('profile'))
 ]);
 const upgrades=profile?.circleUpgrades||{},overrides=profile?.magicOverrides||{},lost=lostCircleIds(profile);
 return circles.filter(circle=>!lost.has(circle.id))
  .map(circle=>{
   // The circles store owns immutable photo bytes; legacy profile metadata
   // must never shadow a restored original with a stale image field.
   const {image:_ignored,...metadata}=overrides[circle.id]||{};
   return applySavedUpgrade({...circle,...metadata},upgrades[circle.id]);
  });
}
export async function putCircle(db,circle,{repairImage=false}={}){
 const proof=circle.image==null?null:await digestPhoto(circle.image);
 const before=await readDungeonSnapshot(db);
 const prior=before.integrity?.photos?.[circle.id];
 // Regular record edits must never "bless" bytes that differ from the
 // previously trusted photo. Explicit repair is limited to the recovery UI.
 if(!repairImage&&typeof prior==='string'&&prior!=='unknown'&&proof!==prior)
  throw Error('以前の画像検証記録と一致しません。画像復旧画面から撮り直してください。');
 if(repairImage&&proof===null)throw Error('復旧画像がありません。');
 return mutate(db,(settings,items)=>{items.put(circle);if(repairImage)settings.delete(thumbnailKey(circle.id));},{[circle.id]:proof});
}
export const deleteCircle=(db,id)=>mutate(db,(settings,items)=>{items.delete(id);settings.delete(thumbnailKey(id));});
// Derived photos are not part of the sealed save or Drive backup.
export async function getCircleThumbnail(db,circle,createThumbnail,size=192){
 const [saved,integrity]=await Promise.all([
  request(db,'settings','readonly',s=>s.get(thumbnailKey(circle.id))),
  request(db,'settings','readonly',s=>s.get('integrity'))
 ]);
 const proof=integrity?.photos?.[circle.id];
 if(typeof proof==='string'&&saved?.proof===proof&&saved.image instanceof Blob&&saved.image.size&&(saved.size||192)>=size)return saved.image;
 const image=await createThumbnail(circle.image,size);
 if(typeof proof==='string'){
  // A full local-storage quota must not prevent viewing an existing photo.
  try{await request(db,'settings','readwrite',s=>s.put({proof,image,size},thumbnailKey(circle.id)),{silent:true});}
  catch(error){console.warn('縮小画像のキャッシュを保存できませんでした',error);}
 }
 return image;
}

// Atomically erase only this dungeon game's own IndexedDB data.
// Keeping both stores in one transaction prevents a partially erased profile.
export function clearDungeonData(db){
  return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  try{
   const transaction=checkedTransaction(live,STORES,'readwrite');
   transaction.oncomplete=()=>{notifyDungeonDataChange(db);resolve();};
   transaction.onerror=()=>reject(transaction.error||Error('保存データの削除に失敗しました。'));
   transaction.onabort=()=>reject(transaction.error||Error('保存データの削除が中断されました。'));
   for(const name of STORES)transaction.objectStore(name).clear();
  }catch(error){reject(error);}
 }));
}
async function trustedProfileHashes(db,profile){
 const hashes=await profilePhotoEvidence(profile);
 const seal=await request(db,'settings','readonly',s=>s.get('integrity'));
 // The write transaction independently validates this seal against the
 // current stored profile and circles before committing any modification.
 if(seal?.version===1&&!seal.legacy){
  const trusted=new Set([...Object.values(seal.photos||{}),...Object.values(seal.profilePhotos||{})].filter(x=>typeof x==='string'));
  if(Object.values(hashes).some(hash=>!trusted.has(hash)))
   throw Error('未確認の遺物画像があります。Driveへ誤保存しないため更新を停止しました。');
 }
 return hashes;
}
export async function saveProfile(db,p){
 assertWholeXp(p);
 withPlayId(p);
 const expectedRevision=Number.isSafeInteger(p.saveRevision)?p.saveRevision:0;
 const hashes=await trustedProfileHashes(db,p);
 const prepared=await prepareProfilePhotoRefs(p);
 const nextRevision=expectedRevision+1;
 if(!Number.isSafeInteger(nextRevision))throw Error('セーブの改訂番号が上限を超えました。');
 await mutate(db,settings=>settings.put({...prepared.profile,saveRevision:nextRevision},'profile'),{},hashes,
  {writesProfile:true,photoWrites:prepared.photos,expectedRevision});
 p.saveRevision=nextRevision;
}
// One IndexedDB transaction prevents a lost/recovered photo and its owner from diverging.
export async function saveProfileWithCircles(db,profile,added=[],removed=[]){
 assertWholeXp(profile);
 withPlayId(profile);
 const hashes=await photoEvidence(added),profileHashes=await trustedProfileHashes(db,profile);
 if(added.length){
  profile.magicOverrides={...(profile.magicOverrides||{})};
  for(const circle of added){
   const {image,...metadata}=circle;
   profile.magicOverrides[circle.id]=metadata;
  }
 }
 const expectedRevision=Number.isSafeInteger(profile.saveRevision)?profile.saveRevision:0;
 const nextRevision=expectedRevision+1;
 if(!Number.isSafeInteger(nextRevision))throw Error('セーブの改訂番号が上限を超えました。');
 const prepared=await prepareProfilePhotoRefs(profile);
 const lost=lostCircleIds(profile);
 await mutate(db,(settings,items,previousCircles)=>{
  const present=new Set(previousCircles.map(circle=>circle.id));
  // A lost magic circle is inactive, NOT deleted from its one shared save.
  for(const id of removed)if(!lost.has(id)){items.delete(id);settings.delete(thumbnailKey(id));}
  // Upgraded/reclaimed magic is represented by metadata above; do not touch
  // existing Blob records. Only a previously unseen ID needs a first write.
  for(const circle of added)if(!present.has(circle.id))items.put(circle);
  settings.put({...prepared.profile,saveRevision:nextRevision},'profile');
 },hashes,profileHashes,{writesProfile:true,photoWrites:prepared.photos,expectedRevision});
 profile.saveRevision=nextRevision;
}
// Commit a successor name and its new integrity seal in one small transaction.
// No legacy photograph is re-serialized or copied by this path.
export function saveHeirName(db,name,avatarId=undefined){
 const trimmed=typeof name==='string'?name.trim():'';
 if(!trimmed||trimmed.length>20)return Promise.reject(Error('1〜20文字の名前を入力してください。'));
 const hasAvatar=typeof avatarId==='string'&&avatarId.length>0;
  return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  try{
   const tx=checkedTransaction(live,STORES,'readwrite');
   const settings=tx.objectStore('settings'),items=tx.objectStore('circles');
   const p=settings.get('profile'),c=items.getAll(),sealRequest=settings.get('integrity'),overlay=settings.get(HEIR_NAME_KEY);
   let nextName=null,reads=0;
   const ready=()=>{
    if(++reads!==4)return;
    try{
     const raw=p.result,previous=applyHeirName(raw,overlay.result),seal=sealRequest.result;
     if(!previous?.awaitingHeir)throw Error('後継者名の入力状態が変更されました。画面を再読み込みしてください。');
     if(seal?.version===1&&(!raw||seal.records!==recordFingerprint({profile:previous,circles:c.result})||seal.savedAt===undefined))
      throw Error('保存データの整合性が一致しません。復元が必要です。');
     const nextRevision=(Number.isSafeInteger(previous.saveRevision)?previous.saveRevision:0)+1;
     if(!Number.isSafeInteger(nextRevision))throw Error('セーブの改訂番号が上限を超えました。');
     const next={...previous,name:trimmed,awaitingHeir:false,permadeath:true,saveRevision:nextRevision,...(hasAvatar?{avatarId}:{})};
     withPlayId(next);
     const nameOverlay={name:trimmed,awaitingHeir:false,permadeath:true,saveRevision:nextRevision,...(hasAvatar?{avatarId}:{})};
     if(!raw.playId)nameOverlay.playId=next.playId;
     const savedAt=Math.max(Date.now(),Number(seal?.savedAt||0)+1);
     settings.put(nameOverlay,HEIR_NAME_KEY);
     settings.put({version:1,records:recordFingerprint({profile:next,circles:c.result}),
      photos:seal?.photos||{},profilePhotos:seal?.profilePhotos||{},savedAt,
      legacy:Boolean(seal?.legacy||!seal)},'integrity');
     nextName=next;
    }catch(error){
     try{tx.abort?.();}catch{}
     reject(error);
    }
   };
   p.onsuccess=ready;c.onsuccess=ready;sealRequest.onsuccess=ready;overlay.onsuccess=ready;
   tx.oncomplete=()=>{notifyDungeonDataChange(db);void getProfile(db).then(resolve,reject);};
   tx.onerror=()=>reject(tx.error||Error('後継者名の保存に失敗しました。'));
   tx.onabort=()=>reject(tx.error||Error('後継者名の保存が中断されました。'));
  }catch(error){reject(error);}
 }));
}


export async function getProfile(db){
  const [raw,nameOverride]=await Promise.all([
   request(db,'settings','readonly',s=>s.get('profile')),
   request(db,'settings','readonly',s=>s.get(HEIR_NAME_KEY))
  ]);
  let p=await restoreProfilePhotoRefs(applyHeirName(raw,nameOverride),id=>request(db,'circles','readonly',s=>s.get(id)));
  if(!p){
    p={level:1,xp:0,xpScaleVersion:XP_SCALE,xpIntegerVersion:XP_INTEGER_VERSION,base:startingBase(),returns:0,attempts:0,tutorialDone:false,inventory:[],obtainedItemIds:[],collection:{},defeatedBosses:{},adventurerRank:0,deepestReachedLayer:0,deepestReturnedLayer:0,magicStones:0,magicInk:0,run:null};
    const seal=await request(db,'settings','readonly',s=>s.get('integrity'));
    // A missing profile with a prior seal means corruption, not a new player.
    // Keep it missing on disk so Drive can restore the complete trusted save.
    if(!seal)await saveProfile(db,p);
  }
  if(p&&!p.playId)withPlayId(p); // Legacy: persist this ID with the next actual game edit.
  return p;
}

/** Read raw magic circles and profile atomically; do not apply UI-only upgrades. */
export function readDungeonSnapshot(db){
  return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  try{
   const tx=checkedTransaction(live,STORES,'readonly');
   let profile,circles,integrity,nameOverride;
   tx.oncomplete=()=>{const byId=new Map(circles.map(circle=>[circle.id,circle]));
    void restoreProfilePhotoRefs(applyHeirName(profile,nameOverride),id=>Promise.resolve(byId.get(id)))
    .then(restored=>resolve({profile:restored,circles,savedAt:integrity?.savedAt||0,integrity}),reject);};
   tx.onerror=()=>reject(tx.error||Error('セーブの読み出しに失敗しました。'));
   tx.onabort=()=>reject(tx.error||Error('セーブの読み出しが中断されました。'));
   const p=tx.objectStore('settings').get('profile');
   p.onsuccess=()=>{profile=p.result;};
   const c=tx.objectStore('circles').getAll();
   c.onsuccess=()=>{circles=c.result;};
   const i=tx.objectStore('settings').get('integrity');
   i.onsuccess=()=>{integrity=i.result;};
   const n=tx.objectStore('settings').get(HEIR_NAME_KEY);
   n.onsuccess=()=>{nameOverride=n.result;};
  }catch(error){reject(error);}
 }));
}
export async function replaceDungeonSnapshot(db,{profile,circles,savedAt=0},{expectedCurrentRecords=null,expectedCurrentSavedAt=null}={}){
  const prepared=await prepareProfilePhotoRefs(profile);
 const all=[...circles];
 for(const [id,{circle}] of prepared.photos)if(!all.some(existing=>existing.id===id))all.push(circle);
 const records=recordFingerprint({profile,circles:all}),photos=await photoEvidence(all),profilePhotos=await profilePhotoEvidence(profile);
 return withLiveDatabase(db,live=>new Promise((resolve,reject)=>{
  try{
   const tx=checkedTransaction(live,STORES,'readwrite');
   tx.oncomplete=()=>{notifyDungeonDataChange(db);resolve();};
   tx.onerror=()=>reject(tx.error||Error('セーブ復元に失敗しました。'));
   tx.onabort=()=>reject(tx.error||Error('セーブ復元が中断されました。'));
   const settings=tx.objectStore('settings'),items=tx.objectStore('circles');
   const write=()=>{
    settings.clear();items.clear();
    settings.put(prepared.profile,'profile');
    for(const circle of all)items.put(circle);
    settings.put({version:1,records,photos,profilePhotos,savedAt:Number(savedAt)||0,legacy:false},'integrity');
   };
   if(expectedCurrentRecords!==null||expectedCurrentSavedAt!==null){
    const p=settings.get('profile'),c=items.getAll(),n=settings.get(HEIR_NAME_KEY),proof=settings.get('integrity');
    let remaining=4;
    const check=()=>{
     if(--remaining)return;
     try{
      if(expectedCurrentRecords!==null&&
         recordFingerprint({profile:applyHeirName(p.result,n.result),circles:c.result})!==expectedCurrentRecords)
       throw Error('保全データの復元中に別のタブがセーブを更新しました。上書きを停止しました。');
      if(expectedCurrentSavedAt!==null&&Number(proof.result?.savedAt||0)!==Number(expectedCurrentSavedAt))
       throw Error('保全データの復元中に別のタブでセーブが更新されました。上書きを停止しました。');
      write();
     }catch(error){try{tx.abort?.();}catch{}reject(error);}
    };
    p.onsuccess=check;c.onsuccess=check;n.onsuccess=check;proof.onsuccess=check;
   }else write();
  }catch(error){reject(error);}
 }));
}
export const getCloudSyncState=db=>request(db,'settings','readonly',s=>s.get('cloudSyncState'));
export const saveCloudSyncState=(db,state)=>request(db,'settings','readwrite',s=>s.put(state,'cloudSyncState'),{silent:true});
// Persist the user's Drive sync choice separately from the expiring OAuth cookie.
export const getDriveSyncIntent=db=>request(db,'settings','readonly',s=>s.get('driveSyncIntent'));
export const saveDriveSyncIntent=(db,enabled)=>request(db,'settings','readwrite',s=>s.put(Boolean(enabled),'driveSyncIntent'),{silent:true});
