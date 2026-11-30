// Derived player-observation data: Everloot https://everloot.app, CC BY-SA 4.0.
const fs=require("node:fs");
const BASE="https://everloot.app/api/edges",LICENSE="https://creativecommons.org/licenses/by-sa/4.0/";
const LAUNCH=Date.parse("2026-11-04T00:00:00Z"),MAX_PAGES=16,LIMIT=500;
const positive=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999;
const timestamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v)?Date.parse(v):NaN;
const relations={dropped_by:new Set(["npc","object"]),sold_by:new Set(["npc"]),reward_from:new Set(["quest"])};
function parseEdge(e,asOf){
 if(!e||e.evidence!=="observed"||e.fromKind!=="item"||!positive(e.fromId)||!positive(e.toId)||!Object.hasOwn(relations,e.rel)||!relations[e.rel].has(e.toKind)||!positive(e.installs)||e.installs<3)return null;
 const last=timestamp(e.lastSeen);
 if(!Number.isFinite(last)||last<LAUNCH||last>asOf)return null;
 return {id:e.fromId,rel:e.rel,kind:e.toKind,sourceId:e.toId,installs:e.installs,lastSeen:new Date(last).toISOString()};
}
async function collect(fetchPage,now=Date.now()){
 const map=new Map();let offset=0,pages=0,dataAsOf=null,complete=false,reason="";
 for(let i=0;i<MAX_PAGES;i++){
  let p;
  try{p=await fetchPage(offset);}catch(e){reason="fetch_failed";break;}
  const asOf=timestamp(p?.dataAsOf);
  if(!p||p.unreachable!==false||!Array.isArray(p.edges)||p.edges.length>LIMIT||p.offset!==offset||!Number.isSafeInteger(p.total)||p.total<0||!Number.isFinite(asOf)||asOf<LAUNCH||asOf>now+300000||now-asOf>7*86400000||!(p.next===null||typeof p.next==="string")){reason="invalid_or_stale_page";break;}
  if(dataAsOf!==null&&asOf!==dataAsOf){reason="snapshot_changed";break;}
  dataAsOf=asOf;pages++;
  for(const row of p.edges){const e=parseEdge(row,asOf);if(!e)continue;const key=[e.id,e.rel,e.kind,e.sourceId].join(":");const old=map.get(key);if(!old||Date.parse(old.lastSeen)<Date.parse(e.lastSeen)||old.lastSeen===e.lastSeen&&old.installs<e.installs)map.set(key,e);}
  if(p.next===null){if(offset+p.edges.length<p.total){reason="truncated_page";break;}complete=true;break;}
  if(!p.edges.length||offset+p.edges.length>=p.total){reason="invalid_pagination";break;}
  offset+=p.edges.length;
 }
 if(!complete&&!reason)reason="page_budget";
 return {format:"tomb-everloot-acquisition/1",credit:"Data from Everloot (https://everloot.app), CC BY-SA 4.0",license:LICENSE,source:BASE,scope:"global-not-tw-specific",dataAsOf:dataAsOf===null?null:new Date(dataAsOf).toISOString(),pages,complete,reason,rows:[...map.values()].sort((a,b)=>a.id-b.id||a.rel.localeCompare(b.rel)||a.sourceId-b.sourceId)};
}
// Corroborate observed item+source IDs with named Classic source metadata; never infer a live drop rate.
function attachSourceHints(snapshot,sourceRows){
 if(!Array.isArray(sourceRows)||!Array.isArray(snapshot?.rows))throw Error("invalid source metadata");
 const key=(item,kind,source)=>[item,kind,source].join(":");
 const sourceKind=r=>r.rel==="dropped_by"?(r.kind==="npc"?"drop":"object"):r.rel==="reward_from"&&r.kind==="quest"?"quest":null;
 const wanted=new Set(snapshot.rows.filter(r=>sourceKind(r)).map(r=>key(r.id,sourceKind(r),r.sourceId))),index=new Map(),conflicts=new Set();
 for(const r of sourceRows){
  if(!r||!positive(r.item_id)||!positive(r.source_id)||!["drop","object","quest"].includes(r.kind))continue;
  const k=key(r.item_id,r.kind,r.source_id);if(!wanted.has(k))continue;
  if(typeof r.name!=="string"||!r.name.trim()||r.name.length>160||typeof r.zone!=="string"||!r.zone.trim()||r.zone.length>120)continue;
  const hint={name:r.name.trim(),zone:r.zone.trim(),rank:typeof r.extra==="string"?r.extra.slice(0,80):"",classicChance:typeof r.chance==="number"&&Number.isFinite(r.chance)&&r.chance>0&&r.chance<=100?r.chance:null};
  if(r.kind==="quest"){
   // Questie item_sources.extra is exactly "Alliance"/"Both"/"Horde", optionally "; <classes> only".
   // Keep restricted or malformed records as negative evidence rather than silently dropping them.
   hint.questFaction=/^(Alliance|Both|Horde)$/.test(r.extra||"")?r.extra:null;
   hint.questMinLevel=Number.isSafeInteger(r.min_level)&&r.min_level>=0&&r.min_level<=255?r.min_level:null;
  }
  if(index.has(k)&&JSON.stringify(index.get(k))!==JSON.stringify(hint))conflicts.add(k);else index.set(k,hint);
 }
 let matched=0;
 const rows=snapshot.rows.map(r=>{const kind=sourceKind(r),k=key(r.id,kind,r.sourceId);if(!kind)return r;if(conflicts.has(k))return {...r,sourceHintConflict:true};if(!index.has(k))return r;matched++;return {...r,sourceHint:index.get(k)};});
 return {...snapshot,rows,sourceHintCredit:"gBlaku/wow-forever-kb item_sources (Questie/vmangos; historical metadata only)",sourceHintMatches:matched,sourceHintConflicts:conflicts.size};
}
// Cross-check actual observed vendor edges against the pinned simulator source registry.
// Only explicitly phase-1 items and exact item/vendor pairs; this is not TW pricing.
const PINNED_SOURCE_COMMIT="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
// The fixed Forever main and leftover registries are complementary.
// Prefer the main record when IDs overlap; never splice sources from conflicting rows.
function mergePinnedSourceDatabases(main,extra){
 if(!Array.isArray(main?.items)||!Array.isArray(main?.zones)||!Array.isArray(extra?.items))throw Error("invalid pinned registry merge");
 const ids=new Set(main.items.map(x=>x?.id)),zoneIds=new Set(main.zones.map(x=>x?.id));
 return {...main,items:[...main.items,...extra.items.filter(x=>!ids.has(x?.id))],
  zones:[...main.zones,...(Array.isArray(extra.zones)?extra.zones.filter(x=>!zoneIds.has(x?.id)):[])]};
}
function attachPinnedVendorHints(snapshot,db){
 if(!Array.isArray(snapshot?.rows)||!Array.isArray(db?.items)||!Array.isArray(db?.zones))throw Error("invalid pinned source registry");
 const zoneMap=new Map(db.zones.filter(z=>positive(z?.id)&&typeof z.name==="string"&&z.name.trim()&&z.name.length<=120).map(z=>[z.id,z.name.trim()]));
 const wanted=new Set(snapshot.rows.filter(r=>r.rel==="sold_by"&&r.kind==="npc").map(r=>r.id+":"+r.sourceId)),hints=new Map(),conflicts=new Set();
 for(const item of db.items){
  if(!positive(item?.id)||typeof item.name!=="string"||!item.name.trim()||item.name.length>160||![1,"ContentPhase1"].includes(item.phase)||!Array.isArray(item.sources))continue;
  for(const source of item.sources){
   const v=source?.soldBy;if(!positive(v?.npcId))continue;
   const k=item.id+":"+v.npcId;if(!wanted.has(k))continue;
   const faction=v.faction===1||v.faction==="Alliance"?"Alliance":v.faction==null||v.faction===0||v.faction==="Unknown"?"Both":v.faction===2||v.faction==="Horde"?"Horde":null;
   const zone=zoneMap.get(v.zoneId);
   if(!faction||!zone||typeof v.npcName!=="string"||!v.npcName.trim()||v.npcName.length>160)continue;
   const hint={commit:PINNED_SOURCE_COMMIT,itemName:item.name.trim(),name:v.npcName.trim(),zone,faction,phase:1,hasRepOrPvp:item.sources.some(s=>s?.rep||s?.pvp)};
   if(hints.has(k)&&JSON.stringify(hints.get(k))!==JSON.stringify(hint))conflicts.add(k);else hints.set(k,hint);
  }
 }
 let matched=0;
 const rows=snapshot.rows.map(r=>{if(r.rel!=="sold_by"||r.kind!=="npc")return r;const k=r.id+":"+r.sourceId;if(conflicts.has(k))return {...r,pinnedVendorConflict:true};if(!hints.has(k))return r;matched++;return {...r,pinnedVendor:hints.get(k)};});
 return {...snapshot,rows,pinnedVendorMatches:matched,pinnedVendorConflicts:conflicts.size};
}
// Exact observed quest rewards: retain the engine's faction and named route,
 // but no claim about prerequisite quests, level, or affordability.
