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
function run(){
 const [dir,site,root,presetRoot,mode,spec,decl,spell,seconds]=process.argv.slice(2);
 if(mode!=="worker"){
  const rows=[],failed=[];
  for(const [sid,talent,id] of cases){
   for(const plannedDuration of [30,180]){
    const key={spec:sid,spellId:id,plannedDuration};
    if(plannedDuration===180&&!rows.some(x=>x.spec===sid&&x.spellId===id&&x.plannedDuration===30&&x.effectiveHealing!==null&&x.totalManaSpent!==null)){
     failed.push({...key,reason:"Short probe did not establish healing and mana resource evidence; long probe skipped"});continue;
    }
    const result=cp.spawnSync(process.execPath,[__filename,dir,site,root,presetRoot,"worker",sid,talent,String(id),String(plannedDuration)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    try{
     if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native worker failed");
     const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
     const data=JSON.parse(line.slice(13));
     if(Math.abs(data.duration-plannedDuration)>0.1)throw Error("Unexpected native duration");
     rows.push({...key,...data});
    }catch(e){const reason=String(e.message||e).replace(/\x1b\[[0-9;]*m/g,"").split("\n").filter(Boolean).find(l=>/Error:|Native evidence gate|ComputeStats|RaidSim|native JSON/.test(l))||String(e.message||e).slice(0,300);failed.push({...key,reason:reason.slice(0,300)});console.warn("Native healer probe failure:",sid,id,plannedDuration,reason.slice(0,300));}
   }
  }
  fs.writeFileSync(path.join(site,"healer-cast-probe.json"),JSON.stringify({format:"tomb-healer-cast-probe/2",commit:pin,build,scope:"one iteration, 30s or 180s, self-target repeated single spell, no buffs or consumes; not raid HPS benchmark",rows,failed},null,2)+"\n");
  console.log("Native healer cast probe",rows.length,"success",failed.length,"failed");return;
 }
 assert.equal(cp.execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 assert.equal(cp.execFileSync("git",["-C",presetRoot,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 const source=path.join(presetRoot,"ui/specs/priest/healer");
 const preset=fs.readFileSync(path.join(source,"presets.ts"),"utf8");
 const talents=preset.split("\n").find(x=>x.startsWith("export const "+decl+" ="))?.match(/talentsString: '([0-5-]+)'/)?.[1];assert.ok(talents);
 const equipment=JSON.parse(fs.readFileSync(path.join(source,"gear_sets/preraid.gear.json"),"utf8"));assert.equal(equipment.items.length,17);
 const spellId=Number(spell),plannedDuration=Number(seconds);assert.ok([10917,25314].includes(spellId));assert.ok([30,180].includes(plannedDuration));
 const player={name:"Priest native probe",class:"ClassPriest",race:"RaceDwarf",talentsString:talents,equipment,healerPriest:{options:{classOptions:{armor:"NoArmor"},prayerOfMendingJumps:5,prayerOfMendingDelay:2.5,holyNovaHealTargets:5}},rotation:{type:"TypeAPL"}};
 const stats=Array(39).fill(0);stats[29]=50000;
 const req={raid:{parties:[{players:[player]}],tanks:[{type:"Player",index:0}]},encounter:{duration:plannedDuration,durationVariation:0,targets:[{name:"Controlled incoming damage",level:60,mobType:"MobTypeUnknown",stats,minBaseDamage:200,damageSpread:0,swingSpeed:2,tankIndex:0,canCrush:false,parryHaste:false}]},simOptions:{iterations:1,randomSeed:"1"},type:"SimTypeIndividual"};
 globalThis.crypto ||= require("node:crypto").webcrypto;globalThis.performance ||= require("node:perf_hooks").performance;
 require(path.join(dir,"wasm_exec.js"));
 const timeout=setTimeout(()=>process.exit(1),35000);
 globalThis.wasmready=()=>setTimeout(()=>{try{
  const preflight=parseProbeJson(globalThis.computeStatsJson(JSON.stringify({raid:req.raid,encounter:req.encounter,skipRotation:true})),"ComputeStats");
  const actionId=selectProbeSpell(preflight,spellId);
  player.rotation.priorityList=[{action:{castFriendlySpell:{spellId:actionId,target:{type:"Self"}}}}];
  const result=parseProbeJson(globalThis.raidSimJson(JSON.stringify(req)),"RaidSim");
  console.log("PROBE_RESULT "+JSON.stringify(extractProbe(result,spellId)));clearTimeout(timeout);process.exit(0);
 }catch(e){console.error(e);process.exit(1);}},0);
 (async()=>{const go=new Go();const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(dir,"lib.wasm")),go.importObject);await go.run(instance);throw Error("WASM runtime ended");})().catch(e=>{console.error(e);process.exit(1);});
}
if(require.main===module)run();
module.exports={extractProbe,extractSelfHealResources,selectProbeSpell,parseProbeJson};
