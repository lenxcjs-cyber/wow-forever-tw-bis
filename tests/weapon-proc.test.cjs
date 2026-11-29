"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>fs.readFileSync(p,"utf8");
const data=JSON.parse(read("weapon-proc-evidence.json")),m=data.unstoppableForce;
const coverage=JSON.parse(read("engine-effect-coverage.json"));
assert.equal(coverage.format,"tomb-engine-effect-coverage/1");
assert.equal(coverage.commit,"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e");
const js=read("guild-tools.js");
for(const [name,key] of [["combatMissingItemEffects","missingItemIds"],["combatMissingEnchantEffects","missingEnchantIds"]]){
 const marker="const "+name+"=new Set(",i=js.indexOf(marker),j=js.indexOf(");",i);
 assert.ok(i>=0&&j>i);
 assert.deepEqual(coverage[key],JSON.parse(js.slice(i+marker.length,j)));
 assert.equal(new Set(coverage[key]).size,coverage[key].length);
}
const setStart=js.indexOf("const combatMissingSetBonuses="),setEnd=js.indexOf(";",setStart);
assert.ok(setStart>=0&&setEnd>setStart);
assert.deepEqual(coverage.missingSetBonuses,JSON.parse(js.slice(setStart+"const combatMissingSetBonuses=".length,setEnd)));
const guild=read("guild-tools.js"),start=guild.indexOf("function catalogVerifiedMace("),end=guild.indexOf("const catalogPhaseCutoff",start);
assert(start>=0&&end>start);
const item=new Function(guild.slice(start,end)+";return catalogVerifiedMace({});")();
for(const [a,b] of [["id","itemId"],["strength","strength"],["stamina","stamina"],["crit","critRating"],["min_damage","minDamage"],["max_damage","maxDamage"],["speed","speed"],["dps","dps"],["required_level","requiredLevel"]])assert.equal(item[a],m[b],a);
assert.match(item.effects,/Stuns target for 1 sec/);assert.match(m.effect,/昏迷 1 秒/);
assert.equal(Math.round((m.minDamage+m.maxDamage)/2/m.speed*10)/10,m.dps);
for(const r of data.records){assert.equal(r.rankingEligible,false);assert.equal(r.foreverPPM,null);assert.equal(r.foreverICD,null);assert.ok(Math.abs(r.observedHitFraction-r.procs/r.hits)<1e-12);}
const research=read("proc-research.html").match(/<script>([\s\S]*?)<\/script>/)[1];
const obs=new Function(research.slice(0,research.indexOf("const el=id=>"))+";return {validateObservation,observationMetrics,mergeObservations,summarizeObservations,PROC_FORMAT};")();
const sample={weapon:"無堅不摧之力",itemId:19323,build:"1.60.1.71139",realm:"台服",form:"貓形態",attack:"僅普攻",conditions:"雙手、固定目標",seconds:600,hits:500,procs:5,damage:null,evidence:"log-1"};
assert.equal(obs.observationMetrics(sample).ppm,.5);
assert.equal(obs.observationMetrics({...sample,damage:0}).directDps,0);
assert.equal(obs.observationMetrics(sample).directDps,null);
assert.equal(obs.observationMetrics({...sample,procs:0}).upper>0,true);
assert.equal(obs.mergeObservations([sample],{format:obs.PROC_FORMAT,records:[sample,{...sample,form:"熊形態"}]}).length,2);
for(const patch of [{build:"unknown"},{itemId:0},{seconds:0},{hits:1.5},{procs:501},{damage:-1},{damage:Infinity},{attack:"任意"}])assert.throws(()=>obs.validateObservation({...sample,...patch}));
assert.throws(()=>obs.mergeObservations([sample],{format:obs.PROC_FORMAT,records:[{...sample,procs:-1}]}));
assert.throws(()=>obs.mergeObservations([],{format:obs.PROC_FORMAT,records:Array.from({length:101},(_,i)=>({...sample,evidence:String(i)}))}));
const second={...sample,seconds:1200,hits:1000,procs:15,evidence:"log-2",damage:20};
const combined=obs.summarizeObservations([{...sample,damage:10},second])[0];
assert.equal(combined.metrics.ppm,60*20/1800);
assert.equal(combined.metrics.fraction,20/1500);
assert.equal(combined.metrics.directDps,350/1800);
assert.equal(obs.summarizeObservations([sample,second])[0].metrics.directDps,null);
assert.equal(obs.summarizeObservations([sample,{...second,evidence:"log-1"}])[0].metrics,undefined);
assert.equal(obs.summarizeObservations([sample,{...second,evidence:""}])[0].metrics,undefined);
assert.equal(obs.summarizeObservations([sample,{...second,form:"熊形態"}]).length,2);
assert.equal(obs.summarizeObservations([sample,{...second,conditions:"其他目標"}]).length,2);
function element(){return {children:[],textContent:"",value:"",append(x){this.children.push(x)},replaceChildren(){this.children=[]},addEventListener(k,fn){this[k]=fn}}}
function researchStorage(initial,external){
 let raw=initial,writes=0;
 const ids=["journalStatus","journal","groups","json","f","export","import","weapon","item","build","realm","form","attack","conditions","seconds","hits","procs","damage","evidence","result"];
 const els=Object.fromEntries(ids.map(id=>[id,element()]));
 vm.runInNewContext(research,{document:{getElementById:id=>els[id],createElement:element},localStorage:{getItem:()=>raw,setItem:(k,v)=>{raw=v;writes++;}}});
 if(external!==undefined)raw=external;
 els.json.value=JSON.stringify({format:obs.PROC_FORMAT,records:[sample]});els.import.click();
 return {raw,writes,status:els.journalStatus.textContent};
}
assert.equal(researchStorage("broken").raw,"broken");
assert.equal(researchStorage("broken").writes,0);
assert.equal(researchStorage(null,"another tab").raw,"another tab");
assert.equal(researchStorage(null,"another tab").writes,0);
assert.equal(researchStorage(null).writes,1);
const script=read("weapon-proc-library.html").match(/<script>([\s\S]*?)<\/script>/)[1];
async function run(ok){
 const els=Object.fromEntries(["q","rows","status","mace"].map(k=>[k,element()]));
 await vm.runInNewContext(script,{document:{getElementById:id=>els[id],createElement:element},fetch:async()=>({ok,status:503,json:async()=>data})});
 if(!ok){assert.match(els.status.textContent,/載入失敗/);assert.equal(els.rows.children.length,0);return;}
 assert.equal(els.rows.children.length,data.records.length);assert.match(els.mace.textContent,/昏迷 1 秒/);assert.match(els.mace.textContent,/56\.5/);
 els.q.value="unstoppable";els.q.input();assert.equal(els.rows.children.length,1);assert.equal(els.rows.children[0].children[5].textContent,"未知");
}
(async()=>{await run(true);await run(false);console.log("Weapon proc evidence and page checks passed")})().catch(e=>{console.error(e);process.exitCode=1});