function attachPinnedQuestHints(snapshot,db){
 if(!Array.isArray(snapshot?.rows)||!Array.isArray(db?.items)||!Array.isArray(db?.zones))throw Error("invalid pinned quest registry");
 const zones=new Map(db.zones.filter(z=>positive(z?.id)&&typeof z.name==="string"&&z.name.trim()&&z.name.length<=120).map(z=>[z.id,z.name.trim()]));
 const wanted=new Set(snapshot.rows.filter(r=>r.rel==="reward_from"&&r.kind==="quest").map(r=>r.id+":"+r.sourceId)),index=new Map(),conflicts=new Set();
 for(const item of db.items){
  if(!positive(item?.id)||typeof item.name!=="string"||!item.name.trim()||item.name.length>160||![1,"ContentPhase1"].includes(item.phase)||!Array.isArray(item.sources))continue;
  for(const src of item.sources){
   const q=src?.quest;
   if(!positive(q?.id))continue;
   const key=item.id+":"+q.id;if(!wanted.has(key))continue;
   const faction=q.faction===1||q.faction==="Alliance"?"Alliance":q.faction==null||q.faction===0||q.faction==="Unknown"?"Both":q.faction===2||q.faction==="Horde"?"Horde":null;
   const zone=zones.get(q.zoneId);
   if(!faction||!zone||typeof q.name!=="string"||!q.name.trim()||q.name.length>160)continue;
   const restriction=item.factionRestriction??0;
   const itemFaction=restriction===0||restriction==="FACTION_RESTRICTION_UNSPECIFIED"?"Both":restriction===1||restriction==="FACTION_RESTRICTION_ALLIANCE_ONLY"?"Alliance":restriction===2||restriction==="FACTION_RESTRICTION_HORDE_ONLY"?"Horde":null;
   const hint={commit:PINNED_SOURCE_COMMIT,itemName:item.name.trim(),name:q.name.trim(),zone,faction,itemFaction,phase:1,hasRepOrPvp:item.sources.some(s=>s?.rep||s?.pvp)};
   if(index.has(key)&&JSON.stringify(index.get(key))!==JSON.stringify(hint))conflicts.add(key);else index.set(key,hint);
  }
 }
 let matched=0;
 const rows=snapshot.rows.map(r=>{if(r.rel!=="reward_from"||r.kind!=="quest")return r;const key=r.id+":"+r.sourceId;if(conflicts.has(key))return {...r,pinnedQuestConflict:true};if(!index.has(key))return r;matched++;return {...r,pinnedQuest:index.get(key)};});
 return {...snapshot,rows,pinnedQuestMatches:matched,pinnedQuestConflicts:conflicts.size};
}
// Compare only unambiguous common stat fields. The pinned engine database is
// independent evidence, not proof that the TW client build or acquisition matches.
const STAT_FIELDS={strength:0,agility:1,stamina:2,intellect:3,spirit:13,attack_power:14,ranged_attack_power:15,hit:17,crit:18,haste:19,defense:22,block:23,block_value:24,dodge:25,parry:26,armor:27,bonus_armor:28,mp5:31,arcane_res:32,fire_res:33,frost_res:34,nature_res:35,shadow_res:36};
// At the pinned revision UIItem's base stats live in scalingOptions["0"].
// ToProtoMap explicitly omits zero entries; never use a non-base scaling row.
function pinnedBaseStats(r){
 const scaling=r?.scalingOptions;
 if(scaling!=null){
  const base=scaling["0"];
  if(!base||!Number.isSafeInteger(base.ilvl)||base.ilvl<=0)return null;
  const m=base.stats??{};
  if(typeof m!=="object"||Array.isArray(m)||Object.entries(m).some(([k,v])=>!/^(?:[0-9]|[12][0-9]|3[0-8])$/.test(k)||typeof v!=="number"||!Number.isFinite(v)))return null;
  return {stats:Array.from({length:39},(_,i)=>m[String(i)]??0),min:base.weaponDamageMin,max:base.weaponDamageMax,ilvl:base.ilvl,unroundedDps:base.unroundedDps,layout:"base-scaling-map"};
 }
 if(!Array.isArray(r?.stats)||r.stats.length!==39||r.stats.some(v=>typeof v!=="number"||!Number.isFinite(v)))return null;
 return {stats:r.stats,min:r.weaponDamageMin,max:r.weaponDamageMax,ilvl:r.ilvl??null,layout:"legacy-array"};
}
function pinnedStatAudit(research,db){
 if(!Array.isArray(research)||!Array.isArray(db?.items))throw Error("invalid stat audit inputs");
 const idx=new Map(),ambiguous=new Set();
 const names=v=>typeof v==="string"?v.trim().toLowerCase().replace(/\s+/g," "):"";
 for(const row of db.items){
  if(!positive(row?.id)||!names(row.name))continue;
  if(idx.has(row.id))ambiguous.add(row.id);else idx.set(row.id,row);
 }
 const result=[],rejections={};let examined=0;
 const reject=k=>{rejections[k]=(rejections[k]||0)+1;};
 for(const x of research){
  if(!Number(x.estimated))continue;
  examined++;
  const id=Number(x.id),r=idx.get(id);
  if(!r){reject("missing_id");continue;}
  if(ambiguous.has(id)){reject("duplicate_id");continue;}
  if(!names(x.name)||names(x.name)!==names(r.name)){reject("name_mismatch");continue;}
  const base=pinnedBaseStats(r);
  if(!base){reject("invalid_base_stats");continue;}
  const fields=Object.fromEntries(Object.entries(STAT_FIELDS).map(([k,i])=>[k,base.stats[i]]));
  const differences=[];
  for(const [k,v] of Object.entries(fields)){
   const old=x[k];
   if(old!==null&&old!==undefined&&old!==""&&Number.isFinite(Number(old))&&Math.abs(Number(old)-v)>1e-6)differences.push({field:k,estimated:Number(old),pinned:v});
  }
  const weapon=[base.min,base.max,r.weaponSpeed].every(v=>typeof v==="number"&&Number.isFinite(v)&&v>0)&&base.max>=base.min?{min:base.min,max:base.max,speed:r.weaponSpeed,dps:(base.min+base.max)/2/r.weaponSpeed,...(Number.isFinite(base.unroundedDps)&&base.unroundedDps>0?{unroundedDps:base.unroundedDps}:{})}:null;
  result.push({id,name:r.name,layout:base.layout,itemLevel:base.ilvl,phase:r.phase===1||r.phase==="ContentPhase1"?"phase-1":"unknown",stats:fields,weapon,differences,randomSuffixOptions:Array.isArray(r.randomSuffixOptions)&&r.randomSuffixOptions.length>0,rankingEligible:false});
 }
 return {commit:PINNED_SOURCE_COMMIT,scope:"research-only; pinned engine stats, not TW client verification",examined,rejections,matches:result.length,phaseOne:result.filter(r=>r.phase==="phase-1").length,withDifferences:result.filter(r=>r.differences.length).length,rows:result.sort((a,b)=>a.id-b.id)};
}
// Independent simulation-only records: no inferred Classic stats enter this pool.
function nativeResearchArmor(x,stat,native){
 if(!x||!stat||!native||Number(x.id)!==stat.id||native.id!==stat.id||stat.phase!=="phase-1"||stat.layout!=="base-scaling-map"||x.item_class!=="Armor"||x.catalogConflict||x.required_reputation||x.required_skill||x.required_profession||stat.randomSuffixOptions||native.requiredProfession||native.limitCategory||native.sources?.some(v=>v?.rep||v?.pvp))return null;
 if(![0,1].includes(native.factionRestriction??0))return null;
 const slots={1:"Head",2:"Neck",3:"Shoulder",4:"Back",5:"Chest",6:"Wrist",7:"Hands",8:"Waist",9:"Legs",10:"Feet",11:"Finger",12:"Trinket"},armor={0:"Miscellaneous",1:"Cloth",2:"Leather",3:"Mail",4:"Plate"};
 let slot=slots[native.type],subclass=armor[native.armorType??0];
 const level=native.reqLvl??0;
 // Pinned proto encodes shields/held items as Weapon, relics as Ranged.
 // The client catalog encodes these as Armor; require exact slot and subtype.
 if(native.type===13&&[2,3].includes(native.handType)&&[5,7].includes(native.weaponType)){
  slot=native.weaponType===7?"Shield":"Held In Off-hand";subclass=native.weaponType===7?"Shield":"Miscellaneous";
 }else if(native.type===14&&[6,7,8].includes(native.rangedWeaponType)){
  slot="Relic";subclass={6:"Idol",7:"Libram",8:"Totem"}[native.rangedWeaponType];
 }
 if(["Shield","Held In Off-hand","Relic"].includes(slot)&&x.subclass!==subclass)return null;
 if(!slot||!subclass||!(x.slot===slot||slot==="Chest"&&x.slot==="Robe")||!Number.isSafeInteger(level)||level<0||level>60||!Number.isSafeInteger(stat.itemLevel)||stat.itemLevel<=0)return null;
 const classes=native.classAllowlist??[];
 if(!Array.isArray(classes)||classes.some(c=>![1,2,3,4,5,7,8,9,11].includes(c)))return null;
 const setName=native.setName??"",setId=native.setId??0;
 if(typeof setName!=="string"||!Number.isSafeInteger(setId)||setId<0||!!setId!==!!setName.trim())return null;
 const base=pinnedBaseStats(native);
 if(!base)return null;
 return {id:stat.id,name:stat.name,item_class:"Armor",slot,subclass,item_level:stat.itemLevel,quality:native.quality??0,required_level:level,class_mask:classes.reduce((m,c)=>m|(1<<(c-1)),0),item_set:setName,source_summary:x.source_summary,estimated:0,nativeResearchOnly:true,healing:base.stats[4]>base.stats[5]?base.stats[4]:0,spell_damage:base.stats[5],...stat.stats};
}
function nativeResearchWeapon(x,stat,native){
 if(!x||!stat||!native||Number(x.id)!==stat.id||native.id!==stat.id||stat.phase!=="phase-1"||stat.layout!=="base-scaling-map"||x.item_class!=="Weapon"||x.catalogConflict||x.required_reputation||x.required_skill||x.required_profession||stat.randomSuffixOptions||native.requiredProfession||native.limitCategory||native.sources?.some(v=>v?.rep||v?.pvp)||![0,1].includes(native.factionRestriction??0))return null;
 const level=native.reqLvl??0,classes=native.classAllowlist??[];
 if(!Number.isSafeInteger(level)||level<0||level>60||!Number.isSafeInteger(stat.itemLevel)||stat.itemLevel<=0||!Array.isArray(classes)||classes.some(c=>![1,2,3,4,5,7,8,9,11].includes(c))||native.setId||native.setName||!stat.weapon)return null;
 const hand=native.handType??0,w=native.weaponType??0,r=native.rangedWeaponType??0;
 let slot,subclass;
 if(native.type===13&&[1,2,3,4].includes(hand)&&[1,2,3,4,6,8,9].includes(w)){
  slot={1:"Main Hand",2:"One-Hand",3:"Off Hand",4:"Two-Hand"}[hand];
  const family={1:"Axe",4:"Mace",9:"Sword"}[w];
  subclass=family?(hand===4?"Two-Handed ":"One-Handed ")+family:({2:"Dagger",3:"Fist Weapon",6:"Polearm",8:"Staff"}[w]);
  if([6,8].includes(w)&&hand!==4||[2,3].includes(w)&&hand===4)return null;
 }else if(native.type===14&&[1,2,3,4,5].includes(r)){
  slot=r===4?"Thrown":"Ranged";subclass={1:"Bow",2:"Crossbow",3:"Gun",4:"Thrown",5:"Wand"}[r];
 }else return null;
 // Never substitute an item with contradictory slot or weapon family metadata.
 if(x.slot!==slot||x.subclass!==subclass)return null;
 const base=pinnedBaseStats(native);
 if(!base)return null;
 const proc=pinnedProcRates({items:[native]}).rows[0]||null;
 return {id:stat.id,name:stat.name,item_class:"Weapon",slot,subclass,item_level:stat.itemLevel,quality:native.quality??0,required_level:level,class_mask:classes.reduce((m,c)=>m|(1<<(c-1)),0),item_set:"",source_summary:x.source_summary,estimated:0,nativeResearchOnly:true,healing:base.stats[4]>base.stats[5]?base.stats[4]:0,spell_damage:base.stats[5],...stat.stats,dps:stat.weapon.dps,speed:stat.weapon.speed,damage_min:stat.weapon.min,damage_max:stat.weapon.max,pinnedProcRate:proc};
}
function pinnedProcRates(db){
 if(!Array.isArray(db?.items))throw Error("invalid pinned item registry");
 const kinds={1:"ppm",2:"chance",ProcRateKindPpm:"ppm",ProcRateKindChance:"chance"};
 const statuses={0:"unknown",1:"measured",2:"game-files",3:"observed",4:"tbc-carryover",5:"vanilla-carryover",ProcRateStatusUnknown:"unknown",ProcRateStatusMeasured:"measured",ProcRateStatusGameFiles:"game-files",ProcRateStatusObserved:"observed",ProcRateStatusTbcCarryover:"tbc-carryover",ProcRateStatusVanillaCarryover:"vanilla-carryover"};
 const entries=new Map(),conflicts=new Set();
 for(const x of db.items){
  const r=x?.procRate;
  if(!positive(x?.id)||typeof x.name!=="string"||!x.name.trim()||x.name.length>160||!r||!Object.hasOwn(kinds,r.kind)||!Object.hasOwn(statuses,r.status??0)||typeof r.rate!=="number"||!Number.isFinite(r.rate)||r.rate<=0||r.rate>100)continue;
  const row={id:x.id,name:x.name,kind:kinds[r.kind],rate:r.rate,status:statuses[r.status??0]};
  if(entries.has(x.id)&&JSON.stringify(entries.get(x.id))!==JSON.stringify(row))conflicts.add(x.id);else entries.set(x.id,row);
 }
 return {commit:PINNED_SOURCE_COMMIT,rows:[...entries.values()].filter(x=>!conflicts.has(x.id)).sort((a,b)=>a.id-b.id),conflicts:conflicts.size};
}
const RATES="https://everloot.app/api/rollups/drops",MAX_RATE_PAGES=12;
function parseRate(r,asOf){
 if(!r||r.public!==true||!positive(r.itemId)||!positive(r.kills)||!positive(r.drops)||r.drops>r.kills||!positive(r.reporters)||r.reporters<3||r.reporters>r.kills||typeof r.rate!=="number"||!Number.isFinite(r.rate)||r.rate<=0||r.rate>1||Math.abs(r.rate-r.drops/r.kills)>0.005)return null;
 const npc=positive(r.sourceNpcId),obj=positive(r.sourceObjectId);
 if(npc===obj)return null;
 return {id:r.itemId,kind:npc?"npc":"object",sourceId:npc?r.sourceNpcId:r.sourceObjectId,liveRate:{windows:r.kills,drops:r.drops,reporters:r.reporters,dataAsOf:new Date(asOf).toISOString()}};
}
async function collectRates(snapshot,fetchPage,now=Date.now()){
 const edgeStamp=timestamp(snapshot.dataAsOf);
 const key=(r)=>[r.id,r.kind,r.sourceId].join(":");
 const wanted=new Set(snapshot.rows.filter(r=>r.rel==="dropped_by").map(key)),matches=new Map(),conflicts=new Set();
 let offset=0,pages=0,asOf=null,complete=false,reason="";
 if(!wanted.size||!Number.isFinite(edgeStamp))return {...snapshot,rateAudit:{matches:0,pages,complete,reason:"no_observed_edges"}};
 for(let i=0;i<MAX_RATE_PAGES;i++){
  let p;try{p=await fetchPage(offset);}catch(e){reason="fetch_failed";break;}
  const stamp=timestamp(p?.dataAsOf);
  if(!p||p.unreachable!==false||!Array.isArray(p.rates)||p.rates.length>LIMIT||p.offset!==offset||!Number.isSafeInteger(p.total)||p.total<0||!Number.isFinite(stamp)||stamp<LAUNCH||stamp>now+300000||now-stamp>7*86400000||Math.abs(stamp-edgeStamp)>86400000||!(p.next===null||typeof p.next==="string")){reason="invalid_or_stale_page";break;}
  if(asOf!==null&&stamp!==asOf){reason="snapshot_changed";break;}asOf=stamp;pages++;
  for(const raw of p.rates){const r=parseRate(raw,stamp);if(!r)continue;const k=key(r);if(!wanted.has(k))continue;if(matches.has(k)&&JSON.stringify(matches.get(k))!==JSON.stringify(r.liveRate))conflicts.add(k);else matches.set(k,r.liveRate);}
  if(p.next===null){complete=true;break;}
  let next;try{const url=new URL(p.next,RATES);next=Number(url.searchParams.get("offset"));if(url.origin!==new URL(RATES).origin||url.pathname!==new URL(RATES).pathname||!Number.isSafeInteger(next)||next<=offset||next>offset+LIMIT||next>=p.total)throw Error("bad next");}catch(e){reason="invalid_pagination";break;}
  offset=next;
 }
 if(!complete&&!reason)reason="page_budget";
 let matched=0;
 const rows=snapshot.rows.map(r=>{const k=key(r);if(r.rel!=="dropped_by")return r;if(conflicts.has(k))return {...r,liveRateConflict:true};if(!matches.has(k))return r;matched++;return {...r,liveRate:matches.get(k)};});
 return {...snapshot,rows,rateAudit:{matches:matched,pages,complete,reason,dataAsOf:asOf===null?null:new Date(asOf).toISOString(),conflicts:conflicts.size}};
}
const FACTS=new Set("armor block damage_per_second health mana agility strength intellect spirit stamina defense_rating dodge_rating parry_rating block_rating hit_rating crit_rating haste_rating expertise_rating resilience_rating attack_power mana_regeneration spell_power holy_resistance fire_resistance nature_resistance frost_resistance shadow_resistance arcane_resistance".split(" "));
const FACT_URL="https://everloot.app/api/corpus/public";
const MAX_FACT_PAGES=12;
function itemFactPageBudget(edgePages,ratePages){
 // Two requests of headroom for a shared anonymous 30/hour quota.
 // Missing or invalid scan accounting must never be treated as unused quota.
 if(![edgePages,ratePages].every(x=>Number.isSafeInteger(x)&&x>=0))return 0;
 return Math.max(0,Math.min(MAX_FACT_PAGES,28-edgePages-ratePages));
}
async function collectItemFacts(snapshot,fetchPage,build,now=Date.now(),maxPages=2){
 const wanted=new Set(snapshot.rows.map(r=>r.id)),groups=new Map();
 const edgeStamp=timestamp(snapshot.dataAsOf);
 let offset=0,pages=0,stamp=null,total=null,complete=false,reason="";
 if(!wanted.size||!Number.isFinite(edgeStamp)||!/^1\.60\.\d+\.\d+$/.test(build))return {build,rows:[],pages,complete,reason:"missing_current_snapshot"};
 for(let i=0;i<(Number.isSafeInteger(maxPages)?Math.max(0,Math.min(MAX_FACT_PAGES,maxPages)):0);i++){
  let p;try{p=await fetchPage(offset);}catch(e){reason="fetch_failed";break;}
  const time=timestamp(p?.dataAsOf);
  if(p?.ok!==true||p.offset!==offset||!Array.isArray(p.records)||p.records.length>LIMIT||!Number.isSafeInteger(p.total)||p.total<offset+p.records.length||!Number.isFinite(time)||time<LAUNCH||time>now+300000||now-time>7*86400000||Math.abs(time-edgeStamp)>86400000||!(p.next===null||typeof p.next==="string")){reason="invalid_page";break;}
  if(stamp!==null&&(time!==stamp||p.total!==total)){reason="snapshot_changed";break;}
  stamp=time;total=p.total;pages++;
  for(const r of p.records){
   if(r?.kind!=="item_fact"||r.clientBuild!==build||!wanted.has(r.itemId)||!FACTS.has(r.fact)||typeof r.installId!=="string"||!/^pub-[a-f0-9]{32}$/.test(r.installId)||typeof r.value!=="number"||!Number.isFinite(r.value)||Math.abs(r.value)>10000||!(r.fact==="damage_per_second"?r.value>=0&&Math.abs(r.value*10-Math.round(r.value*10))<1e-8:Number.isInteger(r.value)))continue;
   const seen=timestamp(r.capturedAt);if(!Number.isFinite(seen)||seen<LAUNCH||seen>stamp)continue;
   const k=r.itemId+":"+r.fact,group=groups.get(k)||{id:r.itemId,fact:r.fact,values:new Map()};
   const installs=group.values.get(r.value)||new Set();installs.add(r.installId);group.values.set(r.value,installs);groups.set(k,group);
  }
  const end=offset+p.records.length;
  if(p.next===null){complete=end===total;if(!complete)reason="truncated";break;}
  try{const next=new URL(p.next,FACT_URL);if(next.origin!==new URL(FACT_URL).origin||next.pathname!==new URL(FACT_URL).pathname||next.searchParams.get("kinds")!=="item_fact"||Number(next.searchParams.get("offset"))!==end||end<=offset||end>=total)throw Error("bad next");}catch(e){reason="invalid_pagination";break;}
  offset=end;
 }
 if(!complete&&!reason)reason="page_budget";
 // Strictly reject any conflicting reported value, including suffix variants.
 // Never publish pseudonymous install IDs or interpret absent facts as zero.
 const rows=[];let conflicts=0;
 for(const group of groups.values()){
  if(group.values.size!==1){conflicts++;continue;}
  const [value,installs]=group.values.entries().next().value;
  if(installs.size>=3)rows.push({id:group.id,fact:group.fact,value,reporters:installs.size});
 }
 return {build,dataAsOf:stamp===null?null:new Date(stamp).toISOString(),pages,complete,reason,conflicts,rows:rows.sort((a,b)=>a.id-b.id||a.fact.localeCompare(b.fact)),source:FACT_URL,license:"https://creativecommons.org/licenses/by-sa/4.0/"};
}
async function run(){
 const out=process.argv[2]||"everloot-acquisition.json";
 // At most 16 edge pages plus 12 measured-rate pages, below the shared anonymous limit of 30/hour.
 const result=await collect(async offset=>{
  const url=new URL(BASE);url.search=new URLSearchParams({from_kind:"item",evidence:"observed",limit:String(LIMIT),offset:String(offset)});
  const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error",headers:{accept:"application/json"}});
  if(!res.ok)throw Error("HTTP "+res.status);
  const body=await res.text();if(body.length>4000000)throw Error("oversized response");
  return JSON.parse(body);
 });
 let enriched=result;if(process.argv[3]){try{enriched=attachSourceHints(result,JSON.parse(fs.readFileSync(process.argv[3],"utf8")));console.log("Exact observed source metadata matches:",enriched.sourceHintMatches);}catch(e){console.warn("Source metadata unavailable; live evidence retained:",e.message);}}
 if(process.argv[4]){try{let db=JSON.parse(fs.readFileSync(process.argv[4],"utf8"));
 if(process.argv[5])try{const mainCount=db.items.length;db=mergePinnedSourceDatabases(db,JSON.parse(fs.readFileSync(process.argv[5],"utf8")));console.log("Pinned leftover source records added:",db.items.length-mainCount);}catch(e){console.warn("Pinned leftover source metadata unavailable:",e.message);}
 enriched=attachPinnedVendorHints(enriched,db);enriched=attachPinnedQuestHints(enriched,db);console.log("Pinned observed quest matches:",enriched.pinnedQuestMatches,"conflicts:",enriched.pinnedQuestConflicts);enriched.pinnedProcRates=pinnedProcRates(db);console.log("Pinned proc rate records:",enriched.pinnedProcRates.rows.length,"conflicts:",enriched.pinnedProcRates.conflicts);console.log("Pinned observed vendor matches:",enriched.pinnedVendorMatches,"conflicts:",enriched.pinnedVendorConflicts);}catch(e){console.warn("Pinned vendor metadata unavailable:",e.message);}}
 enriched=await collectRates(enriched,async offset=>{const url=new URL(RATES);url.search=new URLSearchParams({limit:String(LIMIT),offset:String(offset)});const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error",headers:{accept:"application/json"}});if(!res.ok)throw Error("HTTP "+res.status);const body=await res.text();if(body.length>4000000)throw Error("oversized response");return JSON.parse(body);});
 console.log("Everloot measured rate join:",JSON.stringify(enriched.rateAudit));
 // Use only unused requests from the shared anonymous 30/hour allowance.
 // A partial scan is research evidence, not a complete tooltip or ranking.
 const remaining=itemFactPageBudget(result.pages,enriched.rateAudit?.pages);
 console.log("Everloot remaining item fact page budget:",remaining);
 if(remaining&&fs.existsSync("gear-catalog.json")){
  try{
   const build=JSON.parse(fs.readFileSync("gear-catalog.json","utf8")).meta.client_build;
   enriched.itemFacts=await collectItemFacts(enriched,async offset=>{const url=new URL(FACT_URL);url.search=new URLSearchParams({kinds:"item_fact",limit:String(LIMIT),offset:String(offset)});const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error",headers:{accept:"application/json"}});if(!res.ok)throw Error("HTTP "+res.status);const body=await res.text();if(body.length>4000000)throw Error("oversized response");return JSON.parse(body);},build,Date.now(),remaining);
   console.log("Observed item fact audit:",JSON.stringify({...enriched.itemFacts,rows:undefined,confirmedFields:enriched.itemFacts.rows.length}));
  }catch(e){console.warn("Item fact evidence unavailable:",e.message);}
 }
 fs.writeFileSync(out,JSON.stringify(enriched,null,2)+"\n");
 console.log("Everloot observations:",result.rows.length,"pages:",result.pages,"complete:",result.complete,"reason:",result.reason||"none","as of:",result.dataAsOf);
}
module.exports={itemFactPageBudget,mergePinnedSourceDatabases,collect,parseEdge,attachSourceHints,attachPinnedVendorHints,attachPinnedQuestHints,pinnedProcRates,pinnedStatAudit,nativeResearchArmor,nativeResearchWeapon,parseRate,collectRates,collectItemFacts};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
