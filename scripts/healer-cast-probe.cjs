// Independent native priest single-spell diagnostic. Not a healing rotation or BiS test.
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),cp=require("node:child_process");
const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
const cases=[["spec-13","DiscTalents",10917],["spec-13","DiscTalents",25314],["spec-14","HolyTalents",10917],["spec-14","HolyTalents",25314]];
// Pinned spell_result.go records gross healing; health.go caps actualGain at missing HP.
// Same actor and receiver in this self-heal fixture; never apply this matching to raid-wide heals.
function extractSelfHealResources(p,spellId,gross,duration){
 const resources=Array.isArray(p.resources)?p.resources:[];
 const near=(a,b)=>Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(a),Math.abs(b));
 const health=resources.filter(x=>x.id?.spellId===spellId&&(x.type==="ResourceTypeHealth"||x.type===6));
 let effectiveHealing=null,overhealing=null;
 if(health.length&&health.every(x=>Number.isFinite(x.gain)&&x.gain>=0&&Number.isFinite(x.actualGain??0)&&(x.actualGain??0)>=0&&(x.actualGain??0)<=x.gain+1e-6)){
  const recorded=health.reduce((n,x)=>n+x.gain,0),actual=health.reduce((n,x)=>n+(x.actualGain??0),0);
  if(near(recorded,gross)&&actual<=gross+1e-6){effectiveHealing=Math.min(actual,gross);overhealing=gross-effectiveHealing;}
 }
 const mana=resources.filter(x=>x.type==="ResourceTypeMana"||x.type===1);
 let totalManaSpent=null,actualManaGained=null,netManaUsed=null;
 if(mana.length&&mana.every(x=>Number.isFinite(x.gain)&&Number.isFinite(x.actualGain??0)&&(x.gain<0?near(x.gain,x.actualGain??0):(x.actualGain??0)>=0&&(x.actualGain??0)<=x.gain+1e-6))){
  totalManaSpent=mana.reduce((n,x)=>n+Math.max(0,-x.gain),0);
  actualManaGained=mana.reduce((n,x)=>n+Math.max(0,x.actualGain??0),0);
  netManaUsed=totalManaSpent-actualManaGained;
 }
 // Missing scalar is zero in protojson; TTO is extrapolated when no OOM occurred, so omit it.
 const oom=p.secondsOomAvg??0;
 const secondsOom=Number.isFinite(oom)&&oom>=0&&oom<=duration+1e-6?Math.min(oom,duration):null;
 return {effectiveHealing,overhealing,totalManaSpent,actualManaGained,netManaUsed,secondsOom};
}
function selectProbeSpell(result,spellId){
 const p=result?.raidStats?.parties?.[0]?.players?.[0];
 const spells=p?.metadata?.spells;
 if(!Array.isArray(spells))throw Error("ComputeStats did not expose spell metadata");
 const matches=spells.filter(x=>x.id?.spellId===spellId&&x.isCastable===true&&x.isFriendly===true);
 if(matches.length!==1)throw Error("Expected one castable friendly native spell "+spellId+"; found "+matches.length);
 return matches[0].id;
}
function parseProbeJson(raw,stage){
 if(typeof raw!=="string"||!raw.length)throw Error(stage+": native JSON missing");
 const r=JSON.parse(raw);
 if(!r||typeof r!=="object")throw Error(stage+": invalid response");
 if(r.error||r.errorResult)throw Error(stage+": "+JSON.stringify(r.error||r.errorResult).slice(0,220));
 return r;
}
function extractProbe(result,spellId){
 if(!result||result.error||result.iterationsDone!==1||!Number.isFinite(result.avgIterationDuration)||result.avgIterationDuration<=0)throw Error("Incomplete native result");
 const players=result.raidMetrics?.parties?.flatMap(p=>p.players||[])||[];
 if(players.length!==1)throw Error("Unexpected player count");
 const p=players[0],actions=(p.actions||[]).filter(a=>a.id?.spellId===spellId&&!a.isPassive).flatMap(a=>a.targets||[]);
 const sum=(rows,key)=>rows.reduce((n,x)=>{const v=x[key]??0;if(!Number.isFinite(v)||v<0)throw Error("Invalid "+key);return n+v;},0);
 const casts=sum(actions,"manualCasts"),healing=sum(actions,"healing"),castTimeMs=sum(actions,"castTimeMs");
 const mana=(p.resources||[]).filter(x=>x.id?.spellId===spellId&&(x.type==="ResourceTypeMana"||x.type===1));
 if(mana.some(x=>!Number.isFinite(x.gain)))throw Error("Invalid mana");
 const manaSpent=mana.reduce((n,x)=>n+Math.max(0,-x.gain),0);
 const dtps=p.dtps?.avg,death=p.chanceOfDeath??0;
 if(!Number.isSafeInteger(casts)||casts<=0||healing<=0||castTimeMs<=0||manaSpent<=0||!Number.isFinite(dtps)||dtps<=0||death!==0)throw Error("Native evidence gate: "+JSON.stringify({casts,healing,castTimeMs,manaSpent,dtps,death,actionIds:(p.actions||[]).map(a=>a.id?.spellId).filter(Boolean).slice(0,12)}));
 return {casts,healing,castTimeMs,manaSpent,dtps,duration:result.avgIterationDuration,...extractSelfHealResources(p,spellId,healing,result.avgIterationDuration)};
}
// For a separate receiver, only its health resource entries can establish effective healing.
function extractAllyProbe(result,spellId){
 if(!result||result.error||result.iterationsDone!==1||!Number.isFinite(result.avgIterationDuration)||result.avgIterationDuration<=0)throw Error("Incomplete native ally result");
 const players=result.raidMetrics?.parties?.flatMap(p=>p.players||[])||[];
 const healer=players.find(p=>p.name==="Priest native probe"),receiver=players.find(p=>p.name==="Priest controlled receiver");
 if(players.length!==2||!healer||!receiver)throw Error("Unexpected ally player identities");
 const receiverIndex=receiver.unitIndex??0,healerIndex=healer.unitIndex??0;
 if(!Number.isSafeInteger(receiverIndex)||!Number.isSafeInteger(healerIndex)||receiverIndex===healerIndex)throw Error("Ambiguous native unit indices");
 const actions=(healer.actions||[]).filter(a=>a.id?.spellId===spellId&&!a.isPassive).flatMap(a=>a.targets||[]);
 if(actions.some(a=>(a.healing??0)>0&&(a.unitIndex??0)!==receiverIndex))throw Error("Requested spell healed another target");
 if((receiver.actions||[]).some(a=>a.id?.spellId===spellId&&(a.targets||[]).some(x=>(x.healing??0)>0)))throw Error("Receiver also cast the measured spell");
 if((healer.dtps?.avg??0)>1e-6||(healer.chanceOfDeath??0)!==0)throw Error("Healer unexpectedly took damage or died");
 const receiverHealth=(receiver.resources||[]).filter(x=>x.type==="ResourceTypeHealth"||x.type===6);
 const healerMana=(healer.resources||[]).filter(x=>x.type==="ResourceTypeMana"||x.type===1);
 const proxy={...healer,dtps:receiver.dtps,chanceOfDeath:receiver.chanceOfDeath,resources:[...receiverHealth,...healerMana]};
 const row=extractProbe({...result,raidMetrics:{parties:[{players:[proxy]}]}},spellId);
 if(row.effectiveHealing===null||row.totalManaSpent===null||row.secondsOom===null)throw Error("Unreconciled ally healing or mana evidence");
 return row;
}
const healthPolicies={"55-85":[55,85],"70-90":[70,90]};
function healthPolicyRotation(preflight,policy){
 const thresholds=healthPolicies[policy];if(!thresholds)throw Error("Unknown health policy");
 const target={type:"Player",index:1};
 return [10917,25314].map((id,i)=>({action:{condition:{cmp:{op:"OpLe",lhs:{currentHealthPercent:{sourceUnit:target}},rhs:{const:{val:String(thresholds[i]/100)}}}},castFriendlySpell:{spellId:selectProbeSpell(preflight,id),target}}}));
}
function extractPolicyProbe(result){
 const players=result?.raidMetrics?.parties?.flatMap(p=>p.players||[])||[];
 const healer=players.find(p=>p.name==="Priest native probe");
 if(!healer)throw Error("Missing policy healer");
 const skills=[];
 let common=null;
 for(const spellId of [10917,25314]){
  const targets=(healer.actions||[]).filter(a=>a.id?.spellId===spellId&&!a.isPassive).flatMap(a=>a.targets||[]);
  const cost=(healer.resources||[]).filter(x=>x.id?.spellId===spellId&&(x.type==="ResourceTypeMana"||x.type===1));
  if(!targets.some(x=>(x.manualCasts??0)!==0||(x.healing??0)!==0)&&!cost.some(x=>(x.gain??0)!==0)){
   skills.push({spellId,casts:0,healing:0,effectiveHealing:0,overhealing:0,manaSpent:0});continue;
  }
  const row=extractAllyProbe(result,spellId);
  if(common&&["duration","dtps","totalManaSpent","actualManaGained","netManaUsed","secondsOom"].some(k=>row[k]!==common[k]))throw Error("Inconsistent policy resources");
  common=row;
  skills.push({spellId,casts:row.casts,healing:row.healing,effectiveHealing:row.effectiveHealing,overhealing:row.overhealing,manaSpent:row.manaSpent});
 }
 if(!common)throw Error("No verified healing casts in policy");
 const sum=k=>skills.reduce((n,x)=>n+x[k],0);
 const receiver=players.find(p=>p.name==="Priest controlled receiver");
 const hp=receiver?.resources?.filter(x=>x.type==="ResourceTypeHealth"||x.type===6)||[];
 let receiverHealth=null;
 if(hp.length&&hp.every(x=>Number.isFinite(x.gain)&&Number.isFinite(x.actualGain??0)&&(x.gain>=0?(x.actualGain??0)>=0&&(x.actualGain??0)<=x.gain+1e-6:(x.actualGain??0)<=0&&(x.actualGain??0)>=x.gain-1e-6))){
  const gained=hp.reduce((n,x)=>n+Math.max(0,x.actualGain??0),0),lost=hp.reduce((n,x)=>n+Math.max(0,-(x.actualGain??0)),0);
  if(lost>0&&gained+1e-6>=sum("effectiveHealing"))receiverHealth={gained,lost,netChange:gained-lost};
 }
 return {receiverHealth,...Object.fromEntries(["duration","dtps","totalManaSpent","actualManaGained","netManaUsed","secondsOom"].map(k=>[k,common[k]])),skills,casts:sum("casts"),healing:sum("healing"),effectiveHealing:sum("effectiveHealing"),overhealing:sum("overhealing")};
}
const gearSeeds=[1,2,3];
const priestPressureBands=[200,400,600];
// Death is a recorded outcome, not a successful healing comparison or an engine failure.
function priestPressureOutcome(result){
 if(!result||result.error||result.iterationsDone!==1||!Number.isFinite(result.avgIterationDuration)||Math.abs(result.avgIterationDuration-180)>0.1)throw Error("Incomplete pressure result");
 const players=result.raidMetrics?.parties?.flatMap(p=>p.players||[])||[];
 const healer=players.filter(p=>p.name==="Priest native probe"),receiver=players.filter(p=>p.name==="Priest controlled receiver");
 if(players.length!==2||healer.length!==1||receiver.length!==1)throw Error("Ambiguous pressure participants");
 const death=[healer[0],receiver[0]].map(p=>p.chanceOfDeath??0);
 if(death.some(n=>n!==0&&n!==1))throw Error("Invalid single-seed death metric");
 const dtps=receiver[0].dtps?.avg;
 if(!Number.isFinite(dtps)||dtps<0)throw Error("Invalid receiver damage metric");
 if(death.some(Boolean))return {status:"death",duration:result.avgIterationDuration,dtps,healerDied:death[0]===1,receiverDied:death[1]===1};
 return {status:"survived",...extractPolicyProbe(result)};
}
function validPressureSamples(samples){
 return Array.isArray(samples)&&samples.length===3&&samples.every((p,i)=>p?.seed===gearSeeds[i]&&(p.status==="failed"?typeof p.reason==="string"&&p.reason.length>0:Math.abs(p.duration-180)<=0.1&&Number.isFinite(p.dtps)&&p.dtps>=0&&(p.status==="death"?typeof p.healerDied==="boolean"&&typeof p.receiverDied==="boolean"&&(p.healerDied||p.receiverDied):p.status==="survived"&&Number.isFinite(p.effectiveHealing)&&p.effectiveHealing>=0)));
}
// Deterministic initial sample: earliest admitted non-set armor/accessory position, then first measured ID.
// No selection by favorable combat outcomes. Both arms remove the changed slot's enchant.
function priestGearProbePlans(spec,stat,catalog,research=false,maxPerSlot=1){
 if(stat?.format!=="tomb-healer-stat-research/1"||stat.commit!==pin||stat.build!==build||catalog?.format!==(research?"tomb-native-research/1":"tomb-acquisition-admitted/1")||catalog.build!==build||research&&catalog.commit!==pin||!Array.isArray(stat.rows)||!Array.isArray(catalog.items))return [];
 const rows=stat.rows.filter(x=>x.spec===spec);
 if(rows.length!==1||!Array.isArray(rows[0].slotComparisons))return [];
 const measured=research?rows[0].researchFallback?.rows:rows[0].slotComparisons;
 if(!Array.isArray(measured)||research&&rows[0].researchFallback?.available!==true)return [];
 const plans=[],seen=new Set(research?rows[0].slotComparisons.map(x=>x.position):[]);
 for(const x of [...measured].sort((a,b)=>a.position-b.position)){
  if(!Number.isInteger(x.position)||x.position<0||x.position>=14||seen.has(x.position)||!Number.isSafeInteger(x.referenceId)||x.referenceId<=0)continue;
  let count=0;const candidateIds=new Set();
  for(const y of x.samples||[]){
   if(!Number.isSafeInteger(y.id)||y.id<=0||y.id===x.referenceId||candidateIds.has(y.id))continue;
   const item=catalog.items.filter(i=>Number(i.id)===y.id&&i.allowedSpecs?.includes(spec)&&(research?i.nativeResearchOnly===true:i.nativeResearchOnly!==true));
   if(item.length!==1)continue;
   plans.push({position:x.position,referenceId:x.referenceId,candidateId:y.id,candidateName:String(item[0].name||y.id),controlEffectCoverage:x.reference?.effectCoverage??null,candidateEffectCoverage:y.stats?.effectCoverage??null,...(research?{researchOnly:true}:{})});seen.add(x.position);candidateIds.add(y.id);if(++count>=maxPerSlot)break;
  }
 }
 return plans;
}
function priestGearProbePlan(spec,stat,catalog){return priestGearProbePlans(spec,stat,catalog)[0]??null;}
// Try one preselected alternative only if the first candidate fails. No outcome-based selection.
function runPriestGearAttempts(plans,execute,budget){
 const priorFailures=[];
 for(let i=0;i<plans.length&&i<2;i++){
  if(i>0){if(budget.remaining<=0)break;budget.remaining--;}
  const plan=plans[i];
  try{
   const data=execute(plan);
   if(!Array.isArray(data?.pairs)||data.pairs.length!==gearSeeds.length||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||!p.control||!p.variant))throw Error("Incomplete matched seed pairs");
   return {...plan,pairs:data.pairs,priorFailures};
  }catch(e){
   const reason=String(e.message||e).split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim/.test(l))||String(e.message||e).slice(0,300);
   priorFailures.push({candidateId:plan.candidateId,reason:reason.slice(0,300)});
  }
 }
 const last=priorFailures.at(-1);
 return {...plans[priorFailures.length-1],reason:last.reason,priorFailures:priorFailures.slice(0,-1)};
}
// Use the same conservative exclusive-item groups for armor and weapon comparisons.
function compatiblePriestItemIds(ids){
 const groups=[[13965,13966,13968],[272437,272438,272439,272440],Array.from({length:17},(_,i)=>275968+i)];
 return ids.every(i=>Number.isSafeInteger(i)&&i>0)&&new Set(ids).size===ids.length&&groups.every(g=>ids.filter(id=>g.includes(id)).length<=1);
}
function matchedPriestGear(original,position,referenceId,candidateId){
 if(!Array.isArray(original?.items)||original.items.length!==17||!Number.isInteger(position)||position<0||position>=14||!Number.isSafeInteger(referenceId)||referenceId<=0||Number(original.items[position]?.id)!==referenceId||!Number.isSafeInteger(candidateId)||candidateId<=0||candidateId===referenceId)throw Error("Invalid matched gear change");
 const rest=original.items.filter((_,i)=>i!==position).map(x=>Number(x?.id??0)).filter(n=>n!==0);
 if(!compatiblePriestItemIds([...rest,referenceId])||!compatiblePriestItemIds([...rest,candidateId]))throw Error("Gear layout duplicates or conflicts");
 const control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
 control.items[position]={id:referenceId};variant.items[position]={id:candidateId};
 return {control,variant};
}
function priestWeaponCombatPlans(spec,stat,catalog,meta){
 if(stat?.format!=="tomb-healer-stat-research/1"||stat.commit!==pin||stat.build!==build||catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(stat.rows)||!Array.isArray(catalog.items)||meta?.metadataVersion!==2)return [];
 const rows=stat.rows.filter(x=>x.spec===spec);
 if(rows.length!==1||!Array.isArray(rows[0].weaponLayouts?.samples))return [];
 const known=(id,position,kind)=>{
  if(!Number.isSafeInteger(id)||id<=0||meta.setIds?.[id]!==0||meta.baselineItems?.[id]?.[3]!=="")return false;
  const a=meta.items?.[id],items=catalog.items.filter(x=>Number(x.id)===id&&x.allowedSpecs?.includes(spec)&&x.allowedWeaponPositions?.[spec]?.includes(position)&&x.nativeResearchOnly!==true&&!Number(x.estimated)&&!x.required_skill&&!x.required_profession);
  if(items.length!==1||!Array.isArray(a)||a.length<6||!a.every(Number.isInteger)||a[0]!==13||a[5]<0||a[5]>60||a.length>6&&!a.slice(6).includes(5))return false;
  return kind==="staff"?a[1]===4&&a[2]===8:kind==="main"?[1,2].includes(a[1])&&[2,4].includes(a[2]):[2,3].includes(a[1])&&a[2]===5;
 };
 const st=[],pa=[],seen=new Set();
 for(const x of rows[0].weaponLayouts.samples){
  if(!x||typeof x.mainName!=="string")continue;
  const key=x.mainId+":"+x.offId;
  if(seen.has(key))continue;
  if(x.kind==="staff"&&x.offId===0&&known(x.mainId,"雙手武器","staff")){st.push(x);seen.add(key);}
  if(x.kind==="pair"&&x.mainId!==x.offId&&typeof x.offName==="string"&&known(x.mainId,"主手","main")&&known(x.offId,"副手","off")){pa.push(x);seen.add(key);}
 }
 if(!st.length||!pa.length)return [];
 const slim=x=>({mainId:x.mainId,mainName:x.mainName,offId:x.offId,...(x.offId?{offName:x.offName}:{}),effectCoverage:x.stats?.effectCoverage??null});
 return pa.slice(0,2).map(x=>({staff:slim(st[0]),pair:slim(x),eligibleStaff:st.length,eligiblePair:pa.length}));
}
function matchedPriestWeapons(original,staffId,mainId,offId){
 const ids=[staffId,mainId,offId];
 if(!Array.isArray(original?.items)||original.items.length!==17||ids.some(x=>!Number.isSafeInteger(x)||x<=0)||new Set(ids).size!==3)throw Error("Invalid matched weapon layout");
 const rest=original.items.filter((_,i)=>i!==14&&i!==15).map(x=>Number(x?.id??0)).filter(n=>n!==0);
 if(!compatiblePriestItemIds([...rest,staffId])||!compatiblePriestItemIds([...rest,mainId,offId]))throw Error("Weapon layout duplicates or conflicts");
 const control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
 control.items[14]={id:staffId};control.items[15]={};
 variant.items[14]={id:mainId};variant.items[15]={id:offId};
 return {control,variant};
}
// Reuse the admitted, static-measured set configuration; never infer a set bonus from a name.
function priestSetCombatPlans(spec,stat,catalog,meta){
 if(stat?.format!=="tomb-healer-stat-research/1"||stat.commit!==pin||stat.build!==build||catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(catalog.items)||meta?.metadataVersion!==2||!Array.isArray(stat.rows))return [];
 const rows=stat.rows.filter(r=>r.spec===spec);
 if(rows.length!==1||!Array.isArray(rows[0].setResearch?.sets))return [];
 const slots=["Head","Neck","Shoulder","Back","Chest","Wrist","Hands","Waist","Legs","Feet","Finger","Finger","Trinket","Trinket"],types=[1,2,3,4,5,6,7,8,9,10,11,11,12,12];
 for(const x of rows[0].setResearch.sets){
  if(!x||!Number.isSafeInteger(x.id)||x.id<=0||typeof x.name!=="string"||!Array.isArray(x.positions)||!x.positions.length||x.positions.length>14||!Array.isArray(x.reachable)||!Array.isArray(x.thresholds)||!Array.isArray(x.samples))continue;
  const seen=new Set(),ids=new Set();
  const eligible=(id,p,set)=>{const a=meta.items?.[id],items=catalog.items.filter(i=>Number(i.id)===id&&i.allowedSpecs?.includes(spec)&&i.nativeResearchOnly!==true&&!Number(i.estimated)&&!i.required_skill&&!i.required_profession&&i.item_class==="Armor"&&(i.slot===slots[p]||slots[p]==="Chest"&&i.slot==="Robe"));return Number.isSafeInteger(id)&&id>0&&items.length===1&&meta.setIds?.[id]===(set?x.id:0)&&typeof meta.baselineItems?.[id]?.[3]==="string"&&(set?!!meta.baselineItems[id][3].trim():meta.baselineItems[id][3]==="")&&Array.isArray(a)&&a.length>=6&&a.every(Number.isInteger)&&a[0]===types[p]&&[0,1].includes(a[3])&&a[5]>=0&&a[5]<=60&&(a.length===6||a.slice(6).includes(5));};
  if(x.positions.some(p=>{if(!p||!Number.isInteger(p.position)||p.position<0||p.position>=14||seen.has(p.position)||p.setId===p.scatterId||ids.has(p.setId)||ids.has(p.scatterId)||!eligible(p.setId,p.position,true)||!eligible(p.scatterId,p.position,false))return true;seen.add(p.position);ids.add(p.setId);ids.add(p.scatterId);return false;}))continue;
  const zero=x.samples.filter(y=>y?.count===0);if(zero.length!==1)continue;
  const plans=[];
  for(const count of [...new Set(x.reachable)].sort((a,b)=>a-b)){
   if(!Number.isSafeInteger(count)||count<1||count>x.positions.length||!x.thresholds.includes(count))continue;
   const measured=x.samples.filter(y=>y?.count===count);if(measured.length!==1)continue;
   plans.push({setId:x.id,setName:x.name,count,positions:x.positions.map(p=>({position:p.position,setId:p.setId,scatterId:p.scatterId})),controlEffectCoverage:zero[0].stats?.effectCoverage??null,candidateEffectCoverage:measured[0].stats?.effectCoverage??null});
  }
  if(plans.length)return plans;
 }
 return [];
}
function priestSetCombatPlan(spec,stat,catalog,meta){return priestSetCombatPlans(spec,stat,catalog,meta)[0]??null;}
function matchedPriestSet(original,positions,count,setId,meta){
 if(!Array.isArray(original?.items)||original.items.length!==17||!Array.isArray(positions)||positions.length<1||positions.length>14||!Number.isSafeInteger(count)||count<1||count>positions.length||!Number.isSafeInteger(setId)||setId<=0)throw Error("Invalid matched set layout");
 const used=new Set(),ids=new Set(),control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
 for(const [rank,p] of positions.entries()){
  if(!p||!Number.isInteger(p.position)||p.position<0||p.position>=14||used.has(p.position)||![p.setId,p.scatterId].every(i=>Number.isSafeInteger(i)&&i>0&&!ids.has(i))||p.setId===p.scatterId||meta?.setIds?.[p.setId]!==setId||meta?.setIds?.[p.scatterId]!==0||meta?.baselineItems?.[p.scatterId]?.[3]!=="")throw Error("Invalid set position or identity");
  used.add(p.position);ids.add(p.setId);ids.add(p.scatterId);
  control.items[p.position]={id:p.scatterId};variant.items[p.position]={id:rank<count?p.setId:p.scatterId};
 }
 for(const [gear,expected] of [[control,0],[variant,count]]){
  const worn=gear.items.map(x=>Number(x?.id??0)).filter(n=>n!==0);
  if(!compatiblePriestItemIds(worn)||worn.some(id=>!Number.isSafeInteger(meta?.setIds?.[id])||meta.setIds[id]<0)||worn.filter(id=>meta.setIds[id]===setId).length!==expected)throw Error("Set layout conflicts or wrong piece count");
 }
 return {control,variant};
}
// Build a whole two-slot configuration from admitted, individually measured candidates.
// The original reference may be acquisition-pending; never present it as an admitted pair.
function matchedPriestAccessories(original,kind,referenceIds,candidateIds,meta){
 const start=kind==="Finger"?10:kind==="Trinket"?12:-1;
 if(start<0||!Array.isArray(original?.items)||original.items.length!==17||![referenceIds,candidateIds].every(a=>Array.isArray(a)&&a.length===2&&a.every(id=>Number.isSafeInteger(id)&&id>0)&&new Set(a).size===2)||new Set([...referenceIds,...candidateIds]).size!==4)throw Error("Invalid accessory layout");
 const known=id=>meta?.setIds?.[id]===0&&meta?.baselineItems?.[id]?.[3]==="";
 if(![...referenceIds,...candidateIds].every(known)||referenceIds.some((id,i)=>Number(original.items[start+i]?.id)!==id))throw Error("Accessory reference mismatch or set identity");
 const rest=original.items.filter((_,i)=>i!==start&&i!==start+1).map(x=>Number(x?.id??0)).filter(n=>n!==0);
 if(!compatiblePriestItemIds([...rest,...referenceIds])||!compatiblePriestItemIds([...rest,...candidateIds]))throw Error("Accessory layout duplicates or conflicts");
 const control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
 for(let i=0;i<2;i++){control.items[start+i]={id:referenceIds[i]};variant.items[start+i]={id:candidateIds[i]};}
 return {control,variant};
}
function priestAccessoryPlans(spec,kind,stat,catalog,meta,gear){
 if(!["Finger","Trinket"].includes(kind)||stat?.format!=="tomb-healer-stat-research/1"||stat.commit!==pin||stat.build!==build||catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(catalog.items)||meta?.metadataVersion!==2||!Array.isArray(stat.rows)||!Array.isArray(gear?.items)||gear.items.length!==17)return [];
 const rows=stat.rows.filter(r=>r?.spec===spec);
 if(rows.length!==1||!Array.isArray(rows[0].slotComparisons))return [];
 const start=kind==="Finger"?10:12,type=kind==="Finger"?11:12,referenceIds=gear.items.slice(start,start+2).map(x=>Number(x?.id)),pools=[];
 const eligible=id=>{const a=meta.items?.[id],items=catalog.items.filter(x=>Number(x.id)===id&&x.allowedSpecs?.includes(spec)&&x.slot===kind&&x.item_class==="Armor"&&x.nativeResearchOnly!==true&&!Number(x.estimated)&&!x.required_skill&&!x.required_profession&&typeof x.name==="string");return Number.isSafeInteger(id)&&id>0&&items.length===1&&meta.setIds?.[id]===0&&meta.baselineItems?.[id]?.[3]===""&&Array.isArray(a)&&a.length>=6&&a.every(Number.isInteger)&&a[0]===type&&[0,1].includes(a[3])&&a[5]>=0&&a[5]<=60&&(a.length===6||a.slice(6).includes(5))?items[0]:null;};
 for(let i=0;i<2;i++){
  const found=rows[0].slotComparisons.filter(x=>x?.position===start+i&&x.referenceId===referenceIds[i]&&x.slot===kind);
  if(found.length!==1||!Array.isArray(found[0].samples))return [];
  const ids=[...new Set(found[0].samples.slice(0,5).map(x=>x?.id))];
  pools.push(ids.map(eligible).filter(x=>x&&!referenceIds.includes(Number(x.id))));
 }
 // Balance the two static sample ranks; never select using combat outcomes.
 const combinations=[],seen=new Set();
 for(const [i,a] of pools[0].entries())for(const [j,b] of pools[1].entries()){
  const candidateIds=[Number(a.id),Number(b.id)];
  try{matchedPriestAccessories(gear,kind,referenceIds,candidateIds,meta);}catch(e){continue;}
  combinations.push({i,j,kind,referenceIds,candidateIds,candidateNames:[a.name,b.name],referenceAcquisitionUnverified:referenceIds.filter(id=>!eligible(id)),eligibleCounts:pools.map(p=>p.length)});
 }
 combinations.sort((a,b)=>a.i+a.j-b.i-b.j||Math.max(a.i,a.j)-Math.max(b.i,b.j)||a.i-b.i||a.j-b.j);
 const plans=[];
 for(const {i,j,...plan} of combinations){
  // A ring swap alone is not a second configuration; preserve trinket slot ordering.
  const key=(kind==="Finger"?[...plan.candidateIds].sort((a,b)=>a-b):plan.candidateIds).join(":");
  if(seen.has(key))continue;
  seen.add(key);plans.push(plan);
 }
 return plans;
}
function priestAccessoryPlan(...args){return priestAccessoryPlans(...args)[0]??null;}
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
function writeHealerEvidence(file,contents){
 const temporary=file+".partial";
 fs.writeFileSync(temporary,contents);fs.renameSync(temporary,file);
}
// Reserve time for publishing every evidence envelope even if native workers stall.
// Only exact equipped item-ID actions registered by the pinned native engine qualify.
function selectActivePriestTrinket(preflight,ids){
 const spells=preflight?.raidStats?.parties?.[0]?.players?.[0]?.metadata?.spells;
 if(!Array.isArray(spells)||!Array.isArray(ids))throw Error("Missing native trinket metadata");
 for(const itemId of ids){
  const matches=spells.filter(x=>x?.id?.itemId===itemId&&x.isCastable===true&&x.isMajorCooldown===true&&x.prepullOnly!==true&&x.isChanneled!==true&&x.hasCastTime!==true&&!x.isPotion&&!x.isConjured);
  if(matches.length===1&&Number.isSafeInteger(itemId)&&itemId>0&&Number.isSafeInteger(matches[0].id.tag??0))return {id:{itemId,tag:matches[0].id.tag??0},friendly:matches[0].isFriendly===true};
 }
 throw Error("No unambiguous castable item-ID trinket cooldown");
}
const trinketTimings=["mana-70","health-70"];
function priestTrinketAction(action,timing="ready"){
 const cast=action.friendly?{castFriendlySpell:{spellId:action.id,target:{type:"Self"}}}:{castSpell:{spellId:action.id}};
 if(timing==="ready")return {action:cast};
 const lhs=timing==="mana-70"?{currentManaPercent:{sourceUnit:{type:"Self"}}}:timing==="health-70"?{currentHealthPercent:{sourceUnit:{type:"Player",index:1}}}:null;
 if(!lhs)throw Error("Unknown trinket timing policy");
 return {action:{...cast,condition:{cmp:{op:"OpLe",lhs,rhs:{const:{val:"0.7"}}}}}};
}
function sameTrinketControl(a,b){
 const metrics=["duration","dtps","effectiveHealing","overhealing","totalManaSpent","actualManaGained","netManaUsed","secondsOom","casts","healing"];
 return Array.isArray(a)&&Array.isArray(b)&&a.length===3&&b.length===3&&a.every((x,i)=>x.seed===b[i]?.seed&&x.control?.itemCasts===0&&b[i]?.control?.itemCasts===0&&metrics.every(k=>Number.isFinite(x.control[k])&&Number.isFinite(b[i].control[k])&&Math.abs(x.control[k]-b[i].control[k])<=1e-6*Math.max(1,Math.abs(x.control[k]))));
}
// A same-layout activation trial must reproduce the full joint candidate's
// no-use combat metrics before any effect is attributed to the active item.
function verifiedJointTrinketTrial(row,trial,allowZero=false){
 const ids=row?.plan?.candidateIds?.slice(12,14);
 if(!Array.isArray(ids)||ids.length!==2||!ids.includes(trial?.action?.id?.itemId)||!Number.isSafeInteger(trial.action.id.tag)||typeof trial.action.friendly!=="boolean"||!Array.isArray(row.pairs)||row.pairs.length!==3||!Array.isArray(trial.pairs)||trial.pairs.length!==3)return false;
 const control=row.pairs.map(p=>({seed:p.seed,control:{...p.variant,itemCasts:0}}));
 return sameTrinketControl(control,trial.pairs)&&trial.pairs.every((p,i)=>p.seed===gearSeeds[i]&&Number.isSafeInteger(p.variant?.itemCasts)&&p.variant.itemCasts>=(allowZero?0:1)&&Math.abs(p.variant.duration-180)<=0.1&&["effectiveHealing","netManaUsed","secondsOom","overhealing"].every(k=>Number.isFinite(p.variant[k])));
}
function verifiedJointTimingTrial(row,trial,timing){
 const first=row?.activeTrial;
 return ["mana-70","health-70"].includes(timing)&&first?.status==="measured"&&verifiedJointTrinketTrial(row,first)&&trial?.timing===timing&&JSON.stringify(trial.action)===JSON.stringify(first.action)&&verifiedJointTrinketTrial(row,trial,true)&&sameTrinketControl(first.pairs,trial.pairs);
}
function verifiedJointDualTrial(row,trial,strategy){
 const first=row?.activeTrial;
 if(first?.status!=="measured"||!verifiedJointTrinketTrial(row,first)||!trial||trial.timing!==strategy||!Array.isArray(trial.actions)||trial.actions.length!==2||JSON.stringify(trial.actions[0])!==JSON.stringify(first.action)||JSON.stringify(trial.action)!==JSON.stringify(first.action))return false;
 const second=trial.actions[1],ids=row.plan.candidateIds.slice(12,14);
 if(!ids.includes(second?.id?.itemId)||second.id.itemId===first.action.id.itemId||!Number.isSafeInteger(second.id.tag)||typeof second.friendly!=="boolean")return false;
 return verifiedJointTrinketTrial(row,trial)&&verifiedDualTrinketPairs(trial.pairs,strategy)&&sameTrinketControl(first.pairs,trial.pairs);
}
function priestTrinketCasts(result,action){
 const p=result?.raidMetrics?.parties?.flatMap(p=>p.players||[]).find(p=>p.name==="Priest native probe");
 if(!p||!Array.isArray(p.actions))throw Error("Missing native item action metrics");
 const targets=p.actions.filter(x=>!x.isPassive&&x.id?.itemId===action.id.itemId&&(x.id.tag??0)===action.id.tag).flatMap(x=>x.targets||[]);
 const counts=targets.map(x=>x.manualCasts??0);
 if(counts.some(n=>!Number.isSafeInteger(n)||n<0))throw Error("Invalid native item cast count");
 return counts.reduce((a,b)=>a+b,0);
}
const dualTrinketPolicies=["second-only","first-then-second","second-then-first"];
function dualTrinketOrder(actions,policy){
 if(!Array.isArray(actions)||actions.length!==2||actions[0]?.id?.itemId===actions[1]?.id?.itemId)throw Error("Two distinct native item actions required");
 if(policy==="second-only")return [actions[1]];
 if(policy==="first-then-second")return actions;
 if(policy==="second-then-first")return [actions[1],actions[0]];
 throw Error("Unknown dual trinket policy");
}
function verifiedDualTrinketPairs(pairs,policy){
 if(!dualTrinketPolicies.includes(policy)||!Array.isArray(pairs)||pairs.length!==3)return false;
 const counts=x=>Array.isArray(x?.itemCastsBySlot)&&x.itemCastsBySlot.length===2&&x.itemCastsBySlot.every(n=>Number.isSafeInteger(n)&&n>=0)&&x.itemCasts===x.itemCastsBySlot[0]+x.itemCastsBySlot[1];
 return pairs.every((p,i)=>p?.seed===gearSeeds[i]&&counts(p.control)&&counts(p.variant)&&p.control.itemCasts===0&&(policy==="second-only"?p.variant.itemCastsBySlot[0]===0&&p.variant.itemCastsBySlot[1]>0:p.variant.itemCasts>0));
}
// An exact item-ID aura on the wearer is observable; a spell-ID aura is not
// attributable to an item without an independently verified mapping.
function priestItemAuraEvidence(preflight,result,ids){
 const metadata=preflight?.raidStats?.parties?.[0]?.players?.[0]?.metadata?.auras;
 const actors=result?.raidMetrics?.parties?.flatMap(p=>p.players||[]).filter(p=>p.name==="Priest native probe");
 const duration=result?.avgIterationDuration;
 const metrics=actors?.length===1?actors[0].auras:null;
 const available=Array.isArray(metadata)&&Array.isArray(metrics)&&result?.iterationsDone===1&&Number.isFinite(duration)&&duration>0;
 return ids.map(itemId=>{
  if(!available)return {itemId,status:"unavailable",auras:[]};
  const known=metadata.filter(x=>x?.id?.itemId===itemId),observed=metrics.filter(x=>x?.id?.itemId===itemId);
  if(!known.length)return {itemId,status:observed.length?"unreconciled":"no-exact-item-aura",auras:[]};
  const key=x=>x.id.tag??0,valid=x=>Number.isSafeInteger(key(x))&&!x.id.spellId&&!x.id.otherId;
  if(![...known,...observed].every(valid)||new Set(known.map(key)).size!==known.length||new Set(observed.map(key)).size!==observed.length||observed.some(x=>!known.some(y=>key(y)===key(x))))return {itemId,status:"unreconciled",auras:[]};
  const auras=known.map(x=>{
   const tag=key(x),m=observed.find(y=>key(y)===tag);
   if(!m)return {tag,status:"missing-metric",activations:null,uptimeSeconds:null};
   // Proto3 JSON omits numeric zero values. Only an actual matching metrics row permits zero.
   const activations=m.procsAvg===undefined?0:m.procsAvg,uptimeSeconds=m.uptimeSecondsAvg===undefined?0:m.uptimeSecondsAvg;
   if(!Number.isSafeInteger(activations)||activations<0||!Number.isFinite(uptimeSeconds)||uptimeSeconds<0||uptimeSeconds>duration+1e-6)return {tag,status:"invalid-metric",activations:null,uptimeSeconds:null};
   return {tag,status:"observed",activations,uptimeSeconds};
  }).sort((a,b)=>a.tag-b.tag);
  return {itemId,status:auras.every(x=>x.status==="observed")?"observed":"partial",auras};
 });
}
// Database spell links are a secondary evidence tier, not source-code attribution.
function priestLinkedSpellAuraEvidence(preflight,result,ids,equipment,links){
 const metadata=preflight?.raidStats?.parties?.[0]?.players?.[0]?.metadata?.auras;
 const actors=result?.raidMetrics?.parties?.flatMap(p=>p.players||[]).filter(p=>p.name==="Priest native probe");
 const metrics=actors?.length===1?actors[0].auras:null,duration=result?.avgIterationDuration;
 const validId=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647;
 const available=links&&typeof links==="object"&&!Array.isArray(links)&&Array.isArray(equipment)&&Array.isArray(metadata)&&Array.isArray(metrics)&&result?.iterationsDone===1&&Number.isFinite(duration)&&duration>0;
 const equipped=Array.isArray(equipment)?equipment.map(x=>Number(x?.id??0)).filter(validId):[];
 const validList=a=>Array.isArray(a)&&a.every(validId)&&new Set(a).size===a.length;
 const mappingOk=available&&equipped.every(id=>links[id]===undefined||validList(links[id]));
 return ids.map(itemId=>{
  if(!mappingOk||!equipped.includes(itemId))return {itemId,status:"unavailable",spells:[]};
  const mapped=links[itemId]||[];
  if(!mapped.length)return {itemId,status:"no-db-link",spells:[]};
  const spells=mapped.slice().sort((a,b)=>a-b).map(spellId=>{
   if(equipped.some(id=>id!==itemId&&(links[id]||[]).includes(spellId)))return {spellId,status:"shared-equipped-link",auras:[]};
   const known=metadata.filter(x=>x?.id?.spellId===spellId),observed=metrics.filter(x=>x?.id?.spellId===spellId);
   const key=x=>x.id.tag??0,valid=x=>Number.isSafeInteger(key(x))&&!x.id.itemId&&!x.id.otherId;
   if(!known.length)return {spellId,status:observed.length?"unreconciled":"not-registered",auras:[]};
   if(![...known,...observed].every(valid)||new Set(known.map(key)).size!==known.length||new Set(observed.map(key)).size!==observed.length||observed.some(x=>!known.some(y=>key(y)===key(x))))return {spellId,status:"unreconciled",auras:[]};
   const auras=known.map(x=>{
    const tag=key(x),m=observed.find(y=>key(y)===tag);
    if(!m)return {tag,status:"missing-metric",activations:null,uptimeSeconds:null};
    const activations=m.procsAvg===undefined?0:m.procsAvg,uptimeSeconds=m.uptimeSecondsAvg===undefined?0:m.uptimeSecondsAvg;
    if(!Number.isSafeInteger(activations)||activations<0||!Number.isFinite(uptimeSeconds)||uptimeSeconds<0||uptimeSeconds>duration+1e-6)return {tag,status:"invalid-metric",activations:null,uptimeSeconds:null};
    return {tag,status:"observed",activations,uptimeSeconds};
   }).sort((a,b)=>a.tag-b.tag);
   return {spellId,status:auras.every(a=>a.status==="observed")?"observed":"partial",auras};
  });
  return {itemId,status:spells.every(x=>x.status==="observed")?"observed":"partial",spells};
 });
}
function priestAuraTrialIds(equipment,positions){
 if(!Array.isArray(equipment)||equipment.length!==17||!Array.isArray(positions)||positions.some(p=>!Number.isInteger(p)||p<0||p>=17)||new Set(positions).size!==positions.length)throw Error("Invalid aura trial slots");
 const ids=positions.map(p=>Number(equipment[p]?.id??0)).filter(id=>id!==0);
 if(ids.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(ids).size!==ids.length)throw Error("Invalid aura trial item IDs");
 return ids;
}
// A bounded joint draft, never a certified complete acquisition or global BiS.
function priestJointEligibility(spec,profile,catalog,meta){
 if(!["theory","budget"].includes(profile)||catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(catalog.items)||meta?.metadataVersion!==2)return ()=>false;
 const slots=["Head","Neck","Shoulder","Back","Chest","Wrist","Hands","Waist","Legs","Feet","Finger","Finger","Trinket","Trinket"],types=[1,2,3,4,5,6,7,8,9,10,11,11,12,12];
 const indexed=new Map();for(const x of catalog.items){const id=Number(x.id);if(indexed.has(id))indexed.set(id,null);else indexed.set(id,x);}
 const eligible=(id,pos,layout)=>{
  if(id===0)return pos===15&&meta.items?.[layout[14]]?.[1]===4;
  const x=indexed.get(id),m=meta.items?.[id];
  if(!x||!x.allowedSpecs?.includes(spec)||x.nativeResearchOnly===true||Number(x.estimated)||x.required_skill||x.required_profession||profile==="budget"&&x.budgetAdmitted!==true||!Array.isArray(m)||m.length<6||!m.every(Number.isInteger)||m[5]<0||m[5]>60||m.length>6&&!m.slice(6).includes(5))return false;
  if(pos<14)return x.item_class==="Armor"&&(x.slot===slots[pos]||pos===4&&x.slot==="Robe")&&m[0]===types[pos]&&[0,1].includes(m[3]);
  const hand=pos===14?(m[1]===4?"雙手武器":"主手"):pos===15?"副手":"遠程";
  return x.allowedWeaponPositions?.[spec]?.includes(hand)===true&&(pos===16?m[0]===14&&m[4]===5:pos===15?m[0]===13&&[2,3].includes(m[1])&&m[2]===5:m[0]===13&&(m[1]===4?m[2]===8:[1,2].includes(m[1])&&[2,4].includes(m[2])));
 };
 return eligible;
}
function priestJointDraft(spec,profile,original,catalog,meta,evidence){
 if(!["theory","budget"].includes(profile)||!Array.isArray(original?.items)||original.items.length!==17||catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(catalog.items)||meta?.metadataVersion!==2)return null;
 const eligible=priestJointEligibility(spec,profile,catalog,meta);
 const originalIds=original.items.map(x=>Number(x?.id??0));
 const draft=[...originalIds],occupied=new Set(),components=[];
 if(!compatiblePriestItemIds(draft.filter(Boolean)))return null;
 const ready=(rows,format)=>rows?.format===format&&rows.commit===pin&&rows.build===build&&Array.isArray(rows.rows)?rows.rows.filter(x=>x?.spec===spec&&x.policy==="70-90"&&x.plannedDuration===180&&Array.isArray(x.pairs)&&x.pairs.length===3&&x.pairs.every((p,i)=>p?.seed===gearSeeds[i]&&["control","variant"].every(a=>p[a]&&["duration","effectiveHealing","netManaUsed","secondsOom"].every(k=>Number.isFinite(p[a][k]))&&Math.abs(p[a].duration-180)<=0.1))):[];
 // For a direct preset replacement, retain trade-offs but do not select a strictly
 // dominated candidate just to fill more slots. Set and weapon arms are alternative
 // layouts rather than comparisons against the preset, so keep both for admission.
 const notDominated=row=>{
  const sums=(arm,k)=>row.pairs.reduce((n,p)=>n+p[arm][k],0);
  const healing=sums("variant","effectiveHealing")-sums("control","effectiveHealing");
  const mana=sums("variant","netManaUsed")-sums("control","netManaUsed");
  const oom=sums("variant","secondsOom")-sums("control","secondsOom");
  const near=(k)=>1e-6*Math.max(1,Math.abs(sums("variant",k)),Math.abs(sums("control",k)));
  const h=near("effectiveHealing"),m=near("netManaUsed"),o=near("secondsOom");
  return !(healing<=h&&mana>=-m&&oom>=-o&&(healing< -h||mana>m||oom>o));
 };
 // Compare all measured arms against the SAME control, never reverse each
 // individual delta: a staff is one layout, not a different score for each rival.
 const controlMetrics=["effectiveHealing","netManaUsed","secondsOom"];
 const options=(row,kind,arms)=>((kind==="slot"||kind==="Finger"||kind==="Trinket")&&!notDominated(row)?[]:arms).map(([arm,changes])=>({kind,arm,changes,healing:row.pairs.reduce((n,p)=>n+p[arm].effectiveHealing,0)/3,oom:row.pairs.reduce((n,p)=>n+p[arm].secondsOom,0)/3,mana:row.pairs.reduce((n,p)=>n+p[arm].netManaUsed,0)/3,baseline:JSON.stringify([kind==="weapon"?[[14,row.staff.mainId],[15,0]]:kind==="set"?row.positions.map(p=>[p.position,p.scatterId]).sort((a,b)=>a[0]-b[0]):kind==="slot"?[[row.position,row.referenceId]]:row.referenceIds,row.pairs.map(p=>controlMetrics.map(k=>p.control[k]))])}));
 let measuredSet=null;
 const countSet=(layout,id)=>layout.filter(item=>item&&meta.setIds?.[item]===id).length;
 const add=(choices)=>{
  // Only legal alternatives for this profile and current layout may block ranking.
  // Ineligible theory-only arms must not invalidate an otherwise comparable budget group.
  const admissible=choices.filter(option=>{
   const changes=option.changes;if(!changes.length||changes.some(([p])=>occupied.has(p)))return false;
   const next=[...draft];
   for(const [pos,id] of changes)next[pos]=id;
   if(changes.some(([pos,id])=>!eligible(id,pos,next))||!compatiblePriestItemIds(next.filter(Boolean)))return false;
   const set=option.measuredSet??measuredSet;
   return !set||countSet(next,set.id)===set.count;
  });
  // Incomparable controls (including different removed enchant slots) do not
  // establish a ranking. Leave this group unresolved rather than invent one.
  if(new Set(admissible.map(x=>x.baseline)).size>1)return;
  // Rank only within a component category. Never add measured gains across components.
  for(const option of admissible.sort((a,b)=>b.healing-a.healing||a.oom-b.oom||a.mana-b.mana)){
   const changes=option.changes;
   if(!changes.some(([pos,id])=>draft[pos]!==id))continue;
   for(const [pos,id] of changes){draft[pos]=id;occupied.add(pos);}
   if(option.measuredSet)measuredSet=option.measuredSet;
   components.push({kind:option.kind,arm:option.arm,positions:changes.map(([p])=>p)});
   return;
  }
 };
 const setOptions=[];
 for(const row of ready(evidence?.sets,"tomb-healer-set-probe/3")){
  if(!Array.isArray(row.positions)||!Number.isInteger(row.count)||row.count<1||row.count>row.positions.length)continue;
  try{matchedPriestSet(original,row.positions,row.count,row.setId,meta);}catch(e){continue;}
  // Both the scatter baseline and threshold layout have native combat evidence.
  setOptions.push(...options(row,"set",[["variant",row.positions.map((p,i)=>[p.position,i<row.count?p.setId:p.scatterId])],["control",row.positions.map(p=>[p.position,p.scatterId])]]).map(option=>({...option,measuredSet:{id:row.setId,count:option.arm==="variant"?row.count:0}})));
 }
 add(setOptions);
 const weaponOptions=[];
 for(const row of ready(evidence?.weapons,"tomb-healer-weapon-probe/2")){
  try{matchedPriestWeapons(original,row.staff?.mainId,row.pair?.mainId,row.pair?.offId);}catch(e){continue;}
  weaponOptions.push(...options(row,"weapon",[["control",[[14,row.staff.mainId],[15,0]]],["variant",[[14,row.pair.mainId],[15,row.pair.offId]]]]));
 }
 add(weaponOptions);
 for(const kind of ["Finger","Trinket"]){
  const start=kind==="Finger"?10:12,choices=[];
  for(const row of ready(evidence?.accessories,"tomb-healer-accessory-probe/4").filter(x=>x.kind===kind)){
   try{matchedPriestAccessories(original,kind,row.referenceIds,row.candidateIds,meta);}catch(e){continue;}
   choices.push(...options(row,kind,[["variant",row.candidateIds.map((id,i)=>[start+i,id])]]));
  }
  add(choices);
 }
 const gear=ready(evidence?.gear,"tomb-healer-gear-probe/3").filter(x=>x.researchOnly!==true);
 for(const pos of [...new Set(gear.map(x=>x.position))].sort((a,b)=>a-b)){
  const choices=[];
  for(const row of gear.filter(x=>x.position===pos)){
   try{matchedPriestGear(original,row.position,row.referenceId,row.candidateId);}catch(e){continue;}
   choices.push(...options(row,"slot",[["variant",[[pos,row.candidateId]]]]));
  }
  add(choices);
 }
 const changedPositions=draft.flatMap((id,pos)=>id!==originalIds[pos]?[pos]:[]);
 if(changedPositions.length<2||components.length<2)return null;
 const strippedPositions=[...occupied].sort((a,b)=>a-b);
 const retainedUnverified=draft.flatMap((id,pos)=>id&&!eligible(id,pos,draft)?[pos]:[]);
 const control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
 for(const pos of strippedPositions){control.items[pos]=originalIds[pos]?{id:originalIds[pos]}:{};variant.items[pos]=draft[pos]?{id:draft[pos]}:{};}
 return {profile,referenceIds:originalIds,candidateIds:draft,changedPositions,strippedPositions,retainedUnverified,components,control,variant};
}
// Same stripped-slot union and reference preset for every available profile.
function priestJointComparablePlans(spec,original,catalog,meta,evidence){
 const plans=["theory","budget"].map(profile=>priestJointDraft(spec,profile,original,catalog,meta,evidence)).filter(Boolean);
 const commonStrippedPositions=[...new Set(plans.flatMap(p=>p.strippedPositions))].sort((a,b)=>a-b);
 return plans.map(p=>{
  const control=JSON.parse(JSON.stringify(original)),variant=JSON.parse(JSON.stringify(original));
  for(const pos of commonStrippedPositions){
   control.items[pos]=p.referenceIds[pos]?{id:p.referenceIds[pos]}:{};
   variant.items[pos]=p.candidateIds[pos]?{id:p.candidateIds[pos]}:{};
  }
  return {...p,commonStrippedPositions,allOccupiedSlotsAdmitted:p.retainedUnverified.length===0,control,variant};
 });
}
// Bounded local search: revert one measured group, retaining the shared
// stripped-slot union. These are research alternatives, not admitted BiS.
function priestJointAblations(plan,spec,catalog,meta){
 if(!plan||!Array.isArray(plan.components)||!Array.isArray(plan.candidateIds)||!Array.isArray(plan.referenceIds)||!Array.isArray(plan.commonStrippedPositions))return [];
 const priority={set:0,weapon:1,Trinket:2,Finger:3,slot:4},out=[],seen=new Set();
 const eligible=priestJointEligibility(spec,plan.profile,catalog,meta);
 for(const {c,index} of plan.components.map((c,index)=>({c,index})).sort((a,b)=>priority[a.c.kind]-priority[b.c.kind]||a.index-b.index)){
  const ids=[...plan.candidateIds];
  for(const pos of c.positions)ids[pos]=plan.referenceIds[pos];
  const key=ids.join(":");
  if(key===plan.candidateIds.join(":")||seen.has(key)||!compatiblePriestItemIds(ids.filter(Boolean)))continue;
  if(ids.some((id,i)=>!id&&i!==15&&i!==16))continue;
  const variant=JSON.parse(JSON.stringify(plan.variant));
  for(const pos of c.positions)variant.items[pos]=ids[pos]?{id:ids[pos]}:{};
  seen.add(key);
  const unverifiedPositions=ids.flatMap((id,pos)=>id&&!eligible(id,pos,ids)?[pos]:[]);
  // Empty offhand must be consistent with a verified two-hand main weapon.
  if(!ids[15]&&!eligible(0,15,ids))unverifiedPositions.push(15);
  if(ids[15]&&meta?.items?.[ids[14]]?.[1]===4)continue;
  unverifiedPositions.sort((a,b)=>a-b);
  out.push({index,kind:c.kind,revertedPositions:[...c.positions].sort((a,b)=>a-b),candidateIds:ids,unverifiedPositions,allOccupiedSlotsAdmitted:unverifiedPositions.length===0,control:JSON.parse(JSON.stringify(plan.control)),variant});
  if(out.length>=3)break;
 }
 return out;
}
// Exact retained preset enchant only: same item, same slot, same suffix and
// character. Never transfer an enchant to a replacement item or infer Taiwan acquisition.
function priestRetainedEnchantPlan(plan,original,meta,coverage){
 if(!plan||!Array.isArray(plan.commonStrippedPositions)||!Array.isArray(plan.candidateIds)||plan.candidateIds.length!==17||!Array.isArray(original?.items)||original.items.length!==17||!Array.isArray(plan.variant?.items)||plan.variant.items.length!==17||!coverage||coverage.commit!==pin||!(coverage.enchants instanceof Set)||!meta?.enchants)return null;
 for(let position=0;position<17;position++){
  const item=plan.variant.items[position],source=original.items[position],id=item?.id,enchant=item?.enchant;
  if(plan.commonStrippedPositions.includes(position)||!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(enchant)||enchant<=0||plan.candidateIds[position]!==id||JSON.stringify(item)!==JSON.stringify(source)||meta.enchants[String(enchant)]!==true||coverage.enchants.has(enchant))continue;
  const control=structuredClone(plan.variant),variant=structuredClone(plan.variant);
  delete variant.items[position].enchant;
  const controlEffectCoverage=healerEffectCoverage(control.items,coverage,meta),candidateEffectCoverage=healerEffectCoverage(variant.items,coverage,meta);
  if(!controlEffectCoverage||!candidateEffectCoverage)continue;
  return {enchant:{position,itemId:id,enchantId:enchant,researchOnly:true,acquisitionVerified:false},control,variant,controlEffectCoverage,candidateEffectCoverage};
 }
 return null;
}
// Bounded native research on a stripped replacement armor slot. Never infer
// a Taiwan acquisition route from a pinned engine enchant record.
function priestReplacementEnchantPlans(plan,original,meta,coverage,kind="armor",onlyPosition=null){
 if(!["armor","weapon"].includes(kind)||!plan||!Array.isArray(plan.commonStrippedPositions)||!Array.isArray(plan.candidateIds)||plan.candidateIds.length!==17||!Array.isArray(original?.items)||original.items.length!==17||!Array.isArray(plan.variant?.items)||plan.variant.items.length!==17||!coverage||coverage.commit!==pin||!(coverage.enchants instanceof Set)||meta?.metadataVersion!==2||!meta.enchantRecords||!meta.enchants)return [];
 const types=[1,2,3,4,5,6,7,8,9,10,11,11,12,12];
 const groups=[];
 for(const position of plan.commonStrippedPositions){
  // Separate armor and main-hand samples. Held offhands and wands are not
  // melee weapons, and must not inherit generic weapon enchant effects.
  if(onlyPosition!==null&&position!==onlyPosition)continue;
  if(kind==="weapon"?position!==14:![0,2,3,4,5,6,8,9].includes(position))continue;
  const item=plan.variant.items[position],source=original.items[position],itemId=item?.id,sourceItemId=source?.id;
  if(!Number.isSafeInteger(itemId)||itemId<=0||!Number.isSafeInteger(sourceItemId)||sourceItemId<=0||itemId===sourceItemId||plan.candidateIds[position]!==itemId||item.enchant!==undefined||item.randomSuffix!==undefined)continue;
  const weapon=kind==="weapon",type=weapon?13:types[position],m=meta.items?.[itemId];
  if(m?.[0]!==type)continue;
  if(weapon){
   if(!Array.isArray(m)||m.length<6||!m.slice(0,6).every(Number.isInteger))continue;
   const off=plan.variant.items[15]?.id??0;
   if(!((m[1]===4&&m[2]===8&&off===0)||([1,2].includes(m[1])&&[2,4].includes(m[2])&&(!off||meta.items?.[off]?.[0]===13&&[2,3].includes(meta.items[off][1])&&meta.items[off][2]===5))))continue;
  }
  const subtype=r=>weapon?(r.enchantType===0||r.enchantType===1&&m[1]===4||r.enchantType===4&&m[1]===4&&m[2]===8):r.enchantType===0;
  const options=[];
  for(const [key,records] of Object.entries(meta.enchantRecords)){
   const enchantId=Number(key);
   if(!Number.isSafeInteger(enchantId)||enchantId<=0||String(enchantId)!==key||meta.enchants[key]!==true||coverage.enchants.has(enchantId)||!Array.isArray(records))continue;
   const compatible=records.filter(r=>r&&subtype(r)&&Number.isInteger(r.type)&&Array.isArray(r.extraTypes)&&[r.type,...r.extraTypes].includes(type)&&Array.isArray(r.classes)&&r.classes.every(Number.isInteger)&&(!r.classes.length||r.classes.includes(5)));
   // Reject ambiguous effects even if only one record has no profession.
   if(compatible.length!==1)continue;
   const r=compatible[0],observed=source.enchant===enchantId;
   if(r.requiredProfession!==0||typeof r.name!=="string"||!r.name.trim()||!Number.isInteger(r.sourceCount)||r.sourceCount<1||!Number.isInteger(r.phase)||r.phase<0)continue;
   if(!observed&&!/heal|mana|spirit|intellect|spell power|spell damage|stats|all attributes/i.test(r.name))continue;
   options.push({position,itemId,sourceItemId,enchantId,observed,engineName:r.name,...(weapon?{weaponHand:m[1],weaponType:m[2]}:{}),researchOnly:true,acquisitionVerified:false});
  }
  options.sort((a,b)=>Number(b.observed)-Number(a.observed)||a.enchantId-b.enchantId);
  if(options.length)groups.push(options);
 }
 groups.sort((a,b)=>Number(b.some(e=>e.observed))-Number(a.some(e=>e.observed))||Math.min(2,b.length)-Math.min(2,a.length)||a[0].position-b[0].position);
 const out=[];
 for(const enchant of (groups[0]||[]).slice(0,2)){
  const control=structuredClone(plan.variant),variant=structuredClone(plan.variant);
  variant.items[enchant.position].enchant=enchant.enchantId;
  const controlEffectCoverage=healerEffectCoverage(control.items,coverage,meta),candidateEffectCoverage=healerEffectCoverage(variant.items,coverage,meta);
  if(controlEffectCoverage&&candidateEffectCoverage)out.push({enchant,control,variant,controlEffectCoverage,candidateEffectCoverage});
 }
 return out;
}
// A separate catalog of remaining stripped, changed armor slots. Keep
// the prior primary sample unchanged for dependent interaction studies.
function priestAdditionalEnchantGroups(plan,original,meta,coverage){
 const primary=priestReplacementEnchantPlans(plan,original,meta,coverage,"armor")[0]?.enchant.position;
 const groups=[];
 for(const position of [0,2,3,4,5,6,8,9]){
  if(position===primary)continue;
  const plans=priestReplacementEnchantPlans(plan,original,meta,coverage,"armor",position);
  if(plans.length)groups.push({position,plans});
 }
 return groups.sort((a,b)=>Number(b.plans.some(p=>p.enchant.observed))-Number(a.plans.some(p=>p.enchant.observed))||a.position-b.position);
}
function verifiedRetainedEnchantTrial(row,trial,expected){
 if(!expected||JSON.stringify(trial?.enchant)!==JSON.stringify(expected.enchant)||JSON.stringify(trial.controlEffectCoverage)!==JSON.stringify(expected.controlEffectCoverage)||JSON.stringify(trial.candidateEffectCoverage)!==JSON.stringify(expected.candidateEffectCoverage)||!Array.isArray(row?.pairs)||!Array.isArray(trial?.pairs)||row.pairs.length!==3||trial.pairs.length!==3)return false;
 const baseline=row.pairs.map(p=>({seed:p.seed,control:{...p.variant,itemCasts:0}}));
 const observed=trial.pairs.map(p=>({seed:p.seed,control:{...p.control,itemCasts:0}}));
 return sameTrinketControl(baseline,observed)&&trial.pairs.every((p,i)=>p.seed===gearSeeds[i]&&Math.abs(p.variant?.duration-180)<=0.1&&["effectiveHealing","overhealing","secondsOom","dtps"].every(k=>Number.isFinite(p.variant?.[k])&&p.variant[k]>=0)&&p.variant.secondsOom<=180&&Number.isFinite(p.variant.netManaUsed));
}
// Require a complete sample and a consistent per-seed Pareto advantage over
// every sampled alternative, including the unenchanted draft. Three seeds
// are research evidence only, not a statistical significance claim.
function priestEnchantSampleWinner(row,trials,plans){
 if(!Array.isArray(trials)||!Array.isArray(plans)||!plans.length||plans.length>2||trials.length!==plans.length)return null;
 const full=c=>c&&["missingEffectItemIds","missingEffectEnchantIds","missingSetThresholds"].every(k=>Array.isArray(c[k])&&c[k].length===0);
 if(plans.some(p=>!full(p.controlEffectCoverage)||!full(p.candidateEffectCoverage)))return null;
 const seen=new Set();
 for(const p of plans){
  const id=p.enchant.enchantId,t=trials.find(t=>t?.enchant?.enchantId===id);
  if(seen.has(id)||!t||t.status!=="measured"||!verifiedRetainedEnchantTrial(row,t,p))return null;
  seen.add(id);
 }
 const arms=[{id:0,samples:row.pairs.map(p=>p.variant)},...trials.map(t=>({id:t.enchant.enchantId,samples:t.pairs.map(p=>p.variant)}))];
 const wins=(a,b)=>a.samples.every((x,i)=>{
  const y=b.samples[i],h=x.effectiveHealing-y.effectiveHealing,m=y.netManaUsed-x.netManaUsed,o=y.secondsOom-x.secondsOom;
  return [h,m,o].every(Number.isFinite)&&h>=-1e-6&&m>=-1e-6&&o>=-1e-6&&(h>1e-6||m>1e-6||o>1e-6);
 });
 const winners=arms.filter(a=>arms.every(b=>a===b||wins(a,b)));
 return winners.length===1&&winners[0].id>0?winners[0].id:null;
}
function priestCombinedEnchantPlan(plan,original,meta,coverage,armorId,weaponId){
 const a=priestReplacementEnchantPlans(plan,original,meta,coverage,"armor").find(p=>p.enchant.enchantId===armorId),b=priestReplacementEnchantPlans(plan,original,meta,coverage,"weapon").find(p=>p.enchant.enchantId===weaponId);
 if(!a||!b||a.enchant.position===b.enchant.position)return null;
 const control=structuredClone(plan.variant),variant=structuredClone(plan.variant),enchants=[a.enchant,b.enchant];
 for(const e of enchants)variant.items[e.position].enchant=e.enchantId;
 const controlEffectCoverage=healerEffectCoverage(control.items,coverage,meta),candidateEffectCoverage=healerEffectCoverage(variant.items,coverage,meta);
 if(![controlEffectCoverage,candidateEffectCoverage].every(c=>c&&["missingEffectItemIds","missingEffectEnchantIds","missingSetThresholds"].every(k=>Array.isArray(c[k])&&c[k].length===0)))return null;
 return {enchants,control,variant,controlEffectCoverage,candidateEffectCoverage};
}
function verifiedCombinedEnchantTrial(row,trial,expected){
 if(!expected||JSON.stringify(trial?.enchants)!==JSON.stringify(expected.enchants))return false;
 return verifiedRetainedEnchantTrial(row,{...trial,enchant:expected.enchants[0]},{...expected,enchant:expected.enchants[0]});
}
// Four cells: no sampled enchants / both sampled enchants, each with the
// same single item action disabled / ready-first. The two no-use controls
// must match their earlier full-layout simulations seed by seed.
function verifiedEnchantActivationTrial(row,trial,expected){
 const combined=row?.combinedEnchantTrial,base=row?.activeTrial;
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!expected||combined?.status!=="measured"||base?.status!=="measured"||trial?.timing!=="ready"||!verifiedCombinedEnchantTrial(row,combined,expected)||!verifiedJointTrinketTrial(row,base)||!same(trial.enchants,expected.enchants)||!same(trial.action,base.action)||!same(trial.controlEffectCoverage,expected.candidateEffectCoverage)||!same(trial.candidateEffectCoverage,expected.candidateEffectCoverage))return false;
 if(!verifiedJointTrinketTrial({...row,pairs:combined.pairs},trial))return false;
 return [base,trial].every(t=>t.pairs.every(p=>["control","variant"].every(a=>{
  const x=p[a];return ["effectiveHealing","overhealing","secondsOom","dtps"].every(k=>Number.isFinite(x[k])&&x[k]>=0)&&x.secondsOom<=180&&Number.isFinite(x.netManaUsed);
 })));
}
function verifiedEnchantDualTrial(row,trial,expected,strategy){
 const single=row?.enchantActivationTrial,base=row?.dualTrials?.find(t=>t.strategy===strategy);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!dualTrinketPolicies.includes(strategy)||base?.status!=="measured"||!verifiedJointDualTrial(row,base,strategy)||single?.status!=="measured"||!verifiedEnchantActivationTrial(row,single,expected)||trial?.timing!==strategy||!same(trial.enchants,expected.enchants)||!same(trial.actions,base.actions)||!same(trial.action,base.action)||!same(trial.controlEffectCoverage,expected.candidateEffectCoverage)||!same(trial.candidateEffectCoverage,expected.candidateEffectCoverage))return false;
 return verifiedJointDualTrial({...row,pairs:row.combinedEnchantTrial.pairs,activeTrial:single},trial,strategy)&&trial.pairs.every(p=>["control","variant"].every(a=>{
  const x=p[a];return ["effectiveHealing","overhealing","secondsOom","dtps"].every(k=>Number.isFinite(x[k])&&x[k]>=0)&&x.secondsOom<=180&&Number.isFinite(x.netManaUsed);
 }));
}
// Revert only a measured set component, retaining both exact enchant items.
 // This measures a layout interaction, not the isolated set bonus.
