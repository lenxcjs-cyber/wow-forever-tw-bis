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
const guild=read("guild-tools.js"),start=guild.indexOf("function catalogVerifiedMace("),end=guild.indexOf("const catalogPhaseCutoff",start);
assert(start>=0&&end>start);
const item=new Function(guild.slice(start,end)+";return catalogVerifiedMace({});")();
for(const [a,b] of [["id","itemId"],["strength","strength"],["stamina","stamina"],["crit","critRating"],["min_damage","minDamage"],["max_damage","maxDamage"],["speed","speed"],["dps","dps"],["required_level","requiredLevel"]])assert.equal(item[a],m[b],a);
assert.match(item.effects,/Stuns target for 1 sec/);assert.match(m.effect,/昏迷 1 秒/);
assert.equal(Math.round((m.minDamage+m.maxDamage)/2/m.speed*10)/10,m.dps);
for(const r of data.records){assert.equal(r.rankingEligible,false);assert.equal(r.foreverPPM,null);assert.equal(r.foreverICD,null);assert.ok(Math.abs(r.observedHitFraction-r.procs/r.hits)<1e-12);}
function element(){return {children:[],textContent:"",value:"",append(x){this.children.push(x)},replaceChildren(){this.children=[]},addEventListener(k,fn){this[k]=fn}}}
const script=read("weapon-proc-library.html").match(/<script>([\s\S]*?)<\/script>/)[1];
async function run(ok){
 const els=Object.fromEntries(["q","rows","status","mace"].map(k=>[k,element()]));
 await vm.runInNewContext(script,{document:{getElementById:id=>els[id],createElement:element},fetch:async()=>({ok,status:503,json:async()=>data})});
 if(!ok){assert.match(els.status.textContent,/載入失敗/);assert.equal(els.rows.children.length,0);return;}
 assert.equal(els.rows.children.length,data.records.length);assert.match(els.mace.textContent,/昏迷 1 秒/);assert.match(els.mace.textContent,/56\.5/);
 els.q.value="unstoppable";els.q.input();assert.equal(els.rows.children.length,1);assert.equal(els.rows.children[0].children[5].textContent,"未知");
}
(async()=>{await run(true);await run(false);console.log("Weapon proc evidence and page checks passed")})().catch(e=>{console.error(e);process.exitCode=1});
