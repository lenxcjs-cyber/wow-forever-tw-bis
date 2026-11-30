// Independent native priest single-spell diagnostic. Not a healing rotation or BiS test.
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),cp=require("node:child_process");
const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
const cases=[["spec-13","DiscTalents",10917],["spec-13","DiscTalents",25314],["spec-14","HolyTalents",10917],["spec-14","HolyTalents",25314]];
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
 if(!Number.isSafeInteger(casts)||casts<=0||healing<=0||castTimeMs<=0||manaSpent<=0||!Number.isFinite(dtps)||dtps<=0||death!==0)throw Error("Missing positive cast, healing, mana or damage evidence, or character died");
 return {casts,healing,castTimeMs,manaSpent,dtps,duration:result.avgIterationDuration};
}
function run(){
 const [dir,site,root,mode,spec,decl,spell]=process.argv.slice(2);
 if(mode!=="worker"){
  const rows=[],failed=[];
  for(const [sid,talent,id] of cases){
   const result=cp.spawnSync(process.execPath,[__filename,dir,site,root,"worker",sid,talent,String(id)],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
   try{
    if(result.status!==0)throw Error(result.error?.message||result.stderr||"Native worker failed");
    const line=result.stdout.split("\n").find(x=>x.startsWith("PROBE_RESULT "));
    const data=JSON.parse(line.slice(13));rows.push({spec:sid,spellId:id,...data});
   }catch(e){failed.push({spec:sid,spellId:id,reason:String(e.message||e).slice(0,180)});}
  }
  fs.writeFileSync(path.join(site,"healer-cast-probe.json"),JSON.stringify({format:"tomb-healer-cast-probe/1",commit:pin,build,scope:"one iteration, 30s, self-target repeated single spell, no buffs or consumes; not HPS benchmark",rows,failed},null,2)+"\n");
  console.log("Native healer cast probe",rows.length,"success",failed.length,"failed");return;
 }
 assert.equal(cp.execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 const source=path.join(root,"ui/specs/priest/healer");
 const preset=fs.readFileSync(path.join(source,"presets.ts"),"utf8");
 const talents=preset.split("\n").find(x=>x.startsWith("export const "+decl+" ="))?.match(/talentsString: '([0-5-]+)'/)?.[1];assert.ok(talents);
 const equipment=JSON.parse(fs.readFileSync(path.join(source,"gear_sets/preraid.gear.json"),"utf8"));assert.equal(equipment.items.length,17);
 const spellId=Number(spell);assert.ok([10917,25314].includes(spellId));
 const player={name:"Priest native probe",class:"ClassPriest",race:"RaceDwarf",talentsString:talents,equipment,healerPriest:{options:{classOptions:{armor:"NoArmor"},prayerOfMendingJumps:5,prayerOfMendingDelay:2.5,holyNovaHealTargets:5}},rotation:{type:"TypeAPL",priorityList:[{action:{castSpell:{spellId:{spellId},target:{type:"Self"}}}}]}};
 const stats=Array(39).fill(0);stats[29]=50000;
 const req={raid:{parties:[{players:[player]}],tanks:[{type:"Player",index:0}]},encounter:{duration:30,durationVariation:0,targets:[{name:"Controlled incoming damage",level:60,mobType:"MobTypeUnknown",stats,minBaseDamage:200,damageSpread:0,swingSpeed:2,tankIndex:0,canCrush:false,parryHaste:false}]},simOptions:{iterations:1,randomSeed:"1"},type:"SimTypeIndividual"};
 globalThis.crypto ||= require("node:crypto").webcrypto;globalThis.performance ||= require("node:perf_hooks").performance;
 require(path.join(dir,"wasm_exec.js"));
 const timeout=setTimeout(()=>process.exit(1),35000);
 globalThis.wasmready=()=>setTimeout(()=>{try{
  const result=JSON.parse(globalThis.raidSimJson(JSON.stringify(req)));
  console.log("PROBE_RESULT "+JSON.stringify(extractProbe(result,spellId)));clearTimeout(timeout);process.exit(0);
 }catch(e){console.error(e);process.exit(1);}},0);
 (async()=>{const go=new Go();const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(dir,"lib.wasm")),go.importObject);await go.run(instance);throw Error("WASM runtime ended");})().catch(e=>{console.error(e);process.exit(1);});
}
if(require.main===module)run();
module.exports={extractProbe};