function priestSetEnchantPlan(plan,original,meta,coverage,armorId,weaponId,spec,catalog){
 const combined=priestCombinedEnchantPlan(plan,original,meta,coverage,armorId,weaponId);
 if(!combined)return null;
 const alternative=priestJointAblations(plan,spec,catalog,meta).find(a=>a.kind==="set"&&plan.components[a.index]?.arm==="variant");
 if(!alternative||combined.enchants.some(e=>alternative.revertedPositions.includes(e.position)||alternative.candidateIds[e.position]!==e.itemId))return null;
 const count=ids=>{
  const m=new Map();
  for(const id of ids.filter(Boolean)){const setId=meta.setIds?.[id];if(!Number.isSafeInteger(setId)||setId<0)return null;if(setId)m.set(setId,(m.get(setId)||0)+1);}
  return m;
 };
 const a=count(plan.candidateIds),b=count(alternative.candidateIds);
 if(!a||!b)return null;
 const setCounts=[...new Set([...a.keys(),...b.keys()])].sort((x,y)=>x-y).map(setId=>({setId,candidateCount:a.get(setId)||0,revertedCount:b.get(setId)||0})).filter(x=>x.candidateCount!==x.revertedCount);
 if(!setCounts.some(x=>x.candidateCount>x.revertedCount))return null;
 const control=structuredClone(alternative.variant),variant=structuredClone(alternative.variant);
 for(const e of combined.enchants){
  if(control.items[e.position]?.id!==e.itemId||control.items[e.position].enchant!==undefined)return null;
  variant.items[e.position].enchant=e.enchantId;
 }
 const controlEffectCoverage=healerEffectCoverage(control.items,coverage,meta),candidateEffectCoverage=healerEffectCoverage(variant.items,coverage,meta);
 if(![controlEffectCoverage,candidateEffectCoverage].every(c=>c&&["missingEffectItemIds","missingEffectEnchantIds","missingSetThresholds"].every(k=>Array.isArray(c[k])&&c[k].length===0)))return null;
 return {enchants:combined.enchants,ablation:slimPriestJointAblation(alternative),setCounts,control,variant,controlEffectCoverage,candidateEffectCoverage};
}
function verifiedSetEnchantTrial(row,trial,expected){
 const base=row?.ablationTrials?.find(t=>t.ablation?.index===expected?.ablation?.index),combined=row?.combinedEnchantTrial;
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!expected||base?.status!=="measured"||combined?.status!=="measured"||!same(base.ablation,expected.ablation)||!same(trial?.ablation,expected.ablation)||!same(trial.setCounts,expected.setCounts)||!same(trial.enchants,combined.enchants)||!same(trial.enchants,expected.enchants)||!same(trial.controlEffectCoverage,expected.controlEffectCoverage)||!same(trial.candidateEffectCoverage,expected.candidateEffectCoverage))return false;
 if(!verifiedJointAblation(row,base,expected.ablation))return false;
 return verifiedRetainedEnchantTrial({...row,pairs:base.pairs},{...trial,enchant:expected.enchants[0]},{...expected,enchant:expected.enchants[0]});
}
function slimPriestJointAblation(a){const {control,variant,...out}=a;return out;}
function verifiedJointAblation(row,trial,expected){
 if(!trial||!expected||JSON.stringify(trial.ablation)!==JSON.stringify(slimPriestJointAblation(expected))||!Array.isArray(row?.pairs)||row.pairs.length!==3||!Array.isArray(trial.pairs)||trial.pairs.length!==3)return false;
 const base=row.pairs.map(p=>({seed:p.seed,control:{...p.control,itemCasts:0}}));
 const observed=trial.pairs.map(p=>({seed:p.seed,control:{...p.control,itemCasts:0}}));
 return sameTrinketControl(base,observed)&&trial.pairs.every((p,i)=>p.seed===gearSeeds[i]&&Math.abs(p.variant?.duration-180)<=0.1&&["effectiveHealing","netManaUsed","secondsOom","overhealing"].every(k=>Number.isFinite(p.variant[k])));
}
function readPriestJointEvidence(site){
 const read=name=>{try{return JSON.parse(fs.readFileSync(path.join(site,name),"utf8"));}catch(e){return null;}};
 return {gear:read("healer-gear-probe.json"),weapons:read("healer-weapon-probe.json"),sets:read("healer-set-probe.json"),accessories:read("healer-accessory-probe.json")};
}
function slimPriestJointDraft(plan){
 const {control,variant,...out}=plan;return out;
}
function healerWorkerBudget(totalMs,now=Date.now,spawn=cp.spawnSync){
 if(!Number.isSafeInteger(totalMs)||totalMs<=0)throw Error("Invalid healer worker budget");
 const deadline=now()+totalMs;
 let limited=false;
 return {
  run(command,args,options){
   const remaining=Math.floor(deadline-now());
   if(remaining<=0){
    limited=true;
    return {status:null,error:new Error("Research time budget exhausted; worker not started"),stdout:"",stderr:""};
   }
   const timeout=Math.min(options.timeout,remaining);
   const result=spawn(command,args,{...options,timeout,killSignal:"SIGKILL"});
   if(timeout<options.timeout&&result.error?.code==="ETIMEDOUT"){
    limited=true;
    return {...result,error:new Error("Research time budget exhausted during worker")};
   }
   return result;
  },
  get limited(){return limited;}
 };
}
function run(){
 const [dir,site,root,presetRoot,mode,spec,decl,spell,seconds,positionArg,referenceArg,candidateArg,timingArg,enchantedPolicy]=process.argv.slice(2);
 if(!["worker","ally-worker","policy-worker","pressure-worker","gear-worker","weapon-worker","set-worker","accessory-worker","active-trinket-worker","joint-worker"].includes(mode)){
  const budget=healerWorkerBudget(38*60*1000);
  const rows=[],failed=[];
  for(const [sid,talent,id] of cases){
   for(const plannedDuration of [30,180]){
    const key={spec:sid,spellId:id,plannedDuration};
    if(plannedDuration===180&&!rows.some(x=>x.spec===sid&&x.spellId===id&&x.plannedDuration===30&&x.effectiveHealing!==null&&x.totalManaSpent!==null)){
     failed.push({...key,reason:"Short probe did not establish healing and mana resource evidence; long probe skipped"});continue;
    }
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"worker",sid,talent,String(id),String(plannedDuration)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native worker failed");
     const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
     const data=JSON.parse(line.slice(13));
     if(Math.abs(data.duration-plannedDuration)>0.1)throw Error("Unexpected native duration");
     rows.push({...key,...data});
    }catch(e){const reason=String(e.message||e).replace(/\x1b\[[0-9;]*m/g,"").split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim|native JSON/.test(l))||String(e.message||e).slice(0,300);failed.push({...key,reason:reason.slice(0,300)});console.warn("Native healer probe failure:",sid,id,plannedDuration,reason.slice(0,300));}
   }
  }
  writeHealerEvidence(path.join(site,"healer-cast-probe.json"),JSON.stringify({format:"tomb-healer-cast-probe/2",commit:pin,build,scope:"one iteration, 30s or 180s, self-target repeated single spell, no buffs or consumes; not raid HPS benchmark",rows,failed},null,2)+"\n");
  console.log("Native healer cast probe",rows.length,"success",failed.length,"failed");
  const allyRows=[],allyFailed=[];
  for(const [sid,talent,id] of cases){
   const key={spec:sid,spellId:id,plannedDuration:180};
   if(!rows.some(x=>x.spec===sid&&x.spellId===id&&x.plannedDuration===180&&x.effectiveHealing!==null&&x.totalManaSpent!==null)){
    allyFailed.push({...key,reason:"Self probe evidence incomplete; ally test skipped"});continue;
   }
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"ally-worker",sid,talent,String(id),"180"],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native ally worker failed");
    const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
    const data=JSON.parse(line.slice(13));
    if(Math.abs(data.duration-180)>0.1)throw Error("Unexpected native ally duration");
    allyRows.push({...key,...data});console.log("Native healer ally evidence:",JSON.stringify({...key,...data}));
   }catch(e){const reason=String(e.message||e).replace(/\x1b\[[0-9;]*m/g,"").split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim/.test(l))||String(e.message||e).slice(0,300);allyFailed.push({...key,reason:reason.slice(0,300)});console.warn("Native healer ally failure:",sid,id,reason.slice(0,300));}
  }
  writeHealerEvidence(path.join(site,"healer-ally-probe.json"),JSON.stringify({format:"tomb-healer-ally-probe/1",commit:pin,build,scope:"one iteration, 180s, fixed separate Holy priest receiver, no buffs or consumes, one repeated healing spell; not raid HPS benchmark",rows:allyRows,failed:allyFailed},null,2)+"\n");
  console.log("Native healer ally probe",allyRows.length,"success",allyFailed.length,"failed");
  const policyRows=[],policyFailed=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]])for(const policy of Object.keys(healthPolicies)){
   const key={spec:sid,policy,plannedDuration:180};
   if(![10917,25314].every(spellId=>allyRows.some(x=>x.spec===sid&&x.spellId===spellId))){
    policyFailed.push({...key,reason:"Both single-spell ally controls required; policy skipped"});continue;
   }
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"policy-worker",sid,talent,policy,"180"],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native policy worker failed");
    const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
    const data=JSON.parse(line.slice(13));if(Math.abs(data.duration-180)>0.1)throw Error("Unexpected policy duration");
    policyRows.push({...key,...data});console.log("Native healer policy evidence:",JSON.stringify({...key,...data}));
   }catch(e){const reason=String(e.message||e).split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim/.test(l))||String(e.message||e).slice(0,300);policyFailed.push({...key,reason:reason.slice(0,300)});console.warn("Native healer policy failure:",sid,policy,reason.slice(0,300));}
  }
  writeHealerEvidence(path.join(site,"healer-policy-probe.json"),JSON.stringify({format:"tomb-healer-policy-probe/1",commit:pin,build,scope:"one seed, 180s, fixed ally, 200 base damage per 2s swing, no buffs/consumes; experimental two-spell thresholds, not optimal rotation",rows:policyRows,failed:policyFailed},null,2)+"\n");
  console.log("Native healer policy probe",policyRows.length,"success",policyFailed.length,"failed");
  let stat=null,catalog=null;try{stat=JSON.parse(fs.readFileSync(path.join(site,"healer-stat-research.json"),"utf8"));catalog=JSON.parse(fs.readFileSync(path.join(site,"acquisition-admitted.json"),"utf8"));}catch(e){console.warn("Priest gear trial inputs unavailable",String(e.message).slice(0,180));}
  let researchCatalog=null;try{researchCatalog=JSON.parse(fs.readFileSync(path.join(site,"acquisition-native-research.json"),"utf8"));}catch(e){console.warn("Priest research gear trial inputs unavailable",String(e.message).slice(0,180));}
  // Preserve separate evidence envelopes; acquisition-pending research runs last.
  function runGearResearch(research){
  const gearRows=[],gearFailed=[],gearPlanning=[],retryBudget={remaining:2};
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const key={spec:sid,policy:"70-90",plannedDuration:180};
   const all=priestGearProbePlans(sid,stat,research?researchCatalog:catalog,research,2),verified=policyRows.some(x=>x.spec===sid&&x.policy===key.policy);
   const eligiblePositions=[...new Set(all.map(x=>x.position))];
   const plannedPositions=verified?eligiblePositions.slice(0,research?8:4):[];
   gearPlanning.push({spec:sid,eligiblePositions,plannedPositions,reason:!verified?"Fixed policy not verified":!all.length?(research?"No acquisition-pending measured slot candidate":"No admitted measured slot candidate"):"sampled"});
   for(const position of plannedPositions){
   const attempts=all.filter(x=>x.position===position);
   const outcome=runPriestGearAttempts(attempts,plan=>{
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"gear-worker",sid,talent,key.policy,"180",String(plan.position),String(plan.referenceId),String(plan.candidateId)],{encoding:"utf8",timeout:research?20000:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native gear worker failed");
    const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
    const data=JSON.parse(line.slice(13));return data;
   }finally{/* each native worker is isolated */}
   },retryBudget);
   if(outcome.pairs){gearRows.push({...key,...outcome});console.log(research?"Native healer research gear evidence:":"Native healer gear evidence:",JSON.stringify({...key,...outcome}));}
   else{gearFailed.push({...key,...outcome});console.warn(research?"Native healer research gear failure:":"Native healer gear failure:",sid,position,outcome.reason);}
   }
  }
  writeHealerEvidence(path.join(site,research?"healer-research-gear-probe.json":"healer-gear-probe.json"),JSON.stringify({format:research?"tomb-healer-research-gear-probe/2":"tomb-healer-gear-probe/3",commit:pin,build,scope:research?"up to eight acquisition-pending measured slots per spec; not acquisition-admitted or BiS; fixed policy 70-90, 180s, seeds 1/2/3, both slot enchants removed":"up to four admitted measured slots per spec, matched single-slot research, fixed policy 70-90, 180s, seeds 1/2/3, fixed receiver, both slot enchants removed; not BiS",planning:gearPlanning,rows:gearRows,failed:gearFailed},null,2)+"\n");
  console.log(research?"Native healer research gear probe":"Native healer gear probe",gearRows.length,"success",gearFailed.length,"failed");
  }
  runGearResearch(false);
  let meta=null;try{meta=JSON.parse(fs.readFileSync(path.join(dir,"items.json"),"utf8"));}catch(e){console.warn("Priest weapon metadata unavailable",String(e.message).slice(0,180));}
  const weaponRows=[],weaponFailed=[],weaponPlanning=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const key={spec:sid,policy:"70-90",plannedDuration:180};
   const all=priestWeaponCombatPlans(sid,stat,catalog,meta),verified=policyRows.some(x=>x.spec===sid&&x.policy===key.policy);
   const plans=verified?all:[];
   weaponPlanning.push({spec:sid,eligibleStaff:all[0]?.eligibleStaff??0,eligiblePair:all[0]?.eligiblePair??0,planned:plans.map(x=>({staffId:x.staff.mainId,mainId:x.pair.mainId,offId:x.pair.offId})),reason:!verified?"Fixed policy not verified":!all.length?"No legal measured staff and main/offhand pair":"sampled"});
   for(const plan of plans){
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"weapon-worker",sid,talent,key.policy,"180",String(plan.staff.mainId),String(plan.pair.mainId),String(plan.pair.offId)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native weapon worker failed");
     const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
     const data=JSON.parse(line.slice(13));if(!Array.isArray(data.pairs)||data.pairs.length!==gearSeeds.length)throw Error("Incomplete matched weapon seed pairs");
     weaponRows.push({...key,...plan,pairs:data.pairs});console.log("Native healer weapon evidence:",JSON.stringify({...key,...plan,pairs:data.pairs}));
    }catch(e){const reason=String(e.message||e).split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim/.test(l))||String(e.message||e).slice(0,300);weaponFailed.push({...key,...plan,reason:reason.slice(0,300)});console.warn("Native healer weapon failure:",sid,reason.slice(0,300));}
   }
  }
  writeHealerEvidence(path.join(site,"healer-weapon-probe.json"),JSON.stringify({format:"tomb-healer-weapon-probe/2",commit:pin,build,scope:"first verified staff versus up to two verified main/offhand pairs per spec; 180s, three matched seeds, both weapon slots unenchanted; not BiS",planning:weaponPlanning,rows:weaponRows,failed:weaponFailed},null,2)+"\n");
  console.log("Native healer weapon probe",weaponRows.length,"success",weaponFailed.length,"failed");
  const setRows=[],setFailed=[],setPlanning=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const key={spec:sid,policy:"70-90",plannedDuration:180};
   const all=priestSetCombatPlans(sid,stat,catalog,meta),verified=policyRows.some(x=>x.spec===sid&&x.policy===key.policy);
   const planned=verified?all.slice(0,3):[];
   setPlanning.push({spec:sid,eligible:all.map(({setId,count})=>({setId,count})),planned:planned.map(({setId,count})=>({setId,count})),reason:!verified?"Fixed policy not verified":!all.length?"No static-verified admitted set threshold":"sampled"});
   for(const plan of planned){
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"set-worker",sid,talent,key.policy,"180",String(plan.setId),String(plan.count)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native set worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(!Array.isArray(data.pairs)||data.pairs.length!==gearSeeds.length||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||!p.control||!p.variant))throw Error("Incomplete matched set pairs");
    setRows.push({...key,...plan,pairs:data.pairs});
   }catch(e){setFailed.push({...key,...plan,reason:String(e.message||e).slice(0,300)});}
   }
  }
  writeHealerEvidence(path.join(site,"healer-set-probe.json"),JSON.stringify({format:"tomb-healer-set-probe/3",commit:pin,build,scope:"up to three admitted static-verified thresholds of one set per spec versus a shared zero-piece scatter layout; fixed policy 70-90, 180s, three matched seeds, all changed slots unenchanted; not BiS",planning:setPlanning,rows:setRows,failed:setFailed},null,2)+"\n");
  console.log("Native healer set probe",setRows.length,"success",setFailed.length,"failed");
  const accessoryRows=[],accessoryFailed=[],accessoryPlanning=[];
  let accessoryGear=null;try{accessoryGear=JSON.parse(fs.readFileSync(path.join(presetRoot,"ui/specs/priest/healer/gear_sets/preraid.gear.json"),"utf8"));}catch(e){console.warn("Accessory reference unavailable");}
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]])for(const kind of ["Finger","Trinket"]){
   const key={spec:sid,kind,policy:"70-90",plannedDuration:180};
   const all=priestAccessoryPlans(sid,kind,stat,catalog,meta,accessoryGear),verified=policyRows.some(x=>x.spec===sid&&x.policy===key.policy);
   const planned=verified?all.slice(0,3):[];
   const slim=({referenceIds,candidateIds})=>({referenceIds,candidateIds});
   accessoryPlanning.push({spec:sid,kind,eligible:all.map(slim),planned:planned.map(slim),reason:!verified?"Fixed policy not verified":!all.length?"No legal measured admitted pair":"sampled"});
   for(const plan of planned){
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"accessory-worker",sid,talent,key.policy,"180",kind,String(plan.candidateIds[0]),String(plan.candidateIds[1])],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native accessory worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(!Array.isArray(data.pairs)||data.pairs.length!==gearSeeds.length||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||!p.control||!p.variant)||JSON.stringify(data.candidateIds)!==JSON.stringify(plan.candidateIds)||JSON.stringify(data.referenceIds)!==JSON.stringify(plan.referenceIds))throw Error("Incomplete or mismatched accessory evidence");
    accessoryRows.push({...key,...plan,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage??null,candidateEffectCoverage:data.candidateEffectCoverage??null});
   }catch(e){accessoryFailed.push({...key,...plan,reason:String(e.message||e).slice(0,300)});}
   }
  }
  writeHealerEvidence(path.join(site,"healer-accessory-probe.json"),JSON.stringify({format:"tomb-healer-accessory-probe/4",commit:pin,build,scope:"exact wearer item-ID aura and secondary database spell-link evidence; up to three admitted non-set pairs per accessory kind and spec versus a common preset reference; matched seeds 1/2/3, 180s, both slots unenchanted; no global ranking",planning:accessoryPlanning,rows:accessoryRows,failed:accessoryFailed},null,2)+"\n");
  console.log("Native healer accessory probe",accessoryRows.length,"success",accessoryFailed.length,"failed");
  // Joint drafts use the existing native component outputs, not static scores or summed gains.
  const jointRows=[],jointFailed=[],jointPlanning=[],jointEvidence=readPriestJointEvidence(site);
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]])for(const profile of ["theory","budget"]){
   const key={spec:sid,profile,policy:"70-90",plannedDuration:180};
   const plan=priestJointComparablePlans(sid,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===profile);
   jointPlanning.push({...key,plan:plan?slimPriestJointDraft(plan):null,reason:plan?"sampled":"Fewer than two compatible measured component groups"});
   if(!plan)continue;
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",sid,talent,key.policy,"180",profile],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native joint worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(slimPriestJointDraft(plan))||!Array.isArray(data.pairs)||data.pairs.length!==3||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||!p.control||!p.variant))throw Error("Joint layout or matched seed mismatch");
    jointRows.push({...key,...data});
   }catch(e){jointFailed.push({...key,reason:String(e.message||e).slice(0,300)||"Unknown error"});}
  }
  // Publish core joint results immediately, before optional activation workers.
  const publishJoint=()=>writeHealerEvidence(path.join(site,"healer-joint-probe.json"),JSON.stringify({format:"tomb-healer-joint-probe/2",commit:pin,build,scope:"bounded joint profiles; separately measured no-use, activation and local alternatives; 180s, matched seeds; not final BiS",planning:jointPlanning,rows:jointRows,failed:jointFailed},null,2)+"\n");
  publishJoint();
  // Keep activation results separate from the no-use comparison; a failed
  // activation must never discard otherwise valid joint evidence.
  for(const row of jointRows){
   row.activeTrial={status:"not-run",reason:"Both trinkets must pass this profile's admission check"};
   if([12,13].some(i=>row.plan.retainedUnverified.includes(i)||!row.plan.candidateIds[i]))continue;
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"active"],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native joint activation worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedJointTrinketTrial(row,data))throw Error("Joint activation identity, control or cast mismatch");
    row.activeTrial={status:"measured",action:data.action,pairs:data.pairs};
   }catch(e){row.activeTrial={status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"};}
  }
  publishJoint();

  // Publish baseline and first-item evidence before optional dual trials.
  // Both priority orders require the independently measured second-item arm.
  for(const row of jointRows){
   if(row.activeTrial?.status!=="measured")continue;
   row.dualTrials=[];
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   let second=null;
   for(const strategy of dualTrinketPolicies){
    if(strategy!=="second-only"&&!second){row.dualTrials.push({strategy,status:"not-run",reason:"Second item has no verified independent casts"});continue;}
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"active","",strategy],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native joint dual worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedJointDualTrial(row,data,strategy)||second&&JSON.stringify(second.actions)!==JSON.stringify(data.actions))throw Error("Joint dual identity, shared control or cast mismatch");
     const trial={strategy,status:"measured",timing:strategy,action:data.action,actions:data.actions,pairs:data.pairs};
     row.dualTrials.push(trial);if(strategy==="second-only")second=trial;
    }catch(e){row.dualTrials.push({strategy,status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"});}
   }
  }
  publishJoint();

  // Optional timing trials use the same candidate equipment and no-use control.
  // A threshold not reached is a valid zero-cast observation, not a failed run.
  for(const row of jointRows){
   if(row.activeTrial?.status!=="measured")continue;
   row.timingTrials=[];
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   for(const timing of trinketTimings){
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"active","",timing],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native joint timing worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedJointTimingTrial(row,data,timing))throw Error("Joint timing identity, shared control or cast mismatch");
     row.timingTrials.push({timing,status:"measured",action:data.action,pairs:data.pairs});
    }catch(e){row.timingTrials.push({timing,status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"});}
   }
  }
  publishJoint();

  // Keep the multi-pressure study separate from the fixed gear-admission baseline.
  const pressureRows=[],pressureFailed=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]])for(const baseDamage of priestPressureBands)for(const policy of Object.keys(healthPolicies)){
   const key={spec:sid,policy,baseDamage,swingSeconds:2,plannedDuration:180};
   if(!policyRows.some(x=>x.spec===sid&&x.policy===policy)){pressureFailed.push({...key,reason:"Fixed policy baseline unavailable"});continue;}
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"pressure-worker",sid,talent,policy,"180",String(baseDamage)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native pressure worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(data.baseDamage!==baseDamage||data.policy!==policy||!validPressureSamples(data.samples))throw Error("Mismatched pressure samples");
    pressureRows.push({...key,samples:data.samples});
   }catch(e){pressureFailed.push({...key,reason:String(e.message||e).slice(0,300)});}
  }
  writeHealerEvidence(path.join(site,"healer-pressure-probe.json"),JSON.stringify({format:"tomb-healer-pressure-probe/1",commit:pin,build,scope:"fixed preset equipment and receiver, 200/400/600 base damage per 2s swing, three seeds per policy, death distinct from failure; not raid benchmark or BiS",rows:pressureRows,failed:pressureFailed},null,2)+"\n");
  console.log("Native healer pressure cases",pressureRows.length,"returned",pressureFailed.length,"failed");
  const activeRows=[],activeFailed=[],activePlanning=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const key={spec:sid,policy:"70-90",plannedDuration:180};
   const plan=accessoryRows.find(x=>x.spec===sid&&x.kind==="Trinket");
   activePlanning.push({spec:sid,candidateIds:plan?plan.candidateIds:null,reason:plan?"sampled":"No successful admitted trinket pair"});
   if(!plan)continue;
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"active-trinket-worker",sid,talent,key.policy,"180","Trinket",String(plan.candidateIds[0]),String(plan.candidateIds[1])],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   const entry={...key,candidateIds:plan.candidateIds,candidateNames:plan.candidateNames,effectCoverage:plan.candidateEffectCoverage};
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native active trinket worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.candidateIds)!==JSON.stringify(plan.candidateIds)||!plan.candidateIds.includes(data.action?.id?.itemId)||!Array.isArray(data.pairs)||data.pairs.length!==3||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||p.control?.itemCasts!==0||!Number.isSafeInteger(p.variant?.itemCasts)||p.variant.itemCasts<=0))throw Error("Unverified active trinket casts");
    activeRows.push({...entry,action:data.action,pairs:data.pairs});
   }catch(e){activeFailed.push({...entry,reason:String(e.message||e).slice(0,300)});}
  }
  writeHealerEvidence(path.join(site,"healer-active-trinket-probe.json"),JSON.stringify({format:"tomb-healer-active-trinket-probe/1",commit:pin,build,scope:"same admitted trinket pair, one exact native item cooldown enabled versus disabled, ready-first policy, 180s, three matched seeds; measured two healing spells only; not optimal timing or BiS",planning:activePlanning,rows:activeRows,failed:activeFailed},null,2)+"\n");
  // Ready-first evidence is published before optional timing experiments.
  const timingRows=[],timingFailed=[],timingPlanning=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const ready=activeRows.find(x=>x.spec===sid);
   timingPlanning.push({spec:sid,candidateIds:ready?ready.candidateIds:null,action:ready?ready.action:null,policies:ready?[...trinketTimings]:[],reason:ready?"sampled":"No verified ready-first item casts"});
   if(!ready)continue;
   for(const timing of trinketTimings){
    const entry={spec:sid,timing,policy:ready.policy,plannedDuration:ready.plannedDuration,candidateIds:ready.candidateIds,candidateNames:ready.candidateNames,action:ready.action,effectCoverage:ready.effectCoverage};
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"active-trinket-worker",sid,talent,ready.policy,"180","Trinket",String(ready.candidateIds[0]),String(ready.candidateIds[1]),timing],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native trinket timing worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.candidateIds)!==JSON.stringify(ready.candidateIds)||JSON.stringify(data.action)!==JSON.stringify(ready.action)||data.timing!==timing||!Array.isArray(data.pairs)||data.pairs.length!==3||data.pairs.some((p,i)=>p?.seed!==gearSeeds[i]||p.control?.itemCasts!==0||!Number.isSafeInteger(p.variant?.itemCasts)||p.variant.itemCasts<0)||!sameTrinketControl(ready.pairs,data.pairs))throw Error("Timing comparison does not match ready-first item or common baseline");
     timingRows.push({...entry,pairs:data.pairs,readyPairs:ready.pairs});
    }catch(e){timingFailed.push({...entry,reason:String(e.message||e).slice(0,300)});}
   }
  }
  writeHealerEvidence(path.join(site,"healer-trinket-timing-probe.json"),JSON.stringify({format:"tomb-healer-trinket-timing-probe/1",commit:pin,build,scope:"same verified active item and equipment, ready-first versus mana<=70% or receiver health<=70%, matched no-use controls and seeds; zero conditional casts allowed; two-spell healing only; not optimal timing or BiS",planning:timingPlanning,rows:timingRows,failed:timingFailed},null,2)+"\n");
  const dualRows=[],dualFailed=[],dualPlanning=[];
  for(const [sid,talent] of [["spec-13","DiscTalents"],["spec-14","HolyTalents"]]){
   const ready=activeRows.find(x=>x.spec===sid);
   dualPlanning.push({spec:sid,candidateIds:ready?ready.candidateIds:null,firstAction:ready?ready.action:null,policies:ready?[...dualTrinketPolicies]:[],reason:ready?"sampled":"No verified first item activation"});
   if(!ready)continue;
   let second=null;
   for(const strategy of dualTrinketPolicies){
    const entry={spec:sid,strategy,policy:ready.policy,plannedDuration:180,candidateIds:ready.candidateIds,candidateNames:ready.candidateNames,firstAction:ready.action,effectCoverage:ready.effectCoverage};
    if(strategy!=="second-only"&&!second){dualFailed.push({...entry,reason:"Second item has no verified independent cast evidence"});continue;}
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"active-trinket-worker",sid,talent,ready.policy,"180","Trinket",String(ready.candidateIds[0]),String(ready.candidateIds[1]),strategy],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native dual trinket worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.candidateIds)!==JSON.stringify(ready.candidateIds)||data.timing!==strategy||JSON.stringify(data.action)!==JSON.stringify(ready.action)||!Array.isArray(data.actions)||data.actions.length!==2||JSON.stringify(data.actions[0])!==JSON.stringify(ready.action)||data.actions[1]?.id?.itemId!==ready.candidateIds.find(id=>id!==ready.action.id.itemId)||!verifiedDualTrinketPairs(data.pairs,strategy)||!sameTrinketControl(ready.pairs,data.pairs))throw Error("Unverified dual item identity, casts or shared control");
     if(second&&JSON.stringify(second.actions)!==JSON.stringify(data.actions))throw Error("Second item action identity changed");
     const row={...entry,actions:data.actions,pairs:data.pairs,firstPairs:ready.pairs,...(second?{secondPairs:second.pairs}:{})};
     dualRows.push(row);if(strategy==="second-only")second=row;
    }catch(e){dualFailed.push({...entry,reason:String(e.message||e).slice(0,300)});}
   }
  }
  writeHealerEvidence(path.join(site,"healer-dual-trinket-probe.json"),JSON.stringify({format:"tomb-healer-dual-trinket-probe/1",commit:pin,build,scope:"same admitted equipment, no use, first-only, second-only, both priority orders; native shared cooldowns, three matched seeds; no assumed additive benefit or best timing",planning:dualPlanning,rows:dualRows,failed:dualFailed},null,2)+"\n");
  // Optional local search after publishing the main joint strategy evidence.
  for(const row of jointRows){
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   row.ablationTrials=[];
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   for(const alternative of priestJointAblations(plan,row.spec,catalog,meta)){
    const ablation=slimPriestJointAblation(alternative);
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"ablation",String(alternative.index)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native joint ablation worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedJointAblation(row,data,alternative))throw Error("Joint ablation layout or shared control mismatch");
     row.ablationTrials.push({ablation,status:"measured",pairs:data.pairs});
    }catch(e){row.ablationTrials.push({ablation,status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"});}
   }
  }
  publishJoint();

  // Core acquisition-pending gear research precedes optional enchant studies.
  runGearResearch(true);
  // Optional isolated retained enchant removal; use only leftover worker time.
  // Do not displace the core joint gear, trinket, pressure or ablation studies.
  let enchantCoverage=null;try{enchantCoverage=parseHealerEffectCoverage(JSON.parse(fs.readFileSync(path.join(site,"engine-effect-coverage.json"),"utf8")),pin);}catch(e){}
  for(const row of jointRows){
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const expected=priestRetainedEnchantPlan(plan,accessoryGear,meta,enchantCoverage);
   if(!expected){row.retainedEnchantTrial={status:"not-run",reason:"No exact retained preset enchant with known engine coverage"};continue;}
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"enchant"],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native retained enchant worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedRetainedEnchantTrial(row,data,expected))throw Error("Retained enchant identity, coverage or baseline mismatch");
    row.retainedEnchantTrial={status:"measured",enchant:data.enchant,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage};
   }catch(e){row.retainedEnchantTrial={status:"failed",enchant:expected.enchant,reason:String(e.message||e).slice(0,300)||"Unknown error"};}
   publishJoint();
  }
  publishJoint();
  // Compare two bounded candidates on the same stripped replacement slot.
  // Keep these separate from formal layout/activation ranking.
  for(const row of jointRows){
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   for(const [kind,field,mode] of [["armor","replacementEnchantTrials","replacement-enchant"],["weapon","weaponEnchantTrials","weapon-enchant"]]){
   const candidates=priestReplacementEnchantPlans(plan,accessoryGear,meta,enchantCoverage,kind);
   row[field]=[];
   row[field+"PlannedIds"]=candidates.map(p=>p.enchant.enchantId);
   for(const expected of candidates){
    const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,mode,String(expected.enchant.enchantId)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native replacement enchant worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedRetainedEnchantTrial(row,data,expected))throw Error("Replacement enchant identity, coverage or baseline mismatch");
     row[field].push({status:"measured",enchant:data.enchant,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage});
    }catch(e){row[field].push({status:"failed",enchant:expected.enchant,reason:String(e.message||e).slice(0,300)||"Unknown error"});}
    publishJoint();
   }
   }
  }
  publishJoint();
  // Expose every additional compatible slot, but run at most two extra
  // candidates per layout per pass. Pending is not a failed measurement.
  for(const row of jointRows){
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const groups=priestAdditionalEnchantGroups(plan,accessoryGear,meta,enchantCoverage);
   row.additionalEnchantGroups=groups.map(g=>({position:g.position,planned:g.plans.map(p=>p.enchant),trials:[]}));
   let remaining=2;
   for(const [i,g] of groups.entries()){
    for(const expected of g.plans){
     if(remaining<=0)break;
     remaining--;
     const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
     const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"additional-enchant",String(expected.enchant.enchantId),String(g.position)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
     try{
      if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native additional enchant worker failed");
      const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
      if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedRetainedEnchantTrial(row,data,expected))throw Error("Additional enchant identity, coverage or baseline mismatch");
      row.additionalEnchantGroups[i].trials.push({status:"measured",enchant:data.enchant,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage});
     }catch(e){row.additionalEnchantGroups[i].trials.push({status:"failed",enchant:expected.enchant,reason:String(e.message||e).slice(0,300)||"Unknown error"});}
     publishJoint();
    }
   }
  }
  publishJoint();
  // Only combine independently resolved, complete samples. Re-run the full
  // draft with both enchants; no arithmetic addition of local gains.
  for(const row of jointRows){
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const armor=priestEnchantSampleWinner(row,row.replacementEnchantTrials,priestReplacementEnchantPlans(plan,accessoryGear,meta,enchantCoverage,"armor"));
   const weapon=priestEnchantSampleWinner(row,row.weaponEnchantTrials,priestReplacementEnchantPlans(plan,accessoryGear,meta,enchantCoverage,"weapon"));
   const expected=priestCombinedEnchantPlan(plan,accessoryGear,meta,enchantCoverage,armor,weapon);
   if(!expected){row.combinedEnchantTrial={status:"not-run",reason:"No complete independently resolved armor and weapon enchant samples"};continue;}
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"combined-enchant",String(armor),String(weapon)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native combined enchant worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedCombinedEnchantTrial(row,data,expected))throw Error("Combined enchant identity, coverage or baseline mismatch");
    row.combinedEnchantTrial={status:"measured",enchants:data.enchants,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage};
   }catch(e){row.combinedEnchantTrial={status:"failed",enchants:expected.enchants,reason:String(e.message||e).slice(0,300)||"Unknown error"};}
   publishJoint();
  }
  publishJoint();
  // Use the exact same previously measured item action. The enchanted arm
  // has its own no-use control; do not compare different gear or add deltas.
  for(const row of jointRows){
   const combined=row.combinedEnchantTrial;
   if(combined?.status!=="measured"||row.activeTrial?.status!=="measured"){row.enchantActivationTrial={status:"not-run",reason:"Combined enchant and unenchanted activation controls required"};continue;}
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const [armor,weapon]=combined.enchants.map(e=>e.enchantId);
   const expected=priestCombinedEnchantPlan(plan,accessoryGear,meta,enchantCoverage,armor,weapon);
   if(!expected||!verifiedCombinedEnchantTrial(row,combined,expected)||!verifiedJointTrinketTrial(row,row.activeTrial)||[12,13].some(i=>row.plan.retainedUnverified.includes(i)||!row.plan.candidateIds[i])){row.enchantActivationTrial={status:"not-run",reason:"Exact joint enchant or admitted trinket evidence unavailable"};continue;}
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"combined-enchant-active",String(armor),String(weapon)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native enchanted activation worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedEnchantActivationTrial(row,data,expected))throw Error("Enchanted activation identity, coverage, casts or no-use control mismatch");
    row.enchantActivationTrial={status:"measured",enchants:data.enchants,action:data.action,timing:data.timing,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage};
   }catch(e){row.enchantActivationTrial={status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"};}
   publishJoint();
  }
  publishJoint();
  // Compare the same three native dual-item policies on the enchanted draft.
  // Preserve the independent second-item prerequisite in both layouts.
  for(const row of jointRows){
   row.enchantDualTrials=[];
   const combined=row.combinedEnchantTrial,single=row.enchantActivationTrial;
   if(combined?.status!=="measured"||single?.status!=="measured")continue;
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const [armor,weapon]=combined.enchants.map(e=>e.enchantId);
   const expected=priestCombinedEnchantPlan(plan,accessoryGear,meta,enchantCoverage,armor,weapon);
   if(!expected||!verifiedEnchantActivationTrial(row,single,expected))continue;
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   let second=null;
   for(const strategy of dualTrinketPolicies){
    const base=row.dualTrials?.find(t=>t.strategy===strategy);
    if(base?.status!=="measured"||!verifiedJointDualTrial(row,base,strategy)||strategy!=="second-only"&&!second){row.enchantDualTrials.push({strategy,status:"not-run",reason:"Matching unenchanted policy or enchanted second-item control unavailable"});continue;}
    const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"combined-enchant-active",String(armor),String(weapon),strategy],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native enchanted dual worker failed");
     const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
     if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedEnchantDualTrial(row,data,expected,strategy)||second&&JSON.stringify(data.actions)!==JSON.stringify(second.actions))throw Error("Enchanted dual identity, coverage, casts or no-use control mismatch");
     const trial={strategy,status:"measured",enchants:data.enchants,action:data.action,actions:data.actions,timing:data.timing,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage};
     row.enchantDualTrials.push(trial);if(strategy==="second-only")second=trial;
    }catch(e){row.enchantDualTrials.push({strategy,status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"});}
    publishJoint();
   }
  }
  publishJoint();
  // Compare the measured set-component reversion with the exact same two
  // enchants, only when neither enchanted item is part of that reversion.
  for(const row of jointRows){
   const combined=row.combinedEnchantTrial;
   if(combined?.status!=="measured"){row.setEnchantTrial={status:"not-run",reason:"Combined enchant evidence unavailable"};continue;}
   const plan=priestJointComparablePlans(row.spec,accessoryGear,catalog,meta,jointEvidence).find(x=>x.profile===row.profile);
   const [armor,weapon]=combined.enchants.map(e=>e.enchantId);
   const expected=priestSetEnchantPlan(plan,accessoryGear,meta,enchantCoverage,armor,weapon,row.spec,catalog);
   const base=row.ablationTrials?.find(t=>t.ablation?.index===expected?.ablation?.index);
   if(!expected||base?.status!=="measured"||!verifiedJointAblation(row,base,expected.ablation)){row.setEnchantTrial={status:"not-run",reason:"No measured set reversion preserving both exact enchanted items and full effect coverage"};continue;}
   const talent=row.spec==="spec-13"?"DiscTalents":"HolyTalents";
   const result=budget.run(process.execPath,[__filename,dir,site,root,presetRoot,"joint-worker",row.spec,talent,row.policy,"180",row.profile,"set-enchant",String(armor),String(weapon)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native set enchant worker failed");
    const data=JSON.parse(result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT ")).slice(13));
    if(JSON.stringify(data.plan)!==JSON.stringify(row.plan)||!verifiedSetEnchantTrial(row,data,expected))throw Error("Set enchant layout, coverage or reverted baseline mismatch");
    row.setEnchantTrial={status:"measured",enchants:data.enchants,ablation:data.ablation,setCounts:data.setCounts,pairs:data.pairs,controlEffectCoverage:data.controlEffectCoverage,candidateEffectCoverage:data.candidateEffectCoverage};
   }catch(e){row.setEnchantTrial={status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"};}
   publishJoint();
  }
  publishJoint();
  if(budget.limited){console.warn("Healer research time budget exhausted; all scheduled rows accounted for, some workers not completed.");process.exitCode=1;}
  return;
 }
 assert.equal(cp.execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 assert.equal(cp.execFileSync("git",["-C",presetRoot,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 const source=path.join(presetRoot,"ui/specs/priest/healer");
 const preset=fs.readFileSync(path.join(source,"presets.ts"),"utf8");
 const talents=preset.split("\n").find(x=>x.startsWith("export const "+decl+" ="))?.match(/talentsString: '([0-5-]+)'/)?.[1];assert.ok(talents);
 const equipment=JSON.parse(fs.readFileSync(path.join(source,"gear_sets/preraid.gear.json"),"utf8"));assert.equal(equipment.items.length,17);
 const weaponMode=mode==="weapon-worker",setMode=mode==="set-worker",activeMode=mode==="active-trinket-worker",accessoryMode=mode==="accessory-worker"||activeMode,jointMode=mode==="joint-worker",combinedActive=jointMode&&referenceArg==="combined-enchant-active",jointActive=jointMode&&(referenceArg==="active"||combinedActive),gearMode=mode==="gear-worker"||weaponMode||setMode||accessoryMode||jointMode,pressureMode=mode==="pressure-worker",policyMode=mode==="policy-worker"||pressureMode||gearMode,spellId=Number(spell),plannedDuration=Number(seconds);
 assert.ok(policyMode?Object.hasOwn(healthPolicies,spell):[10917,25314].includes(spellId));assert.ok(policyMode?plannedDuration===180:[30,180].includes(plannedDuration));
 const player={name:"Priest native probe",class:"ClassPriest",race:"RaceDwarf",talentsString:talents,equipment,healerPriest:{options:{classOptions:{armor:"NoArmor"},prayerOfMendingJumps:5,prayerOfMendingDelay:2.5,holyNovaHealTargets:5}},rotation:{type:"TypeAPL"}};
 const ally=mode==="ally-worker"||policyMode;
 const receiverTalents=preset.split("\n").find(x=>x.startsWith("export const HolyTalents ="))?.match(/talentsString: '([0-5-]+)'/)?.[1];
 if(ally)assert.ok(receiverTalents);
 const receiver=ally?{...structuredClone(player),name:"Priest controlled receiver",talentsString:receiverTalents,rotation:{type:"TypeAPL"}}:null;
 if(ally)player.distanceFromTarget=20;
 const baseDamage=pressureMode?Number(positionArg):200;
 if(pressureMode&&!priestPressureBands.includes(baseDamage))throw Error("Unknown pressure scenario");
 const stats=Array(39).fill(0);stats[29]=50000;
 const req={raid:{parties:[{players:ally?[player,receiver]:[player]}],tanks:[{type:"Player",index:ally?1:0}]},encounter:{duration:plannedDuration,durationVariation:0,targets:[{name:"Controlled incoming damage",level:60,mobType:"MobTypeUnknown",stats,minBaseDamage:baseDamage,damageSpread:0,swingSpeed:2,tankIndex:0,canCrush:false,parryHaste:false}]},simOptions:{iterations:1,randomSeed:"1"},type:"SimTypeIndividual"};
 globalThis.crypto ||= require("node:crypto").webcrypto;globalThis.performance ||= require("node:perf_hooks").performance;
 require(path.join(dir,"wasm_exec.js"));
 const timeout=setTimeout(()=>process.exit(1),35000);
 globalThis.wasmready=()=>setTimeout(()=>{try{
  if(combinedActive&&enchantedPolicy!==undefined&&!dualTrinketPolicies.includes(enchantedPolicy))throw Error("Unknown enchanted dual policy");
  const activationTiming=combinedActive?(enchantedPolicy??"ready"):timingArg;
  const dualMode=(activeMode||jointActive)&&dualTrinketPolicies.includes(activationTiming);
  let auraLinks=null,auraPositions=[];if(gearMode&&!activeMode){try{auraLinks=JSON.parse(fs.readFileSync(path.join(dir,"items.json"),"utf8")).itemAuraLinks??null;}catch(e){}}
  const measure=(request,activeAction=null,enable=false,dualActions=null)=>{
   const actor=request.raid.parties[0].players[0];
   actor.rotation={type:"TypeAPL"};
   const preflight=parseProbeJson(globalThis.computeStatsJson(JSON.stringify({raid:request.raid,encounter:request.encounter,skipRotation:true})),"ComputeStats");
   actor.rotation.priorityList=policyMode?healthPolicyRotation(preflight,spell):[{action:{castFriendlySpell:{spellId:selectProbeSpell(preflight,spellId),target:ally?{type:"Player",index:1}:{type:"Self"}}}}];
   if(dualActions&&enable)actor.rotation.priorityList.unshift(...dualTrinketOrder(dualActions,activationTiming).map(x=>priestTrinketAction(x)));
   else if(activeAction&&enable)actor.rotation.priorityList.unshift(priestTrinketAction(activeAction,activationTiming??"ready"));
   const result=parseProbeJson(globalThis.raidSimJson(JSON.stringify(request)),"RaidSim");
   if(pressureMode)return priestPressureOutcome(result);
   let row=policyMode?extractPolicyProbe(result):ally?extractAllyProbe(result,spellId):extractProbe(result,spellId);
   if(gearMode&&!activeMode){const ids=priestAuraTrialIds(actor.equipment.items,auraPositions);row={...row,itemAuraEvidence:priestItemAuraEvidence(preflight,result,ids),linkedSpellAuraEvidence:priestLinkedSpellAuraEvidence(preflight,result,ids,actor.equipment.items,auraLinks)};}
   if(dualActions){const itemCastsBySlot=dualActions.map(x=>priestTrinketCasts(result,x));return {...row,itemCastsBySlot,itemCasts:itemCastsBySlot.reduce((a,b)=>a+b,0)};}
   return activeAction?{...row,itemCasts:priestTrinketCasts(result,activeAction)}:row;
  };
  let output;
  if(gearMode){
   let arms,accessoryEvidence=null,jointResult=null;
   if(jointMode){
    const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
    const meta=read(path.join(dir,"items.json")),catalog=read(path.join(site,"acquisition-admitted.json"));
    const plan=priestJointComparablePlans(spec,equipment,catalog,meta,readPriestJointEvidence(site)).find(x=>x.profile===positionArg);
    if(!plan)throw Error("No matching joint layout");
    arms={control:plan.control,variant:plan.variant};auraPositions=plan.commonStrippedPositions;
    const alternative=referenceArg==="ablation"?priestJointAblations(plan,spec,catalog,meta).find(x=>x.index===Number(candidateArg)):null;
    if(referenceArg==="ablation"&&!alternative)throw Error("No matching joint ablation");
    if(alternative)arms={control:alternative.control,variant:alternative.variant};
    let coverage=null;try{coverage=parseHealerEffectCoverage(read(path.join(site,"engine-effect-coverage.json")),pin);}catch(e){}
    const enchantPlan=referenceArg==="enchant"?priestRetainedEnchantPlan(plan,equipment,meta,coverage):["replacement-enchant","weapon-enchant","additional-enchant"].includes(referenceArg)?(referenceArg==="additional-enchant"?priestAdditionalEnchantGroups(plan,equipment,meta,coverage).find(g=>g.position===Number(timingArg))?.plans??[]:priestReplacementEnchantPlans(plan,equipment,meta,coverage,referenceArg==="weapon-enchant"?"weapon":"armor")).find(x=>x.enchant.enchantId===Number(candidateArg)):null;
    const combined=["combined-enchant","combined-enchant-active"].includes(referenceArg)?priestCombinedEnchantPlan(plan,equipment,meta,coverage,Number(candidateArg),Number(timingArg)):null;
    if(["combined-enchant","combined-enchant-active"].includes(referenceArg)&&!combined)throw Error("No exact combined enchant plan");
    if(["enchant","replacement-enchant","weapon-enchant","additional-enchant"].includes(referenceArg)&&!enchantPlan)throw Error("No exact supported enchant plan");
    if(enchantPlan){arms={control:enchantPlan.control,variant:enchantPlan.variant};auraPositions=[enchantPlan.enchant.position];}
    if(combined){arms={control:combined.control,variant:combined.variant};auraPositions=combined.enchants.map(e=>e.position);}
    const setEnchant=referenceArg==="set-enchant"?priestSetEnchantPlan(plan,equipment,meta,coverage,Number(candidateArg),Number(timingArg),spec,catalog):null;
    if(referenceArg==="set-enchant"&&!setEnchant)throw Error("No exact set enchant plan");
    if(setEnchant){arms={control:setEnchant.control,variant:setEnchant.variant};auraPositions=setEnchant.enchants.map(e=>e.position);}
    jointResult={plan:slimPriestJointDraft(plan),...(alternative?{ablation:slimPriestJointAblation(alternative)}:{}),...(enchantPlan?{enchant:enchantPlan.enchant}:{}),...(combined?{enchants:combined.enchants}:{}),...(setEnchant?{enchants:setEnchant.enchants,ablation:setEnchant.ablation,setCounts:setEnchant.setCounts}:{}),controlEffectCoverage:healerEffectCoverage(arms.control.items,coverage,meta),candidateEffectCoverage:healerEffectCoverage(arms.variant.items,coverage,meta)};
   }else if(accessoryMode){
    const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
    const meta=read(path.join(dir,"items.json")),plan=priestAccessoryPlans(spec,positionArg,read(path.join(site,"healer-stat-research.json")),read(path.join(site,"acquisition-admitted.json")),meta,equipment).slice(0,3).find(p=>p.candidateIds[0]===Number(referenceArg)&&p.candidateIds[1]===Number(candidateArg));
    if(!plan)throw Error("No admitted accessory plan");
    arms=matchedPriestAccessories(equipment,plan.kind,plan.referenceIds,plan.candidateIds,meta);
    auraPositions=plan.kind==="Finger"?[10,11]:[12,13];
    let coverage=null;try{coverage=parseHealerEffectCoverage(read(path.join(site,"engine-effect-coverage.json")),pin);}catch(e){}
    accessoryEvidence={referenceIds:plan.referenceIds,candidateIds:plan.candidateIds,controlEffectCoverage:healerEffectCoverage(arms.control.items,coverage,meta),candidateEffectCoverage:healerEffectCoverage(arms.variant.items,coverage,meta)};
   }else if(setMode){
    const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
    const meta=read(path.join(dir,"items.json")),plan=priestSetCombatPlans(spec,read(path.join(site,"healer-stat-research.json")),read(path.join(site,"acquisition-admitted.json")),meta).slice(0,3).find(p=>p.setId===Number(positionArg)&&p.count===Number(referenceArg));
    if(!plan||plan.setId!==Number(positionArg)||plan.count!==Number(referenceArg))throw Error("Set plan does not match pinned evidence");
    arms=matchedPriestSet(equipment,plan.positions,plan.count,plan.setId,meta);
    auraPositions=plan.positions.map(p=>p.position);
   }else{
    arms=weaponMode?matchedPriestWeapons(equipment,Number(positionArg),Number(referenceArg),Number(candidateArg)):matchedPriestGear(equipment,Number(positionArg),Number(referenceArg),Number(candidateArg));
    auraPositions=weaponMode?[14,15]:[Number(positionArg)];
   }
   let activeAction=null,dualActions=null;
   if(activeMode||jointActive){
    // Use the identical candidate equipment on both arms; only APL item activation changes.
    arms.control=structuredClone(arms.variant);
    if(combinedActive){
     jointResult.controlEffectCoverage=jointResult.candidateEffectCoverage;
    }
    const request=structuredClone(req);request.raid.parties[0].players[0].equipment=structuredClone(arms.variant);
    const preflight=parseProbeJson(globalThis.computeStatsJson(JSON.stringify({raid:request.raid,encounter:request.encounter,skipRotation:true})),"ComputeStats");
    activeAction=selectActivePriestTrinket(preflight,jointActive?jointResult.plan.candidateIds.slice(12,14):accessoryEvidence.candidateIds);
    if(dualMode){const other=(jointActive?jointResult.plan.candidateIds.slice(12,14):accessoryEvidence.candidateIds).find(id=>id!==activeAction.id.itemId);dualActions=[activeAction,selectActivePriestTrinket(preflight,[other])];}
   }
   const pairs=[];
   for(const seed of gearSeeds){
    const pair={seed};
    for(const arm of ["control","variant"]){
     const request=structuredClone(req);
     request.raid.parties[0].players[0].equipment=structuredClone(arms[arm]);
     request.simOptions.randomSeed=String(seed);
     pair[arm]=measure(request,activeAction,arm==="variant",dualActions);
     if((activeMode||jointActive)&&(arm==="control"?pair[arm].itemCasts!==0:(activationTiming===undefined||activationTiming==="ready")&&pair[arm].itemCasts<=0))throw Error("Native item cast evidence missing or unexpected");
     if(Math.abs(pair[arm].duration-180)>0.1)throw Error("Unexpected matched duration");
    }
    pairs.push(pair);
   }
   if(dualMode&&!verifiedDualTrinketPairs(pairs,activationTiming))throw Error("Native dual trinket cast evidence missing or unexpected");
   output={pairs,...(jointResult||{}),...(accessoryEvidence||{}),...(activeAction?{action:activeAction,timing:activationTiming??"ready"}:{}),...(dualActions?{actions:dualActions}:{})};
  }else if(pressureMode){
   const samples=[];
   for(const seed of gearSeeds){
    try{const request=structuredClone(req);request.simOptions.randomSeed=String(seed);samples.push({seed,...measure(request)});}
    catch(e){samples.push({seed,status:"failed",reason:String(e.message||e).slice(0,300)||"Unknown error"});}
   }
   output={baseDamage,policy:spell,samples};
  }else output=measure(req);
  console.log("PROBE_RESULT "+JSON.stringify(output));clearTimeout(timeout);process.exit(0);
 }catch(e){console.error(e);process.exit(1);}},0);
 (async()=>{const go=new Go();const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(dir,"lib.wasm")),go.importObject);await go.run(instance);throw Error("WASM runtime ended");})().catch(e=>{console.error(e);process.exit(1);});
}
if(require.main===module)run();
module.exports={extractProbe,extractSelfHealResources,selectProbeSpell,parseProbeJson,extractAllyProbe,healthPolicyRotation,extractPolicyProbe,priestGearProbePlan,priestGearProbePlans,runPriestGearAttempts,matchedPriestGear,priestWeaponCombatPlans,matchedPriestWeapons,priestSetCombatPlan,priestSetCombatPlans,matchedPriestSet,priestAccessoryPlan,priestAccessoryPlans,matchedPriestAccessories,healerWorkerBudget,selectActivePriestTrinket,priestTrinketAction,priestTrinketCasts,sameTrinketControl,dualTrinketOrder,verifiedDualTrinketPairs,priestItemAuraEvidence,priestLinkedSpellAuraEvidence,priestAuraTrialIds,priestPressureOutcome,validPressureSamples,priestJointDraft,slimPriestJointDraft,priestJointComparablePlans,verifiedJointTrinketTrial,verifiedJointDualTrial,verifiedJointTimingTrial,priestJointAblations,slimPriestJointAblation,verifiedJointAblation,priestRetainedEnchantPlan,priestReplacementEnchantPlans,verifiedRetainedEnchantTrial,priestEnchantSampleWinner,priestCombinedEnchantPlan,verifiedCombinedEnchantTrial,verifiedEnchantActivationTrial,verifiedEnchantDualTrial,priestSetEnchantPlan,verifiedSetEnchantTrial,priestAdditionalEnchantGroups};
