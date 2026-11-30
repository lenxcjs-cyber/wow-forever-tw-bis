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
function stats(player){
 for(const key of Object.keys(player))assert.ok(playerFields.has(key),"Unknown pinned Player field: "+key);
 const raw=globalThis.computeStatsJson(JSON.stringify({raid:{parties:[{players:[player]}]},encounter,skipRotation:true}));
 assert.ok(typeof raw==="string"&&raw.length,"ComputeStats rejected request before producing JSON");
 const r=JSON.parse(raw);
 assert.ok(r&&typeof r==="object"&&!r.errorResult,String(r?.errorResult||"Missing ComputeStats result").slice(0,300));
 const v=r.raidStats.parties[0].players[0].finalStats.stats;
 assert.equal(v.length,39);
 assert.ok(v.every(Number.isFinite));assert.ok(v[30]>0);
 return Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,v[i]]));
}
const timer=setTimeout(()=>process.exit(1),120000);
globalThis.wasmready=()=>setTimeout(()=>{
 const rows=[],failed=[];
 for(const [spec,label,decl] of [["spec-13","戒律","DiscTalents"],["spec-14","神聖","HolyTalents"]]){
  try{
   const line=preset.split("\n").find(x=>x.startsWith("export const "+decl+" ="));
   const talents=line?.match(/talentsString: '([0-5-]+)'/)?.[1];assert.ok(talents);
   const player={name:label,class:"ClassPriest",race:"RaceDwarf",talentsString:talents,equipment:structuredClone(gear),healerPriest:{options:{classOptions:{armor:"NoArmor"},prayerOfMendingJumps:5,prayerOfMendingDelay:2.5,holyNovaHealTargets:5}},rotation:{type:"TypeAPL"}};
   const reference=stats(player);
   const candidates=catalog.items.filter(x=>x.allowedSpecs?.includes(spec)&&x.slot==="Head"&&x.item_class==="Armor"&&x.subclass==="Cloth"&&!x.required_skill&&!x.required_profession&&!x.estimated&&!x.nativeResearchOnly&&x.id!==gear.items[0].id&&meta.items[String(x.id)]?.[0]===1&&meta.items[String(x.id)]?.[3]===1&&!gear.items.some(z=>z.id===x.id));
   candidates.sort((a,b)=>(Number(b.healing)||0)-(Number(a.healing)||0)||(Number(b.spell_power)||0)-(Number(a.spell_power)||0)||Number(b.item_level||0)-Number(a.item_level||0)||a.id-b.id);
   const row={spec,label,talents,reference,referenceHeadId:gear.items[0].id,comparison:null};
   if(candidates.length){
    const x=candidates[0],variant=structuredClone(player);
    player.equipment.items[0]={id:gear.items[0].id};
    row.reference=stats(player); // normalize both changed-slot enchants/affixes
    variant.equipment.items[0]={id:Number(x.id)};
    row.comparison={id:Number(x.id),name:x.name,stats:stats(variant)};
   }
   rows.push(row);console.log("Native healer stats:",JSON.stringify(row));
  }catch(e){failed.push({spec,reason:String(e.message||e).slice(0,300)});console.warn("Native healer stat failed:",spec,failed.at(-1).reason);}
 }
 if(!rows.length){clearTimeout(timer);process.exit(1);}
 fs.writeFileSync(path.join(site,"healer-stat-research.json"),JSON.stringify({format:"tomb-healer-stat-research/1",commit,build,scope:"unbuffed static stats only; no HPS, casts, proc uptime or BiS",source:source+"presets.ts",rows,failed},null,2)+"\n");
 clearTimeout(timer);process.exit(0);
},0);
(async()=>{const go=new Go();const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(dir,"lib.wasm")),go.importObject);await go.run(instance);throw Error("WASM runtime ended");})().catch(e=>{console.error(e);process.exit(1);});
