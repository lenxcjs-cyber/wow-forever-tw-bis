// Execute the exact pinned engine's ComputeStats, not a DPS/HPS approximation.
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const [dir,site,root,engineRoot]=process.argv.slice(2);
const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const source="ui/specs/priest/healer/";
// Validate the strict protojson Player field names against the same pinned engine source.
assert.equal(require("node:child_process").execFileSync("git",["-C",engineRoot,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),commit);
const api=fs.readFileSync(path.join(engineRoot,"proto/api.proto"),"utf8");
const playerProto=api.slice(api.indexOf("message Player {"),api.indexOf("message Party {"));
assert.ok(playerProto.startsWith("message Player {")&&playerProto.includes("healer_priest = 55;"));
const playerFields=new Set([...playerProto.matchAll(/^\s*(?:repeated\s+)?[A-Za-z_][\w.]*\s+([a-z_][a-z_0-9]*)\s*=\s*\d+;/gm)].map(m=>m[1].replace(/_([a-z])/g,(_,c)=>c.toUpperCase())));
assert.equal(require("node:child_process").execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),commit);
const preset=fs.readFileSync(path.join(root,source,"presets.ts"),"utf8"),gear=read(path.join(root,source,"gear_sets/preraid.gear.json"));
assert.equal(gear.items.length,17);
const catalog=read(path.join(site,"acquisition-admitted.json"));
assert.equal(catalog.format,"tomb-acquisition-admitted/1");assert.equal(catalog.build,build);
const meta=read(path.join(dir,"items.json"));
for(const i of gear.items)if(i.id)assert.ok(meta.items[String(i.id)],"Missing reference item "+i.id);
const template=read(path.join(site,"combat-templates.json"));assert.equal(template.commit,commit);
const encounter=read(path.join(site,template.templates.find(x=>x.spec==="spec-1").requestFile)).encounter;
globalThis.crypto ||= require("node:crypto").webcrypto;
globalThis.performance ||= require("node:perf_hooks").performance;
require(path.join(dir,"wasm_exec.js"));
const fields={intellect:3,healingPower:4,spellDamage:5,spirit:13,critRating:18,hasteRating:19,mana:30,mp5:31};
// Match the existing native batch omission manifest, not a proc simulator.
function parseHealerEffectCoverage(raw,pin){
 const validId=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647;
 const validList=(a,test)=>Array.isArray(a)&&a.length>0&&a.every(test)&&new Set(a).size===a.length;
 if(!raw||raw.format!=="tomb-engine-effect-coverage/1"||raw.commit!==pin||!validList(raw.missingItemIds,validId)||!validList(raw.missingEnchantIds,validId))return null;
 const b=raw.missingSetBonuses;
 if(!b||typeof b!=="object"||Array.isArray(b)||!Object.keys(b).length||Object.entries(b).some(([k,v])=>!(/^[1-9][0-9]{0,9}$/.test(k)&&validId(Number(k))&&validList(v,n=>Number.isInteger(n)&&n>=1&&n<=17))))return null;
 return {commit:pin,items:new Set(raw.missingItemIds),enchants:new Set(raw.missingEnchantIds),sets:b};
}
function healerEffectCoverage(gear,coverage,metadata){
 if(!coverage||!Array.isArray(gear)||gear.length!==17)return null;
 const itemIds=new Set(),enchantIds=new Set(),counts=new Map();
 let known=true;
 for(const x of gear){
  if(!x||typeof x!=="object")return null;
  if(x.enchant&&coverage.enchants.has(x.enchant))enchantIds.add(x.enchant);
  if(!x.id)continue;
  if(coverage.items.has(x.id))itemIds.add(x.id);
  const id=metadata.setIds?.[String(x.id)],name=metadata.baselineItems?.[String(x.id)]?.[3];
  if(!Number.isSafeInteger(id)||id<0||typeof name!=="string"||(!id&&name.trim())||(id&&!name.trim())){known=false;continue;}
  if(id)counts.set(id,(counts.get(id)||0)+1);
 }
 return {commit:coverage.commit,missingEffectItemIds:[...itemIds].sort((a,b)=>a-b),missingEffectEnchantIds:[...enchantIds].sort((a,b)=>a-b),missingSetThresholds:known?[...counts].sort((a,b)=>a[0]-b[0]).flatMap(([setId,n])=>(coverage.sets[String(setId)]||[]).filter(threshold=>threshold<=n).sort((a,b)=>a-b).map(threshold=>({setId,threshold}))):null};
}
let effectCoverage=null;
try{effectCoverage=parseHealerEffectCoverage(read(path.join(site,"engine-effect-coverage.json")),commit);}catch(e){console.warn("Healer effect coverage unavailable:",String(e.message||e).slice(0,120));}
function stats(player){
 for(const key of Object.keys(player))assert.ok(playerFields.has(key),"Unknown pinned Player field: "+key);
 const raw=globalThis.computeStatsJson(JSON.stringify({raid:{parties:[{players:[player]}]},encounter,skipRotation:true}));
 assert.ok(typeof raw==="string"&&raw.length,"ComputeStats rejected request before producing JSON");
 const r=JSON.parse(raw);
 assert.ok(r&&typeof r==="object"&&!r.errorResult,String(r?.errorResult||"Missing ComputeStats result").slice(0,300));
 const v=r.raidStats.parties[0].players[0].finalStats.stats;
 assert.equal(v.length,39);
 assert.ok(v.every(Number.isFinite));assert.ok(v[30]>0);
 return {...Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,v[i]])),effectCoverage:healerEffectCoverage(player.equipment.items,effectCoverage,meta)};
}
const slots=["Head","Neck","Shoulder","Back","Chest","Wrist","Hands","Waist","Legs","Feet","Finger","Finger","Trinket","Trinket"];
const types=[1,2,3,4,5,6,7,8,9,10,11,11,12,12];
function auditedPriestCandidates(spec,pos,gear,catalog,meta,research=false){
 const old=Number(gear.items[pos].id),blocked=new Set(gear.items.filter((_,i)=>i!==pos).map(x=>Number(x.id)).filter(Boolean));
 const groups=[[13965,13966,13968],[272437,272438,272439,272440],Array.from({length:17},(_,i)=>275968+i)];
 const reasons={},candidates=[],seen=new Set();let considered=0;
 function reject(reason){reasons[reason]=(reasons[reason]||0)+1;}
 for(const x of catalog.items){
  if(!x.allowedSpecs?.includes(spec)||!(x.slot===slots[pos]||slots[pos]==="Chest"&&x.slot==="Robe")||x.item_class!=="Armor")continue;
  considered++;
  const i=Number(x.id),m=meta.items[String(i)];
  if(!Number.isSafeInteger(i)||i<=0||i===old||blocked.has(i)||seen.has(i)||groups.some(group=>group.includes(i)&&group.some(j=>blocked.has(j)))){reject("duplicate-or-exclusive");continue;}
  if(x.required_skill||x.required_profession||Number(x.estimated)||(research?x.nativeResearchOnly!==true:x.nativeResearchOnly===true)){reject("candidate-restriction");continue;}
  if(!Array.isArray(m)||m.length<6||!m.every(Number.isInteger)){reject("missing-native-item");continue;}
  if(m[0]!==types[pos]||![0,1].includes(m[3])||m[5]<0||m[5]>60||(m.length>6&&!m.slice(6).includes(5))){reject("native-slot-class-level");continue;}
  if(meta.setIds?.[String(i)]!==0||meta.baselineItems?.[String(i)]?.[3]!==""){reject("set-or-unknown-membership");continue;}
  if(typeof x.name!=="string"){reject("missing-name");continue;}
  seen.add(i);candidates.push(x);
 }
 candidates.sort((a,b)=>(Number(b.healing)||0)-(Number(a.healing)||0)||(Number(b.spell_power)||0)-(Number(a.spell_power)||0)||Number(b.item_level||0)-Number(a.item_level||0)||Number(a.id)-Number(b.id));
 return {candidates,considered,reasons};
}
function loadPriestResearch(raw,pin,build){
 return raw?.format==="tomb-native-research/1"&&raw.commit===pin&&raw.build===build&&Array.isArray(raw.items)?raw:null;
}
// A rejected item must not turn an otherwise measurable slot into a gap.
// Bound native work; collect up to five attempts per slot, not a global ranking.
function measureSlot(player,pos,old,candidates,compute,maxAttempts=5,sampleAll=false){
 const control=structuredClone(player);
 control.equipment.items[pos]={id:old};
 let reference;
 try{reference=compute(control);}catch(e){return {reason:"native-error",detail:"Reference: "+String(e.message||e).slice(0,180)};}
 const failures=[],samples=[];
 let first=null,totalAttempts=0;
 for(const x of candidates.slice(0,maxAttempts)){
  const variant=structuredClone(player);
  variant.equipment.items[pos]={id:Number(x.id)};
  totalAttempts++;
  try{
   const sample={id:Number(x.id),name:x.name,stats:compute(variant),attempt:totalAttempts};
   samples.push(sample);
   if(!first)first={position:pos,slot:slots[pos],referenceId:old,id:sample.id,name:sample.name,reference,stats:sample.stats,candidateCount:candidates.length,attemptedCount:totalAttempts};
   if(!sampleAll)return {comparison:first};
  }catch(e){failures.push(String(x.id)+": "+String(e.message||e).slice(0,120));}
 }
 if(first)return {comparison:{...first,samples,totalAttempts}};
 return {reason:"native-error",detail:failures.join("; ").slice(0,200),attemptedCount:failures.length};
}
// Same native weapon-family enums as run-item-trials.py; Priest cannot dual wield.
function priestWeaponLayouts(spec,gear,catalog,meta){
 const index=meta.items,setids=meta.setIds||{};
 const blocked=gear.items.filter((_,pos)=>pos!==14&&pos!==15).map(x=>Number(x.id)||0).filter(Boolean);
 const groups=[[13965,13966,13968],[272437,272438,272439,272440],Array.from({length:17},(_,i)=>275968+i)];
 const compatible=ids=>new Set(ids).size===ids.length&&groups.every(group=>ids.filter(i=>group.includes(i)).length<=1);
 if(!compatible(blocked)||gear.items.slice(14,16).some(x=>x.id&&setids[String(x.id)]!==0))return {reason:"reference-conflict-or-set",layouts:[],counts:{staff:0,pair:0}};
 const pools={staff:[],main:[],off:[]},seen=new Set();
 for(const x of catalog.items){
  const id=Number(x.id),a=index[String(id)];
  if(!Number.isSafeInteger(id)||id<=0||seen.has(id)||!compatible([...blocked,id])||!x.allowedSpecs?.includes(spec)||x.nativeResearchOnly===true||Number(x.estimated)||x.required_skill||x.required_profession||setids[String(id)]!==0||!Array.isArray(a)||a.length<6||!a.every(Number.isInteger)||a[0]!==13||![0,1].includes(a[3])||a[5]<0||a[5]>60||(a.length>6&&!a.slice(6).includes(5)))continue;
  const label=x.allowedWeaponPositions?.[spec]||[];
  let pool;
  if(a[1]===4&&a[2]===8&&x.item_class==="Weapon"&&label.includes("雙手武器"))pool="staff";
  else if([1,2].includes(a[1])&&[2,4].includes(a[2])&&x.item_class==="Weapon"&&label.includes("主手"))pool="main";
  else if([2,3].includes(a[1])&&a[2]===5&&x.slot==="Held In Off-hand"&&["Armor","Weapon"].includes(x.item_class)&&label.includes("副手"))pool="off";
  if(!pool||typeof x.name!=="string")continue;
  seen.add(id);pools[pool].push({id,name:x.name,healing:Number(x.healing)||0,spell:Number(x.spell_power)||0,ilvl:Number(x.item_level)||0});
 }
 const cmp=(a,b)=>b.healing-a.healing||b.spell-a.spell||b.ilvl-a.ilvl||a.id-b.id;
 for(const pool of Object.values(pools))pool.sort(cmp);
 const staff=pools.staff.map(x=>({kind:"staff",mainId:x.id,mainName:x.name,offId:0}));
 const pairs=[];
 let pairCount=0;
 // Bounded top-five pair portfolio while counting all legal combinations.
 for(const main of pools.main)for(const off of pools.off){
  if(!compatible([...blocked,main.id,off.id]))continue;
  pairCount++;
  const score={id:main.id,healing:main.healing+off.healing,spell:main.spell+off.spell,ilvl:main.ilvl+off.ilvl,kind:"pair",mainId:main.id,mainName:main.name,offId:off.id,offName:off.name};
  pairs.push(score);pairs.sort((a,b)=>cmp(a,b)||a.offId-b.offId);if(pairs.length>5)pairs.pop();
 }
 const layouts=[...staff.slice(0,5),...pairs.map(({kind,mainId,mainName,offId,offName})=>({kind,mainId,mainName,offId,offName}))];
 return {reason:layouts.length?"sampled":"no-eligible-layout",layouts,counts:{staff:staff.length,pair:pairCount}};
}
function measurePriestWeapons(player,plan,compute){
 const samples=[],failures=[];
 for(const layout of plan.layouts){
  const variant=structuredClone(player);
  variant.equipment.items[14]={id:layout.mainId};
  variant.equipment.items[15]=layout.offId?{id:layout.offId}:{};
  try{samples.push({...layout,stats:compute(variant)});}
  catch(e){failures.push({...layout,reason:String(e.message||e).slice(0,120)});}
 }
 return {reason:plan.reason,counts:plan.counts,samples,failures};
}
// ID-first registered sets; matched acquired-candidate scatter controls.
function priestSetPlans(spec,gear,catalog,meta,registry){
 const groups=[[13965,13966,13968],[272437,272438,272439,272440],Array.from({length:17},(_,i)=>275968+i)];
 const compatible=ids=>new Set(ids).size===ids.length&&groups.every(g=>ids.filter(i=>g.includes(i)).length<=1);
 const original=gear.items.map(x=>Number(x.id)||0),ids=meta.setIds||{},details=meta.baselineItems||{},index=meta.items||{};
 const known=id=>Number.isSafeInteger(ids[id])&&ids[id]>=0&&Array.isArray(details[id])&&typeof details[id][3]==="string";
 const scatter=id=>known(id)&&ids[id]===0&&!details[id][3].trim();
 if(!compatible(original.filter(Boolean)))return {eligibleCount:0,plans:[],reason:"reference-conflict"};
 const pools=Array.from({length:14},()=>[]);
 const cmp=(a,b)=>(Number(b.healing)||0)-(Number(a.healing)||0)||(Number(b.spell_power)||0)-(Number(a.spell_power)||0)||Number(b.item_level||0)-Number(a.item_level||0)||Number(a.id)-Number(b.id);
 for(const x of catalog.items){
  const id=Number(x.id),a=index[id];
  if(!Number.isSafeInteger(id)||id<=0||!known(id)||!x.allowedSpecs?.includes(spec)||x.nativeResearchOnly===true||Number(x.estimated)||x.required_skill||x.required_profession||x.item_class!=="Armor"||typeof x.name!=="string"||!Array.isArray(a)||a.length<6||!a.every(Number.isInteger)||![0,1].includes(a[3])||a[5]<0||a[5]>60||(a.length>6&&!a.slice(6).includes(5)))continue;
  for(let p=0;p<14;p++)if(a[0]===types[p]&&(x.slot===slots[p]||slots[p]==="Chest"&&x.slot==="Robe"))pools[p].push(x);
 }
 for(const pool of pools)pool.sort(cmp);
 const plans=[];
 for(const set of registry){
  const ident=set?.id,name=set?.name;
  if(!Number.isSafeInteger(ident)||ident<=0||typeof name!=="string"||!name.trim()||(set.requiredProfession&&set.requiredProfession!=="ProfessionUnknown")||registry.filter(x=>x?.id===ident).length!==1)continue;
  const aliases=[name,set.alternativeName].filter(x=>typeof x==="string"&&x.trim());
  const belongs=id=>known(id)&&ids[id]===ident&&aliases.includes(details[id][3].trim());
  const thresholds=[...new Set((Array.isArray(set.bonuses)?set.bonuses:[]).map(b=>b?.pieces).filter(n=>Number.isSafeInteger(n)&&n>=1&&n<=14))].sort((a,b)=>a-b);
  if(!thresholds.length||original.slice(14).some(id=>id&&(!known(id)||ids[id]===ident)))continue;
  if(original.some(id=>id&&(!known(id)||(ids[id]===ident&&!belongs(id))||(aliases.includes(details[id][3].trim())&&!belongs(id)))))continue;
  const positions=[],reserved=new Set(original.filter(Boolean)),used=new Set();
  const order=Array.from({length:14},(_,i)=>i).sort((a,b)=>Number(belongs(original[b]))-Number(belongs(original[a]))||a-b);
  for(const p of order){
   const old=original[p];
   if(!old||(!belongs(old)&&!scatter(old)))continue;
   const blocked=[...new Set([...reserved,...used])].filter(id=>id!==old);
   const legal=x=>compatible([...blocked,Number(x.id)]);
   const yes=pools[p].find(x=>belongs(Number(x.id))&&legal(x)),no=pools[p].find(x=>scatter(Number(x.id))&&legal(x));
   if(!yes||!no)continue;
   const setId=Number(yes.id),scatterId=Number(no.id);
   used.add(setId);used.add(scatterId);
   positions.push({position:p,setId,scatterId,setName:yes.name,scatterName:no.name});
  }
  if(original.some((id,p)=>belongs(id)&&!positions.some(x=>x.position===p)))continue;
  const reachable=thresholds.filter(n=>n<=positions.length);
  if(!reachable.length)continue;
  const worn=positions.filter(x=>belongs(original[x.position])).length;
  positions.splice(Math.max(worn,reachable.at(-1)));
  const counts=[...new Set([0,...reachable,...reachable.map(n=>n-1)])].sort((a,b)=>a-b),cases=[];
  for(const count of counts){
   const equipment=structuredClone(gear);
   for(const [rank,x] of positions.entries())equipment.items[x.position]={id:rank<count?x.setId:x.scatterId};
   const all=equipment.items.map(x=>Number(x.id)||0).filter(Boolean);
   if(!compatible(all)||all.filter(belongs).length!==count)break;
   cases.push({count,equipment});
  }
  if(cases.length!==counts.length)continue;
  plans.push({id:ident,name,thresholds,reachable,positions,cases});
 }
 plans.sort((a,b)=>b.reachable.length-a.reachable.length||b.reachable.at(-1)-a.reachable.at(-1)||a.id-b.id);
 return {eligibleCount:plans.length,plans:plans.slice(0,2),reason:plans.length?"sampled":"no-controlled-set"};
}
function measurePriestSets(player,plan,compute){
 return {eligibleCount:plan.eligibleCount,reason:plan.reason,sets:plan.plans.map(({cases,...set})=>{
  const samples=[],failures=[];
  for(const {count,equipment} of cases){
   const variant=structuredClone(player);variant.equipment=structuredClone(equipment);
   try{samples.push({count,stats:compute(variant)});}catch(e){failures.push({count,reason:String(e.message||e).slice(0,120)});}
  }
  return {...set,samples,failures};
 })};
}
let researchCatalog=null;
try{researchCatalog=loadPriestResearch(read(path.join(site,"acquisition-native-research.json")),commit,build);}catch(e){console.warn("Priest research candidates unavailable:",String(e.message||e).slice(0,120));}
const timer=setTimeout(()=>process.exit(1),120000);
globalThis.wasmready=()=>setTimeout(()=>{
 const rows=[],failed=[];
 for(const [spec,label,decl] of [["spec-13","戒律","DiscTalents"],["spec-14","神聖","HolyTalents"]]){
  try{
   const line=preset.split("\n").find(x=>x.startsWith("export const "+decl+" ="));
   const talents=line?.match(/talentsString: '([0-5-]+)'/)?.[1];assert.ok(talents);
   const player={name:label,class:"ClassPriest",race:"RaceDwarf",talentsString:talents,equipment:structuredClone(gear),healerPriest:{options:{classOptions:{armor:"NoArmor"},prayerOfMendingJumps:5,prayerOfMendingDelay:2.5,holyNovaHealTargets:5}},rotation:{type:"TypeAPL"}};
   const reference=stats(player);
   const row={spec,label,talents,reference,referenceHeadId:gear.items[0].id,comparison:null,slotComparisons:[],slotGaps:[]};
   row.slotAudit=[];row.researchFallback={available:!!researchCatalog,rows:[],gaps:[]};
   for(let pos=0;pos<slots.length;pos++){
    const old=Number(gear.items[pos].id);
    const audited=auditedPriestCandidates(spec,pos,gear,catalog,meta);
    row.slotAudit.push({position:pos,considered:audited.considered,eligible:audited.candidates.length,reasons:audited.reasons});
    if(!old||meta.setIds?.[String(old)]!==0||meta.baselineItems?.[String(old)]?.[3]!==""){row.slotGaps.push({position:pos,reason:"empty-or-set-reference"});continue;}
    const candidates=audited.candidates;
    const measured=candidates.length?measureSlot(player,pos,old,candidates,stats,5,true):{reason:"no-eligible-candidate"};
    if(measured.comparison){row.slotComparisons.push(measured.comparison);continue;}
    row.slotGaps.push({position:pos,...measured});
    if(!researchCatalog)continue;
    const fallback=auditedPriestCandidates(spec,pos,gear,researchCatalog,meta,true).candidates;
    const result=fallback.length?measureSlot(player,pos,old,fallback,stats,5,true):{reason:"no-eligible-candidate"};
    if(result.comparison)row.researchFallback.rows.push(result.comparison);
    else row.researchFallback.gaps.push({position:pos,...result});
   }
   row.weaponLayouts=measurePriestWeapons(player,priestWeaponLayouts(spec,gear,catalog,meta),stats);
   try{
    const registry=read(path.join(site,"set-effects.json"));
    assert.equal(registry.commit,commit);assert.ok(Array.isArray(registry.sets));
    row.setResearch=measurePriestSets(player,priestSetPlans(spec,gear,catalog,meta,registry.sets),stats);
   }catch(e){row.setResearch={eligibleCount:0,reason:"registry-or-native-error",sets:[]};console.warn("Native healer set research unavailable:",spec,String(e.message||e).slice(0,120));}
   rows.push(row);console.log("Native healer stats:",JSON.stringify(row));
  }catch(e){failed.push({spec,reason:String(e.message||e).slice(0,300)});console.warn("Native healer stat failed:",spec,failed.at(-1).reason);}
 }
 if(!rows.length){clearTimeout(timer);process.exit(1);}
 fs.writeFileSync(path.join(site,"healer-stat-research.json"),JSON.stringify({format:"tomb-healer-stat-research/1",commit,build,scope:"unbuffed static stats only; no HPS, casts, proc uptime or BiS",source:source+"presets.ts",rows,failed},null,2)+"\n");
 clearTimeout(timer);process.exit(0);
},0);
(async()=>{const go=new Go();const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(dir,"lib.wasm")),go.importObject);await go.run(instance);throw Error("WASM runtime ended");})().catch(e=>{console.error(e);process.exit(1);});
