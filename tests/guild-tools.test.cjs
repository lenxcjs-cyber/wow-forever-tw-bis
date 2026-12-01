// Run with: node tests/guild-tools.test.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const src = fs.readFileSync(path.join(__dirname,"..","guild-tools.js"),"utf8");
new vm.Script(src).runInNewContext({document:{querySelectorAll:()=>[],querySelector:()=>null}});
function section(from,to){const a=src.indexOf(from),b=src.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);return src.slice(a,b);}
const gate=new Function(section("const rogueProfiles=","function syncWeaponCards")+";return {skillGate,buildChoice};")();
const cases=[
 ["spec-2","副手","盾牌",false],["spec-2","副手","單手劍",true],
 ["spec-9","主手","雙手斧",true],["spec-9","雙手武器","單手劍",false],["spec-9","副手","單手劍",false],
 ["spec-12","主手","匕首",true],["spec-12","主手","單手劍",false],
 ["spec-3","副手","盾牌",true],["spec-3","副手","單手劍",false],
 ["spec-17","主手","雙手錘",true],["spec-17","主手","單手錘",false]
];
for(const [id,slot,type,expected] of cases)assert.equal(!gate.skillGate(id,{slot,type}),expected,id+" "+slot+" "+type);
gate.buildChoice["spec-9"]="melee";assert.equal(gate.skillGate("spec-9",{slot:"副手",type:"單手劍"}),"");
const score=new Function(section("function weaponDpsKey(","function audit(")+";return modelScore;")();
const x={slot:"主手",stats:{"命中機率":3,"敏捷":4},wm:{"DPS":"42.5"}},w={"命中機率":2,"敏捷":1,"武器DPS":1};
assert.equal(score(x,w,{base:4,talent:3,cap:9}).total,50.5);
assert.equal(score(x,w,{base:9,talent:3,cap:9}).parts["命中機率"],0);
assert.equal(score(x,w,{}).parts["命中機率"],6);
assert.equal(score({...x,wm:{}},w).incomplete,true);
for(const bad of ["-42.5","42-50","approx 42","0","NaN","42.5.1"]){
 const result=score({...x,wm:{DPS:bad}},w);assert.equal(result.incomplete,true);assert.equal(result.parts["武器DPS"],undefined);
}
assert.equal(score({...x,wm:{DPS:"42.5 DPS"}},w).total,52.5);
for(const bad of [null,"10",true,NaN,Infinity,{}]){
 const result=score({...x,stats:{力量:bad}},{"力量":2});assert.equal(result.incomplete,true);assert.equal(result.total,0);
}
assert.equal(score({...x,stats:{"力量":1e308}},{"力量":1e308}).incomplete,true);
assert.equal(score(x,{"主手DPS":1e308}).incomplete,true);
assert.equal(score({...x,stats:{"力量":1e308,"敏捷":1e308}},{"力量":1,"敏捷":1}).total,0);
for(const name of ["rogueTalentBuilds","plateTalentBuilds","hunterShamanTalentBuilds","casterFeralTalentBuilds","variantTalentBuilds"]){
 const match=src.match(new RegExp("const "+name+"=(.*?);"));
 assert.ok(match,name);
 for(const [id,trees] of Object.entries(JSON.parse(match[1])))assert.equal(trees.flatMap(t=>Object.values(t)).reduce((a,b)=>a+b,0),51,id);
}
const registry=new Function(section("const rogueProfiles=","function syncWeaponCards")+";return {skillGate,buildChoice,rogueProfiles,extraProfiles};")();
assert.equal(Object.keys(registry.rogueProfiles).length,28);
const registeredBuilds=Object.entries(registry.rogueProfiles).flatMap(([id,rows])=>rows.map(([key])=>id+":"+key)).sort();
const independentBuilds=JSON.parse(fs.readFileSync(path.join(__dirname,"..","talent-builds.json"),"utf8")).profiles.map(p=>p.id+":"+p.key).sort();
assert.deepEqual(registeredBuilds,independentBuilds,"Main and independent talent build catalogs must have identical identities before browser deployment");

for(const [id,profiles] of Object.entries(registry.rogueProfiles))assert.equal(new Set(profiles.map(p=>p[0])).size,profiles.length,id);
for(const entries of Object.values(registry.extraProfiles))for(const v of entries)assert.equal(v[2].split("/").reduce((a,b)=>a+Number(b),0),51,v[0]);
registry.buildChoice["spec-10"]="mutilate_alt";assert.ok(registry.skillGate("spec-10",{slot:"主手",type:"單手劍"}));
registry.buildChoice["spec-5"]="pal_dungeon";assert.ok(registry.skillGate("spec-5",{slot:"副手",type:"單手劍"}));
assert.equal(score(x,{"主手DPS":2}).total,85);
assert.equal(score(x,{"遠程DPS":2,"武器DPS":1}).total,0);
assert.equal(score({...x,slot:"副手",type:"盾牌",wm:{}},{"武器DPS":2}).incomplete,false);
assert.equal(score({...x,slot:"遠程武器",type:"弓"},{"遠程DPS":2}).total,85);
assert.equal(score({...x,slot:"主手",type:"雙手斧"},{"雙手DPS":2}).total,85);
assert.equal(score({...x,slot:"副手",type:"匕首",wm:{}},{"副手DPS":2}).incomplete,true);
assert.ok(gate.skillGate("spec-2",{slot:"副手",type:"副手物品"}));
const materialTotals=new Function(section("function parseRecipeMaterials(","function material(")+";return recipeMaterialTotals;")();
const list=materialTotals([{recipe:{name:"A",mat:"夢葉草×2、水晶瓶×1"},count:3},{recipe:{name:"B",mat:"夢葉草×1、特殊材料"},count:2}]);
assert.equal(new Map(list.totals).get("夢葉草"),8);
assert.equal(new Map(list.totals).get("水晶瓶"),3);
assert.equal(list.unknown.length,1);
const combo=new Function(section("function weaponDpsKey(","function audit(")+";return {weaponPosition,weaponSets,weaponSetScore};")();
const mh={id:"1",slot:"主手",type:"單手劍",stats:{"命中機率":2},wm:{DPS:"30"}};
const oh={id:"2",slot:"副手",type:"匕首",stats:{"命中機率":2},wm:{DPS:"20"}};
const th={id:"3",slot:"雙手武器",type:"雙手劍",stats:{"命中機率":4},wm:{DPS:"50"}};
const sh={id:"4",slot:"副手",type:"盾牌",stats:{"命中機率":1},wm:{}};
assert.equal(combo.weaponSets([mh,oh,th],()=>true,"general").length,2);
assert.equal(combo.weaponSets([mh,oh,th,sh],()=>true,"dual").length,1);
assert.equal(combo.weaponSets([mh,oh,th],()=>true,"twohand").length,1);
assert.equal(combo.weaponSets([mh,{...oh,id:"1"}],()=>true,"dual").length,0);
assert.equal(combo.weaponSets([mh,{...oh,id:1}],()=>true,"dual").length,0);
assert.equal(combo.weaponSets([mh,oh,th],x=>x.id!=="2","general").length,1);
assert.equal(combo.weaponPosition({...mh,slot:"遠程武器",type:"弓"}),"");
assert.equal(combo.weaponPosition({...oh,type:"主手武器"}),"");
assert.equal(combo.weaponSetScore([mh,oh],{"命中機率":2,"主手DPS":1,"副手DPS":1},{base:6,talent:1,cap:9}).total,54);
assert.equal(combo.weaponSetScore([mh,oh],{"命中機率":2},{base:9,cap:9}).usable,0);
assert.equal(combo.weaponSetScore([mh,oh],{"命中機率":2},{}).total,8);
assert.equal(combo.weaponSetScore([mh,{...oh,wm:{}}],{"副手DPS":1},{}).incomplete,true);
assert.equal(combo.weaponSetScore([mh,sh],{"武器DPS":1},{}).incomplete,false);
console.log("PASS: syntax, build registry, talent totals, weapon scopes, shared hit cap, 12 weapon-set tests and material totals");

// Feral defaults and explicit one-hand alternatives.
const feralItems=[
 {id:"f1",slot:"主手",type:"雙手錘",stats:{},wm:{DPS:"50"}},
 {id:"f2",slot:"主手",type:"單手錘",stats:{},wm:{DPS:"32"}},
 {id:"f3",slot:"副手",type:"持有型副手",stats:{},wm:{}},
 {id:"f4",slot:"副手",type:"匕首",stats:{},wm:{DPS:"20"}},
 {id:"f5",slot:"副手",type:"盾牌",stats:{},wm:{}},
 {id:"f6",slot:"主手",type:"法杖",stats:{},wm:{DPS:"48"}},
 {id:"f7",slot:"主手",type:"雙手斧",stats:{},wm:{DPS:"60"}},
 {id:"f8",slot:"遠程",type:"塑像",stats:{},wm:{}}
];
for(const id of ["spec-26","spec-27"]){
 for(const [slot,type,ok] of [["主手","雙手錘",true],["主手","單手錘",false],["副手","持有型副手",false],["主手","雙手斧",false],["主手","法杖",true],["遠程","塑像",true]])assert.equal(!gate.skillGate(id,{slot,type}),ok,id+" "+type);
 assert.equal(combo.weaponSets(feralItems,x=>!gate.skillGate(id,x),"twohand").length,2);
 gate.buildChoice[id]="feral_onehand";
 for(const [slot,type,ok] of [["主手","單手錘",true],["主手","雙手錘",false],["副手","持有型副手",true],["副手","匕首",false],["副手","盾牌",false],["遠程","塑像",true]])assert.equal(!gate.skillGate(id,{slot,type}),ok,id+" "+type);
 const sets=combo.weaponSets(feralItems,x=>!gate.skillGate(id,x),"general");
 assert.equal(sets.length,1);assert.deepEqual(sets[0].items.map(x=>x.id),["f2","f3"]);
}
gate.buildChoice["spec-27"]="bear_cat";
assert.ok(gate.skillGate("spec-27",{slot:"主手",type:"單手錘"}));
assert.equal(score(feralItems[5],{"雙手DPS":2}).total,96);
console.log("PASS: feral weapon eligibility, complete combinations, staff DPS and hybrid build");

const sourceGroup=new Function(section("function sourceGroup(","function drops(")+";return sourceGroup;")();
for(const x of ["斯坦索姆－瑞文戴爾","斯坦索姆 - 瑞文戴爾","斯坦索姆 – 瑞文戴爾","斯坦索姆—瑞文戴爾"])assert.equal(sourceGroup(x),"斯坦索姆");
assert.equal(sourceGroup("LBRS-Boss"),"LBRS-Boss");
for(const [id,slot,type,ok] of [["spec-1","主手 / 單手武器","法杖",true],["spec-2","副手","法杖",false],["spec-12","武器","單手劍",false],["spec-12","主手","匕首",true],["spec-3","主手","盾牌",false],["spec-17","雙手武器","法杖",true]])assert.equal(!registry.skillGate(id,{slot,type}),ok,id+type);
for(const [id,slot,type] of [["spec-4","主手","法杖"],["spec-7","主手","單手錘"],["spec-11","雙手武器","法杖"],["spec-13","主手","單手劍"],["spec-16","主手","單手劍"],["spec-19","主手","單手錘"],["spec-22","主手","單手斧"],["spec-25","主手","單手劍"],["spec-28","遠程","魔杖"]])assert.ok(registry.skillGate(id,{slot,type}),id+" "+type);
for(const [id,slot,type] of [["spec-11","主手","單手斧"],["spec-13","遠程","魔杖"],["spec-22","主手","單手劍"],["spec-25","雙手武器","法杖"]])assert.equal(registry.skillGate(id,{slot,type}),"");
console.log("PASS: cross-class weapon classification and source normalization");

const externalRef=new Function(section("function isTwoHand(","function skillGate(")+section("const communityBiS=","function communityEvidenceView(")+";return {communityBiS,communityMatch};")();
assert.equal(Object.keys(externalRef.communityBiS).length,28);
for(const [id,ref] of Object.entries(externalRef.communityBiS)){assert.ok(ref.picks.length);for(const p of ref.picks){assert.ok(/^\d+$/.test(p.id));assert.equal(typeof p.known,"boolean");assert.ok(registry.rogueProfiles[id].some(b=>ref.builds.includes(b[0])));}}
assert.equal(externalRef.communityMatch("spec-9","melee",{id:"18738",slot:"遠程"}),null);
assert.equal(externalRef.communityMatch("spec-12","backstab",{id:"12590",slot:"主手",type:"匕首"}).slot,"主手");
assert.equal(externalRef.communityMatch("spec-12","backstab",{id:"12590",slot:"副手",type:"匕首"}).slot,"副手");
assert.equal(externalRef.communityMatch("spec-12","hemo",{id:"12590",slot:"主手",type:"匕首"}),null);
assert.equal(externalRef.communityMatch("spec-26","general",{id:"18420",slot:"主手",type:"雙手錘"}).id,"18420");
assert.equal(externalRef.communityMatch("spec-26","feral_onehand",{id:"18420",slot:"主手",type:"雙手錘"}),null);
assert.equal(externalRef.communityMatch("spec-7","pet",{id:"13023",slot:"遠程",type:"弓"}).known,false);
console.log("PASS: 28-spec external evidence, slot identity, source uncertainty and build separation");

const restored=new Function("localStorage",section("const rogueProfiles=","function syncWeaponCards")+";return {buildFor,skillGate};")({getItem:()=>JSON.stringify({"spec-26":"feral_onehand","spec-27":"feral_onehand"})});
for(const id of ["spec-26","spec-27"]){assert.equal(restored.buildFor(id),"feral_onehand");assert.equal(restored.skillGate(id,{slot:"主手",type:"單手錘"}),"");assert.ok(restored.skillGate(id,{slot:"主手",type:"雙手錘"}));}
console.log("PASS: feral alternative builds persist after reload");

const expansion=new Function(section("const rogueProfiles=","function syncWeaponCards")+section("const expandedGear=","let gearCatalogPromise=")+section("function catalogHitZeroEligible(","function catalogHitEquipment(")+";return {expandedGear,expandCandidateSlots,gearCatalogEligible,gearCatalogTags,gearClassIndex,gearType,catalogDiff,catalogWeightScore,catalogWeightCoverage,catalogSameSlot,catalogCandidateFilter,catalogSourceRecorded,normalizeGearCatalog,validGearCatalog,currentForeverGearCatalog,catalogSlotCheck,candidateCatalogPosition,catalogHasSpecial,catalogPlanSourceAllowed,catalogArmorPlan,healerDraftPlan,catalogSetPools,catalogSetOptions,catalogSetAlternative,catalogSetCounts,catalogSetTradeoff,catalogPlanText,catalogWeaponPlan,catalogWeaponScore,catalogRankableWeights,catalogPositionRankScore,catalogPositionCompare,casterCatalogSlots,casterHealingGear,catalogPreRaidReason,catalogAcquisitionCoverage,catalogObservedResearch,catalogObservedExclusion,catalogMeasuredRoute,catalogObservedIndex,catalogApplyAvailability,catalogAvailabilityReason,catalogRoleReason,referenceCatalogIndex,resolveReferenceItem,referenceCatalogAudit,catalogLegacyReview,catalogDefaultWeights,catalogEpWeights,catalogEpVariant,catalogOptimizerRows,catalogRankWithHit,catalogSupplementSlots,catalogEffectReview,catalogEffectCandidates,catalogWeaponEffectKind,catalogWeaponEffectRows,catalogProcVisibleRows,catalogVerifiedMace,catalogFactionReason,catalogBudgetReason,catalogProfileAllows,questChoiceGroup,questChoiceConflicts,effectiveGearWeights,omittedFeralWeights,feralDpsReady,weaponHandProfile,omittedRoleWeaponWeights,candidateCatalogCheck,acquisitionMatches,allowed,buildChoice};")();
const cat={id:"spec-26",slots:new Map([["主手 / 單手武器",[]],["雙手武器",[]],["戒指1",[]],["戒指2",[]],["胸部",[]]])};
const catSlots=expansion.expandCandidateSlots(cat);
assert.equal(expansion.expandCandidateSlots({id:"spec-19",slots:new Map()}).size,0,"caster without catalog must not require saved weights or show stale recommendations");
assert.equal(catSlots.get("雙手武器").find(x=>x.id==="19323").wm["每秒傷害"],"56.5");
assert.ok(catSlots.get("雙手武器").find(x=>x.id==="19323").priority);
assert.equal(catSlots.get("雙手武器").find(x=>x.id==="19106").wm["每秒傷害"],"53.89");
const bearNew=expansion.expandCandidateSlots({id:"spec-27",slots:new Map([["雙手武器",[]]])});
assert.ok(bearNew.get("雙手武器").find(x=>x.id==="18531").priority);
assert.equal(bearNew.get("雙手武器").find(x=>x.id==="18531").stats["護甲"],240);
const rogueNew=expansion.expandCandidateSlots({id:"spec-11",slots:new Map([["主手",[]],["副手",[]]])});
assert.ok(rogueNew.get("副手").some(x=>x.id==="871"));
assert.ok(rogueNew.get("副手").some(x=>x.id==="18392"));
assert.equal(rogueNew.get("主手").some(x=>x.id==="18392"),false);
const hunterNew=expansion.expandCandidateSlots({id:"spec-8",slots:new Map([["遠程",[]]])});
assert.equal(hunterNew.get("遠程").find(x=>x.id==="18680").stats["敏捷"],11);
assert.equal(catSlots.get("戒指1").filter(x=>x.id==="19325").length,1);
assert.equal(catSlots.get("戒指2").filter(x=>x.id==="19325").length,1);
assert.equal(cat.slots.get("雙手武器").length,0);
expansion.buildChoice["spec-26"]="feral_onehand";
assert.equal(expansion.allowed("spec-26",catSlots.get("雙手武器")[0]),false);
const p={Druid:{weapons:["Staff","Dagger","Two-Handed Mace"],armor:{Cloth:1,Leather:1}}};
expansion.buildChoice["spec-26"]="general";
assert.ok(expansion.gearCatalogEligible(cat,{item_class:"Weapon",slot:"Two-Hand",subclass:"Two-Handed Mace",class_mask:1024,required_level:55},p));
assert.equal(expansion.gearCatalogEligible(cat,{item_class:"Weapon",slot:"One-Hand",subclass:"Dagger"},p),false);
assert.equal(expansion.gearCatalogEligible(cat,{item_class:"Armor",slot:"Chest",subclass:"Plate"},p),false);
// Cross-armor candidates must not disappear when the upstream proficiency table lists only the highest tier.
for(const [id,cls,max] of [["spec-1","Warrior",3],["spec-4","Paladin",3],["spec-7","Hunter",2],["spec-10","Rogue",1],["spec-13","Priest",0],["spec-16","Shaman",2],["spec-19","Mage",0],["spec-22","Warlock",0],["spec-28","Druid",1]]){
 const tiers=["Cloth","Leather","Mail","Plate"],prof={[cls]:{armor:{[tiers[max]]:1},weapons:[]}};
 for(const [i,subclass] of tiers.entries())assert.equal(expansion.gearCatalogEligible({id},{item_class:"Armor",slot:"Chest",subclass,required_level:60},prof),i<=max,cls+" "+subclass);
}
assert.equal(expansion.gearCatalogEligible({id:"spec-1"},{item_class:"Armor",slot:"Chest",subclass:"Cloth",required_level:61},{Warrior:{armor:{Plate:40}}}),false);
assert.ok(gate.skillGate("spec-13",{slot:"胸部",type:"皮甲"}));
assert.equal(gate.skillGate("spec-4",{slot:"胸部",type:"布甲"}),"");
assert.equal(expansion.gearCatalogEligible(cat,{item_class:"Armor",slot:"Chest",subclass:"Leather",class_mask:1},p),false);
for(const bad of [{required_level:"invalid"},{required_level:-1},{required_level:60.5},{required_level:false},{required_level:[]},{required_level:"0x3c"},{class_mask:-2},{class_mask:1024.5},{class_mask:4294967296},{class_mask:false},{class_mask:[]},{class_mask:"0x400"}])assert.equal(expansion.gearCatalogEligible(cat,{item_class:"Armor",slot:"Chest",subclass:"Leather",...bad},p),false);
assert.equal(expansion.gearCatalogEligible(cat,null,p),false);
assert.deepEqual(expansion.gearCatalogTags({source_summary:"World drop",bonding:"Binds when equipped"}),["世界掉落","裝綁"]);
assert.deepEqual(expansion.gearCatalogTags({source_summary:"Crafted: Leatherworking",bonding:"Binds when equipped"}),["裝綁","製作"]);
console.log("PASS: expanded gear candidates, feral reputation weapon, class eligibility, source and binding filters");

assert.equal(expansion.gearClassIndex("spec-28"),8);
assert.equal(expansion.gearClassIndex("spec-29"),-1);
assert.ok(expansion.gearCatalogEligible({id:"spec-28"},{item_class:"Armor",slot:"Chest",subclass:"Leather",class_mask:1024,required_level:55},p));
assert.equal(expansion.gearType({slot:"Two-Hand",subclass:"Two-Handed Mace"}),"雙手錘");
assert.equal(expansion.catalogSameSlot({slot:"Chest"},{slot:"Robe"}),true);
assert.equal(expansion.catalogSameSlot({slot:"One-Hand"},{slot:"Two-Hand"}),false);
const diffs=expansion.catalogDiff({dps:56.5,strength:18,crit:28},{dps:53.8,strength:26,crit:14});
assert.deepEqual(expansion.catalogDiff({dps:55,dps_approx:1,speed:"3.8",min_damage:175,max_damage:253},{dps:50,speed:3.6,min_damage:170,max_damage:254}).map(x=>[x.key,x.delta]),[["speed",0.2],["min_damage",5],["max_damage",-1]]);
assert.equal(expansion.catalogDiff({dps:55,speed:3.6,strength:true},{strength:1}).length,0);
assert.equal(expansion.catalogDiff({dps:55},{dps:null}).length,0);
assert.equal(expansion.catalogDiff({strength:"0x10"},{strength:2}).length,0);
assert.deepEqual(diffs.map(x=>[x.key,x.delta]),[["dps",2.7],["strength",-8],["crit",14]]);
console.log("PASS: restoration druid catalog eligibility and same-slot raw stat differences");

const rogue={Rogue:{weapons:["Dagger","One-Handed Sword"],armor:{Cloth:1,Leather:1}}};
assert.ok(expansion.gearCatalogEligible({id:"spec-11"},{item_class:"Weapon",slot:"One-Hand",subclass:"One-Handed Axe"},rogue));
assert.equal(expansion.gearCatalogEligible({id:"spec-10"},{item_class:"Weapon",slot:"One-Hand",subclass:"One-Handed Axe"},rogue),false);
const priest={Priest:{weapons:["Dagger"],armor:{Cloth:1}}};
assert.equal(expansion.gearCatalogEligible({id:"spec-13"},{item_class:"Weapon",slot:"Off Hand",subclass:"Dagger"},priest),false);
assert.ok(expansion.gearCatalogEligible({id:"spec-13"},{item_class:"Armor",slot:"Held In Off-hand",subclass:"Miscellaneous"},priest));
assert.equal(expansion.candidateCatalogCheck({},null).state,"未收錄");
assert.equal(expansion.candidateCatalogCheck({stats:{"力量":18}},{estimated:1,strength:20}).state,"經典推定");
assert.deepEqual(expansion.candidateCatalogCheck({stats:{"力量":18,"命中機率":2},wm:{"每秒傷害":"56.5"}},{strength:20,hit:10,dps:56.5}).differences,[{label:"力量",old:18,current:20}]);
assert.equal(expansion.candidateCatalogCheck({wm:{"每秒傷害":"56.5"}},{dps:58,dps_approx:1}).differences.length,0);
const handAudit=expansion.candidateCatalogCheck({stats:{"力量":18},wm:{"每秒傷害":"56.5 DPS","速度（秒）":"3.80 秒","傷害範圍":"175–253"}},{strength:"18",dps:"56.6",speed:"3.6",min_damage:170,max_damage:254});
assert.equal(handAudit.compared,5);
assert.deepEqual(handAudit.differences,[{label:"武器速度",old:3.8,current:3.6},{label:"最小傷害",old:175,current:170},{label:"最大傷害",old:253,current:254}]);
assert.equal(expansion.candidateCatalogCheck({wm:{"每秒傷害":"56.5 DPS","速度（秒）":"3.80 s","傷害範圍":"175 - 253"}},{dps:56.5,speed:3.8,min_damage:175,max_damage:253}).compared,4);
assert.equal(expansion.candidateCatalogCheck({stats:{"力量":0},wm:{"每秒傷害":"0","速度（秒）":"3.8","傷害範圍":"253–175"}},{strength:false,dps:null,speed:[],min_damage:175,max_damage:253}).state,"沒有可直接比較的數值");
assert.equal(expansion.candidateCatalogCheck({wm:{"每秒傷害":"56.5","速度（秒）":"3.80"}},{dps:70,dps_approx:1,speed:3.6}).differences[0].label,"武器速度");
assert.equal(expansion.catalogSameSlot({slot:"invalid"},{slot:"invalid"}),false);
console.log("PASS: Forever weapon eligibility and candidate catalog discrepancies without mixing stat units");

assert.ok(expansion.acquisitionMatches({acquisition:"世界掉落",source:"世界掉落；裝備後綁定"},"裝綁"));
assert.ok(expansion.acquisitionMatches({acquisition:"製作",bond:"裝備綁定"},"裝綁"));
assert.ok(!expansion.acquisitionMatches({acquisition:"聲望",bond:"拾取綁定"},"裝綁"));
const oldTaran={id:"2915",type:"單手錘",slot:"主手"};
const fixedCat=expansion.expandCandidateSlots({id:"spec-26",slots:new Map([["主手",[oldTaran]],["雙手武器",[]],["頭部",[]],["肩部",[]],["手腕",[]],["腳部",[]]])});
assert.equal(fixedCat.get("主手").length,0);
assert.equal(fixedCat.get("雙手武器").find(x=>x.id==="2915").type,"雙手錘");
assert.equal([...fixedCat.values()].flat().filter(x=>x.setGroup==="feralheart-cat").length,4);
assert.equal(expansion.gearCatalogEligible({id:"spec-26"},{id:2915,item_class:"Weapon",slot:"One-Hand",subclass:"One-Handed Mace"},p),false);
const coverage=new Function(section("function collectionCoverage(","function checklist(")+";return collectionCoverage;")();
assert.deepEqual(coverage([[{id:"a"}],[{id:"a"}]],{a:true}),{have:1,total:2});
assert.deepEqual(coverage([[{id:"a"},{id:"b"}],[{id:"a"}]],{a:true,b:true}),{have:2,total:2});
assert.deepEqual(coverage([[{id:"a"}]],{}),{have:0,total:1});
const news=new Function(section("const bluePosts=","function feralSetView(")+";return {bluePosts,specHotfixes};")();
assert.equal(news.bluePosts.length,15);
assert.equal(new Set(news.bluePosts.map(p=>p.key)).size,15);
assert.equal(news.bluePosts.find(p=>p.key==="199").sections.length,6);
assert.ok(news.bluePosts.find(p=>p.key==="180").sections[0].body.includes("13級"));
assert.ok(news.specHotfixes("spec-17").some(x=>x.date==="2026-11-11"));
assert.ok(news.specHotfixes("spec-25").some(x=>x.title==="梟獸形態"));
assert.ok(news.specHotfixes("spec-26").some(x=>x.title==="野性德魯伊套裝"));
assert.ok(news.specHotfixes("spec-29").length===0);
console.log("PASS: hotfix mapping, set candidates, Taran correction, overlapping acquisition and distinct collection coverage");

const officialMerge=new Function(section("function validOfficialPost(","function renderBlueBoard(")+";return {validOfficialPost,combineOfficialBlue,blueCheckpointText,liveClassPosts,blueClassLabels};")();
assert.ok(news.bluePosts.every(officialMerge.validOfficialPost));
const incoming={key:"official-us:123:1",date:"2026-11-27",title:"新公告",url:"https://us.forums.blizzard.com/en/wow/t/123/1",translationStatus:"pending",sections:[{category:"官方公告",title:"待翻譯",body:"請閱官方"}]};
assert.ok(officialMerge.validOfficialPost(incoming));
assert.equal(officialMerge.validOfficialPost({...incoming,url:"https://untrusted.example/en/wow/t/123/1"}),false);
assert.equal(officialMerge.validOfficialPost({...incoming,url:"javascript:alert(1)"}),false);
assert.equal(officialMerge.combineOfficialBlue(news.bluePosts,[incoming,incoming]).length,16);
assert.equal(officialMerge.combineOfficialBlue(news.bluePosts,[incoming])[0].key,incoming.key);
assert.equal(officialMerge.combineOfficialBlue(news.bluePosts,[{...incoming,translationStatus:"untrusted"}]).length,15);
console.log("PASS: official-source URL validation, deduplication, translation status and newest-first ordering");

// Catalog score deliberately excludes ambiguous rating/percentage fields and armor type itself.
const catalogWeights={"敏捷":2,"力量":1,"護甲":0,"命中機率":99};
const leather=expansion.catalogWeightScore({subclass:"Leather",agility:20,strength:10,armor:80,hit:0},catalogWeights);
const plate=expansion.catalogWeightScore({subclass:"Plate",agility:5,strength:20,armor:400,hit:10},catalogWeights);
assert.equal(leather.total,50);assert.equal(plate.total,30);
assert.ok(leather.total>plate.total);
assert.equal(expansion.catalogWeightScore({armor:400},{"護甲":2}).total,800);
assert.equal(expansion.catalogWeightScore({hit:10},{"命中機率":2}).used,0);
for(const bad of [false,true,"", "not a stat",[],{},Infinity,"0x10"]){
 const score=expansion.catalogWeightScore({agility:bad,strength:10},{"敏捷":2,"力量":1});
 assert.equal(score.incomplete,true);
 assert.equal(expansion.catalogPositionRankScore({agility:bad,strength:10,source_summary:"Quest"},"胸部",{"敏捷":2,"力量":1}).rankable,false);
}
assert.equal(expansion.catalogWeightScore({agility:" 12.5 ",strength:2},{"敏捷":2,"力量":1}).total,27);
assert.equal(expansion.catalogWeightScore({strength:2},{"敏捷":2,"力量":1}).incomplete,false);

// Expanded raw stat fields are independent; ambiguous ratings are still excluded.
assert.equal(expansion.catalogWeightScore({attack_power:30,ranged_attack_power:20,spell_power:15,spell_damage:10,healing:40,mp5:5,block_value:8},{"攻擊強度":1,"遠程攻強":2,"法術能量":3,"法術傷害":4,"治療加成":5,"每5秒法力":6,"格擋值":7}).total,441);
assert.equal(expansion.catalogWeightScore({spell_power:30,spell_damage:10,healing:40},{"治療加成":1}).total,40);
assert.deepEqual(expansion.catalogWeightCoverage({"力量":1,"命中機率":2,"武器DPS":3,"爆擊":0}),["命中機率","武器DPS"]);
console.log("PASS: expanded catalog raw stat mappings and omitted-weight disclosure");

// Candidate coverage, data validity and hand/slot mismatch regression tests.
const ids=new Set(["1","2"]);
assert.equal(expansion.catalogCandidateFilter({id:1},ids,"new"),false);
assert.equal(expansion.catalogCandidateFilter({id:3},ids,"new"),true);
assert.equal(expansion.catalogCandidateFilter({id:1},ids,"known"),true);
assert.equal(expansion.catalogCandidateFilter({id:3},ids,"known"),false);
assert.equal(expansion.catalogSourceRecorded({estimated:1,source_summary:"World drop"}),false);
assert.equal(expansion.catalogSourceRecorded({source_summary:" "}),false);
assert.equal(expansion.catalogSourceRecorded({source_summary:"World drop"}),true);
assert.equal(expansion.catalogSourceRecorded({source_types:["quest"],estimated:0}),true);
assert.deepEqual(expansion.gearCatalogTags({source_types:"quest, vendor;container"}),["任務","商人","寶箱／容器"]);
assert.deepEqual(expansion.gearCatalogTags({source_types:"world drop;vendor"}),["世界掉落","商人"]);
assert.deepEqual(expansion.gearCatalogTags({source_types:["World Drop"],required_reputation:{}}),["世界掉落"]);
assert.deepEqual(expansion.gearCatalogTags({required_reputation:false}),["待查"]);
assert.equal(expansion.catalogSourceRecorded({source_summary:"Unknown"}),false);
assert.equal(expansion.catalogSourceRecorded({source_summary:"待查",source_types:["quest"]}),true);
assert.deepEqual(expansion.gearCatalogTags({source_types:["crafted","drop"],bonding:"Binds when picked up"}),["製作","掉落"]);
assert.equal(expansion.catalogSourceRecorded({source_types:"bogus"}),false);
assert.deepEqual(expansion.normalizeGearCatalog({items:[{id:[1]},{id:true},{id:"1"}]}).catalogAudit,{invalid:2,duplicates:0,conflicts:0});
const normalized=expansion.normalizeGearCatalog({items:[null,{id:0},{id:1,estimated:1,agility:99},{id:1,estimated:0,agility:10,source_types:"quest"},{id:"2",agility:3,source_summary:"Quest reward"},{id:2,agility:3,source_types:"vendor"},{id:3,agility:2,source_summary:"Drop"},{id:3,agility:4,source_summary:"Drop"}]});
assert.deepEqual(normalized.catalogAudit,{invalid:2,duplicates:3,conflicts:1});
assert.equal(normalized.items.length,3);
assert.equal(normalized.items[0].agility,10);
assert.equal(expansion.catalogSourceRecorded(normalized.items[0]),true);
assert.deepEqual(expansion.gearCatalogTags(normalized.items[1]),["任務","商人"]);
assert.equal(expansion.catalogSourceRecorded(normalized.items[2]),false);
assert.equal(expansion.candidateCatalogCheck({},normalized.items[2]).state,"目錄重複數值衝突待核");
assert.throws(()=>expansion.normalizeGearCatalog({items:[null,{id:"invalid"}]}));
assert.equal(expansion.validGearCatalog({items:[],prof:{},meta:{client_build:"x"}}),false);
assert.equal(expansion.validGearCatalog({items:[{}],prof:{},meta:{client_build:"x"}}),false);
const completeProf=Object.fromEntries(["Warrior","Paladin","Hunter","Rogue","Priest","Shaman","Mage","Warlock","Druid"].map(k=>[k,{}]));
assert.equal(expansion.validGearCatalog({items:[{}],prof:completeProf,meta:{client_build:"x"}}),true);
assert.equal(expansion.validGearCatalog({items:[{}],prof:completeProf,meta:{client_build:" "}}),false);
assert.equal(expansion.catalogSlotCheck({slot:"主手",type:"雙手錘"},{slot:"Two-Hand"}),true);
assert.equal(expansion.catalogSlotCheck({slot:"主手",type:"單手錘"},{slot:"Two-Hand"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"副手",type:"匕首"},{slot:"One-Hand"}),true);
assert.equal(expansion.catalogSlotCheck({slot:"副手",type:"匕首"},{slot:"Main Hand"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"胸部"},{slot:"Robe"}),true);
assert.equal(expansion.catalogSlotCheck({slot:"戒指2"},{slot:"Trinket"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"特殊"},{slot:"Head"}),null);
console.log("PASS: missing candidate discovery, catalog validation and slot mismatch checks");

// A generic dagger may be equipped in either hand for a dual-dagger build; main-hand-only may not.
const daggerRecord={item_class:"Weapon",slot:"One-Hand",subclass:"Dagger"};
assert.equal(expansion.gearCatalogEligible({id:"spec-10"},daggerRecord,rogue,"主手"),true);
assert.equal(expansion.gearCatalogEligible({id:"spec-10"},daggerRecord,rogue,"副手"),true);
assert.equal(expansion.gearCatalogEligible({id:"spec-10"},{...daggerRecord,slot:"Main Hand"},rogue,"副手"),false);
assert.equal(expansion.gearCatalogEligible({id:"spec-13"},daggerRecord,priest,"副手"),false);
assert.equal(expansion.gearCatalogEligible({id:"spec-13"},daggerRecord,priest,"主手"),true);
assert.deepEqual(expansion.candidateCatalogCheck({stats:{"攻擊強度":30,"治療加成":20,"命中機率":2}},{attack_power:35,healing:20,hit:5}).differences,[{label:"攻擊強度",old:30,current:35}]);
console.log("PASS: hand-specific catalog eligibility, complete proficiency validation and expanded stat audits");

// Full-catalog armor plan: cross-armor is legal, same IDs are never duplicated, and unsupported effects do not inflate scores.
const planProf={Warrior:{armor:{Plate:40},weapons:[]}};
const itemForPlan=(id,slot,subclass,agility,extra={})=>({id,slot,subclass,agility,item_class:"Armor",quality:3,source_summary:"World drop",...extra});
const planItems=[itemForPlan(101,"Chest","Plate",10),itemForPlan(102,"Chest","Leather",20),itemForPlan(103,"Chest","Cloth",100,{estimated:1}),itemForPlan(104,"Finger","Miscellaneous",9),itemForPlan(104,"Finger","Miscellaneous",9),itemForPlan(105,"Finger","Miscellaneous",8),itemForPlan(106,"Finger","Miscellaneous",1),itemForPlan(107,"Trinket","Miscellaneous",12,{effects:"Proc"}),itemForPlan(108,"Trinket","Miscellaneous",0),itemForPlan(109,"Head","Plate",99,{source_summary:" "})];
const armorPlan=expansion.catalogArmorPlan({id:"spec-2"},planItems,planProf,{"敏捷":1});
assert.deepEqual(armorPlan.groups.find(g=>g.slot==="胸部").picks.map(p=>p.item.id),[102]);
assert.deepEqual(armorPlan.groups.find(g=>g.slot==="戒指").picks.map(p=>p.item.id),[104,105]);
assert.equal(armorPlan.expected,14);assert.equal(armorPlan.filled,4);assert.equal(armorPlan.total,49);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},planItems,planProf,{"敏捷":1},{excludeEffects:true}).total,37);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},planItems,planProf,{"敏捷":1},{minQuality:4}).filled,0);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},planItems,planProf,{"命中機率":1}).filled,0);
const questReview=new Function(section("const rogueProfiles=","function syncWeaponCards")+section("const expandedGear=","let gearCatalogPromise=")+section("function catalogQuestReview(","function catalogQuestView(")+";return catalogQuestReview;")();
const questItems=[
 itemForPlan(501,"Chest","Leather",30,{quality:3,source_summary:"Quest: Example reward"}),
 itemForPlan(502,"Chest","Plate",20,{quality:4,source_summary:"Boss drop"}),
 itemForPlan(503,"Chest","Leather",10,{quality:2,source_summary:"任務獎勵；聲望崇拜"}),
 itemForPlan(504,"Trinket","Miscellaneous",0,{source_summary:"Quest reward",effects:"Use: special"}),
 itemForPlan(505,"Chest","Plate",100,{source_summary:"Quest reward",estimated:1}),
 itemForPlan(506,"Chest","Leather",99,{source_summary:"Quest reward",required_level:61}),
 itemForPlan(501,"Chest","Leather",30,{source_summary:"Quest reward"})
];
assert.ok(expansion.acquisitionMatches({acquisition:"聲望",source:"聲望任務獎勵"},"任務"));
assert.ok(expansion.acquisitionMatches({acquisition:"任務",source:"Unknown"},"任務"));
assert.ok(!expansion.acquisitionMatches({source:"Conquest vendor"},"任務"));
assert.ok(expansion.gearCatalogTags({source_summary:"任务奖励"}).includes("任務"));
assert.ok(expansion.gearCatalogTags({source_summary:"Quest reward; vendor",required_reputation:"Faction"}).includes("任務"));
assert.equal(expansion.catalogPlanSourceAllowed({source_summary:"Boss drop"},{questOnly:true}),false);
assert.equal(expansion.catalogPlanSourceAllowed({source_summary:"Quest reward",estimated:1},{questOnly:true}),false);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},questItems,planProf,{"敏捷":1},{questOnly:true}).total,30);
const qr=questReview({id:"spec-2"},questItems,planProf,{"敏捷":1});
assert.equal(qr.total,4);assert.equal(qr.recorded,3);
const chestQuest=qr.groups.find(g=>g.position==="胸部");
assert.deepEqual(chestQuest.ranked.map(x=>[x.item.id,x.rank,x.gap]),[[501,1,0],[503,3,20]]);
assert.equal(chestQuest.unranked[0].id,505);
assert.equal(qr.groups.find(g=>g.position==="飾品").unranked[0].id,504);
assert.equal(questReview({id:"spec-2"},questItems,planProf,{}).groups.find(g=>g.position==="胸部").rankedCount,0);
const questWeapon={id:507,item_class:"Weapon",slot:"One-Hand",subclass:"Dagger",quality:3,source_summary:"Quest reward",dps:40};
const questWeaponBad={...questWeapon,id:508,dps:100,dps_approx:1};
const qrWeapons=questReview({id:"spec-10"},[questWeapon,questWeaponBad],rogue,{"武器DPS":1});
assert.equal(qrWeapons.total,2);
assert.equal(expansion.catalogRankableWeights({"武器DPS":1}),true);
assert.equal(expansion.catalogRankableWeights({"命中機率":1}),false);
assert.equal(expansion.catalogPositionRankScore(questWeapon,"主手",{"主手DPS":2,"副手DPS":1}).total,80);
assert.equal(expansion.catalogPositionRankScore(questWeapon,"副手",{"主手DPS":2,"副手DPS":1}).total,40);
assert.equal(expansion.catalogPositionRankScore(questWeaponBad,"主手",{"武器DPS":1}).rankable,false);
assert.ok(expansion.catalogPositionCompare(expansion.catalogPositionRankScore(questWeapon,"主手",{"武器DPS":1}),expansion.catalogPositionRankScore(questWeaponBad,"主手",{"武器DPS":1}))<0);
assert.equal(questReview({id:"spec-2"},questItems,planProf,{"命中機率":1}).hasWeights,false);
for(const hand of ["主手","副手"]){const g=qrWeapons.groups.find(x=>x.position===hand);assert.equal(g.ranked[0].item.id,507);assert.equal(g.unranked[0].id,508);}
const mutuallyExclusive=[itemForPlan(13965,"Trinket","Miscellaneous",20,{source_summary:"Quest reward"}),itemForPlan(13966,"Trinket","Miscellaneous",19,{source_summary:"Quest reward"}),itemForPlan(13968,"Trinket","Miscellaneous",18,{source_summary:"Quest reward"}),itemForPlan(509,"Trinket","Miscellaneous",10)];
assert.deepEqual(expansion.catalogArmorPlan({id:"spec-2"},mutuallyExclusive,planProf,{"敏捷":1}).groups.find(g=>g.slot==="飾品").picks.map(x=>x.item.id),[13965,509]);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},mutuallyExclusive,planProf,{"敏捷":1},{questOnly:true}).filled,1);
console.log("PASS: quest source overlap, low-quality BiS contenders, all-source position ranks, unknown effects and weapon hand gates");

console.log("PASS: catalog armor plan honors cross-armor, distinct ring IDs, quality, source evidence and score limitations");

// Full catalog weapons: exact DPS, distinct IDs, main/off restrictions and shield requirements.
const wp={Warrior:{armor:{Plate:40,Shield:1},weapons:["One-Handed Sword","Two-Handed Sword"]},Rogue:{armor:{Leather:1},weapons:["Dagger"]}};
const weaponForPlan=(id,slot,subclass,dps,extra={})=>({id,slot,subclass,dps,item_class:"Weapon",quality:3,source_summary:"World drop",...extra});
const wpItems=[weaponForPlan(201,"One-Hand","One-Handed Sword",50),weaponForPlan(202,"One-Hand","One-Handed Sword",40),weaponForPlan(203,"Main Hand","One-Handed Sword",45),weaponForPlan(204,"Two-Hand","Two-Handed Sword",70),weaponForPlan(205,"One-Hand","One-Handed Sword",100,{dps_approx:1}),{id:206,slot:"Shield",subclass:"Shield",item_class:"Armor",armor:100,source_summary:"Vendor",quality:3}];
const dualPlan=expansion.catalogWeaponPlan({id:"spec-2"},wpItems,wp,{"主手DPS":2,"副手DPS":1});
assert.deepEqual(dualPlan.melee.picks.map(p=>p.item.id),[201,202]);assert.equal(dualPlan.total,140);
assert.equal(expansion.catalogWeaponPlan({id:"spec-1"},wpItems,wp,{"雙手DPS":1}).melee.picks[0].item.id,204);
const shieldPlan=expansion.catalogWeaponPlan({id:"spec-3"},wpItems,wp,{"主手DPS":1,"護甲":1});
assert.equal(shieldPlan.melee.kind,"主手＋盾牌");assert.deepEqual(shieldPlan.melee.picks.map(p=>p.item.id),[201,206]);assert.equal(shieldPlan.total,150);
assert.equal(expansion.catalogWeaponPlan({id:"spec-3"},wpItems.filter(x=>x.id!==206),wp,{"主手DPS":1}).melee,null);
assert.equal(expansion.catalogWeaponScore(wpItems[5],"副手",{"武器DPS":5,"護甲":1}).total,100);
assert.equal(expansion.catalogWeaponScore(wpItems[4],"主手",{"武器DPS":1}).incomplete,true);
for(const bad of [true,[],[50],{},null,"0x40","1e2","-42","50 DPS",""]){assert.equal(expansion.catalogWeaponScore({...wpItems[0],dps:bad},"主手",{"武器DPS":1}).incomplete,true);}
assert.equal(expansion.catalogWeaponScore({...wpItems[0],dps:"50.5"},"主手",{"武器DPS":2}).total,101);
assert.equal(expansion.catalogWeaponPlan({id:"spec-10"},[weaponForPlan(211,"One-Hand","Dagger",50)],wp,{"武器DPS":1}).melee,null);
console.log("PASS: full catalog weapon configurations and hand-specific DPS");

const checkpointFixture={lastCheck:{at:"2026-11-27T12:00:00Z",status:"partial",regions:{us:{read:10,attempted:10},eu:{read:0,attempted:3}}}};
assert.ok(officialMerge.blueCheckpointText(checkpointFixture,Date.parse("2026-11-27T12:10:00Z")).includes("部分抽查未成功"));
assert.ok(officialMerge.blueCheckpointText(checkpointFixture,Date.parse("2026-11-27T20:00:00Z")).includes("紀錄已逾7小時"));
assert.ok(officialMerge.blueCheckpointText({}).includes("尚無已發布的抓取紀錄"));
console.log("PASS: blue-post checkpoint and stale status display");

const tagged={...incoming,classMentions:["druid","mage","invalid"]};
assert.equal(officialMerge.liveClassPosts("spec-28",[tagged]).length,1);
assert.equal(officialMerge.liveClassPosts("spec-19",[tagged]).length,1);
assert.equal(officialMerge.liveClassPosts("spec-1",[tagged]).length,0);
assert.equal(officialMerge.liveClassPosts("spec-29",[tagged]).length,0);
assert.deepEqual(officialMerge.blueClassLabels(tagged),["法師","德魯伊"]);
assert.equal(officialMerge.liveClassPosts("spec-28",[{...tagged,url:"https://untrusted.example"}]).length,0);
console.log("PASS: tentative live notice class mapping and trusted sources");

// Exact additive set constraint across slots; two rings cannot reuse the same item ID.
const setItems=[itemForPlan(301,"Head","Plate",30),itemForPlan(302,"Head","Leather",20,{item_set:"Example Set"}),itemForPlan(303,"Chest","Plate",50),itemForPlan(304,"Chest","Leather",25,{item_set:"Example Set"}),itemForPlan(305,"Finger","Miscellaneous",15),itemForPlan(306,"Finger","Miscellaneous",12,{item_set:"Example Set"}),itemForPlan(306,"Finger","Miscellaneous",12,{item_set:"Example Set"}),itemForPlan(307,"Finger","Miscellaneous",0,{item_set:"Example Set"}),itemForPlan(308,"Shoulder","Plate",99,{item_set:"Example Set",estimated:1})];
const setPools=expansion.catalogSetPools({id:"spec-2"},setItems,planProf,{"敏捷":1});
assert.deepEqual(expansion.catalogSetOptions(setPools),[["Example Set",4]]);
const twoSet=expansion.catalogSetAlternative(setPools,"Example Set",2);
assert.equal(twoSet.total,97);assert.deepEqual(expansion.catalogSetCounts(twoSet.picks),[["Example Set",2]]);
const fourSet=expansion.catalogSetAlternative(setPools,"Example Set",4);
assert.equal(fourSet.total,57);assert.equal(new Set(fourSet.picks.map(p=>p.item.id)).size,4);
assert.equal(expansion.catalogSetAlternative(setPools,"Example Set",5),null);
assert.deepEqual(expansion.catalogSetOptions(expansion.catalogSetPools({id:"spec-2"},setItems,planProf,{"敏捷":1},{excludeEffects:true})),[]);
console.log("PASS: exact armor set constraints, zero-stat set pieces, duplicate ID handling and trade-off scores");

// Net effect is incremental versus the baseline, not the total set bonus.
assert.deepEqual(expansion.catalogSetTradeoff(107,97),{gap:10,required:10,net:null});
assert.deepEqual(expansion.catalogSetTradeoff(107,97,12),{gap:10,required:10,net:2});
assert.deepEqual(expansion.catalogSetTradeoff(107,97,-5),{gap:10,required:10,net:-15});
assert.equal(expansion.catalogSetTradeoff(Infinity,97,12),null);
const exportText=expansion.catalogPlanText({spec:"狂暴",build:"dual",version:"1.60",source:"test",filter:"不限品質",label:"測試",total:97,omitted:["命中機率"]},[{slot:"頭部",name:"測試\n頭盔",item:{id:302,source_summary:"World drop"},score:{total:20}}]);
assert.ok(exportText.includes("非實戰BiS"));assert.ok(exportText.includes("頭部｜測試 頭盔｜ID 302｜20.00｜World drop"));assert.ok(exportText.includes("未計權重：命中機率"));
console.log("PASS: net set benefit comparison and shareable gear plan export");

const auditHelpers=new Function(section("function questChoiceGroup(","function questSourceText(")+section("function auditSlotOrder(","function audit(")+";return {auditSlotOrder,auditMatches};")();
assert.deepEqual(["遠程武器","頭部","副手","主手","戒指"].sort((a,b)=>auditHelpers.auditSlotOrder(a)-auditHelpers.auditSlotOrder(b)),["頭部","戒指","主手","副手","遠程武器"]);
assert.equal(auditHelpers.auditMatches({name:"Example",id:123,stats:{"敏捷":20},wm:{"武器DPS":10}},"主手",["敏捷","123"]),true);
assert.equal(auditHelpers.auditMatches({name:"Example",stats:{"敏捷":20}},"主手",["智力"]),false);
console.log("PASS: ordered equipment slots and multi-term stat search");

const iconHelper=new Function(section("function itemIconURL(","let itemIconPromise=")+";return itemIconURL;")();
const iconFixture={build:"1.60.1.71139",items:{"19323":"inv_mace_01","2":"../bad","3":"https://example.com/x"}};
assert.equal(iconHelper(iconFixture,19323),"https://wow.zamimg.com/images/wow/icons/medium/inv_mace_01.jpg");
assert.equal(iconHelper(iconFixture,2),"");assert.equal(iconHelper(iconFixture,3),"");assert.equal(iconHelper(iconFixture,999),"");
assert.equal(iconHelper({...iconFixture,build:"other"},19323),"");
console.log("PASS: item icon URL validation and exact version matching");

const coverageHelper=new Function(section("function itemIconURL(","function auditSlotOrder(")+";return candidateDataCoverage;")();
const localeFixture={build:"1.60.1.71139",items:{"19323":"測試名稱","2":"English"}};
assert.deepEqual(coverageHelper([19323,"19323",2,3,"invalid"],localeFixture,iconFixture),{total:3,localized:1,icons:1});
assert.deepEqual(coverageHelper([19323],{...localeFixture,build:"other"},null),{total:1,localized:null,icons:null});
console.log("PASS: distinct candidate IDs, version-aware localized name and icon coverage");

assert.equal(expansion.catalogSlotCheck({slot:"副手",type:"盾牌"},{slot:"One-Hand"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"副手",type:"匕首"},{slot:"Shield"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"副手",type:"持有型副手"},{slot:"Held In Off-hand"}),true);
assert.equal(expansion.catalogSlotCheck({slot:"聖物",type:"塑像"},{slot:"Ranged"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"遠程",type:"弓"},{slot:"Relic"}),false);
assert.equal(expansion.catalogSlotCheck({slot:"雙手武器"},{slot:"Two-Hand"}),true);
assert.equal(expansion.candidateCatalogPosition({slot:"副手",type:"匕首"},{slot:"One-Hand"}),"副手");
assert.equal(expansion.candidateCatalogPosition({slot:"主手",type:"雙手錘"},{slot:"Two-Hand"}),"雙手武器");
assert.equal(expansion.catalogHasSpecial({effects:[],other_stats:{},item_set:" "}),false);
assert.equal(expansion.catalogHasSpecial({effects:[""],other_stats:"[]"}),false);
assert.equal(expansion.catalogHasSpecial({effects:["Equip: effect"]}),true);
assert.equal(expansion.catalogHasSpecial({item_set:"Set"}),true);
console.log("PASS: strict weapon slot reconciliation and empty effect handling");

const feralWeights={"敏捷":1,"武器DPS":10,"雙手DPS":2};
assert.deepEqual(expansion.effectiveGearWeights("spec-26",feralWeights),feralWeights);
assert.deepEqual(expansion.effectiveGearWeights("spec-27",feralWeights),feralWeights);
assert.deepEqual(expansion.effectiveGearWeights("spec-28",feralWeights),{"敏捷":1});
assert.deepEqual(expansion.omittedFeralWeights("spec-26",{...feralWeights,"副手DPS":1,"遠程DPS":2}),["副手DPS","遠程DPS"]);
assert.deepEqual(expansion.effectiveGearWeights("spec-26",{...feralWeights,"副手DPS":1,"遠程DPS":2}),feralWeights);
const feralWeapons=[{...weaponForPlan(501,"Two-Hand","Two-Handed Mace",100),agility:1},{...weaponForPlan(502,"Two-Hand","Two-Handed Mace",10),agility:20}];
const feralProf={Druid:{armor:{Leather:1},weapons:["Two-Handed Mace"]}};
assert.equal(expansion.catalogWeaponPlan({id:"spec-26"},feralWeapons,feralProf,feralWeights).melee.picks[0].item.id,501);
assert.equal(expansion.catalogWeaponPlan({id:"spec-27"},feralWeapons,feralProf,{"武器DPS":1}).melee.picks[0].item.id,501);
assert.equal(expansion.feralDpsReady("spec-26",{"敏捷":1}),false);
assert.equal(expansion.feralDpsReady("spec-26",{"主手DPS":1}),false);
assert.equal(expansion.feralDpsReady("spec-26",{"武器DPS":1}),true);
assert.equal(expansion.catalogWeaponPlan({id:"spec-26"},feralWeapons,feralProf,{"敏捷":1}).melee,null);
assert.equal(expansion.catalogPositionRankScore(feralWeapons[0],"雙手武器",{"敏捷":1},"spec-26").rankable,false);
assert.equal(expansion.catalogPositionRankScore(feralWeapons[0],"雙手武器",{"武器DPS":1},"spec-26").rankable,true);
assert.equal(expansion.catalogPositionRankScore(feralWeapons[0],"雙手武器",{"敏捷":1},"spec-1").rankable,true);
console.log("PASS: official Forever form weapon DPS included for cat and bear, no off-hand/ranged damage");
const reasons=new Function(section("const bisReasons=","const bluePosts=")+section("const bisReviewSources=","function audit(")+";return {bisItemReason,bisReviewSources};")();
for(let i=1;i<=28;i++){const reason=reasons.bisItemReason("spec-"+i,{id:"999999",stats:{"敏捷":10}});assert.ok(reason.reason.includes("敏捷 10"));assert.ok(reason.status.includes("非單件實測"));}
assert.ok(reasons.bisItemReason("spec-26",{id:19323}).reason.includes("56.5"));
assert.equal(reasons.bisItemReason("spec-26",{id:19323}).refs.length,2);
assert.ok(reasons.bisItemReason("spec-27",{id:18531}).reason.includes("護甲"));
assert.ok(reasons.bisItemReason("spec-11",{id:871}).reason.includes("觸發"));
console.log("PASS: recommendation reasons for every spec and cited weapon alternatives");
for(let i=1;i<=28;i++){const p=expansion.weaponHandProfile("spec-"+i);assert.ok(p&&p.slice(0,4).every(x=>typeof x==="string"&&x.length>0));}
assert.equal(expansion.weaponHandProfile("spec-29"),null);
for(const i of [4,13,14,15,16,18,19,20,21,22,23,24,25,28])assert.deepEqual(expansion.effectiveGearWeights("spec-"+i,{"法術能量":2,"武器DPS":1,"主手DPS":2,"副手DPS":3,"雙手DPS":4,"遠程DPS":5}),{"法術能量":2});
for(const i of [7,8]){assert.deepEqual(expansion.effectiveGearWeights("spec-"+i,{"武器DPS":2,"敏捷":1}),{"敏捷":1,"遠程DPS":2});assert.deepEqual(expansion.effectiveGearWeights("spec-"+i,{"主手DPS":3,"遠程DPS":2}),{"遠程DPS":2});}
assert.deepEqual(expansion.effectiveGearWeights("spec-2",{"武器DPS":2}),{"主手DPS":2,"副手DPS":2});
// Explicit build EP mapping cannot depend on the currently selected UI build.
const furyDualEP={spec:"spec-2",variant:"fury",panelWeights:{"力量":2},rawStats:{HitRating:1},rawPseudo:{MainHandDps:3,OffHandDps:1.5}};
const furyTwoEP={spec:"spec-2",variant:"fury2h",panelWeights:{"力量":2},rawStats:{HitRating:1},rawPseudo:{MainHandDps:5,OffHandDps:9}};
assert.deepEqual(expansion.catalogEpWeights("spec-2","fury_twohand",furyTwoEP),{"力量":2,"命中等級":1,"雙手DPS":5});
assert.equal(expansion.catalogEpWeights("spec-2","dual",furyTwoEP),null);
assert.equal(expansion.catalogEpWeights("spec-2","fury_twohand",furyDualEP),null);
const furyProf={Warrior:{armor:{Plate:40,Shield:1},weapons:["One-Handed Sword","Two-Handed Sword"]}};
const furyItems=[{id:99101,slot:"Main Hand",subclass:"One-Handed Sword",dps:100,item_class:"Weapon",quality:3,source_summary:"World drop"},{id:99102,slot:"Off Hand",subclass:"One-Handed Sword",dps:100,item_class:"Weapon",quality:3,source_summary:"World drop"},{id:99103,slot:"Two-Hand",subclass:"Two-Handed Sword",dps:30,item_class:"Weapon",quality:3,source_summary:"World drop"},{id:99104,slot:"Two-Hand",subclass:"Two-Handed Sword",dps:45,item_class:"Weapon",quality:3,source_summary:"World drop"}];
try{
 expansion.buildChoice["spec-2"]="fury_twohand";
 assert.deepEqual(expansion.effectiveGearWeights("spec-2",{"武器DPS":2}),{"雙手DPS":2});
 assert.deepEqual(expansion.effectiveGearWeights("spec-2",{"雙手DPS":5,"主手DPS":9,"副手DPS":9}),{"雙手DPS":5});
 assert.deepEqual(expansion.catalogEpWeights("spec-2","dual",furyDualEP),{"力量":2,"命中等級":1,"主手DPS":3,"副手DPS":1.5});
 assert.equal(expansion.gearCatalogEligible({id:"spec-2"},furyItems[0],furyProf,"主手"),false);
 assert.equal(expansion.gearCatalogEligible({id:"spec-2"},furyItems[1],furyProf,"副手"),false);
 const twoPlan=expansion.catalogWeaponPlan({id:"spec-2"},furyItems,furyProf,{"雙手DPS":5});
 assert.equal(twoPlan.melee.kind,"雙手武器");assert.equal(twoPlan.melee.picks[0].item.id,99104);assert.equal(twoPlan.total,225);
 assert.equal(expansion.catalogWeaponPlan({id:"spec-2"},furyItems.slice(0,2),furyProf,{"雙手DPS":5}).melee,null);
}finally{delete expansion.buildChoice["spec-2"];}
assert.deepEqual(expansion.catalogWeaponPlan({id:"spec-2"},furyItems,furyProf,{"主手DPS":3,"副手DPS":1.5}).melee.picks.map(p=>p.item.id),[99101,99102]);
console.log("PASS: separate two-handed Fury EP, build restrictions and independent ranking");

assert.deepEqual(expansion.effectiveGearWeights("spec-17",{"武器DPS":2,"副手DPS":3}),{});
assert.deepEqual(expansion.effectiveGearWeights("spec-3",{"武器DPS":1}),{"主手DPS":1});
assert.ok(expansion.omittedRoleWeaponWeights("spec-15",{"武器DPS":2}).includes("武器DPS"));
console.log("PASS: all 28 weapon profiles and role-specific weapon weight mapping");

const sourceItems=[itemForPlan(601,"Head","Plate",50,{required_reputation:"Frostwolf - Exalted",source_summary:"Vendor"}),itemForPlan(602,"Head","Leather",20,{bonding:"Binds when equipped"}),itemForPlan(603,"Head","Plate",30,{bonding:"Binds when picked up"})];
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},sourceItems,planProf,{"敏捷":1}).total,50);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},sourceItems,planProf,{"敏捷":1},{excludeReputation:true}).total,30);
assert.equal(expansion.catalogArmorPlan({id:"spec-2"},sourceItems,planProf,{"敏捷":1},{boeOnly:true}).total,20);
assert.equal(expansion.catalogPlanSourceAllowed({source_summary:"World drop",estimated:1},{boeOnly:true}),false);
assert.equal(expansion.catalogPlanSourceAllowed({source_summary:"Reputation vendor"},{excludeReputation:true}),false);
assert.equal(expansion.catalogPlanSourceAllowed({source_summary:"Drop",bonding:"Binds when picked up"},{boeOnly:true}),false);
console.log("PASS: source constraints for reputation and BoE equipment plans");

const weaponDisplay=new Function(section("function questChoiceGroup(","function questSourceText(")+section("function auditSlotOrder(","function audit(")+";return {auditWeaponGroups,auditWeaponVisible,auditWeaponPreference,auditOtherWeaponMatches,auditEquipmentSlots,auditEquipmentChoices};")();
const mixedSlots=[{name:"頭部",items:[{id:1,type:"布甲"}]},{name:"主手",items:[{id:2,type:"法杖"},{id:3,type:"單手錘"}]},{name:"雙手武器",items:[{id:2,type:"法杖"}]},{name:"副手物品",items:[{id:4,type:"持有型副手"}]},{name:"遠程武器",items:[{id:5,type:"魔杖"}]}];
const partition=weaponDisplay.auditWeaponGroups(mixedSlots);
assert.deepEqual(partition.modes,["two","one"]);
const twoSlots=weaponDisplay.auditWeaponVisible(partition,"two"),oneSlots=weaponDisplay.auditWeaponVisible(partition,"one");
assert.deepEqual(twoSlots.map(s=>s.name),["頭部","雙手武器","遠程武器"]);
assert.deepEqual(oneSlots.map(s=>s.name),["頭部","主手武器","副手物品","遠程武器"]);
assert.deepEqual(twoSlots.flatMap(s=>s.items.map(x=>x.id)),[1,2,5]);
assert.deepEqual(oneSlots.flatMap(s=>s.items.map(x=>x.id)),[1,3,4,5]);
assert.deepEqual(weaponDisplay.auditWeaponGroups([{name:"雙手武器",items:[{id:1,type:"法杖"}]},{name:"副手",items:[]}]).modes,["two"]);
console.log("PASS: exclusive two-hand and one-hand/offhand display groups, dedup and ranged preservation");

assert.equal(weaponDisplay.auditWeaponPreference(["two","one"],"one"),"one");
assert.equal(weaponDisplay.auditWeaponPreference(["two"],"one"),"two");
assert.equal(weaponDisplay.auditWeaponPreference([],"one"),"");
assert.deepEqual(weaponDisplay.auditOtherWeaponMatches(partition,"two",x=>x.id===4),{mode:"one",count:1});
assert.deepEqual(weaponDisplay.auditOtherWeaponMatches(partition,"one",x=>x.id===2),{mode:"two",count:1});
const sortedPartition=weaponDisplay.auditWeaponGroups([{name:"主手",items:[{id:1,type:"法杖",rank:9}]},{name:"雙手武器",items:[{id:2,type:"法杖",rank:1}]}],(a,b)=>a.rank-b.rank);
assert.equal(sortedPartition.groups.two[0].id,2);
assert.equal(expansion.catalogWeaponPlan({id:"spec-1"},wpItems,wp,{"雙手DPS":1},{weaponMode:"one"}).melee,null);
assert.equal(expansion.catalogWeaponPlan({id:"spec-2"},wpItems,wp,{"主手DPS":2,"副手DPS":1},{weaponMode:"two"}).melee,null);
console.log("PASS: weapon mode preference, hidden-mode search, merged rank and illegal configuration exclusion");

const prepHelpers=new Function(section("function parseRecipeMaterials(","function material(")+";return {parseRecipeMaterials,recipeMaterialTotals,recipeShoppingRows,recipeSearchMatches};")();
assert.deepEqual(prepHelpers.recipeMaterialTotals([{recipe:{name:"A",mat:"夢葉草 × 2；水晶瓶×1\n夢葉草×1"},count:3}]).totals.sort(),[["夢葉草",9],["水晶瓶",3]].sort());
assert.equal(prepHelpers.recipeMaterialTotals([{recipe:{name:"缺資料",mat:""},count:1}]).unknown.length,1);
assert.equal(prepHelpers.parseRecipeMaterials("夢葉草×0、材料×2.5、材料×9007199254740992").filter(x=>x.qty===null).length,3);
assert.deepEqual(prepHelpers.recipeShoppingRows([["草",10],["瓶",2],["石",5]],{"草":4,"瓶":10,"石":-3}).map(x=>x.remaining),[6,0,5]);
assert.equal(prepHelpers.recipeSearchMatches({name:"測試配方",mat:"Dreamfoil×2",where:"商人"},"夢葉草 商人",v=>v.replace("Dreamfoil","夢葉草")),true);
assert.equal(prepHelpers.recipeSearchMatches({name:"測試",mat:"夢葉草×2"},"夢葉草 商人"),false);
console.log("PASS: recipe quantities, missing materials, owned inventory, multilingual multi-term search");

const paper=weaponDisplay.auditWeaponGroups([...mixedSlots,{name:"戒指",items:[{id:6},{id:7},{id:6}]},{name:"指環",items:[{id:8}]},{name:"飾品",items:[{id:9}]},{name:"聖物",items:[{id:10}]}]);
const paperTwo=weaponDisplay.auditEquipmentSlots(paper,"two"),paperOne=weaponDisplay.auditEquipmentSlots(paper,"one");
assert.equal(paperTwo.length,16);
assert.equal(paperOne.length,17);
assert.deepEqual(paperTwo.filter(x=>x.group==="戒指").map(x=>x.name),["戒指 1","戒指 2"]);
assert.deepEqual(paperTwo.filter(x=>x.group==="飾品").map(x=>x.name),["飾品 1","飾品 2"]);
assert.equal(paperTwo.filter(x=>x.group==="遠程／聖物").length,1);
assert.equal(paperTwo.find(x=>x.group==="遠程／聖物").items.length,2);
assert.ok(!paperTwo.some(x=>/副手|主手/.test(x.name)));
const picks=weaponDisplay.auditEquipmentChoices(paperTwo);
assert.deepEqual(picks.filter(x=>x.group==="戒指").map(x=>x.featured.id),[6,7]);
assert.deepEqual(picks.filter(x=>x.group==="飾品").map(x=>x.featured?.id||null),[9,null]);
assert.equal(new Set(picks.filter(x=>x.featured).map(x=>x.featured.id)).size,picks.filter(x=>x.featured).length);
assert.equal(weaponDisplay.auditEquipmentChoices(paperTwo,x=>x.id===6).filter(x=>x.featured).length,1);
const questTrinkets=[{id:13965},{id:13966},{id:13968},{id:509}];
const questFeatured=weaponDisplay.auditEquipmentChoices([{name:"飾品1",items:questTrinkets},{name:"飾品2",items:questTrinkets}]);
assert.deepEqual(questFeatured.map(x=>x.featured.id),[13965,509]);

assert.equal(coverage(paperTwo.map(x=>x.items),{"6":true,"7":true,"9":true}).have,3);
const jewelryExport=expansion.catalogPlanText({total:10},[1,2].map(id=>({slot:"飾品",item:{id,name:"測試"},score:{total:5}})));
assert.ok(jewelryExport.includes("飾品 1｜")&&jewelryExport.includes("飾品 2｜"));
console.log("PASS: 16/17 physical battle positions, two rings and trinkets, shared ranged/relic, no repeated featured IDs and numbered export");

const combat=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const combatPaths=","function combatLab(")+";return {combatEngineURL,simulatePriority,combatBestPriority,combatResult,combatPresetCases,combatTimelineText,combatPresetCommit,combatPhaseMetrics,combatDurationSweep,combatTimingSweep,combatSkillStats,combatNativeGroups,combatTargetSweep,combatObjective,combatCoverage,combatRole,combatMetric,combatEquipmentSpec,combatApplyEquipment,combatRequestPath,combatReadJSON,combatNativeActions,combatEquipmentRows,combatPlanEquipment,combatGearTrial,combatEquipmentDiff,combatScenarioRequest,combatResultPlayers,combatResultDelta,combatSnapshotValid,combatFailureLabel,combatGuildScenario,combatGuildKill,combatNativeTargetRows,combatGuildBatch,combatGuildCoverage,combatSetPlanPair,combatSetPairValidate,combatSetPairBatch,combatSetQueueValidate,combatSetQueueAdd,combatSetQueueBatch};")();
for(let i=1;i<=28;i++)assert.match(combat.combatEngineURL("spec-"+i),/^https:\/\/www\.wowsims\.com\/forever\//);
assert.equal(combat.combatEngineURL("spec-26"),"https://www.wowsims.com/forever/druid/feralcat/");
assert.equal(combat.combatEngineURL("spec-27"),"https://www.wowsims.com/forever/druid/feralbear/");
assert.equal(combat.combatEngineURL("spec-29"),null);
const demo={duration:6,gcd:1,cap:100,initial:100,regen:0,skills:[{name:"A",cost:40,gain:0,cd:2,cast:0,damage:100,threat:100},{name:"B",cost:10,gain:0,cd:0,cast:0,damage:20,threat:150}]};
const first=combat.simulatePriority(demo),last=combat.simulatePriority(demo,true);
assert.deepEqual(first.events.map(e=>e.name),["A","B","A","B"]);
assert.deepEqual(first.events.map(e=>e.time),[0,1,2,3]);
assert.equal(first.totals.damage,240);
assert.equal(last.totals.threat,900);
assert.equal(combat.combatBestPriority(demo,"damage").order[0],"A");
assert.equal(combat.combatBestPriority(demo,"threat").order[0],"B");
assert.equal(combat.combatBestPriority(demo,"damage").count,2);
assert.throws(()=>combat.simulatePriority({...demo,initial:101}));
assert.throws(()=>combat.simulatePriority({...demo,skills:[demo.skills[0],demo.skills[0]]}));
assert.throws(()=>combat.simulatePriority({...demo,skills:[{...demo.skills[0],damage:NaN}]}));
const longCast=combat.simulatePriority({...demo,duration:1,skills:[{...demo.skills[0],cast:2}]});
assert.equal(longCast.events.length,0);
const result=combat.combatResult({iterationsDone:1000,avgIterationDuration:180,raidMetrics:{parties:[{players:[{name:"test",dps:{avg:500},threat:{avg:700}}]}]}});
assert.equal(result.dps,500);assert.equal(result.tps,700);assert.equal(result.hps,null);
assert.throws(()=>combat.combatResult({iterationsDone:100,raidMetrics:{parties:[{players:[{dps:{avg:1}},{dps:{avg:2}}]}]}}));
assert.equal(combat.combatResult({iterations:1000,duration:180,dps:{mean:123},timeline:[{timeMs:-1500,label:"prepull"}]}).logs,"-1.500s ｜ prepull");
assert.equal(combat.combatTimelineText([{timeMs:0,label:"A"},{timeMs:1250,label:"B"}]),"0.000s ｜ A\n1.250s ｜ B");
const native={format:1,release:"v1.0.12",commit:combat.combatPresetCommit,cases:[{spec:"spec-7",label:"fixture",dps:10,duration:180,iterations:1000,timeline:[{timeMs:0,label:"test"}],settings:"ui/specs/hunter/dps/builds/bm.siml",apl:"ui/specs/hunter/dps/apls/turret_hawk.apl.siml"}]};
assert.equal(combat.combatPresetCases(native,"spec-7").length,1);
assert.equal(combat.combatPresetCases(native,"spec-8").length,0);
assert.equal(combat.combatPresetCases({...native,commit:"old"},"spec-7").length,0);
console.log("PASS: all 28 engine routes, bounded priority scheduling, resource exhaustion, objective optimization and real result format validation");


// Time-limited skill usage and pooling, exact encounter end, and phase conservation.
const timedSkill={name:"Timed",cost:20,gain:0,cd:0,cast:1,damage:100,threat:150};
const timedBase={duration:10,gcd:1,cap:100,initial:100,regen:0,skills:[timedSkill]};
const pooled=combat.simulatePriority({...timedBase,skills:[{...timedSkill,earliest:2,latest:4,reserve:60}]});
assert.equal(pooled.events.length,2);
assert.ok(pooled.events[0].time>=2-1e-8);
assert.equal(pooled.events[1].after,60);
assert.throws(()=>combat.simulatePriority({...timedBase,skills:[{...timedSkill,earliest:5,latest:2}]}));
assert.throws(()=>combat.simulatePriority({...timedBase,skills:[{...timedSkill,reserve:101}]}));
const onBoundary=combat.simulatePriority({...timedBase,duration:1});
assert.equal(onBoundary.events.length,1);
assert.equal(onBoundary.events[0].finish,1);
const phaseRun=combat.simulatePriority({...timedBase,duration:40,regen:100});
const phases=combat.combatPhaseMetrics(phaseRun);
assert.equal(phases.length,3);
assert.equal(phases.reduce((a,p)=>a+p.count,0),phaseRun.events.length);
for(const metric of ["damage","threat","healing"])assert.ok(Math.abs(phases.reduce((a,p)=>a+p[metric]*(p.end-p.start),0)-phaseRun.totals[metric])<1e-6);
assert.ok(phaseRun.wasted>0);
const invalidMetrics={iterationsDone:20,raidMetrics:{parties:[{players:[{dps:{avg:10},threat:{avg:-5},chanceOfDeath:4}]}]}};
const sanitized=combat.combatResult(invalidMetrics);
assert.equal(sanitized.dps,10);assert.equal(sanitized.tps,null);assert.equal(sanitized.death,null);
assert.throws(()=>combat.combatResult({...invalidMetrics,error:{type:"Error"}}));
assert.throws(()=>combat.combatResult({...invalidMetrics,raidMetrics:{parties:{}}}));
console.log("PASS: timed priorities, resource pooling, encounter boundary, phase conservation, overcap and invalid metric handling");


// Exact event boundaries, encounter length sweeps and delayed opening comparisons.
const thresholdSkill={name:"Threshold",cost:10,gain:0,cd:0,cast:0,damage:100,threat:20};
const thresholdBase={duration:10,gcd:1,cap:100,initial:0,regen:3,skills:[thresholdSkill]};
const thresholdResult=combat.simulatePriority(thresholdBase);
assert.ok(Math.abs(thresholdResult.events[0].time-10/3)<1e-8);
assert.equal(combat.simulatePriority({...thresholdBase,initial:100,skills:[{...thresholdSkill,earliest:1.037}]}).events[0].time,1.037);
assert.equal(combat.simulatePriority({...thresholdBase,regen:0}).events.length,0);
assert.equal(combat.simulatePriority({...thresholdBase,skills:[{...thresholdSkill,reserve:100}]}).events.length,0);
const durationRows=combat.combatDurationSweep(thresholdBase,"damage");
assert.deepEqual(durationRows.map(x=>x.duration),[30,60,120,180]);
assert.ok(durationRows.every(x=>x.best&&x.best.result.duration===x.duration));
assert.equal(combat.combatDurationSweep({...thresholdBase,skills:[{...thresholdSkill,earliest:45}]},"damage")[0].original.events.length,0);
const timingRows=combat.combatTimingSweep(thresholdBase,"Threshold","damage");
assert.deepEqual(timingRows.rows.map(x=>x.offset),[0,1,3,5]);
assert.ok(timingRows.best.result.rate.damage>=timingRows.baseline.rate.damage);
assert.throws(()=>combat.combatTimingSweep(thresholdBase,"missing","damage"));
assert.equal(combat.combatSkillStats(thresholdResult).reduce((sum,x)=>sum+x.damage,0),thresholdResult.totals.damage);
assert.equal(combat.combatEngineURL("x-26"),null);
assert.equal(combat.combatEngineURL("spec-026"),null);
console.log("PASS: exact resource thresholds, encounter length comparisons, opening delay grid and skill contribution");

const nativeGroups=combat.combatNativeGroups([{comparisonGroup:"30",dps:1},{comparisonGroup:"180",dps:100},{comparisonGroup:"30",dps:2},{dps:4}]);
assert.deepEqual(nativeGroups.map(x=>[x.label,x.rows.length]),[["30",2],["180",1]]);
assert.equal(combat.combatNativeGroups([{comparisonGroup:" ",dps:10}]).length,0);
console.log("PASS: native results remain grouped by explicit encounter; unknown groups excluded");


// Multi-target damage and threat, healing not duplicated, bounded buff intervals, shared cooldown.
const aoeSkill={name:"AoE",cost:0,gain:0,cd:0,cast:0,damage:10,threat:20,healing:5,targetCap:2};
const aoeBase={duration:3,gcd:1,cap:100,initial:100,regen:0,targets:3,skills:[aoeSkill]};
const aoeResult=combat.simulatePriority(aoeBase);
assert.equal(aoeResult.totals.damage,60);assert.equal(aoeResult.totals.threat,120);assert.equal(aoeResult.totals.healing,15);
assert.deepEqual(aoeResult.targetThreat,[60,60,0]);
assert.equal(combat.combatObjective(aoeResult,"threat","weakest"),0);
assert.equal(combat.combatObjective(aoeResult,"threat","total"),40);
const timedBuff=combat.simulatePriority({...aoeBase,buffs:[{name:"external",start:1,duration:1,damage:2}]});
assert.equal(timedBuff.totals.damage,80);
assert.deepEqual(timedBuff.events.map(x=>x.buffs),[[],["external"],[]]);
const buffSkill={...aoeSkill,name:"Buff",cd:10,damage:0,threat:0,healing:0,buff:{name:"active",duration:2,damage:2}};
const personalBuff=combat.simulatePriority({...aoeBase,skills:[buffSkill,aoeSkill]});
assert.equal(personalBuff.totals.damage,60);
assert.deepEqual(personalBuff.events.map(x=>x.buffs),[[],["active"],[]]);
const cooldownGroup=combat.simulatePriority({...aoeBase,duration:4,skills:[{...aoeSkill,cd:10,group:"g",groupCd:2},{...aoeSkill,name:"B",group:"g",groupCd:2}]});
assert.deepEqual(cooldownGroup.events.map(x=>x.time),[0,2]);
const single={...aoeSkill,name:"single",targetCap:1,threat:200};
const many={...aoeSkill,name:"many",targetCap:3,threat:30};
const targetCompare={...aoeBase,skills:[single,many]};
assert.equal(combat.combatBestPriority(targetCompare,"threat","total").order[0],"single");
assert.equal(combat.combatBestPriority(targetCompare,"threat","weakest").order[0],"many");
assert.deepEqual(combat.combatTargetSweep(aoeBase,"threat","weakest").map(x=>x.targets),[1,2,3,5,8]);
for(const invalid of [{targets:0},{targets:21},{targets:1.5},{buffs:[{name:"bad",start:0,duration:1,damage:4}]},{skills:[{...aoeSkill,targetCap:0}]},{skills:[{...aoeSkill,group:"g"}]}])assert.throws(()=>combat.simulatePriority({...aoeBase,...invalid}));
console.log("PASS: multi-target caps, per-target threat, minimum-target optimization, timed buffs, shared cooldown and invalid input");


// All roles are represented and raw native JSON cases need not have SIML timelines.
const nativeJson={spec:"spec-1",label:"fixture",dps:10,nativeMetrics:{dps:10},duration:180,iterations:1000,timeline:[],settings:"ui/specs/warrior/dps/gear_sets/prebis_arms.gear.json",apl:"ui/specs/warrior/dps/apls/arms.apl.json"};
const allCoverage=combat.combatCoverage({...native,cases:[nativeJson,null]});
assert.equal(allCoverage.length,28);
assert.equal(allCoverage.filter(x=>x.role==="dps").length,20);
assert.equal(allCoverage.filter(x=>x.role==="tank").length,3);
assert.equal(allCoverage.filter(x=>x.role==="heal").length,5);
assert.equal(allCoverage[0].count,1);
assert.equal(combat.combatMetric("spec-4"),"healing");
assert.equal(combat.combatMetric("spec-3"),"threat");
assert.equal(combat.combatMetric("spec-19"),"damage");
assert.equal(combat.combatPresetCases({...native,cases:[{...nativeJson,nativeMetrics:{dps:5}}]},"spec-1").length,0);
assert.equal(combat.combatPresetCases({...native,cases:[{...nativeJson,settings:"ui/specs/../private.json"}]},"spec-1").length,0);
const healSkill={name:"heal",cost:0,gain:0,cd:0,cast:0,damage:0,threat:0,healing:10};
const healBase={duration:3,gcd:1,cap:100,initial:100,regen:0,healingDemand:{initial:5,rate:2,bursts:[{time:1,amount:8}]},skills:[healSkill]};
const healed=combat.simulatePriority(healBase);
assert.equal(healed.healingDemand.effective,17);
assert.equal(healed.healingDemand.overheal,13);
assert.equal(healed.healingDemand.deficit,2);
assert.equal(healed.healingDemand.incoming,19);
assert.equal(healed.healingDemand.effective+healed.healingDemand.deficit,healed.healingDemand.incoming);
assert.equal(healed.healingDemand.effective+healed.healingDemand.overheal,healed.totals.healing);
const waitingHeal=combat.simulatePriority({...healBase,healingDemand:{rate:2},skills:[{...healSkill,healMin:3}]});
assert.equal(waitingHeal.events[0].time,1.5);
const burstHeal=combat.simulatePriority({...healBase,healingDemand:{bursts:[{time:1.2,amount:6}]},skills:[{...healSkill,healMin:4}]});
assert.equal(burstHeal.events[0].time,1.2);
assert.equal(combat.combatBestPriority({...healBase,skills:[healSkill,{...healSkill,name:"small",healing:2}]},"effective").order[0],"heal");
assert.throws(()=>combat.simulatePriority({...healBase,healingDemand:{rate:-1}}));
assert.throws(()=>combat.simulatePriority({...healBase,healingDemand:undefined,skills:[{...healSkill,healMin:4}]}));
console.log("PASS: all-spec coverage, role objective defaults, raw native JSON validation and effective healing conservation");


// Native equipment export uses 17 fixed protocol positions including empty offhand.
const gearExport=combat.combatEquipmentSpec([{name:"戒指 1",id:"101"},{name:"戒指 2",id:"102"},{name:"飾品 1",id:"103"},{name:"飾品 2",id:"104"},{name:"雙手武器",id:"105"},{name:"遠程／聖物",id:"106"}],"two");
assert.equal(gearExport.items.length,17);
assert.deepEqual(gearExport.items.slice(10),[{id:101},{id:102},{id:103},{id:104},{id:105},{},{id:106}]);
assert.throws(()=>combat.combatEquipmentSpec([{name:"雙手武器",id:"1"},{name:"副手物品",id:"2"}],"two"));
assert.throws(()=>combat.combatEquipmentSpec([{name:"戒指 1",id:"101"},{name:"戒指 2",id:"101"}],"one"));
assert.throws(()=>combat.combatEquipmentSpec([{name:"肩部",id:"-1"}],"one"));
assert.throws(()=>combat.combatEquipmentSpec([{name:"肩部",id:"1"},{name:"肩部",id:"2"}],"one"));
for(const modifier of [{enchant:"12"},{randomSuffix:"-15"},{enchant:true}])assert.throws(()=>combat.combatEquipmentSpec([{name:"頭部",id:"",...modifier}],"one"),/空裝備欄/);
assert.deepEqual(combat.combatEquipmentSpec([{name:"頭部",id:"",enchant:"0",randomSuffix:"0"}],"one").items[0],{});
const gearRequest={type:"SimTypeIndividual",raid:{parties:[{players:[{dpsWarrior:{},rotation:{type:"TypeAPL"},equipment:{items:Array.from({length:17},(_,i)=>i===10?{id:101,enchant:88,randomSuffix:9}:i===14?{id:333,enchant:77}:{})},talentsString:"fixture",consumables:{foodId:12}}]}]},encounter:{targets:[{}],duration:180},simOptions:{iterations:1000}};
const modifiedGear=combat.combatApplyEquipment(gearRequest,gearExport,"spec-1");
for(const bad of [false,[],{id:false},{id:""},{id:0,enchant:10},{randomSuffix:-15},{id:5,extra:1}]){
 const equip=JSON.parse(JSON.stringify(gearExport));equip.items[0]=bad;
 assert.throws(()=>combat.combatApplyEquipment(gearRequest,equip,"spec-1"));
}
for(const bad of [false,0,"",[]]){
 const req=JSON.parse(JSON.stringify(gearRequest));req.raid.parties[0].players.push(bad);
 assert.throws(()=>combat.combatApplyEquipment(req,gearExport,"spec-1"),/隊伍或角色格式/);
}
const badOld=JSON.parse(JSON.stringify(gearRequest));badOld.raid.parties[0].players[0].equipment.items[0]={id:0,enchant:1};
assert.throws(()=>combat.combatApplyEquipment(badOld,gearExport,"spec-1"),/附魔或詞綴/);
const player=modifiedGear.raid.parties[0].players[0];
assert.deepEqual(player.equipment.items[10],{id:101,enchant:88,randomSuffix:9});
assert.deepEqual(player.equipment.items[14],{id:105});
assert.deepEqual(player.equipment.items[15],{});
assert.equal(player.talentsString,"fixture");
assert.equal(player.consumables.foodId,12);
assert.equal(modifiedGear.encounter.duration,180);
assert.equal(gearRequest.raid.parties[0].players[0].equipment.items[14].id,333);
assert.deepEqual(combat.combatApplyEquipment(gearRequest,gearExport,"spec-1",false).raid.parties[0].players[0].equipment.items[10],{id:101});
assert.throws(()=>combat.combatApplyEquipment(gearRequest,gearExport,"spec-19"));
assert.throws(()=>combat.combatApplyEquipment({...gearRequest,type:"SimTypeRaid"},gearExport,"spec-1"));
const swapRequest=JSON.parse(JSON.stringify(gearRequest));swapRequest.raid.parties[0].players[0].enableItemSwap=true;
assert.throws(()=>combat.combatApplyEquipment(swapRequest,gearExport,"spec-1"));
assert.equal(combat.combatRequestPath("combat-requests/spec-1-0123456789abcdef.json","spec-1"),"combat-requests/spec-1-0123456789abcdef.json");
assert.equal(combat.combatRequestPath("combat-requests/spec-1-0123456789abcdef.json","spec-2"),null);
assert.equal(combat.combatRequestPath("../combat-requests/spec-1-0123456789abcdef.json","spec-1"),null);
const templateRules=new Function(section("const combatPaths=","function combatLab(")+";return {nativeTemplateSelection,nativeTemplateBuild,combatPresetCommit};")();
const furyTemplate=(label,hash)=>({spec:"spec-2",label,requestFile:"combat-requests/spec-2-"+hash+".json"});
const dualTemplate=furyTemplate("狂怒／雙持","1111111111111111"),twoTemplate=furyTemplate("狂怒／雙手","2222222222222222");
const templateSnapshot={commit:templateRules.combatPresetCommit,templates:[dualTemplate,twoTemplate]};
assert.equal(templateRules.nativeTemplateSelection(templateSnapshot,"spec-2","fury_twohand").defaultPath,twoTemplate.requestFile);
assert.equal(templateRules.nativeTemplateSelection(templateSnapshot,"spec-2","dual").defaultPath,dualTemplate.requestFile);
assert.equal(templateRules.nativeTemplateSelection(templateSnapshot,"spec-2","fury_dungeon").defaultPath,"");
assert.equal(templateRules.nativeTemplateSelection({...templateSnapshot,templates:[dualTemplate]},"spec-2","fury_twohand").defaultPath,"");
assert.equal(templateRules.nativeTemplateSelection({...templateSnapshot,templates:[dualTemplate,dualTemplate]},"spec-2","dual").defaultPath,"");
assert.equal(templateRules.nativeTemplateSelection({...templateSnapshot,commit:"old"},"spec-2","dual").rows.length,0);
assert.equal(templateRules.nativeTemplateSelection({...templateSnapshot,templates:[{...dualTemplate,requestFile:"../private.json"}]},"spec-2","dual").rows.length,0);
assert.equal(templateRules.nativeTemplateBuild("spec-9","生存／純近戰"),"melee");
assert.equal(templateRules.nativeTemplateBuild("spec-6","懲戒／神聖震擊"),"ret_shock");
assert.equal(templateRules.nativeTemplateBuild("spec-12","敏銳／出血"),"hemo");
assert.equal(templateRules.nativeTemplateBuild("spec-26","貓德測試範本"),null);
console.log("PASS: native template selection follows build, not first specialization entry");
assert.throws(()=>combat.combatReadJSON("not json"));
console.log("PASS: fixed 17-slot export, duplicate rejection, native request copy/enchants/spec guards and scoped paths");


const actionRows=[{owner:"角色",kind:"spellId",id:123,damage:30,threat:20},{owner:"寵物",kind:"spellId",id:456,damage:50,threat:10},{owner:"角色",kind:"itemId",id:789,damage:0,threat:100},{owner:"bad",kind:"spellId",id:0,damage:1000},null];
assert.deepEqual(combat.combatNativeActions(actionRows,"damage").map(x=>x.id),[456,123]);
assert.deepEqual(combat.combatNativeActions(actionRows,"threat").map(x=>x.id),[789,123,456]);
assert.equal(combat.combatNativeActions(actionRows,"healing").length,0);
assert.equal(combat.combatNativeActions(actionRows,"bad").length,0);
console.log("PASS: native action contribution filtering and role-specific ranking");


// Whole-catalog plans retain protocol order and modifier IDs; single-item swaps preserve baseline.
const wholePlan=combat.combatPlanEquipment([{slot:"戒指",item:{id:101}},{slot:"戒指",item:{id:102}},{slot:"飾品",item:{id:103}},{slot:"飾品",item:{id:104}}],[{position:"雙手武器",item:{id:105}},{position:"聖物",item:{id:106}}]);
assert.equal(wholePlan.mode,"two");
assert.deepEqual(wholePlan.equipment,gearExport);
assert.equal(combat.combatEquipmentRows(wholePlan.equipment,"two").length,16);
const zeroSlotGear={items:wholePlan.equipment.items.map(x=>x.id?{...x}:{id:0,enchant:0,randomSuffix:0})};
assert.deepEqual(combat.combatEquipmentRows(zeroSlotGear,"two"),combat.combatEquipmentRows(wholePlan.equipment,"two"));
assert.equal(zeroSlotGear.items[15].id,0);
for(const bad of [{id:0,enchant:99},{id:0,randomSuffix:-15},{id:0,unsupported:1},{id:777},[],42]){
 const invalid={items:zeroSlotGear.items.map((x,i)=>i===15?bad:x)};
 assert.throws(()=>combat.combatEquipmentRows(invalid,"two"));
}
assert.throws(()=>combat.combatEquipmentRows({items:zeroSlotGear.items.map((x,i)=>i===0?{id:0,enchant:99}:x)},"one"),/空裝備欄/);
assert.throws(()=>combat.combatEquipmentRows({items:zeroSlotGear.items.map((x,i)=>i===14?{...x,unknown:1}:x)},"two"),/未支援/);
const sparseGear={items:Array(17)};sparseGear.items[14]={id:105};
const sparseRows=combat.combatEquipmentRows(sparseGear,"two");
assert.equal(sparseRows.length,16);assert.equal(sparseRows[0].id,"");
const sparseApplied=combat.combatApplyEquipment(gearRequest,sparseGear,"spec-1",false,false).raid.parties[0].players[0].equipment;
assert.equal(sparseApplied.items.length,17);
assert.deepEqual(sparseApplied.items[0],{});assert.deepEqual(sparseApplied.items[14],{id:105});
assert.equal(Object.keys(sparseApplied.items).length,17);
assert.ok(sparseApplied.items.every(x=>x&&typeof x==="object"));
assert.deepEqual(combat.combatGearTrial(gearRequest,zeroSlotGear,"spec-1","two",false,false).candidate,combat.combatGearTrial(gearRequest,wholePlan.equipment,"spec-1","two",false,false).candidate);
console.log("PASS: explicit zero empty equipment slots, hidden offhand modifiers and dense protocol arrays");

assert.throws(()=>combat.combatPlanEquipment([],[{position:"遠程",item:{id:1}},{position:"聖物",item:{id:2}}]));
const explicitEnchant=combat.combatEquipmentSpec([{name:"戒指 1",id:"101",enchant:"0",randomSuffix:"11"}],"one");
assert.deepEqual(explicitEnchant.items[10],{id:101,enchant:0,randomSuffix:11});
assert.equal(combat.combatEquipmentRows(explicitEnchant,"one")[10].randomSuffix,"11");
assert.throws(()=>combat.combatEquipmentSpec([{name:"頭部",id:"1",enchant:"-3"}],"one"));
const controlled=combat.combatGearTrial(gearRequest,explicitEnchant,"spec-1","one",true,true);
assert.equal(controlled.changes.length,1);
assert.equal(controlled.changes[0].name,"戒指 1");
assert.deepEqual(controlled.candidate.raid.parties[0].players[0].equipment.items[10],{id:101,randomSuffix:11});
assert.deepEqual(controlled.candidate.raid.parties[0].players[0].equipment.items[14],{id:333,enchant:77});
assert.deepEqual(controlled.baseline,gearRequest);
assert.deepEqual(gearRequest.raid.parties[0].players[0].equipment.items[10],{id:101,enchant:88,randomSuffix:9});
const offhandTrial=JSON.parse(JSON.stringify(gearRequest));offhandTrial.raid.parties[0].players[0].equipment.items[15]={id:777};
assert.throws(()=>combat.combatGearTrial(offhandTrial,gearExport,"spec-1","two",true,true));
const twoCleared=combat.combatGearTrial(offhandTrial,gearExport,"spec-1","two",true,false);
assert.deepEqual(twoCleared.candidate.raid.parties[0].players[0].equipment.items[15],{});
const nestedSwap=JSON.parse(JSON.stringify(gearRequest));nestedSwap.raid.parties[0].players[0].rotation.groups=[{actions:[{itemSwap:{}}]}];
assert.throws(()=>combat.combatApplyEquipment(nestedSwap,gearExport,"spec-1"));
const snakeSwap=JSON.parse(JSON.stringify(gearRequest));snakeSwap.raid.parties[0].players[0].rotation.groups=[{actions:[{item_swap:{}}]}];
assert.throws(()=>combat.combatApplyEquipment(snakeSwap,gearExport,"spec-1"),/換裝/);
console.log("PASS: catalog-to-combat gear bridge, explicit enchant/affix, A/B partial swap and weapon-mode guard");

// Exact simultaneous minimum-piece constraints across disjoint sets, including two ring slots.
const multiSet=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogMultiSetAlternative,catalogSetAlternative,catalogSlotChoices};")();
const mkSet=(id,item_set,total)=>({item:{id,item_set},score:{total}});
const dualPools=new Map([["頭部",[mkSet(1,"A",10),mkSet(2,"B",9)]],["頸部",[mkSet(3,"A",8),mkSet(4,"B",7)]],["戒指",[mkSet(8,"",20),mkSet(5,"A",6),mkSet(6,"B",5),mkSet(7,"B",4)]]]);
const dualSet=multiSet.catalogMultiSetAlternative(dualPools,[{name:"A",minimum:2},{name:"B",minimum:2}]);
assert.equal(dualSet.total,28);
assert.deepEqual(dualSet.counts,[2,2]);
assert.equal(new Set(dualSet.picks.map(x=>x.item.id)).size,4);
assert.equal(multiSet.catalogMultiSetAlternative(dualPools,[{name:"A",minimum:2}]).total,multiSet.catalogSetAlternative(dualPools,"A",2).total);
assert.equal(multiSet.catalogMultiSetAlternative(dualPools,[{name:"A",minimum:3},{name:"B",minimum:2}]),null);
assert.equal(multiSet.catalogMultiSetAlternative(dualPools,[{name:"A",minimum:2},{name:"A",minimum:2}]),null);
const conflictPool=[mkSet(13965,"A",100),mkSet(991,"A",90),mkSet(13966,"B",120),mkSet(992,"B",10)];
const conflictChoice=multiSet.catalogSlotChoices(conflictPool,"飾品",2,["A","B"],true).find(x=>x.counts.join(",")==="1,1");
assert.equal(conflictChoice.total,210);
assert.deepEqual(conflictChoice.picks.map(p=>p.item.id).sort((a,b)=>a-b),[991,13966]);
const conflictSets=new Map([["頭部",[mkSet(993,"A",5)]],["肩部",[mkSet(994,"B",5)]],["飾品",conflictPool]]);
assert.equal(multiSet.catalogMultiSetAlternative(conflictSets,[{name:"A",minimum:2},{name:"B",minimum:2}]).total,220);
const conflictExact=multiSet.catalogSetAlternative(conflictSets,"A",2);
assert.equal(conflictExact.total,220);
assert.equal(multiSet.catalogSlotChoices([mkSet(13965,"A",10),mkSet(13966,"A",9)],"飾品",2,["A"],true).length,0);
 // Compare the optimized slot search with literal exhaustive enumeration.
for(let t=0;t<64;t++){
 const pool=[13965,13966,13968,501,502,503,504,505].map((id,i)=>mkSet(id,["","A","B"][(t+i*7)%3],((t*11+i*13)%23)-3));
 for(const names of [["A"],["A","B"]])for(const capacity of [0,1,2])for(const exact of [false,true]){
  const allowed=pool.filter(p=>names.includes(p.item.item_set)||p.score.total>0);
  const combos=[[]];if(capacity>=1)for(const a of allowed)combos.push([a]);
  if(capacity>=2)for(let i=0;i<allowed.length;i++)for(let j=i+1;j<allowed.length;j++){
   const a=allowed[i],b=allowed[j];if([13965,13966,13968].includes(a.item.id)&&[13965,13966,13968].includes(b.item.id))continue;combos.push([a,b]);
  }
  const expected=new Map();for(const combo of combos){
   if(exact&&combo.length!==capacity)continue;
   const key=names.map(n=>combo.filter(p=>p.item.item_set===n).length).join(","),total=combo.reduce((a,p)=>a+p.score.total,0),old=expected.get(key);
   if(!old||combo.length>old[0]||combo.length===old[0]&&total>old[1])expected.set(key,[combo.length,total]);
  }
  const actual=new Map(multiSet.catalogSlotChoices(pool,"飾品",capacity,names,exact).map(x=>[x.counts.join(","),[x.picks.length,x.total]]));
  assert.deepEqual([...actual].sort(),[...expected].sort());
 }
}

console.log("PASS: simultaneous two-set piece constraints, exact compatible pairs and infeasible combination rejection");


// Shared native encounter parameters and explicit healer/dummy selection.
const scenarioRequest=combat.combatScenarioRequest(gearRequest,"spec-1",{duration:60,variation:5,targets:3});
assert.equal(scenarioRequest.encounter.duration,60);
assert.equal(scenarioRequest.encounter.durationVariation,5);
assert.equal(scenarioRequest.encounter.targets.length,3);
assert.equal(gearRequest.encounter.targets.length,1);
assert.equal(gearRequest.encounter.duration,180);
const scenarioTrial=combat.combatGearTrial(scenarioRequest,explicitEnchant,"spec-1","one",true,true);
assert.deepEqual(scenarioTrial.baseline.encounter,scenarioTrial.candidate.encounter);
assert.deepEqual(scenarioTrial.baseline.simOptions,scenarioTrial.candidate.simOptions);
assert.throws(()=>combat.combatScenarioRequest(scenarioRequest,"spec-1",{targets:5}));
assert.throws(()=>combat.combatScenarioRequest(gearRequest,"spec-1",{duration:30,variation:30}));
const complex=JSON.parse(JSON.stringify(gearRequest));complex.encounter.targets[0].targetInputs=[{}];
assert.throws(()=>combat.combatScenarioRequest(complex,"spec-1",{targets:3}));
const healerRaw={iterationsDone:1000,avgIterationDuration:60,raidMetrics:{parties:[{players:[{name:"Priest",hps:{avg:200,stdev:10},dps:{avg:0},secondsOomAvg:3},{name:"Target Dummy 1",hps:{avg:0},dtps:{avg:100}}]}]}};
assert.equal(combat.combatResultPlayers(healerRaw).length,2);
assert.equal(combat.combatResultPlayers(healerRaw)[1].dummy,true);
assert.throws(()=>combat.combatResult(healerRaw));
assert.throws(()=>combat.combatResult(healerRaw,"0:3"));
const healerResult=combat.combatResult(healerRaw,"0:0");
assert.equal(healerResult.hps,200);
assert.equal(healerResult.oom,3);
assert.equal(healerResult.stdev.hps,10);
const resultDelta=combat.combatResultDelta(healerResult,{...healerResult,hps:250,oom:1,duration:90,iterations:500},"heal");
assert.equal(resultDelta.rows[0].percent,25);
assert.equal(resultDelta.rows[1].delta,-2);
assert.equal(resultDelta.warnings.length,2);
assert.equal(combat.combatResultDelta({dps:0,iterations:1,duration:60},{dps:20,iterations:1,duration:60},"dps").rows[0].percent,null);
console.log("PASS: shared A/B encounter, explicit native character selection, healer metrics and comparison warnings");


// Distinguish a valid empty snapshot from version mismatches and pending native trials.
const pendingSnapshot={...native,cases:[],failed:[{spec:"spec-1",reason:"timeout"}],plannedBySpec:{"spec-1":3},finished:false};
assert.equal(combat.combatSnapshotValid(pendingSnapshot),true);
assert.deepEqual(combat.combatCoverage(pendingSnapshot)[0],{id:"spec-1",role:"dps",count:0,failed:1,planned:3,pending:2});
assert.equal(combat.combatCoverage({...pendingSnapshot,commit:"wrong"})[0].failed,0);
assert.equal(combat.combatCoverage({...pendingSnapshot,plannedBySpec:{"spec-1":0}})[0].planned,null);
assert.equal(combat.combatFailureLabel("timeout"),"引擎逾時");
assert.equal(combat.combatFailureLabel("constructor"),"原因未提供");
assert.throws(()=>combat.combatGearTrial(gearRequest,gearExport,"spec-1","invalid"));
console.log("PASS: snapshot version guards, per-spec pending accounting and safe localized failure codes");


// User-specified guild fixtures: zero base mitigation, correct HP and orientation.
for(const [key,level,hp,count,duration] of [["guild-50k",60,50000,1,60],["guild-boss",63,300000,1,180],["guild-5x50k",60,50000,5,60]]){
 const input=JSON.parse(JSON.stringify(gearRequest));input.raid.debuffs={sunderArmor:true,curseOfElements:true,judgementOfWisdom:true};input.raid.parties[0].players[0].inFrontOfTarget=true;
 const r=combat.combatGuildScenario(input,"spec-1",key);
 assert.equal(r.encounter.duration,duration);assert.equal(r.encounter.durationVariation,0);assert.equal(r.encounter.targets.length,count);
 assert.equal(r.raid.parties[0].players[0].inFrontOfTarget,false);assert.deepEqual(r.raid.tanks,[]);
 for(const t of r.encounter.targets){assert.equal(t.level,level);assert.equal(t.stats.length,39);assert.equal(t.stats[29],hp);assert.ok(t.stats.every((v,i)=>i===29||v===0));assert.equal(t.tankIndex,-1);assert.equal(t.id,undefined);}
 assert.equal(r.raid.debuffs.sunderArmor,undefined);assert.equal(r.raid.debuffs.curseOfElements,undefined);assert.equal(r.raid.debuffs.judgementOfWisdom,true);
 assert.equal(input.raid.parties[0].players[0].inFrontOfTarget,true);
}
const tankFixture=JSON.parse(JSON.stringify(gearRequest));tankFixture.raid.parties[0].players[0].protectionWarrior={};delete tankFixture.raid.parties[0].players[0].dpsWarrior;
const guildTank=combat.combatGuildScenario(tankFixture,"spec-3","guild-5x50k");
assert.equal(guildTank.raid.parties[0].players[0].inFrontOfTarget,true);
assert.deepEqual(guildTank.raid.tanks,[{type:"Player",index:0}]);
assert.ok(guildTank.encounter.targets.every(x=>x.tankIndex===0&&x.minBaseDamage===300));
const lateTank=JSON.parse(JSON.stringify(tankFixture)),tankPlayer=lateTank.raid.parties[0].players[0];
lateTank.raid.parties=[{}, {players:[{}, {}, tankPlayer]}];
const lateScenario=combat.combatGuildScenario(lateTank,"spec-3","guild-50k");
assert.deepEqual(lateScenario.raid.tanks,[{type:"Player",index:7}]);
assert.equal(lateScenario.encounter.targets[0].tankIndex,0);
assert.equal(lateTank.raid.parties[1].players[2].inFrontOfTarget,tankPlayer.inFrontOfTarget);
const invalidParties=JSON.parse(JSON.stringify(tankFixture));invalidParties.raid.parties.push({},{},{},{},{},{});
assert.throws(()=>combat.combatGuildScenario(invalidParties,"spec-3","guild-50k"),/隊伍格式/);
assert.equal(combat.combatScenarioRequest(gearRequest,"spec-1",{guild:"guild-boss",duration:120,variation:0}).encounter.duration,120);
const tierLogic=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogExactSet,catalogSetTierComparison,nativeSetComparison};")();
const tierItem=(id,name,total)=>({item:{id,item_set:name},score:{total}});
const tierPools=new Map([["頭部",[tierItem(1,"",10),tierItem(2,"A",8)]],["頸部",[tierItem(3,"",10),tierItem(4,"A",8)]],["肩部",[tierItem(5,"",10),tierItem(6,"A",8)]]]);
const tierStudy=tierLogic.catalogSetTierComparison(tierPools,"A",3,[{pieces:2,value:5},{pieces:3,value:null}]);
assert.equal(tierStudy.base.total,30);assert.equal(tierStudy.rows[1].loss,4);assert.equal(tierStudy.rows[1].net,1);assert.equal(tierStudy.rows[2].net,null);assert.equal(tierStudy.firstWin,2);
assert.equal(tierLogic.catalogExactSet(tierPools,"A",4),null);
const setScreen=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogExactSetPlans,catalogSetTierComparison,catalogSetShortlist,catalogDualSetShortlist,catalogTripleSetShortlist,catalogSetActivationDelta};")();
const screenPools=new Map([["頭部",[tierItem(21,"A",12),tierItem(22,"",10),tierItem(23,"B",7)]],["肩部",[tierItem(24,"",10),tierItem(25,"B",9),tierItem(26,"A",8)]]]);
const exactPlans=setScreen.catalogExactSetPlans(screenPools,"A",2);
const sparseSetPools=new Map([["頭部",[{item:{id:900,item_set:"A"},score:{total:12}},{item:{id:901},score:{total:10}}]],["肩部",[{item:{id:902,item_set:"A"},score:{total:8}},{item:{id:903},score:{total:10}}]],["飾品",[{item:{id:904,item_set:"A"},score:{total:100}}]]]);
const sparseBase=[{...sparseSetPools.get("頭部")[1],slot:"頭部"},{...sparseSetPools.get("肩部")[1],slot:"肩部"}];
const coverageExact=setScreen.catalogExactSetPlans(sparseSetPools,"A",2,sparseBase).get(2);
assert.equal(coverageExact.total,20);assert.equal(coverageExact.picks.length,2);
assert.equal(multiSet.catalogMultiSetAlternative(sparseSetPools,[{name:"A",minimum:2}],sparseBase).total,20);
assert.equal(setScreen.catalogSetTierComparison(sparseSetPools,"A",2,[],true).rows.find(x=>x.count===2).comparable,true);
assert.deepEqual([...exactPlans.keys()].sort(),[0,1,2]);
assert.equal(exactPlans.get(0).total,20);
assert.equal(exactPlans.get(1).total,22);
assert.equal(exactPlans.get(2).total,20);
const knownScreen=setScreen.catalogSetTierComparison(screenPools,"A",2,[{pieces:2,value:null}],true);
assert.equal(knownScreen.rows[0].bonus,0);
assert.equal(knownScreen.rows[0].net,2);
assert.equal(knownScreen.firstWin,1);
assert.equal(knownScreen.rows[1].net,null);
const manualScreen=setScreen.catalogSetTierComparison(screenPools,"A",2,[{pieces:2,value:5}],false);
assert.equal(manualScreen.rows[0].net,null);
assert.equal(manualScreen.rows[1].net,5);
assert.ok(setScreen.catalogSetTierComparison(screenPools,"A",2,[],false).rows.every(x=>x.net===null));
assert.equal(setScreen.catalogSetTierComparison(screenPools,"A",2,[null],true).firstWin,null);
const scanBase=[{...screenPools.get("頭部")[0],slot:"頭部"},{...screenPools.get("肩部")[0],slot:"肩部"}];
const effects=[{name:"A",bonuses:[{pieces:2}]},{name:"B",bonuses:[{pieces:2}]}];
const scans=setScreen.catalogSetShortlist(screenPools,effects,scanBase);
assert.deepEqual(scans.map(x=>[x.name,x.count,x.required]),[["A",2,2],["B",2,6]]);
assert.equal(setScreen.catalogSetShortlist(screenPools,[effects[0],effects[0]],scanBase).length,0);
for(const bonuses of [[{pieces:2},{pieces:2}],[{pieces:2},null],[{pieces:2},{pieces:15}]]){
 assert.equal(setScreen.catalogSetShortlist(screenPools,[{...effects[0],bonuses}],scanBase).length,0);
}
const overflowTier=tierLogic.catalogSetTierComparison(tierPools,"A",3,[{pieces:1,value:1e308},{pieces:2,value:1e308}]);
assert.equal(overflowTier.rows.find(x=>x.count===2).bonus,null);
assert.equal(overflowTier.rows.find(x=>x.count===2).net,null);
assert.equal(setScreen.catalogSetShortlist(screenPools,effects,scanBase.slice(0,1)).length,0);
const pairPools=new Map([["頭部",[tierItem(51,"A",8),tierItem(52,"",10)]],["肩部",[tierItem(53,"A",8),tierItem(54,"",10)]],["胸部",[tierItem(55,"B",9),tierItem(56,"",10)]],["手腕",[tierItem(57,"B",9),tierItem(58,"",10)]]]);
const pairBase=[...pairPools].map(([slot,rows])=>({...rows[1],slot}));
const dualScan=setScreen.catalogDualSetShortlist(pairPools,effects,pairBase);
assert.equal(dualScan.available,2);assert.equal(dualScan.tested,1);assert.equal(dualScan.rows.length,1);assert.equal(dualScan.rows[0].required,6);
assert.deepEqual(dualScan.rows[0].counts,[2,2]);
assert.equal(setScreen.catalogDualSetShortlist(pairPools,effects,pairBase,1).rows.length,0);
// A registered one-piece effect must be reachable even when the catalog has
// only one eligible item in that set. A two-piece threshold must not activate.
const singletonPools=new Map([["頭部",[tierItem(61,"Single",8),tierItem(62,"",10)]],["胸部",[tierItem(63,"Other",9),tierItem(64,"",10)]]]);
const singletonBase=[...singletonPools].map(([slot,rows])=>({...rows[1],slot}));
const singletonEffects=[{name:"Single",bonuses:[{pieces:1}]},{name:"Other",bonuses:[{pieces:1}]}];
assert.deepEqual(expansion.catalogSetOptions(singletonPools),[["Other",1],["Single",1]]);
assert.equal(multiSet.catalogSetAlternative(singletonPools,"Single",1).total,18);
assert.equal(multiSet.catalogSetAlternative(singletonPools,"Single",2),null);
assert.equal(multiSet.catalogSetAlternative(singletonPools,"Single",0),null);
assert.deepEqual(setScreen.catalogSetShortlist(singletonPools,singletonEffects,singletonBase).map(x=>[x.name,x.count,x.required]),[["Other",1,1],["Single",1,2]]);
assert.equal(setScreen.catalogSetShortlist(singletonPools,[{name:"Single",bonuses:[{pieces:2}]}],singletonBase).length,0);
assert.equal(setScreen.catalogSetShortlist(singletonPools,[],singletonBase).length,0);
const singleDual=setScreen.catalogDualSetShortlist(singletonPools,singletonEffects,singletonBase);
assert.equal(singleDual.rows.length,1);assert.deepEqual(singleDual.rows[0].counts,[1,1]);assert.equal(singleDual.rows[0].required,3);
assert.equal(new Set(singleDual.rows[0].picks.map(x=>x.item.id)).size,2);
assert.equal(setScreen.catalogSetTierComparison(singletonPools,"Single",1,[{pieces:1,value:3}],true).firstActiveWin,1);
assert.equal(setScreen.catalogSetTierComparison(singletonPools,"Single",1,[{pieces:2,value:3}],true).firstActiveWin,null);
assert.equal(setScreen.catalogSetTierComparison(singletonPools,"Single",1,[],false).rows[0].net,null);
// Split-name pieces must activate one set together, not two separate sets.
const aliasPools=new Map([["頭部",[tierItem(71,"Primary",8),tierItem(72,"",10)]],["肩部",[tierItem(73,"Alias",9),tierItem(74,"",10)]],["胸部",[tierItem(75,"Other",9),tierItem(76,"",10)]]]);
const aliasBase=[...aliasPools].map(([slot,rows])=>({...rows[1],slot}));
const aliasEffects=[{name:"Primary",alternativeName:"Alias",bonuses:[{pieces:1},{pieces:2}]},{name:"Other",bonuses:[{pieces:1}]}];
const aliasBefore=JSON.stringify([...aliasPools]);
const aliasScan=setScreen.catalogSetShortlist(aliasPools,aliasEffects,aliasBase);
assert.deepEqual(aliasScan.map(x=>[x.name,x.count,x.required]),[["Other",1,1],["Primary",1,1],["Primary",2,3]]);
const aliasDual=setScreen.catalogDualSetShortlist(aliasPools,aliasEffects,aliasBase);
assert.equal(aliasDual.tested,2);
assert.equal(aliasDual.rows.length,2);
assert.ok(aliasDual.rows.some(x=>x.sets.some(s=>s.name==="Primary"&&s.count===2)&&x.required===4));
assert.ok(aliasDual.rows.every(x=>x.sets.every(s=>s.name!=="Alias")));
assert.equal(JSON.stringify([...aliasPools]),aliasBefore);
const collision=[...aliasEffects,{name:"Conflicting",alternativeName:"Alias",bonuses:[{pieces:1}]}];
assert.deepEqual(setScreen.catalogSetShortlist(aliasPools,collision,aliasBase).map(x=>x.name),["Other"]);
assert.equal(setScreen.catalogDualSetShortlist(aliasPools,collision,aliasBase).rows.length,0);
const triplePools=new Map([
 ["頭部",[tierItem(201,"A",9),tierItem(202,"D",12)]],
 ["胸部",[tierItem(203,"B alias",8),tierItem(204,"D",11)]],
 ["戒指",[tierItem(205,"C",7),tierItem(206,"",10),tierItem(207,"",9)]]
]);
const tripleBase=[{...triplePools.get("頭部")[1],slot:"頭部"},{...triplePools.get("胸部")[1],slot:"胸部"},...triplePools.get("戒指").slice(1).map(p=>({...p,slot:"戒指"}))];
const tripleEffects=[{name:"A",bonuses:[{pieces:1}]},{name:"B",alternativeName:"B alias",bonuses:[{pieces:1}]},{name:"C",bonuses:[{pieces:1}]},{name:"D",bonuses:[{pieces:1},{pieces:2}]}];
const tripleBefore=JSON.stringify([...triplePools]);
const tripleScan=setScreen.catalogTripleSetShortlist(triplePools,tripleEffects,tripleBase);
const tripleABC=tripleScan.rows.find(x=>x.sets.map(s=>s.name).sort().join(",")==="A,B,C");
assert.ok(tripleABC);assert.equal(tripleABC.total,34);assert.equal(tripleABC.required,8);
assert.deepEqual(tripleABC.activation.gained,[{name:"A",pieces:1},{name:"B",pieces:1},{name:"C",pieces:1}]);
assert.deepEqual(tripleABC.activation.lost,[{name:"D",pieces:1},{name:"D",pieces:2}]);
assert.equal(tripleABC.picks.length,tripleBase.length);
assert.equal(JSON.stringify([...triplePools]),tripleBefore);
assert.equal(setScreen.catalogTripleSetShortlist(triplePools,tripleEffects,tripleBase,13).rows.length,0);
assert.equal(setScreen.catalogTripleSetShortlist(triplePools,[...tripleEffects,{name:"E",alternativeName:"B alias",bonuses:[{pieces:1}]}],tripleBase).rows.some(r=>r.sets.some(s=>s.name==="B")),false);
assert.equal(multiSet.catalogMultiSetAlternative(triplePools,[{name:"A",minimum:1},{name:"B alias",minimum:1},{name:"C",minimum:1}],tripleBase).total,34);
assert.equal(multiSet.catalogMultiSetAlternative(triplePools,[{name:"A",minimum:1},{name:"B alias",minimum:1},{name:"C",minimum:2}],tripleBase),null);
// Compare three-set exact-coverage DP with literal enumeration, including
// two jewelry positions and mutually exclusive rewards.
for(let seed=0;seed<30;seed++){
 const groups=["頭部","胸部","飾品"],names=["A","B","C"],pools=new Map(groups.map((slot,i)=>[slot,Array.from({length:5},(_,j)=>tierItem(i===2&&j<2?13965+j:300+i*10+j,names[(seed+i+j)%3],1+(seed*7+i*11+j*13)%31))]));
 const cover=groups.flatMap(slot=>pools.get(slot).slice(0,slot==="飾品"?2:1).map(p=>({...p,slot})));
 let brute=-Infinity;
 for(const h of pools.get("頭部"))for(const c of pools.get("胸部"))for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){
  if(i===0&&j===1)continue;
  const rows=[h,c,pools.get("飾品")[i],pools.get("飾品")[j]];
  if(names.every(name=>rows.some(p=>p.item.item_set===name)))brute=Math.max(brute,rows.reduce((n,p)=>n+p.score.total,0));
 }
 const actual=multiSet.catalogMultiSetAlternative(pools,names.map(name=>({name,minimum:1})),cover);
 assert.equal(actual?.total??-Infinity,brute);
}
console.log("PASS: three-set screening, aliases, lost activation thresholds, and exhaustive coverage comparisons");
const aliasIndex=new Function(section("function catalogSetName(","function catalogSetPools(")+";return {catalogSetAliasIndex,catalogSetCanonicalItem};")();
const knownAlias=aliasIndex.catalogSetAliasIndex(aliasEffects);
assert.equal(aliasIndex.catalogSetCanonicalItem({item_set:" Alias "},knownAlias).item_set,"Primary");
assert.equal(aliasIndex.catalogSetCanonicalItem({item_set:"Alias"},aliasIndex.catalogSetAliasIndex(collision)).item_set,"Alias");
console.log("PASS: exact-count set plans, known inactive vs unknown bonuses and all-set panel-loss screening");

const nativeTier={cases:[{pieces:0,duration:60,metrics:{dps:100,tps:100,dtps:20,death:0}},{pieces:2,duration:60,metrics:{dps:110,tps:110,dtps:30,death:0}},{pieces:4,duration:60,metrics:{dps:120,tps:120,dtps:19,death:0}},{pieces:6,duration:180,metrics:{dps:999,tps:999,dtps:0,death:0}}]};
assert.equal(tierLogic.nativeSetComparison(nativeTier,"dps").firstWin,2);
assert.equal(tierLogic.nativeSetComparison(nativeTier,"tank").firstWin,4);
assert.equal(tierLogic.nativeSetComparison(nativeTier,"tank").rows.length,2);
const unequalSet={...nativeTier,cases:nativeTier.cases.map((x,i)=>({...x,iterations:i===1?50:200}))};
assert.equal(tierLogic.nativeSetComparison(unequalSet,"dps").firstWin,4);
assert.equal(tierLogic.nativeSetComparison(unequalSet,"dps").rows.length,1);
console.log("PASS: guild target HP/level/zero mitigation, orientation, exact set tiers and native survival-aware threshold comparison");


const missingTier=tierLogic.nativeSetComparison({...nativeTier,thresholds:[2,4,6,8]},"tank");
assert.deepEqual(missingTier.missing,[6,8]);
const duplicateTier=tierLogic.nativeSetComparison({...nativeTier,thresholds:[2,4],cases:[...nativeTier.cases,nativeTier.cases[1]]},"dps");
assert.equal(duplicateTier.firstWin,4);
assert.deepEqual(duplicateTier.missing,[2]);
assert.equal(tierLogic.nativeSetComparison({cases:[nativeTier.cases[0],nativeTier.cases[0]]},"dps"),null);
assert.equal(tierLogic.nativeSetComparison({cases:[nativeTier.cases[0],{pieces:0,error:"failed"},nativeTier.cases[1]]},"dps"),null);
assert.equal(tierLogic.nativeSetComparison({cases:[{...nativeTier.cases[0],metrics:{dps:0}},nativeTier.cases[1]]},"dps"),null);
const zeroCandidate=tierLogic.nativeSetComparison({thresholds:[2],cases:[nativeTier.cases[0],{...nativeTier.cases[1],metrics:{dps:0}}]},"dps");
assert.equal(zeroCandidate.rows.length,1);assert.equal(zeroCandidate.rows[0].percent,-100);assert.equal(zeroCandidate.rows[0].win,false);
assert.equal(tierLogic.nativeSetComparison({thresholds:[2],cases:[nativeTier.cases[0],{...nativeTier.cases[1],error:"failed"}]},"dps").rows.length,0);
assert.deepEqual(tierLogic.nativeSetComparison({thresholds:[2,4],cases:[...nativeTier.cases,{pieces:2,error:"failed"}]},"dps").missing,[2]);
const invalidSurvival={cases:[nativeTier.cases[0],{...nativeTier.cases[1],metrics:{dps:110,tps:110,dtps:-1,death:0}}]};
assert.equal(tierLogic.nativeSetComparison(invalidSurvival,"tank").firstWin,null);
console.log("PASS: missing and ambiguous native set thresholds, invalid tank survival safeguards");


// Health-limited local trials retarget surviving mobs without counting overkill.
const killFixture={duration:60,gcd:1,cap:100,initial:100,regen:0,skills:[{name:"strike",cost:0,gain:0,cd:0,cast:0,damage:30000,threat:1,targetCap:2}]};
const killFive=combat.combatGuildKill(killFixture,"guild-5x50k",60);
assert.equal(killFive.original.kill.cleared,true);
assert.equal(killFive.original.kill.killTime,5);
assert.deepEqual(killFive.original.kill.deathTimes,[1,1,3,3,5]);
assert.deepEqual(killFive.original.kill.remaining,[0,0,0,0,0]);
assert.equal(killFive.original.totals.damage,250000);
assert.equal(killFive.original.kill.overkill,50000);
assert.deepEqual(killFive.original.events[2].hitIds,[2,3]);
assert.equal(killFive.best.count,1);
const notCleared=combat.combatGuildKill(killFixture,"guild-boss",3).original;
assert.equal(notCleared.kill.cleared,false);
assert.equal(notCleared.kill.killTime,null);
assert.equal(notCleared.kill.remaining[0],210000);
const insta=combat.combatGuildKill({...killFixture,skills:[{...killFixture.skills[0],damage:50000}]},"guild-50k").original;
assert.equal(insta.kill.killTime,0);
assert.equal(insta.events.length,1);
assert.throws(()=>combat.combatGuildKill(killFixture,"bad"));
const perTarget=combat.combatNativeTargetRows([{index:0,health:50000,dps:100}],{count:1,health:50000});
assert.equal(perTarget[0].timeEstimate,500);
assert.equal(combat.combatNativeTargetRows([{index:0,health:50000,dps:0}],{count:1,health:50000})[0].timeEstimate,null);
assert.deepEqual(combat.combatNativeTargetRows([{index:0,health:50000,dps:100},{index:0,health:50000,dps:100}],{count:2,health:50000}),[]);
assert.deepEqual(combat.combatNativeTargetRows([{index:0,health:300000,dps:100}],{count:1,health:50000}),[]);
assert.deepEqual(combat.combatNativeTargetRows([{index:0,health:50000,dps:Number.MIN_VALUE}],{count:1,health:50000}),[]);
assert.deepEqual(combat.combatNativeTargetRows([{index:0,health:0,dps:100}],{count:1,health:0}),[]);
const confidence=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {nativeSetComparison,nativeSetUncertainty};")();
const cRow=(pieces,dps)=>({pieces,duration:60,iterations:1000,metrics:{dps,dpsStdev:100}});
const cStudy=confidence.nativeSetComparison({cases:[cRow(0,1000),cRow(2,1001),cRow(4,1020)]},"dps");
assert.equal(cStudy.firstWin,2);assert.equal(cStudy.firstConfirmed,4);
assert.equal(cStudy.rows[0].confirmedWin,false);
assert.equal(cStudy.rows[1].confirmedWin,true);
assert.equal(confidence.nativeSetUncertainty(cRow(0,1000),{...cRow(2,1001),iterations:1},"dps"),null);
console.log("PASS: health-limited kills, sequential retarget, exact overkill, per-target native estimates and conservative set uncertainty");


// All three encounters preserve an immutable baseline and each variant's gear.
const batchGear=combat.combatEquipmentSpec([{name:"頭部",id:"123456",enchant:"99"}],"one");
const batchSource=JSON.parse(JSON.stringify(gearRequest));
const batchBefore=JSON.stringify(batchSource);
const batch=combat.combatGuildBatch(batchSource,"spec-1",[{name:"套裝候選",mode:"one",equipment:batchGear,preserveEmpty:true}]);
assert.equal(batch.cases.length,6);assert.equal(batch.cases[0].name,"原始配裝");
assert.deepEqual(batch.cases.map(x=>x.request.encounter.targets.length),[1,1,1,1,5,5]);
assert.equal(batch.cases[1].request.raid.parties[0].players[0].equipment.items[0].id,123456);
assert.equal(batch.cases[1].request.raid.parties[0].players[0].equipment.items[0].enchant,99);
assert.equal(JSON.stringify(batchSource),batchBefore);
const setPairArmorA=[{slot:"頭部",item:{id:901}},{slot:"戒指",item:{id:902}},{slot:"戒指",item:{id:903}}];
const setPairArmorB=[{slot:"頭部",item:{id:904}},{slot:"戒指",item:{id:902}},{slot:"戒指",item:{id:905}}];
const setPairWeapon=[{position:"雙手武器",item:{id:906}}];
const setPair=combat.combatSetPlanPair(setPairArmorA,setPairArmorB,setPairWeapon,"三套裝測試");
const pairBatch=combat.combatSetPairBatch(batchSource,"spec-1",setPair);
assert.equal(pairBatch.cases.length,6);
for(let i=0;i<6;i+=2){
 const a=pairBatch.cases[i].request,b=pairBatch.cases[i+1].request;
 const ap=a.raid.parties[0].players[0],bp=b.raid.parties[0].players[0];
 assert.equal(ap.equipment.items[0].id,901);assert.equal(bp.equipment.items[0].id,904);
 assert.equal(ap.equipment.items[14].id,906);assert.equal(bp.equipment.items[14].id,906);
 assert.ok([...ap.equipment.items,...bp.equipment.items].every(x=>!x.enchant&&!x.randomSuffix));
 assert.deepEqual({...ap,equipment:null},{...bp,equipment:null});
 assert.deepEqual(a.encounter,b.encounter);assert.deepEqual(a.simOptions,b.simOptions);
}
assert.equal(JSON.stringify(batchSource),batchBefore);
assert.equal(combat.combatSetPairBatch(batchSource,"spec-1",setPair,["guild-50k"]).cases.length,2);
assert.throws(()=>combat.combatSetPlanPair(setPairArmorA,setPairArmorA,setPairWeapon,"相同"),/相同/);
assert.throws(()=>combat.combatSetPlanPair(setPairArmorA,setPairArmorB.slice(0,2),setPairWeapon,"缺戒指"),/覆蓋/);
const setPairBad=JSON.parse(JSON.stringify(setPair));setPairBad.candidate.equipment.items[14].id=907;
assert.throws(()=>combat.combatSetPairValidate(setPairBad),/固定武器/);
setPairBad.candidate.equipment.items[14].id=906;setPairBad.candidate.equipment.items[0].enchant=123;
assert.throws(()=>combat.combatSetPairValidate(setPairBad),/附魔/);
console.log("PASS: controlled set pair native batch, identical context and immutable character");
const queueSecond=combat.combatSetPlanPair(setPairArmorA,[{slot:"頭部",item:{id:910}},...setPairArmorB.slice(1)],setPairWeapon,"同名");
const queueFirst={...setPair,label:"同名"};
const queue=combat.combatSetQueueAdd(combat.combatSetQueueAdd(null,queueFirst),queueSecond);
assert.equal(queue.pairs.length,2);
const queueBefore=JSON.stringify(queue),queueBatch=combat.combatSetQueueBatch(batchSource,"spec-1",queue);
assert.equal(queueBatch.cases.length,9);
assert.equal(combat.combatSetQueueBatch(batchSource,"spec-1",queue,["guild-50k"]).cases.length,3);
for(let i=0;i<9;i+=3){
 const rows=queueBatch.cases.slice(i,i+3),players=rows.map(x=>x.request.raid.parties[0].players[0]);
 assert.deepEqual(players.map(p=>p.equipment.items[0].id),[901,904,910]);
 assert.equal(new Set(rows.map(x=>x.name)).size,3);
 for(const p of players){assert.equal(p.equipment.items[14].id,906);assert.ok(p.equipment.items.every(x=>!x.enchant&&!x.randomSuffix));assert.deepEqual({...p,equipment:null},{...players[0],equipment:null});}
}
assert.equal(JSON.stringify(queue),queueBefore);assert.equal(JSON.stringify(batchSource),batchBefore);
assert.throws(()=>combat.combatSetQueueAdd(queue,queueFirst),/重複/);
const differentBase=combat.combatSetPlanPair(setPairArmorB,setPairArmorA,setPairWeapon,"不同基準");
assert.throws(()=>combat.combatSetQueueAdd(queue,differentBase),/基準不同/);
let maxQueue=queue;
for(let i=0;i<3;i++)maxQueue=combat.combatSetQueueAdd(maxQueue,combat.combatSetPlanPair(setPairArmorA,[{slot:"頭部",item:{id:920+i}},...setPairArmorB.slice(1)],setPairWeapon,"候選"+i));
assert.equal(combat.combatSetQueueBatch(batchSource,"spec-1",maxQueue).cases.length,18);
assert.throws(()=>combat.combatSetQueueAdd(maxQueue,queueFirst),/1–5/);
console.log("PASS: multi-set queue deduplicates exact gear and keeps immutable shared baseline");
assert.throws(()=>combat.combatGuildBatch(batchSource,"spec-1",[]));
assert.throws(()=>combat.combatGuildBatch(batchSource,"spec-1",[{name:"原始配裝",mode:"one",equipment:batchGear}]));
assert.throws(()=>combat.combatGuildBatch(batchSource,"spec-1",[{name:"原始配裝 ",mode:"one",equipment:batchGear}]),/方案名稱/);
assert.throws(()=>combat.combatGuildBatch(batchSource,"spec-1",[{name:"重複A",mode:"one",equipment:batchGear,preserveEmpty:true},{name:"重複B",mode:"one",equipment:batchGear,preserveEmpty:true}]),/完全相同/);
assert.throws(()=>combat.combatGuildBatch(batchSource,"spec-1",[{name:"沒有變更",mode:"one",equipment:{items:Array.from({length:17},()=>({}))},preserveEmpty:true}]),/完全相同/);
const batchImport=new Function(section("function nativeSetUncertainty(","function nativeSetComparison(")+section("function questChoiceGroup(","function questSourceText(")+section("const combatPaths=","function combatLab(")+";return {combatGuildBatchResults};")();
const setCoverage=new Function(section("function nativeSetCaseCoverage(","let nativeSetTrialsPromise=")+section("const combatPaths=","function combatLab(")+";return {nativeSetCaseCoverage,combatPresetCommit};")();
const caseCoverage={missingEffectItemIds:[19323],missingEffectEnchantIds:[],missingSetThresholds:[{setId:162,threshold:4}]};
assert.deepEqual(setCoverage.nativeSetCaseCoverage(caseCoverage,setCoverage.combatPresetCommit),caseCoverage);
assert.deepEqual(setCoverage.nativeSetCaseCoverage(caseCoverage,"old"),{missingEffectItemIds:null,missingEffectEnchantIds:null,missingSetThresholds:null});
assert.deepEqual(setCoverage.nativeSetCaseCoverage({missingEffectItemIds:[19323,19323],missingEffectEnchantIds:[-1],missingSetThresholds:[{setId:162,threshold:3}]},setCoverage.combatPresetCommit),{missingEffectItemIds:null,missingEffectEnchantIds:null,missingSetThresholds:null});
assert.deepEqual(setCoverage.nativeSetCaseCoverage({},setCoverage.combatPresetCommit),{missingEffectItemIds:null,missingEffectEnchantIds:null,missingSetThresholds:null});
const batchOut=(cases,spec="spec-1")=>({format:"tomb-guild-results/1",commit:combat.combatPresetCommit,spec,cases});
const batchMetric=(variant,name,dps,scenario="guild-50k")=>({scenario,variant,name,iterations:1000,duration:scenario==="guild-boss"?180:60,metrics:{dps,dpsStdev:50}});
const batchRows=[batchMetric(0,"原始配裝",100),batchMetric(1,"方案A",101),batchMetric(2,"方案B",120),batchMetric(1,"方案A",999,"guild-boss")];
const batchRanks=batchImport.combatGuildBatchResults(batchOut(batchRows),"spec-1");
assert.equal(batchRanks.groups[0].best.name,"方案B");
assert.equal(batchRanks.groups[0].comparisons[1].confirmed,false);
assert.equal(batchRanks.groups[1].best,null);
assert.equal(batchRanks.groups[0].best.coverage.status,"unknown");
assert.equal(batchRanks.groups[0].coverageQualifiedBest,null);
const coverageRows=[batchMetric(0,"原始配裝",100),batchMetric(1,"方案A",120),batchMetric(2,"方案B",130)].map(x=>({...x,missingEffectItemIds:[],missingEffectEnchantIds:[],missingSetThresholds:[]}));
const coverageBatch=cases=>batchImport.combatGuildBatchResults({...batchOut(cases),effectCoverageCommit:combat.combatPresetCommit,scenarios:["guild-50k"]},"spec-1").groups[0];
assert.equal(coverageBatch(coverageRows).coverageQualifiedBest.name,"方案B");
const rankedScenario=(cases,expectedCases=3,spec="spec-1")=>batchImport.combatGuildBatchResults({...batchOut(cases,spec),scenarios:["guild-50k"],expectedCases,finished:true,effectCoverageCommit:combat.combatPresetCommit},spec).groups[0];
const closeRows=coverageRows.map(x=>x.variant===1?{...x,metrics:{dps:129,dpsStdev:50}}:x);
const closeRanks=rankedScenario(closeRows);
assert.equal(closeRanks.best.name,"方案B");assert.equal(closeRanks.allComparable,true);
assert.equal(closeRanks.distinctBest,null);assert.equal(closeRanks.rivals[0].confirmed,false);
assert.equal(closeRanks.rivals[0].delta,1);
assert.equal(rankedScenario(coverageRows).distinctBest.name,"方案B");
const adjustedBatch=rankedScenario(coverageRows.map(x=>x.variant===1?{...x,metrics:{dps:123,dpsStdev:50}}:x));
assert.equal(adjustedBatch.best.name,"方案B");assert.equal(adjustedBatch.familyCritical,2.4);assert.equal(adjustedBatch.distinctBest,null);
assert.equal(adjustedBatch.rivals[0].confirmed,false);
const weakBase=rankedScenario(coverageRows.map(x=>x.variant===0?{...x,metrics:{dps:123,dpsStdev:50}}:x.variant===1?{...x,metrics:{dps:90,dpsStdev:50}}:x));
assert.equal(weakBase.best.name,"方案B");assert.equal(weakBase.familyBaselineConfirmed,false);assert.equal(weakBase.rivals[0].confirmed,true);assert.equal(weakBase.distinctBest,null);

const partialRanks=rankedScenario(coverageRows.slice(0,2));
assert.equal(partialRanks.best.name,"方案A");assert.equal(partialRanks.allComparable,false);assert.equal(partialRanks.distinctBest,null);
assert.equal(rankedScenario(coverageRows.map(x=>x.variant===1?{...x,error:true}:x)).distinctBest,null);
assert.equal(rankedScenario(coverageRows.map(x=>x.variant===1?{...x,iterations:200}:x)).distinctBest,null);
assert.equal(rankedScenario(coverageRows.map(x=>x.variant===1?{...x,metrics:{dps:120}}:x)).distinctBest,null);
assert.equal(rankedScenario(coverageRows.slice(0,2),2).distinctBest.name,"方案A");
const tankRows=coverageRows.map(x=>({...x,metrics:{tps:x.metrics.dps,tpsStdev:50,dtps:x.variant===1?80:100,death:0}}));
const tankRanks=rankedScenario(tankRows,3,"spec-3");
assert.equal(tankRanks.best.name,"方案B");assert.equal(tankRanks.rivals[0].tankOK,false);assert.equal(tankRanks.distinctBest,null);
assert.equal(rankedScenario(tankRows.map(x=>({...x,metrics:{...x.metrics,dtps:80}})),3,"spec-3").distinctBest.name,"方案B");
console.log("PASS: baseline wins versus distinct modeled leader, partial batches, uncertainty and tank survival");

const missingCandidate=coverageBatch(coverageRows.map(x=>x.variant===2?{...x,missingSetThresholds:[{setId:162,threshold:4}]}:x));
assert.equal(missingCandidate.best.name,"方案B");assert.equal(missingCandidate.coverageQualifiedBest,null);
assert.deepEqual(missingCandidate.best.coverage.changed,["套裝"]);
const missingBaseline=coverageBatch(coverageRows.map(x=>x.variant===0?{...x,missingEffectItemIds:[19323]}:x));
assert.equal(missingBaseline.coverageQualifiedBest,null);assert.equal(missingBaseline.best.coverage.status,"missing");
const incompleteLoser=coverageBatch(coverageRows.map(x=>x.variant===1?{...x,missingEffectEnchantIds:null}:x));
assert.equal(incompleteLoser.best.coverage.status,"no-known-missing");assert.equal(incompleteLoser.coverageQualifiedBest,null);
const commonMissing=coverageBatch(coverageRows.map(x=>({...x,missingEffectItemIds:[19323]})));
assert.equal(commonMissing.best.coverage.status,"missing");assert.deepEqual(commonMissing.best.coverage.changed,[]);assert.equal(commonMissing.coverageQualifiedBest,null);

const zeroRank=batchImport.combatGuildBatchResults(batchOut([batchMetric(0,"原始配裝",100),batchMetric(1,"零輸出候選",0)]),"spec-1");
assert.equal(zeroRank.groups[0].comparisons[0].percent,-100);
assert.equal(zeroRank.groups[0].best,null);
assert.throws(()=>batchImport.combatGuildBatchResults(batchOut([batchMetric(0,"原始配裝",0),batchMetric(1,"方案A",100)]),"spec-1"),/角色指標/);
assert.throws(()=>batchImport.combatGuildBatchResults(batchOut([...batchRows,batchRows[0]]),"spec-1"));
assert.throws(()=>batchImport.combatGuildBatchResults(batchOut(batchRows),"spec-2"));
const completeBatch= ["guild-50k","guild-boss","guild-5x50k"].flatMap(key=>[batchMetric(0,"原始配裝",100,key),batchMetric(1,"方案A",110,key)]);
assert.equal(batchImport.combatGuildBatchResults({...batchOut(completeBatch),expectedCases:6,finished:true},"spec-1").finished,true);
assert.equal(batchImport.combatGuildBatchResults({...batchOut(completeBatch),finished:true},"spec-1").finished,false);
assert.equal(batchImport.combatGuildBatchResults({...batchOut(completeBatch.slice(0,5)),expectedCases:6,finished:true},"spec-1").finished,false);
assert.equal(batchImport.combatGuildBatchResults({...batchOut(completeBatch),expectedCases:9,finished:true},"spec-1").finished,false);
assert.throws(()=>batchImport.combatGuildBatchResults({...batchOut(completeBatch),expectedCases:7,finished:true},"spec-1"));
assert.throws(()=>batchImport.combatGuildBatchResults(batchOut(completeBatch.map((x,i)=>i===5?{...x,name:"其他裝備"}:x)),"spec-1"));
const guildCoverage=combat.combatGuildCoverage({plannedScenarios:{"spec-1":{"guild-50k":3,"guild-boss":2,"guild-5x50k":1}},cases:[{spec:"spec-1",scenario:"guild-50k",iterations:1000,duration:60,dps:100,targetCount:1,targetHealth:50000,targetLevel:60,inFrontOfTarget:false},{spec:"spec-1",scenario:"guild-boss",iterations:1000,duration:180,dps:200,targetCount:1,targetHealth:300000,targetLevel:63,inFrontOfTarget:true}],failed:[{spec:"spec-1",scenario:"guild-50k"}]},"spec-1");
assert.equal(guildCoverage[0].ok,1);assert.equal(guildCoverage[0].failures,1);assert.equal(guildCoverage[0].planned,3);assert.equal(guildCoverage[1].ok,0);
console.log("PASS: multi-variant guild batches, immutable gear, per-scenario ranks, uncertainty, and validated encounter coverage");


const adjacentSet=confidence.nativeSetComparison({thresholds:[2,4],adjacentCounts:[1,3],cases:[cRow(0,1000),cRow(1,990),cRow(2,1020),cRow(4,1040)]},"dps");
assert.equal(adjacentSet.rows[0].activation,false);
assert.equal(adjacentSet.rows[1].activation,true);
assert.equal(adjacentSet.rows[1].previousDelta,30);
assert.equal(adjacentSet.rows[2].previousDelta,null);
assert.equal(adjacentSet.rows[1].previousConfirmed,true);
assert.ok(adjacentSet.rows[1].previousUncertainty>0);
assert.equal(adjacentSet.rows[2].previousUncertainty,null);
assert.equal(adjacentSet.rows[2].previousConfirmed,false);
assert.equal(adjacentSet.allComparable,false);assert.equal(adjacentSet.distinctBest,null);
const closeSet=confidence.nativeSetComparison({thresholds:[2,4],adjacentCounts:[1,3],cases:[cRow(0,1000),cRow(1,1000),cRow(2,1030),cRow(3,1040),cRow(4,1041)]},"dps");
assert.equal(closeSet.bestConfirmed.pieces,4);assert.equal(closeSet.allComparable,true);
assert.equal(closeSet.rows[3].previousDelta,1);assert.equal(closeSet.rows[3].previousConfirmed,false);
assert.equal(closeSet.distinctBest,null);assert.equal(closeSet.rivals.find(x=>x.pieces===3).confirmed,false);
const distinctSet=confidence.nativeSetComparison({thresholds:[2,4],adjacentCounts:[1,3],cases:[cRow(0,1000),cRow(1,1000),cRow(2,1030),cRow(3,1040),cRow(4,1080)]},"dps");
assert.equal(distinctSet.distinctBest.pieces,4);assert.equal(distinctSet.rows[3].previousConfirmed,true);
const adjustedSet=confidence.nativeSetComparison({thresholds:[2,4],adjacentCounts:[1,3],cases:[cRow(0,1000),cRow(1,1000),cRow(2,1030),cRow(3,1040),cRow(4,1055)]},"dps");
assert.equal(adjustedSet.rows[3].previousConfirmed,true);
assert.equal(adjustedSet.bestConfirmed.pieces,4);
assert.equal(adjustedSet.familyCritical,2.81);
assert.equal(adjustedSet.distinctBest,null);
assert.equal(adjustedSet.rivals.find(x=>x.pieces===3).confirmed,false);
const unexpectedSet=confidence.nativeSetComparison({thresholds:[2],cases:[cRow(0,1000),cRow(2,1100),cRow(3,1010)]},"dps");
assert.equal(unexpectedSet.allComparable,false);assert.equal(unexpectedSet.distinctBest,null);

const tankSet=confidence.nativeSetComparison({thresholds:[2],adjacentCounts:[1],cases:[0,1,2].map((pieces)=>({pieces,duration:60,iterations:1000,metrics:{tps:100+pieces*30,tpsStdev:10,dtps:pieces===1?70:80,death:0}}))},"tank");
assert.equal(tankSet.rows[1].confirmedWin,true);assert.equal(tankSet.rows[1].previousSurvival,false);
assert.equal(tankSet.rows[1].previousConfirmed,false);assert.equal(tankSet.distinctBest,null);
const missingAdjacentVariance=confidence.nativeSetComparison({thresholds:[2],adjacentCounts:[1],cases:[cRow(0,1000),{...cRow(1,1010),metrics:{dps:1010}},cRow(2,1100)]},"dps");
assert.equal(missingAdjacentVariance.rows[1].previousUncertainty,null);
assert.equal(missingAdjacentVariance.rows[1].previousConfirmed,false);assert.equal(missingAdjacentVariance.distinctBest,null);
assert.equal(confidence.nativeSetUncertainty(cRow(0,1000),{...cRow(2,1100),metrics:{dps:1100,dpsStdev:Infinity}},"dps"),null);
console.log("PASS: set adjacent-count uncertainty, distinct piece-count leader, missing trials and tank survival");

assert.deepEqual(adjacentSet.missingAdjacent,[3]);
assert.deepEqual(adjacentSet.missing,[]);
console.log("PASS: native set activation threshold versus adjacent-count controls and marginal deltas");


// An empty scatter slot cannot masquerade as set-effect improvement.
const unevenPools=new Map([["頭部",[tierItem(1,"A",10)]],["肩部",[tierItem(2,"A",10),tierItem(3,"",5)]]]);
const uneven=tierLogic.catalogSetTierComparison(unevenPools,"A",2,[{pieces:2,value:100}]);
assert.equal(uneven.rows[1].comparable,false);
assert.equal(uneven.rows[1].net,null);
assert.equal(uneven.rows[0].comparable,true);
assert.equal(uneven.rows[0].bonus,0);
assert.equal(uneven.rows[0].net,5);
assert.equal(uneven.firstWin,1); // Same shoulder slot wins on stats alone; two pieces remain incomparable.
assert.equal(uneven.firstActiveWin,null);
assert.equal(tierLogic.catalogSetTierComparison(tierPools,"A",3,[{pieces:2,value:5},{pieces:2,value:5}]).firstWin,null);
assert.equal(adjacentSet.best.pieces,4);assert.equal(adjacentSet.bestConfirmed.pieces,4);
assert.equal(adjacentSet.firstActivationWin,2);assert.equal(adjacentSet.firstActivationConfirmed,2);
const onePieceWin=confidence.nativeSetComparison({thresholds:[2],cases:[cRow(0,1000),cRow(1,1030),cRow(2,1020)]},"dps");
assert.equal(onePieceWin.firstConfirmed,1);assert.equal(onePieceWin.firstActivationConfirmed,2);
const epHelper=new Function(section("function epProfilesFor(","let epProfilesPromise=")+";const catalogWeightFields={strength:'力量',agility:'敏捷'};const combatPresetCommit='3b9c125a9b1387cd53ce2bb12969e0c6b54b813e';return epProfilesFor;")();
const ep={spec:"spec-1",label:"武器戰",variant:"arms",source:"ui/specs/warrior/dps/presets.ts",declaration:"PreBiSArmsEpWeights",panelWeights:{"力量":2.2,"敏捷":1.76}};
const epData={commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",profiles:[ep,{...ep,label:"duplicate"},{...ep,variant:"bad",panelWeights:{"命中":1}}]};
assert.deepEqual(epHelper(epData,"spec-1"),[ep]);
assert.deepEqual(epHelper(epData,"spec-2"),[]);
assert.deepEqual(epHelper({...epData,commit:"old"},"spec-1"),[]);
console.log("PASS: equal-slot coverage for set wins, duplicate bonus rejection, best tested threshold and versioned EP presets");


// Forever addon exports can be compact and carry signed random_suffix IDs.
// Use the pinned native item types rather than guessing positional slots.
const nativeImport=new Function(section("function nativeSetUncertainty(","function nativeSetComparison(")+"const gearClassIndex=id=>Math.min(8,Math.floor((Number(id.split('-')[1])-1)/3));"+section("function questChoiceGroup(","function questSourceText(")+section("const combatPaths=","function nativeBrowserView(")+";return {nativeImportGear,nativeCharacterRequest,nativeBrowserRequest,nativeBrowserResult,nativeBrowserBatchJobs,nativeBatchEvidence,nativeEvidenceReplay,nativeReplayAgreement,nativeCanonicalJSON,combatEquipmentSpec,combatModifierValid,combatCandidateReplacement,combatProcVariants,nativeProcBatchPlan,combatBrowserActionRows,nativeWeaponVariants,combatActionDelta,combatActionCoverage,combatActionOnly,combatActionRateUnit,combatEffectCoverage,combatEffectCoverageText,combatMissingEnchants,combatMissingSetThresholds,combatMissingSetCoverage,combatMissingSetCoverageText,nativeValidateEquipmentHands};")();
const metadata={items:{1:[1,0,0,4],2:[11,0,0,0],3:[11,0,0,0],4:[12,0,0,0],5:[12,0,0,0],6:[13,4,9,0],7:[14,0,0,0],8:[13,3,7,0],9:[13,2,9,0]},enchants:{99:true},suffixes:{"-15":true}};
const compactGear={items:[{id:1,random_suffix:-15},{id:2},{id:3},{id:4},{id:5},{id:6,enchant:99},{id:7}]};
const nativeGear=nativeImport.nativeImportGear(compactGear,metadata);
assert.equal(nativeGear.items.length,17);assert.equal(nativeGear.items[0].randomSuffix,-15);
assert.equal(nativeGear.items[10].id,2);assert.equal(nativeGear.items[11].id,3);
const procBase={items:nativeGear.items.map((x,i)=>i===14?{...x,enchant:99,randomSuffix:-15}:i===16?{...x,enchant:88}:{...x})};
const procPlan=nativeImport.combatProcVariants(procBase,"two","雙手武器",[6,99]);
assert.equal(procPlan.removedEnchant,99);
assert.equal(procPlan.position,"雙手武器");
assert.equal(procPlan.baseline.items[14].enchant,undefined);
assert.equal(procPlan.baseline.items[14].randomSuffix,undefined);
assert.equal(procPlan.removedSuffix,-15);
assert.equal(procBase.items[14].randomSuffix,-15);
assert.equal(procBase.items[14].enchant,99);
assert.equal(procPlan.variants.length,1);
assert.equal(procPlan.skipped.length,1);
assert.deepEqual(procPlan.variants[0].equipment.items[14],{id:99});
assert.deepEqual(procPlan.baseline.items[16],procBase.items[16]);
assert.deepEqual(procPlan.variants[0].equipment.items.filter((_,i)=>i!==14),procPlan.baseline.items.filter((_,i)=>i!==14));
assert.throws(()=>nativeImport.combatProcVariants(procBase,"two","主手",[99]),/模式/);
assert.throws(()=>nativeImport.combatProcVariants(procBase,"one","雙手武器",[99]),/模式/);


assert.equal(nativeGear.items[12].id,4);assert.equal(nativeGear.items[13].id,5);
assert.equal(nativeGear.items[14].id,6);assert.equal(nativeGear.items[15].id,undefined);assert.equal(nativeGear.items[16].id,7);
assert.deepEqual(nativeImport.nativeImportGear(nativeGear,metadata),nativeGear);
const weaponMeta={...metadata,items:{...metadata.items,10:[13,2,9,0],11:[13,2,9,0],12:[14,0,0,0],13:[13,4,9,0]}};
const gearA=nativeImport.nativeImportGear({items:[{id:1},{id:9},{id:10},{id:7}]},weaponMeta);
const gearB=nativeImport.nativeImportGear({items:[{id:1},{id:11},{id:8},{id:12}]},weaponMeta);
const offProc=nativeImport.combatProcVariants({items:gearA.items.map((x,i)=>i===15?{...x,enchant:99}:{...x})},"one","副手",[11]);
assert.equal(offProc.removedEnchant,99);
assert.equal(offProc.baseline.items[15].enchant,undefined);
assert.deepEqual(offProc.baseline.items[14],gearA.items[14]);
assert.equal(offProc.variants[0].equipment.items[15].id,11);
const handPlan=nativeImport.nativeWeaponVariants(gearA,gearB,weaponMeta);
assert.equal(handPlan.variants.length,5);
assert.deepEqual(handPlan.variants.map(v=>v.name),["只換主手","只換副手","只換遠程／聖物","主副手整組變更（保留遠程／聖物）","全部武器欄變更"]);
const meleePair=handPlan.variants[3].equipment;
assert.deepEqual(meleePair.items.slice(0,14),gearA.items.slice(0,14));
assert.deepEqual(meleePair.items.slice(14,16),gearB.items.slice(14,16));
assert.deepEqual(meleePair.items[16],gearA.items[16]);
assert.deepEqual(handPlan.variants[4].equipment,gearB);
assert.equal(new Set(handPlan.variants.map(v=>JSON.stringify(v.equipment))).size,5);
for(const [i,v] of handPlan.variants.slice(0,3).entries()){assert.deepEqual(v.equipment.items.slice(0,14),gearA.items.slice(0,14));assert.equal(v.equipment.items[14+i].id,gearB.items[14+i].id);assert.equal(v.equipment.items.filter((x,j)=>x.id!==gearA.items[j].id).length,1);}
const twoB=nativeImport.nativeImportGear({items:[{id:1},{id:13},{id:7}]},weaponMeta);
assert.equal(nativeImport.nativeWeaponVariants(gearA,twoB,weaponMeta).variants[0].name,"主副手整組轉換");
assert.equal(nativeImport.nativeWeaponVariants(gearA,twoB,weaponMeta).variants[0].equipment.items[15].id,undefined);
const exchanged={items:gearA.items.map((x,i)=>i===14?gearA.items[15]:i===15?gearA.items[14]:x)};
const exchangePlan=nativeImport.nativeWeaponVariants(gearA,exchanged,weaponMeta);assert.equal(exchangePlan.skipped.length,2);assert.equal(exchangePlan.variants.length,1);
const exchangedRanged={items:exchanged.items.map((x,i)=>i===16?gearB.items[16]:x)};
const exchangeRangedPlan=nativeImport.nativeWeaponVariants(gearA,exchangedRanged,weaponMeta);
assert.equal(exchangeRangedPlan.skipped.length,2);
assert.deepEqual(exchangeRangedPlan.variants.map(x=>x.name),["只換遠程／聖物","主副手整組變更（保留遠程／聖物）","全部武器欄變更"]);
assert.deepEqual(exchangeRangedPlan.variants[1].equipment,exchanged);
assert.deepEqual(exchangeRangedPlan.variants[2].equipment,exchangedRanged);
const twoAndRange={items:twoB.items.map((x,i)=>i===16?gearB.items[16]:x)};
const twoAndRangePlan=nativeImport.nativeWeaponVariants(gearA,twoAndRange,weaponMeta);
assert.equal(twoAndRangePlan.variants.length,3);
assert.deepEqual(twoAndRangePlan.variants[0].equipment,twoB);
assert.equal(new Set(twoAndRangePlan.variants.map(x=>JSON.stringify(x.equipment))).size,3);
assert.deepEqual(gearA.items.slice(14).map(x=>x.id),[9,10,7]);
console.log("PASS: isolate paired melee weapon changes from ranged stats and salvage legal hand exchanges");

assert.throws(()=>nativeImport.nativeWeaponVariants(gearA,gearA,weaponMeta),/沒有武器變更/);
assert.throws(()=>nativeImport.nativeWeaponVariants(gearA,{items:gearB.items.map((x,i)=>i===0?{}:x)},weaponMeta),/其他14格/);
const actionA=[{owner:"角色",kind:"spellId",id:50,tag:1,rank:2,damage:600},{owner:"角色",kind:"spellId",id:50,tag:2,rank:2,damage:120},{owner:"角色",kind:"spellId",id:51,damage:500}];
const actionB=[{...actionA[0],damage:720},{...actionA[1],damage:60},{owner:"角色",kind:"spellId",id:52,damage:500}];
assert.deepEqual(nativeImport.combatActionDelta(actionA,actionB,"damage",60).map(x=>[x.tag,x.a,x.b,x.delta]),[[1,10,12,2],[2,2,1,-1]]);
assert.equal(nativeImport.combatActionDelta([...actionA,actionA[0]],actionB,"damage",60).length,1);
assert.equal(nativeImport.combatActionDelta(actionA,actionB,"damage",0).length,0);
assert.equal(nativeImport.combatActionDelta([{...actionA[0],damage:1e308}],[{...actionA[0],damage:1e308}],"damage",0.01).length,0);
assert.equal(nativeImport.combatActionDelta([{...actionA[0],passive:true}],[{...actionB[0],passive:true}],"damage",60)[0].passive,true);
assert.equal(nativeImport.combatActionDelta([{...actionA[0],shielding:120}],[{...actionB[0],shielding:180}],"shielding",60)[0].delta,1);
assert.equal(nativeImport.combatActionDelta([{...actionA[0],owner:"寵物"}],actionB,"damage",60).length,0);
assert.equal(nativeImport.combatActionDelta([{...actionA[0],rank:3}],actionB,"damage",60).length,0);
assert.deepEqual(nativeImport.combatActionCoverage(actionA,actionB,"damage"),{matched:2,baselineOnly:1,candidateOnly:1,ambiguous:0});
assert.deepEqual(nativeImport.combatActionCoverage([...actionA,actionA[0]],actionB,"damage"),{matched:1,baselineOnly:1,candidateOnly:1,ambiguous:1});
assert.equal(nativeImport.combatActionDelta([{...actionA[0],damage:0}],actionB,"damage",60)[0].delta,12);
const eventRaw={iterationsDone:50,raidMetrics:{parties:[{players:[{dps:{avg:1},actions:[
 {id:{spellId:51},targets:[{hits:100,crits:50,misses:0,casts:50,ticks:150},{hits:50,crits:25,misses:5,casts:50,ticks:50}]},
 {id:{spellId:52},isPassive:true,targets:[{hits:50,critTicks:10}]},
 {id:{spellId:53},targets:[{hits:1.5,damage:50},{hits:5,damage:50}]}
]}]}]}};
const eventRows=nativeImport.combatBrowserActionRows(eventRaw);
assert.equal(eventRows[0].hits,3);assert.equal(eventRows[0].crits,1.5);assert.equal(eventRows[0].misses,.1);assert.equal(eventRows[0].casts,2);assert.equal(eventRows[0].ticks,4);
assert.equal(eventRows[1].passive,true);assert.equal(eventRows[1].critTicks,.2);
assert.equal(eventRows[2].hits,undefined);assert.equal(eventRows[2].damage,2);
const eventOther=eventRows.map(x=>x.id===51?{...x,hits:6,misses:0}:x);
const eventDiff=nativeImport.combatActionDelta(eventRows,eventOther,"hits",30);
assert.deepEqual(eventDiff.map(x=>[x.id,x.a,x.b,x.delta]),[[51,6,12,6],[52,2,2,0]]);
assert.equal(nativeImport.combatActionDelta(eventRows,eventOther,"misses",30)[0].delta,-.2);
assert.equal(nativeImport.combatActionRateUnit("hits"),"目標事件／分鐘");
assert.equal(nativeImport.combatActionRateUnit("damage"),"每秒");
assert.equal(nativeImport.combatActionOnly(eventRows,[eventRows[0]],"hits",30).baselineOnly[0].rate,2);
assert.equal(nativeImport.combatActionDelta([...eventRows,eventRows[0]],eventOther,"hits",30).length,1);
assert.equal(nativeImport.combatActionDelta(eventRows,eventOther,"procChance",30).length,0);

for(const n of [1,2,3,7,8,9,10,11,12])assert.equal(nativeImport.nativeValidateEquipmentHands(gearA,"spec-"+n,weaponMeta),gearA);
for(const n of [4,5,6,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28])assert.throws(()=>nativeImport.nativeValidateEquipmentHands(gearA,"spec-"+n,weaponMeta),/雙持/);
assert.throws(()=>nativeImport.nativeWeaponVariants(gearA,gearB,weaponMeta,"spec-26"),/雙持/);
const shieldMeta={...weaponMeta,items:{...weaponMeta.items,14:[13,3,7,0]}};
const shieldGear=nativeImport.nativeImportGear({items:[{id:1},{id:9},{id:14}]},shieldMeta);
for(const n of [1,2,3,4,5,6,16,17,18])assert.equal(nativeImport.nativeValidateEquipmentHands(shieldGear,"spec-"+n,shieldMeta),shieldGear);
for(const n of [7,8,9,10,11,12,13,14,15,19,20,21,22,23,24,25,26,27,28])assert.throws(()=>nativeImport.nativeValidateEquipmentHands(shieldGear,"spec-"+n,shieldMeta),/盾牌/);
const metaV2={metadataVersion:2,items:{101:[1,0,0,1,0,60],102:[1,0,0,4,0,60],103:[13,2,9,0,0,60],104:[13,4,8,0,0,60],105:[14,0,0,0,5,60],106:[14,0,0,0,6,60],107:[13,2,4,0,0,61],108:[13,2,4,0,0,60,2],109:[13,2,4,0,0,60],110:[14,0,0,0,1,60],111:[13,4,9,0,0,60],112:[1,0,0,1]},enchants:{},suffixes:{}};
const v2gear=(...ids)=>nativeImport.nativeImportGear({items:ids.map(id=>({id}))},metaV2);
for(const n of [1,7,10,19,22])assert.equal(nativeImport.nativeValidateEquipmentHands(v2gear(101,103),"spec-"+n,metaV2).items[14].id,103);
for(const n of [13,16,25,28])assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,103),"spec-"+n,metaV2),/近戰武器/);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(102,104),"spec-19",metaV2),/護甲/);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,107),"spec-4",metaV2),/需求等級/);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,108),"spec-1",metaV2),/職業限定/);
assert.equal(nativeImport.nativeValidateEquipmentHands(v2gear(101,108),"spec-4",metaV2).items[14].id,108);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,104,105),"spec-26",metaV2),/遠程/);
assert.equal(nativeImport.nativeValidateEquipmentHands(v2gear(101,104,106),"spec-26",metaV2).items[16].id,106);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,103,110),"spec-19",metaV2),/遠程/);
assert.equal(nativeImport.nativeValidateEquipmentHands(v2gear(101,103,110),"spec-8",metaV2).items[16].id,110);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(101,111),"spec-11",metaV2),/近戰武器/);
assert.throws(()=>nativeImport.nativeValidateEquipmentHands(v2gear(112),"spec-1",metaV2),/索引不完整/);
console.log("PASS: isolated hand swaps, atomic two-hand transitions, duplicate exchange safeguards and per-skill deltas");
const gapGear={items:Array.from({length:17},(_,i)=>i===11?{id:3}:i===15?{id:9}:{})};
assert.deepEqual(nativeImport.nativeImportGear(gapGear,metadata),gapGear);
assert.throws(()=>nativeImport.nativeImportGear({items:[{id:6},{id:8}]},metadata));
assert.throws(()=>nativeImport.nativeImportGear({items:[{id:888}]},metadata));
assert.throws(()=>nativeImport.nativeImportGear({items:[{id:1,random_suffix:-99}]},metadata));
for(const item of [{id:0,enchant:99},{id:0,random_suffix:-15},{id:0,randomSuffix:-15},[]]){
 assert.throws(()=>nativeImport.nativeImportGear({items:[{id:1},item]},metadata));
}
assert.deepEqual(nativeImport.nativeImportGear({items:[{id:1},{id:0,enchant:0,randomSuffix:0}]},metadata).items[0],{id:1});
assert.equal(nativeImport.combatEquipmentSpec([{name:"頭部",id:1,randomSuffix:-15}],"one").items[0].randomSuffix,-15);
assert.equal(nativeImport.combatModifierValid("randomSuffix","-15"),true);
assert.equal(nativeImport.combatModifierValid("enchant","-15"),false);
assert.equal(nativeImport.combatModifierValid("randomSuffix","-2147483647"),true);
assert.equal(nativeImport.combatModifierValid("randomSuffix","-2147483648"),false);
const oneSwap=nativeImport.combatCandidateReplacement(nativeGear,"two","戒指",99,2);
assert.equal(oneSwap.items[11].id,99);
assert.deepEqual(oneSwap.items[10],nativeGear.items[10]);
assert.deepEqual(oneSwap.items[0],nativeGear.items[0]);
assert.deepEqual(oneSwap.items[14],nativeGear.items[14]);
assert.deepEqual(nativeImport.combatCandidateReplacement(nativeGear,"two","頭部",1),nativeGear);
assert.deepEqual(nativeImport.combatCandidateReplacement(nativeGear,"two","頭部",99).items[0],{id:99});
assert.throws(()=>nativeImport.combatCandidateReplacement(nativeGear,"two","副手",99));
assert.throws(()=>nativeImport.combatCandidateReplacement(nativeGear,"two","戒指",2,2));
assert.throws(()=>nativeImport.combatCandidateReplacement(nativeGear,"two","戒指",99,3));
assert.equal(nativeGear.items[11].id,3);
assert.throws(()=>nativeImport.combatEquipmentSpec([{name:"飾品 1",id:13965},{name:"飾品 2",id:13968}],"one"),/三選一/);
const exclusiveMeta={...metadata,items:{...metadata.items,13965:[12,0,0,0],13966:[12,0,0,0]}};
assert.throws(()=>nativeImport.nativeImportGear({items:[{id:13965},{id:13966}]},exclusiveMeta),/三選一/);

const addon={class:"warrior",flavor:"forever",level:60,name:"測試",spec:"arms",race:"Orc",talents:"3-2-1",professions:[{name:"Engineering",level:300}],gear:compactGear};
const imported=nativeImport.nativeCharacterRequest(addon,gearRequest,"spec-1",metadata);
const importedPlayer=imported.request.raid.parties[0].players[0];
assert.equal(importedPlayer.race,"RaceOrc");assert.equal(importedPlayer.talentsString,"3-2-1");assert.equal(importedPlayer.profession1,"Engineering");assert.equal(importedPlayer.prof2Rank,0);
assert.deepEqual(importedPlayer.equipment,nativeGear);
assert.throws(()=>nativeImport.nativeCharacterRequest({...addon,flavor:"era"},gearRequest,"spec-1",metadata));
assert.throws(()=>nativeImport.nativeCharacterRequest({...addon,level:59},gearRequest,"spec-1",metadata));
assert.throws(()=>nativeImport.nativeCharacterRequest({...addon,class:"mage"},gearRequest,"spec-1",metadata));
assert.throws(()=>nativeImport.nativeCharacterRequest({...addon,spec:"fury"},gearRequest,"spec-1",metadata));
const localReq=nativeImport.nativeBrowserRequest(imported.request,"spec-1","guild-5x50k",50);
assert.deepEqual(nativeImport.nativeBrowserRequest(imported.request,"spec-1","guild-50k",50,1,metadata).raid.parties[0].players[0].equipment,nativeGear);
const badGearRequest=JSON.parse(JSON.stringify(imported.request));badGearRequest.raid.parties[0].players[0].equipment.items[14].id=999999;
assert.throws(()=>nativeImport.nativeBrowserRequest(badGearRequest,"spec-1","guild-50k",50,1,metadata),/缺少物品 ID/);
for(const patch of [{enableItemSwap:true},{enable_item_swap:true},{itemSwap:{items:[{id:1}]}},{item_swap:{swap_sets:[{}]}},{rotation:{actions:[{item_swap:{}}]}}]){
 const swapped=JSON.parse(JSON.stringify(imported.request));Object.assign(swapped.raid.parties[0].players[0],patch);
 assert.throws(()=>nativeImport.nativeBrowserRequest(swapped,"spec-1","guild-50k",50),/換裝/);
}
const multipleSpecs=JSON.parse(JSON.stringify(imported.request));multipleSpecs.raid.parties[0].players[0].mage={};
assert.throws(()=>nativeImport.nativeBrowserRequest(multipleSpecs,"spec-1","guild-50k",50),/職業/);
assert.equal(localReq.simOptions.iterations,50);assert.equal(localReq.encounter.targets.length,5);
assert.equal(localReq.raid.parties[0].players[0].inFrontOfTarget,false);
assert.throws(()=>nativeImport.nativeBrowserRequest(imported.request,"spec-1","guild-50k",1001));
const injected=JSON.parse(JSON.stringify(imported.request));injected.raid.parties[0].players[0].database={};
assert.throws(()=>nativeImport.nativeBrowserRequest(injected,"spec-1","guild-50k",50));
const nativeRaw={iterationsDone:50,avgIterationDuration:60,raidMetrics:{parties:[{players:[{name:"角色",dps:{avg:120}}]}]}};
assert.equal(nativeImport.nativeBrowserResult(nativeRaw,"spec-1",50).dps,120);
const zeroRaw=JSON.parse(JSON.stringify(nativeRaw));zeroRaw.raidMetrics.parties[0].players[0].dps.avg=0;
assert.equal(nativeImport.nativeBrowserResult(zeroRaw,"spec-1",50,true).dps,0);
assert.throws(()=>nativeImport.nativeBrowserResult(zeroRaw,"spec-1",50),/基準需為正數/);
delete zeroRaw.raidMetrics.parties[0].players[0].dps;zeroRaw.raidMetrics.parties[0].players[0].threat={avg:1};
assert.throws(()=>nativeImport.nativeBrowserResult(zeroRaw,"spec-1",50,true),/未取得有效/);
const tankRaw={iterationsDone:50,avgIterationDuration:60,raidMetrics:{parties:[{players:[{threat:{avg:500},dtps:{avg:300},chanceOfDeath:0}]}]}};
assert.equal(nativeImport.nativeBrowserResult(tankRaw,"spec-3",50).tps,500);
const tankIncomplete=JSON.parse(JSON.stringify(tankRaw));delete tankIncomplete.raidMetrics.parties[0].players[0].chanceOfDeath;
assert.throws(()=>nativeImport.nativeBrowserResult(tankIncomplete,"spec-3",50),/坦克結果/);
tankIncomplete.raidMetrics.parties[0].players[0].chanceOfDeath=1.1;
assert.throws(()=>nativeImport.nativeBrowserResult(tankIncomplete,"spec-3",50),/坦克結果/);
delete tankIncomplete.raidMetrics.parties[0].players[0].dtps;
tankIncomplete.raidMetrics.parties[0].players[0].chanceOfDeath=0;
assert.throws(()=>nativeImport.nativeBrowserResult(tankIncomplete,"spec-3",50),/坦克結果/);
const actionNative={iterationsDone:50,raidMetrics:{parties:[{players:[{name:"角色",dps:{avg:120},actions:[{id:{spellId:123,rank:2},targets:[{damage:5000,threat:1000,manualCasts:100},{damage:1000,threat:500,manualCasts:50}]},{id:{itemId:456},isPassive:true,targets:[{damage:500}]},{id:{spellId:123,itemId:789},targets:[{damage:999999}]},{id:{spellId:789},targets:[{damage:-10},{damage:"400"}]}],pets:[{name:"狼",actions:[{id:{otherId:"OtherActionAttack"},targets:[{damage:2500}]}]}]},{name:"Target Dummy 1",dps:{avg:0},actions:[{id:{spellId:999},targets:[{damage:999999}]}]}]}]}};
const browserActions=nativeImport.combatBrowserActionRows(actionNative);
assert.equal(browserActions.length,3);
assert.equal(browserActions[0].damage,120);
assert.equal(browserActions[0].threat,30);
assert.equal(browserActions[0].manualCasts,3);
assert.equal(browserActions[0].rank,2);
assert.equal(browserActions[1].passive,true);
assert.equal(browserActions[2].owner,"角色／狼");
assert.equal(browserActions[2].damage,50);
assert.equal(nativeImport.combatBrowserActionRows(actionNative,"0:1").length,0);
const partialMetric={iterationsDone:50,raidMetrics:{parties:[{players:[{dps:{avg:1},actions:[{id:{spellId:25},targets:[{damage:500,healing:0},{damage:-1,healing:0}]},{id:{spellId:26},targets:[{damage:0}]}]}]}]}};
const partialRows=nativeImport.combatBrowserActionRows(partialMetric);
assert.equal(partialRows.length,2);
assert.equal(partialRows[0].damage,undefined);
assert.equal(partialRows[0].healing,0);
assert.equal(partialRows[1].damage,0);
assert.equal(nativeImport.combatBrowserActionRows({...actionNative,iterationsDone:0}).length,0);
assert.equal(nativeImport.combatBrowserActionRows({iterationsDone:50,raidMetrics:{parties:[{players:[{name:"A",dps:{avg:1}},{name:"B",dps:{avg:1}}]}]}}).length,0);
assert.throws(()=>nativeImport.nativeBrowserResult(nativeRaw,"spec-1",200));
assert.throws(()=>nativeImport.nativeBrowserResult(nativeRaw,"spec-13",50));
console.log("PASS: in-site character import with compact slots, signed suffixes, class/level/spec gates and native result validation");


const standalone=nativeImport.nativeCharacterRequest({player:importedPlayer,encounter:{duration:60,targets:[{}]},raidBuffs:{},partyBuffs:{}},null,"spec-1",metadata);
assert.deepEqual(standalone.request.raid.parties[0].players[0].equipment,nativeGear);
const wrongClass=JSON.parse(JSON.stringify(imported.request));wrongClass.raid.parties[0].players[0].class="ClassMage";
assert.throws(()=>nativeImport.nativeBrowserRequest(wrongClass,"spec-1","guild-50k",50));
assert.throws(()=>nativeImport.nativeCharacterRequest(wrongClass,null,"spec-1",metadata),/職業/);
assert.throws(()=>nativeImport.nativeCharacterRequest(injected,null,"spec-1",metadata),/自訂引擎/);
const wrongRotation=JSON.parse(JSON.stringify(imported.request));wrongRotation.raid.parties[0].players[0].rotation="invalid";
assert.throws(()=>nativeImport.nativeCharacterRequest(wrongRotation,null,"spec-1",metadata),/技能優先序/);
assert.throws(()=>nativeImport.nativeBrowserRequest(imported.request,"spec-1","__proto__",50),/不明公會/);
assert.throws(()=>nativeImport.nativeBrowserRequest(imported.request,"spec-1","constructor",50),/不明公會/);
const sameGearVariant={name:"附魔測試",mode:"two",equipment:{items:nativeGear.items.map((x,i)=>i===0?{...x,enchant:99}:x)}};
const localBatch=combat.combatGuildBatch(imported.request,"spec-1",[sameGearVariant]);
const nativeBatchJobs=nativeImport.nativeBrowserBatchJobs(localBatch,"spec-1",metadata,200);
assert.equal(nativeBatchJobs.length,6);
assert.equal(nativeBatchJobs[1].request.raid.parties[0].players[0].equipment.items[0].enchant,99);
assert.equal(nativeBatchJobs[5].request.encounter.targets.length,5);
assert.equal(nativeBatchJobs[5].request.simOptions.iterations,200);
const contaminated=JSON.parse(JSON.stringify(localBatch));contaminated.cases[1].request.raid.parties[0].players[0].talentsString="0-0-0";
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(contaminated,"spec-1",metadata,200));
const mismatchedGear=JSON.parse(JSON.stringify(localBatch));
mismatchedGear.cases[5].request.raid.parties[0].players[0].equipment.items[0].enchant=0;
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(mismatchedGear,"spec-1",metadata,200));
const mismatchedName=JSON.parse(JSON.stringify(localBatch));mismatchedName.cases[5].name="其他方案";
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(mismatchedName,"spec-1",metadata,200));
const mismatchedConfig=JSON.parse(JSON.stringify(localBatch));
for(const x of mismatchedConfig.cases.filter(x=>x.scenario==="guild-boss"))x.request.raid.parties[0].players[0].talentsString="1-1-1";
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(mismatchedConfig,"spec-1",metadata,200));
assert.equal(nativeImport.nativeCanonicalJSON({b:[1,{z:2,a:3}],a:true}),nativeImport.nativeCanonicalJSON({a:true,b:[1,{a:3,z:2}]}));
assert.ok(nativeImport.nativeCanonicalJSON([1,2])!==nativeImport.nativeCanonicalJSON([2,1]));
const reorderKeys=x=>Array.isArray(x)?x.map(reorderKeys):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).reverse().map(([k,v])=>[k,reorderKeys(v)])):x;
const reorderedBatch=JSON.parse(JSON.stringify(localBatch));reorderedBatch.cases[1].request=reorderKeys(reorderedBatch.cases[1].request);
assert.equal(nativeImport.nativeBrowserBatchJobs(reorderedBatch,"spec-1",metadata,200).length,localBatch.cases.length);
const scopedAB=combat.combatGuildBatch(imported.request,"spec-1",[sameGearVariant],["guild-50k"]);
assert.equal(scopedAB.cases.length,2);
assert.deepEqual(scopedAB.scenarios,["guild-50k"]);
assert.equal(nativeImport.nativeBrowserBatchJobs(scopedAB,"spec-1",metadata,200).length,2);
assert.deepEqual(nativeImport.nativeBrowserBatchJobs({...scopedAB,cases:[...scopedAB.cases].reverse()},"spec-1",metadata,200).map(x=>x.variant),[0,1]);
assert.throws(()=>nativeImport.nativeBrowserBatchJobs({...scopedAB,scenarios:["guild-boss"]},"spec-1",metadata,200));
assert.throws(()=>combat.combatGuildBatch(imported.request,"spec-1",[sameGearVariant],["guild-50k","guild-boss"]));
const scopedResult={...batchOut(completeBatch.slice(0,2)),scenarios:["guild-50k"],expectedCases:2,finished:true};
const scopedSummary=batchImport.combatGuildBatchResults(scopedResult,"spec-1");
const procPolicy={position:"雙手武器",removedEnchant:99,policy:"tested-slot-unenchanted"};
assert.equal(scopedSummary.procComparison,null);
assert.deepEqual(batchImport.combatGuildBatchResults({...scopedResult,procComparison:procPolicy},"spec-1").procComparison,procPolicy);
for(const invalid of [{...procPolicy,removedEnchant:"99"},{...procPolicy,position:"頭部"},{...procPolicy,policy:"unknown"}])assert.throws(()=>batchImport.combatGuildBatchResults({...scopedResult,procComparison:invalid},"spec-1"),/附魔比較標記/);
assert.throws(()=>nativeImport.nativeBrowserBatchJobs({...scopedAB,procComparison:procPolicy},"spec-1",metadata,200),/特殊武器比較須/);
const genuineProc=JSON.parse(JSON.stringify(scopedAB));
genuineProc.procComparison=procPolicy;
for(const row of genuineProc.cases){const eq=row.request.raid.parties[0].players[0].equipment;delete eq.items[14].enchant;if(row.variant){eq.items[0]={...nativeGear.items[0]};eq.items[14]={id:13};}}
assert.equal(nativeImport.nativeBrowserBatchJobs(genuineProc,"spec-1",weaponMeta,200).length,2);
const evidenceJobs=nativeImport.nativeBrowserBatchJobs(genuineProc,"spec-1",weaponMeta,200);
const evidenceResults={...scopedResult,cases:scopedResult.cases.map((x,i)=>({...x,name:evidenceJobs[i].name,iterations:200})),expectedCases:2,finished:true};
const beforeEvidence=JSON.stringify([evidenceJobs,evidenceResults]);
const evidence=nativeImport.nativeBatchEvidence(evidenceJobs,evidenceResults,"spec-1","twohand");
assert.equal(evidence.format,"tomb-native-evidence/1");assert.equal(evidence.build,"twohand");assert.equal(evidence.finished,true);
assert.equal(evidence.requests.length,2);assert.equal(evidence.requests[1].status,"recorded");
assert.equal(evidence.requests[1].request.simOptions.randomSeed,"1");
assert.equal(evidence.comparisons[0].changes.length,1);assert.equal(evidence.comparisons[0].changes[0].index,14);
assert.equal(evidence.comparisons[0].changes[0].after.id,13);
assert.equal(JSON.stringify([evidenceJobs,evidenceResults]),beforeEvidence);
evidence.requests[0].request.simOptions.iterations=1;assert.equal(evidenceJobs[0].request.simOptions.iterations,200);
const partialEvidence=nativeImport.nativeBatchEvidence(evidenceJobs,{...evidenceResults,cases:evidenceResults.cases.slice(0,1),finished:false},"spec-1","twohand");
assert.equal(partialEvidence.finished,false);assert.equal(partialEvidence.requests[1].status,"pending");assert.equal(partialEvidence.comparisons.length,0);
const failedEvidence=nativeImport.nativeBatchEvidence(evidenceJobs,{...evidenceResults,cases:[evidenceResults.cases[0],{scenario:"guild-50k",variant:1,name:evidenceJobs[1].name,error:"engine"}]},"spec-1","twohand");
assert.equal(failedEvidence.requests[1].status,"failed");assert.equal(failedEvidence.comparisons.length,0);
assert.throws(()=>nativeImport.nativeBatchEvidence(evidenceJobs,{...evidenceResults,cases:evidenceResults.cases.map(x=>({...x,iterations:100}))},"spec-1","twohand"),/請求不符/);
const replayResults={...evidenceResults,effectCoverageCommit:combat.combatPresetCommit,cases:evidenceResults.cases.map((x,i)=>({...x,missingEffectItemIds:evidenceJobs[i].missingEffectItemIds,missingEffectEnchantIds:evidenceJobs[i].missingEffectEnchantIds,missingSetThresholds:evidenceJobs[i].missingSetThresholds}))};
const replaySource=nativeImport.nativeBatchEvidence(evidenceJobs,replayResults,"spec-1","twohand");
const replayBefore=JSON.stringify(replaySource),replay=nativeImport.nativeEvidenceReplay(replaySource,"spec-1","twohand",weaponMeta);
assert.equal(replay.iterations,200);assert.equal(replay.batch.weaponComparison,true);
assert.deepEqual(nativeImport.nativeBrowserBatchJobs(replay.batch,"spec-1",weaponMeta,200),evidenceJobs);
assert.equal(JSON.stringify(replaySource),replayBefore);
const agreement=nativeImport.nativeReplayAgreement(replaySource,replay.evidence);
assert.equal(agreement.complete,true);assert.equal(agreement.counts.match,2);
const copyEvidence=()=>JSON.parse(replayBefore);
const numericallyClose=copyEvidence();numericallyClose.results.cases[1].metrics.dps+=1e-8;
assert.equal(nativeImport.nativeReplayAgreement(replaySource,numericallyClose).complete,true);
const numericallyDifferent=copyEvidence();numericallyDifferent.results.cases[1].metrics.dps+=1;
const mismatch=nativeImport.nativeReplayAgreement(replaySource,numericallyDifferent);
assert.equal(mismatch.complete,false);assert.equal(mismatch.counts.different,1);
const absentMetric=copyEvidence();delete absentMetric.results.cases[1].metrics.dps;
assert.equal(nativeImport.nativeReplayAgreement(replaySource,absentMetric).counts.unknown,1);
const missingReplay=copyEvidence();missingReplay.requests[1].status="pending";missingReplay.results.cases.pop();missingReplay.finished=false;
assert.equal(nativeImport.nativeReplayAgreement(replaySource,missingReplay).counts["no-replay"],1);
assert.equal(nativeImport.nativeReplayAgreement(missingReplay,replaySource).counts["no-original"],1);
const mismatchedSeed=copyEvidence();mismatchedSeed.requests[1].request.simOptions.randomSeed="9";
assert.throws(()=>nativeImport.nativeReplayAgreement(replaySource,mismatchedSeed),/條件不一致/);
assert.equal(JSON.stringify(replaySource),replayBefore);

assert.throws(()=>nativeImport.nativeEvidenceReplay(replaySource,"spec-1","other",weaponMeta),/構築/);
for(const [edit,pattern] of [
 [x=>x.requests[1].request.simOptions.randomSeed="2",/固定模擬條件/],
 [x=>x.requests[1].request.encounter.duration=30,/固定模擬條件/],
 [x=>x.requests[1].status="pending",/狀態/],
 [x=>x.comparisons[0].delta=999,/摘要/],
 [x=>x.results.cases[1].missingEffectItemIds=[19323],/缺失效果標記/],
 [x=>x.requests[1].request.raid.parties[0].players[0].talentsString="tampered",/條件不一致/]
]){const bad=JSON.parse(replayBefore);edit(bad);assert.throws(()=>nativeImport.nativeEvidenceReplay(bad,"spec-1","twohand",weaponMeta),pattern);}


const preflight=nativeImport.nativeProcBatchPlan(genuineProc.cases[0].request,"spec-1","雙手武器",[13,99999999,9,6],"guild-50k",weaponMeta);
assert.equal(preflight.variants.length,1);assert.equal(preflight.variants[0].equipment.items[14].id,13);assert.equal(preflight.skipped.length,3);
assert.equal(nativeImport.nativeBrowserBatchJobs(preflight.batch,"spec-1",weaponMeta,200).length,2);
assert.equal(preflight.batch.procComparison.policy,"tested-slot-unmodified");
assert.deepEqual(preflight.testedWeapons.map(x=>x.itemId),[6,13]);
assert.equal(preflight.testedWeapons.every(x=>x.missing===false),true);
const avMeta={...weaponMeta,items:{...weaponMeta.items,19323:[13,4,9,0]}};
const avPlan=nativeImport.nativeProcBatchPlan(genuineProc.cases[0].request,"spec-1","雙手武器",[19323],"guild-50k",avMeta);
assert.equal(avPlan.testedWeapons[1].itemId,19323);
assert.equal(avPlan.testedWeapons[1].missing,true);
assert.equal(avPlan.testedWeapons[1].controlOnly,true);
assert.equal(nativeImport.nativeBrowserBatchJobs(avPlan.batch,"spec-1",avMeta,200)[1].missingEffectItemIds.includes(19323),true);
assert.equal(preflight.batch.procComparison.removedSuffix,genuineProc.cases[0].request.raid.parties[0].players[0].equipment.items[14].randomSuffix??0);
const suffixSource=JSON.parse(JSON.stringify(genuineProc.cases[0].request));
suffixSource.raid.parties[0].players[0].equipment.items[14].randomSuffix=-15;
const suffixPlan=nativeImport.nativeProcBatchPlan(suffixSource,"spec-1","雙手武器",[13],"guild-50k",weaponMeta);
assert.equal(suffixPlan.removedSuffix,-15);
assert.equal(suffixPlan.batch.procComparison.removedSuffix,-15);
assert.equal(nativeImport.nativeBrowserBatchJobs(suffixPlan.batch,"spec-1",weaponMeta,200).length,2);
assert.equal(suffixSource.raid.parties[0].players[0].equipment.items[14].randomSuffix,-15);
for(const i of [0,1]){
 const bad=JSON.parse(JSON.stringify(suffixPlan.batch));bad.cases[i].request.raid.parties[0].players[0].equipment.items[14].randomSuffix=-15;
 assert.throws(()=>nativeImport.nativeBrowserBatchJobs(bad,"spec-1",weaponMeta,200),/特殊武器比較須/);
}
assert.deepEqual(batchImport.combatGuildBatchResults({...scopedResult,procComparison:suffixPlan.batch.procComparison},"spec-1").procComparison,suffixPlan.batch.procComparison);
assert.throws(()=>batchImport.combatGuildBatchResults({...scopedResult,procComparison:{...suffixPlan.batch.procComparison,removedSuffix:"-15"}},"spec-1"),/詞綴比較標記/);

assert.throws(()=>nativeImport.nativeProcBatchPlan(genuineProc.cases[0].request,"spec-1","雙手武器",[99999999,9],"guild-50k",weaponMeta));
assert.throws(()=>nativeImport.nativeProcBatchPlan(genuineProc.cases[0].request,"spec-1","主手",[9],"guild-50k",weaponMeta),/基準角色/);
assert.ok(section("function nativeBrowserView(","function combatLab(").includes("function run(batch=null,replayOriginal=null)"));
assert.ok(!section("function nativeBrowserView(","function combatLab(").includes("async function run(batch=null,replayOriginal=null)"));

const mislabeledProc=JSON.parse(JSON.stringify(genuineProc));mislabeledProc.procComparison.position="主手";
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(mislabeledProc,"spec-1",weaponMeta,200),/特殊武器比較須/);
const mixedHandProc=JSON.parse(JSON.stringify(genuineProc));mixedHandProc.cases[1].request.raid.parties[0].players[0].equipment.items[14]={id:9};
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(mixedHandProc,"spec-1",weaponMeta,200),/特殊武器比較須/);
const oneHandProc=JSON.parse(JSON.stringify(genuineProc));oneHandProc.procComparison.position="主手";
for(const row of oneHandProc.cases)row.request.raid.parties[0].players[0].equipment.items[14]={id:row.variant?10:9};
assert.equal(nativeImport.nativeBrowserBatchJobs(oneHandProc,"spec-1",weaponMeta,200).length,2);
const emptyProc=JSON.parse(JSON.stringify(oneHandProc));emptyProc.cases[0].request.raid.parties[0].players[0].equipment.items[14]={};
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(emptyProc,"spec-1",weaponMeta,200),/特殊武器比較須/);
assert.throws(()=>nativeImport.combatProcVariants({items:gearA.items.map((x,i)=>i===15?{}:x)},"one","副手",[11]),/基準武器/);

genuineProc.cases[1].request.raid.parties[0].players[0].equipment.items[14].enchant=99;
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(genuineProc,"spec-1",weaponMeta,200),/特殊武器比較須/);
assert.equal(scopedSummary.groups.length,1);
assert.equal(scopedSummary.finished,true);
assert.equal(scopedSummary.groups[0].best.name,"方案A");
assert.equal(scopedSummary.groups[0].best.percent,10);
assert.throws(()=>batchImport.combatGuildBatchResults({...scopedResult,cases:[scopedResult.cases[0],{...scopedResult.cases[1],variant:5}]},"spec-1"),/無效方案/);
assert.throws(()=>nativeImport.nativeBrowserBatchJobs({...scopedAB,cases:[scopedAB.cases[0],null]},"spec-1",metadata,200),/無效/);
assert.throws(()=>nativeImport.nativeBrowserBatchJobs({...scopedAB,cases:[scopedAB.cases[0],{...scopedAB.cases[1],name:"A".repeat(81)}]},"spec-1",metadata,200),/無效/);
assert.throws(()=>nativeImport.nativeBrowserBatchJobs({...scopedAB,cases:[scopedAB.cases[0],{...scopedAB.cases[1],name:" 原始配裝"}]},"spec-1",metadata,200),/無效/);
const duplicateBaseline=JSON.parse(JSON.stringify(scopedAB));
duplicateBaseline.cases[1].request.raid.parties[0].players[0].equipment=duplicateBaseline.cases[0].request.raid.parties[0].players[0].equipment;
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(duplicateBaseline,"spec-1",metadata,200),/完全相同/);
const duplicateCandidate={...scopedAB,cases:[...scopedAB.cases,{...scopedAB.cases[1],variant:2,name:"另一個名稱"}]};
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(duplicateCandidate,"spec-1",metadata,200),/完全相同/);
assert.throws(()=>batchImport.combatGuildBatchResults({...scopedResult,cases:[scopedResult.cases[0],{...scopedResult.cases[1],name:"方案A " }]},"spec-1"),/無效方案/);

assert.equal(batchImport.combatGuildBatchResults({...scopedResult,cases:scopedResult.cases.slice(0,1)},"spec-1").finished,false);
assert.throws(()=>batchImport.combatGuildBatchResults({...scopedResult,scenarios:["guild-boss"]},"spec-1"));

const tooManyDummies=JSON.parse(JSON.stringify(localBatch));tooManyDummies.cases[0].request.raid.targetDummies=25;
assert.throws(()=>nativeImport.nativeBrowserBatchJobs(tooManyDummies,"spec-1",metadata,200),/假人/);
console.log("PASS: standalone settings and controlled native browser batch comparison");

// Caster DPS must use actual damage, not the larger healing number.
const casterRules=new Function(section("const rogueProfiles=","function syncWeaponCards")+section("function weaponDpsKey(","function weaponPosition(")+";return {casterDpsSpec,casterHealingReview,casterHealingGear,casterHealingEffect,skillGate,effectiveGearWeights,catalogRoleWeights,modelScore};")();
for(let i=1;i<=28;i++){
 const id="spec-"+i,isCaster=[15,16,19,20,21,22,23,24,25].includes(i);
 assert.equal(casterRules.casterDpsSpec(id),isCaster,id);
 const w=casterRules.effectiveGearWeights(id,{"治療加成":10,"法術傷害":2});
 assert.equal(w["治療加成"],isCaster?undefined:10,id+" healing gate");
 assert.equal(w["法術傷害"],2,id+" damage");
}
assert.equal(casterRules.casterHealingReview({"治療加成":120,"智力":20,"精神":10}),true);
assert.equal(casterRules.casterHealingReview({"治療加成":120,"法術傷害":40}),true);
assert.equal(casterRules.casterHealingReview({"法術傷害與治療":55}),false);
assert.equal(casterRules.casterHealingReview({"治療加成":20,"法術傷害":55}),true);
assert.equal(casterRules.modelScore({stats:{"治療加成":120,"法術傷害":40}},{"治療加成":10,"法術傷害":2},{},"spec-20").total,80);
assert.equal(casterRules.modelScore({stats:{"法術傷害與治療":55}},{"法術傷害":2},{},"spec-20").total,110);
assert.equal(casterRules.modelScore({stats:{"治療加成":120}},{"治療加成":2},{},"spec-14").total,240);
const casterFixture=[
 itemForPlan(9101,"Head","Cloth",0,{healing:120,spell_damage:40,intellect:10}),
 itemForPlan(9102,"Head","Cloth",0,{spell_power:55,intellect:10}),
 itemForPlan(9103,"Head","Cloth",0,{healing:150,intellect:50}),
 itemForPlan(9104,"Head","Cloth",0,{spell_damage:100,estimated:1})
];
const casterProf={Mage:{armor:{Cloth:1},weapons:["Dagger","Staff"]}};
const casterWeight={"法術傷害":1,"治療加成":100};
assert.equal(expansion.catalogPositionRankScore(casterFixture[0],"頭部",casterWeight,"spec-20").total,40);
assert.equal(expansion.catalogPositionRankScore(casterFixture[0],"頭部",casterWeight,"spec-20").rankable,false);
assert.equal(expansion.catalogPositionRankScore(casterFixture[1],"頭部",casterWeight,"spec-20").total,55);
assert.equal(expansion.catalogPositionRankScore(casterFixture[2],"頭部",{"智力":1,...casterWeight},"spec-20").rankable,false);
assert.equal(expansion.catalogPositionRankScore(casterFixture[3],"頭部",casterWeight,"spec-20").rankable,false);
assert.equal(expansion.catalogArmorPlan({id:"spec-20"},casterFixture,casterProf,casterWeight).groups.find(g=>g.slot==="頭部").picks[0].item.id,9102);
assert.equal(expansion.catalogArmorPlan({id:"spec-14"},casterFixture,{Priest:{armor:{Cloth:1},weapons:[]}},{"治療加成":1}).groups.find(g=>g.slot==="頭部").picks[0].item.id,9103);
const casterWeaponFixture=[
 weaponForPlan(9111,"Two-Hand","Staff",70,{healing:120,spell_damage:40}),
 weaponForPlan(9112,"Two-Hand","Staff",30,{spell_power:55}),
 weaponForPlan(9113,"Two-Hand","Staff",80,{healing:150,intellect:80})
];
assert.equal(expansion.catalogWeaponPlan({id:"spec-20"},casterWeaponFixture,casterProf,casterWeight).melee.picks[0].item.id,9112);
assert.equal(weaponDisplay.auditEquipmentChoices([{name:"頭部",items:[{id:9103,review:"偏治療"}]}])[0].featured,null);
assert.equal(weaponDisplay.auditEquipmentChoices([{name:"頭部",items:[{id:9103,model:{incomplete:true}}]}])[0].featured,null);
console.log("PASS: all 28 role gates, caster damage aliases, healing-dominant review, explicit damage vs healing, armor and weapon selection, safe empty featured slots");

// Guild policy: even a healing item with MORE spell damage than a DPS item must be excluded.
// Cover every physical equipment position, both ring/trinket slots, both weapon layouts and all nine caster specializations.
const strictCasterIds=[15,16,19,20,21,22,23,24,25].map(n=>"spec-"+n);
const allCasterProf=Object.fromEntries(["Priest","Shaman","Mage","Warlock","Druid"].map(cls=>[cls,{armor:{Cloth:1,Leather:1,Mail:40,Shield:1},weapons:["Dagger","Staff","One-Handed Mace","One-Handed Sword"]}]));
const strictSlots=["Head","Neck","Shoulder","Back","Chest","Wrist","Hands","Waist","Legs","Feet","Finger","Trinket","Main Hand","Held In Off-hand","Two-Hand"];
const strictRecords=strictSlots.flatMap((slot,i)=>{
 const weapon=["Main Hand","Two-Hand"].includes(slot),subclass=slot==="Main Hand"?"Dagger":slot==="Two-Hand"?"Staff":["Neck","Finger","Trinket","Held In Off-hand"].includes(slot)?"Miscellaneous":"Cloth";
 const base={slot,subclass,item_class:weapon?"Weapon":"Armor",quality:3,source_summary:"Quest",name:"Damage fixture "+slot};
 return [
  {...base,id:9200+i*10,spell_power:200,healing:1},
  {...base,id:9201+i*10,spell_damage:150,effects:"Equip: increases healing done by spells by 99."},
  {...base,id:9202+i*10,spell_damage:100,name:"Vestment of Healing"},
  {...base,id:9203+i*10,spell_damage:30,effects:"Equip: Increases damage and healing done by magical spells by 30."},
  {...base,id:9204+i*10,spell_power:25},
  {...base,id:9205+i*10,spell_power:200,estimated:1},
  {...base,id:9206+i*10,spell_damage:200,catalogConflict:true},
 ];
});
for(const id of strictCasterIds){
 const spec={id},data={items:strictRecords,prof:allCasterProf,meta:{client_build:"fixture"}},slots=expansion.casterCatalogSlots(spec,data,{"法術傷害":1,"治療加成":100});
 for(const [slot,rows] of slots){
  assert.ok(rows.length>0,id+" "+slot);
  assert.ok(rows.every(x=>[3,4].includes(Number(x.id)%10)),id+" "+slot+" healer or unverified row");
  assert.equal(Number(rows[0].id)%10,3,id+" "+slot+" best clean output item");
  assert.ok(rows.every(x=>!casterRules.casterHealingGear(x)),id+" "+slot);
 }
 const armor=expansion.catalogArmorPlan(spec,strictRecords,allCasterProf,{"法術傷害":1,"治療加成":100});
 assert.equal(armor.filled,14,id+" complete armor plan");
 assert.ok(armor.groups.flatMap(g=>g.picks).every(x=>[3,4].includes(x.item.id%10)));
 const weapons=expansion.catalogWeaponPlan(spec,strictRecords,allCasterProf,{"法術傷害":1,"治療加成":100});
 assert.ok(weapons.melee?.picks.length>0,id+" weapon plan");
 assert.ok(weapons.melee.picks.every(x=>[3,4].includes(x.item.id%10)));
 assert.equal(casterRules.skillGate(id,{slot:"頭部",type:"布甲",stats:{"治療加成":1,"法術傷害":999}}),"法系輸出禁止推薦專用治療裝");
 assert.equal(casterRules.skillGate(id,{slot:"頭部",type:"布甲",stats:{"法術傷害與治療":30}}),"");
 const quests=questReview(spec,strictRecords,allCasterProf,{"法術傷害":1},100);
 assert.ok(quests.groups.every(g=>g.ranked.every(x=>[3,4].includes(x.item.id%10))));
 assert.ok(quests.groups.every(g=>g.unranked.every(x=>!casterRules.casterHealingGear(x))));
 assert.equal(expansion.casterCatalogSlots(spec,{...data,items:strictRecords.filter(x=>casterRules.casterHealingGear(x))},{"法術傷害":1}).size,0,id+" no healing fallback");
}
for(const id of ["spec-4","spec-13","spec-14","spec-18","spec-28"])assert.equal(casterRules.skillGate(id,{slot:"頭部",type:"布甲",stats:{"治療加成":100}}),"",id);
for(const value of ["Equip: Increases healing done by spells and effects by 100.","Use: Heals the target for 200.","裝備：提高治療效果100。","Equip: Increases damage and healing by 20. | Use: Heal target."])assert.equal(casterRules.casterHealingEffect(value),true,value);
for(const value of ["Equip: Increases damage and healing done by magical spells and effects by 30.","法術傷害與治療 +30","Equip: Increases spell damage by 30."])assert.equal(casterRules.casterHealingEffect(value),false,value);
console.log("PASS: strict healer exclusion for all nine caster specs, catalog paper doll, all armor positions, weapon sets, quests and no fallback");

// All-role pre-raid/source gates, unique groups, and imported reference reconciliation.
const clean9301=itemForPlan(9301,"Head","Cloth",10,{strength:10,spell_damage:20,name:"Clean Reference Hood"});
const raid9302={...clean9301,id:9302,source_summary:"Drop (Molten Core)"};
const future9303={...clean9301,id:9303,source_summary:"not yet released"};
for(let i=1;i<=28;i++){
 const id="spec-"+i;
 assert.ok(expansion.catalogPreRaidReason(raid9302),id+" raid source");
 assert.ok(expansion.catalogPreRaidReason(future9303),id+" unreleased source");
 assert.equal(expansion.catalogPreRaidReason(clean9301),"",id+" world drop allowed");
 for(const x of [raid9302,future9303])assert.equal(expansion.catalogPositionRankScore(x,"頭部",{"力量":1,"法術傷害":1},id).rankable,false,id+" source gate");
 assert.equal(!!expansion.catalogRoleReason(id,{healing:100}),[1,2,6,7,8,9,10,11,12,15,16,17,19,20,21,22,23,24,25,26].includes(i),id+" dedicated healing");
}
const referenceFixture={items:[clean9301,raid9302,future9303],prof:{Warrior:{armor:{Cloth:1},weapons:[]}},meta:{client_build:"fixture"}};
const refIndex=expansion.referenceCatalogIndex(referenceFixture.items);
assert.equal(expansion.resolveReferenceItem({id:9301},refIndex).id,9301);
assert.equal(expansion.resolveReferenceItem({key:"clean_reference_hood"},refIndex),null);
assert.equal(expansion.resolveReferenceItem({key:"clean_reference_hood_9301"},refIndex).id,9301);
assert.equal(expansion.resolveReferenceItem({key:"clean_reference_hood_9999"},refIndex),null);
const review9301=expansion.referenceCatalogAudit({id:"spec-1"},[{specs:["spec-1"],items:[{slot:"head",id:9301},{slot:"head",id:9302},{slot:"head",id:9303},{slot:"head",id:9301},{slot:"feet",id:9301},{slot:"head",id:9999}]}],referenceFixture);
assert.equal(review9301[0].reason,"");
assert.ok(review9301.slice(1).every(x=>x.reason));
const refreshed=expansion.catalogLegacyReview({id:"spec-1"},new Map([["頭部",[{id:9301,slot:"頭部",type:"布甲",stats:{"力量":99}}]]]),referenceFixture).get("頭部");
assert.equal(refreshed[0].stats["力量"],10);
assert.equal(refreshed[0].catalogMismatch,true);
const supplement=expansion.catalogSupplementSlots({id:"spec-1"},new Map(),referenceFixture,{"力量":1},null);
assert.deepEqual(supplement.get("頭部").map(x=>Number(x.id)),[9301]);
const epFixture={commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",profiles:[{spec:"spec-1",variant:"arms",panelWeights:{"力量":2},rawStats:{HitRating:3,CritRating:4},rawPseudo:{MainHandDps:10}}]};
const armWeights=expansion.catalogDefaultWeights("spec-1","twohand",epFixture).weights;
assert.equal(armWeights["力量"],2);
assert.equal(armWeights["命中等級"],3);
assert.equal(armWeights["致命一擊等級"],4);
assert.equal(armWeights["雙手DPS"],10);
assert.equal(expansion.catalogDefaultWeights("spec-1","twohand",{...epFixture,commit:"bad"}),null);
assert.equal(expansion.catalogDefaultWeights("spec-5","shield",epFixture),null);
assert.equal(expansion.expandedGear.filter(x=>x.id===19106).length,1);
for(const id of [275968,275969,275970,275971,275972,275973,275974,275975,275976,275977,275979,275980,275981,275982,275983,275984])assert.equal(expansion.questChoiceGroup(id),"watchers-ring");
assert.equal(expansion.questChoiceConflicts(275980,new Set(["275984"])),true);
assert.equal(expansion.questChoiceConflicts(275980,new Set(["9301"])),false);
console.log("PASS: all 28 pre-raid and role gates, reference reconciliation, stale stat repair, EP mapping, candidate supplementation, Watcher's Ring exclusivity");

// Four different currency trinkets share one equipped group, per Method and client tooltips.
const undermineIds=[272437,272438,272439,272440];
for(const id of undermineIds){assert.equal(expansion.questChoiceGroup(id),"undermine-trinkets");for(const other of undermineIds){assert.equal(expansion.questChoiceConflicts(id,new Set([String(other)])),id!==other);if(id!==other)assert.throws(()=>nativeImport.combatEquipmentSpec([{name:"飾品 1",id},{name:"飾品 2",id:other}],"one"),/Undermine Trinkets/);}}
const trinketFixture=[itemForPlan(272438,"Trinket","Miscellaneous",0,{name:"Weakness Analyzer",effects:"Use: increases critical strike chance",source_summary:"Vendor Pix Xizzix"}),itemForPlan(272439,"Trinket","Miscellaneous",0,{name:"Serenity Field",healing:21,spell_damage:7,source_summary:"Vendor Pix Xizzix"})];
const fxData={items:trinketFixture,prof:{Mage:{armor:{Cloth:1},weapons:[]}},meta:{client_build:"fixture"}};
const fxSlots=expansion.casterCatalogSlots({id:"spec-20"},fxData,{"法術傷害":1});
assert.equal(fxSlots.get("飾品").length,1);
assert.equal(fxSlots.get("飾品")[0].id,"272438");
assert.ok(fxSlots.get("飾品")[0].review);
assert.equal(fxSlots.get("飾品")[0].effects,trinketFixture[0].effects);
assert.equal(weaponDisplay.auditEquipmentChoices([{name:"飾品",items:fxSlots.get("飾品")}])[0].featured,null);
assert.ok(expansion.catalogEffectReview({id:"spec-28"},{slot:"Relic",name:"Idol of Synthesis"}));
assert.equal(expansion.catalogEffectReview({id:"spec-25"},{slot:"Relic",name:"Idol of Synthesis"}),"");
console.log("PASS: Undermine four-trinket exclusivity and unranked skill-effect candidates");

// Alliance theory and accessible gear are distinct pools; cost never changes theory score.
const guildBase=itemForPlan(9601,"Head","Cloth",10,{name:"Dungeon Hood",source_summary:"Drop in dungeon"});
const guildHigh={...guildBase,id:9602,agility:100,source_summary:"World drop",bonding:"Binds when equipped"};
const guildHorde={...guildBase,id:9603,agility:500,faction:"Horde"};
const guildBoth={...guildBase,id:9604,source_summary:"Stormpike Guard / Frostwolf Clan vendor"};
const guildRep={...guildBase,id:9605,agility:50,source_summary:"Stormpike Guard Exalted vendor"};
const guildCraft={...guildBase,id:9606,agility:60,source_summary:"Crafted",bonding:"Binds when equipped"};
const guildRecords=[guildBase,guildHigh,guildHorde,guildRep,guildCraft];
for(let i=1;i<=28;i++){const id="spec-"+i;assert.ok(expansion.catalogFactionReason(guildHorde),id);assert.equal(expansion.catalogFactionReason(guildBoth),"",id);assert.equal(expansion.catalogFactionReason(guildRep),"",id);assert.ok(expansion.catalogProfileAllows(guildHigh,"theory"),id);assert.equal(expansion.catalogProfileAllows(guildHigh,"budget"),false,id);assert.ok(expansion.catalogProfileAllows(guildBase,"budget"),id);}
assert.ok(expansion.catalogFactionReason({...guildBase,source_summary:"Frostwolf Clan vendor"}));
assert.equal(expansion.catalogFactionReason({...guildBase,source_summary:"Stormpike Guard vendor"}),"");
assert.ok(expansion.catalogBudgetReason(guildRep));assert.ok(expansion.catalogBudgetReason(guildCraft));
const guildProf={Warrior:{armor:{Cloth:1},weapons:[]},Mage:{armor:{Cloth:1},weapons:[]}},guildData={items:guildRecords,prof:guildProf,meta:{client_build:"fixture"}};
const guildSpec={id:"spec-1"},guildWeights={"敏捷":1};
assert.equal(expansion.catalogArmorPlan(guildSpec,guildRecords,guildProf,guildWeights,{profile:"theory"}).groups[0].picks[0].item.id,9602);
assert.equal(expansion.catalogArmorPlan(guildSpec,guildRecords,guildProf,guildWeights,{profile:"budget"}).groups[0].picks[0].item.id,9601);
assert.equal(expansion.catalogSupplementSlots(guildSpec,new Map(),guildData,guildWeights,null,1,"theory").get("頭部")[0].id,"9602");
assert.equal(expansion.catalogSupplementSlots(guildSpec,new Map(),guildData,guildWeights,null,1,"budget").get("頭部")[0].id,"9601");
const guildCaster={...guildData,items:guildRecords.map(x=>({...x,spell_damage:x.agility}))};
assert.equal(expansion.casterCatalogSlots({id:"spec-20"},guildCaster,{"法術傷害":1},1,"theory").get("頭部")[0].id,"9602");
assert.equal(expansion.casterCatalogSlots({id:"spec-20"},guildCaster,{"法術傷害":1},1,"budget").get("頭部")[0].id,"9601");
console.log("PASS: Alliance eligibility, independent theory and budget pools before truncation, all 28 specs");

// Shared spell power and canonical item values must use the same score in both gear views.
for(const id of ["spec-4","spec-13","spec-14","spec-18","spec-28"]){const w=casterRules.catalogRoleWeights(id,{"治療加成":2,"命中等級":10,"命中機率":3});assert.equal(w["法術能量"],2,id);assert.equal(w["命中等級"],undefined,id);assert.equal(w["命中機率"],undefined,id);assert.equal(casterRules.modelScore({stats:{"法術傷害與治療":30}},w,{},id).total,60,id);}
for(const id of ["spec-5","spec-6","spec-17"]){const w=casterRules.catalogRoleWeights(id,{"法術傷害":2});assert.equal(w["法術能量"],2,id);assert.equal(casterRules.modelScore({stats:{"法術傷害與治療":30}},w,{},id).total,60,id);}
const canonical={...clean9301,crit:14,spell_power:30,source_summary:"Drop in dungeon",bonding:"Binds when equipped"};
const canonicalData={...referenceFixture,items:[canonical]};
const canonicalOld={id:9301,name:"Old name",slot:"頭部",type:"布甲",stats:{"力量":10},source:"五人副本",priority:true,rank:2};
const canonicalRow=expansion.catalogLegacyReview({id:"spec-1"},new Map([["頭部",[canonicalOld]]]),canonicalData).get("頭部")[0];
assert.equal(canonicalRow.stats["致命一擊等級"],14);assert.equal(canonicalRow.stats["法術能量"],30);assert.equal(canonicalRow.priority,true);assert.equal(canonicalRow.rank,2);assert.equal(expansion.catalogProfileAllows(canonical,"budget"),true);
assert.equal(expansion.gearType({slot:"Finger",subclass:"Miscellaneous"}),"戒指");
assert.equal(weaponDisplay.auditEquipmentChoices([{name:"頭部",items:[{id:1,model:{total:0}},{id:2,model:{total:10}}]}])[0].featured.id,2);
console.log("PASS: unified role spell-power scoring, canonical legacy stats and farmable BoE budget path");

const suffixRef=expansion.referenceCatalogAudit({id:"spec-1"},[{specs:["spec-1"],items:[{slot:"head",id:9301,suffix:"of_strength"}]}],referenceFixture);assert.ok(suffixRef[0].reason.includes("隨機詞綴"));
const numericSuffixRef=expansion.referenceCatalogAudit({id:"spec-1"},[{specs:["spec-1"],items:[{slot:"head",id:9301,randomSuffix:-5}]}],referenceFixture);assert.ok(numericSuffixRef[0].reason.includes("隨機詞綴"));
console.log("PASS: upstream random suffix references remain unranked until verified");

// Joint main/off-hand choices: a flexible item may be better in the opposite hand.
const pairRows=[{name:"主手武器",items:[{id:1,model:{total:100}},{id:2,model:{total:90}}]},{name:"副手物品",items:[{id:1,model:{total:100}},{id:3,model:{total:1}}]}];
assert.deepEqual(weaponDisplay.auditEquipmentChoices(pairRows).map(r=>r.featured.id),[2,1]);
const excludedPair=weaponDisplay.auditEquipmentChoices(pairRows,x=>x.id!==2);assert.deepEqual(excludedPair.map(r=>r.featured.id),[1,3]);
const groupWeapons=[weaponForPlan(275968,"Main Hand","One-Handed Sword",100),weaponForPlan(275969,"Main Hand","One-Handed Sword",99),weaponForPlan(275970,"Off Hand","One-Handed Sword",100),weaponForPlan(275971,"Off Hand","One-Handed Sword",99),weaponForPlan(9991,"Off Hand","One-Handed Sword",80)];
const groupPair=expansion.catalogWeaponPlan({id:"spec-2"},groupWeapons,wp,{"主手DPS":1,"副手DPS":1});assert.deepEqual(groupPair.melee.picks.map(p=>p.item.id),[275968,9991]);
assert.equal(groupPair.melee.total,180);
console.log("PASS: joint hand choices and complete compatible off-hand search");

const fixedMace=expansion.catalogVerifiedMace({id:19323,crit:2,source_summary:"Horde vendor"});assert.equal(fixedMace.crit,28);assert.equal(fixedMace.dps,56.5);assert.equal(fixedMace.required_level,55);assert.equal(expansion.catalogFactionReason(fixedMace),"");assert.ok(expansion.catalogBudgetReason(fixedMace));assert.equal(expansion.catalogWeaponEffectKind(fixedMace),"控制效果（免疫目標不加傷害）");
const procItem=weaponForPlan(9801,"One-Hand","One-Handed Sword",1,{effects:"Chance on hit: grants an extra attack",source_summary:"Drop in dungeon"});
const procData={items:[procItem],prof:wp,meta:{client_build:"fixture"}};
assert.deepEqual(expansion.catalogWeaponEffectRows({id:"spec-2"},procData).map(r=>r.position).sort(),["主手","副手"].sort());
assert.equal(expansion.catalogEffectCandidates({id:"spec-2"},new Map(),procData).get("副手")[0].id,"9801");
assert.ok(expansion.catalogEffectCandidates({id:"spec-2"},new Map(),procData).get("主手")[0].review);
assert.equal(expansion.catalogWeaponEffectRows({id:"spec-20"},procData).length,0);

const plainWeapon=weaponForPlan(9802,"One-Hand","One-Handed Sword",1,{source_summary:"Drop in dungeon"});
const missingTextWeapon=weaponForPlan(9803,"One-Hand","One-Handed Sword",1,{source_summary:"Drop in dungeon"});
const compareData={...procData,items:[procItem,plainWeapon,missingTextWeapon]};
const compareRows=expansion.catalogWeaponEffectRows({id:"spec-2"},compareData,"theory",new Set([9803]),true);
assert.deepEqual(compareRows.filter(x=>x.position==="主手").map(x=>x.item.id).sort((a,b)=>a-b),[9801,9802,9803]);
assert.equal(compareRows.find(x=>x.item.id===9802).special,false);
assert.equal(compareRows.find(x=>x.item.id===9803).missing,true);
assert.equal(compareRows.find(x=>x.item.id===9803).special,true);
const visible=(filter,q,selected=[])=>expansion.catalogProcVisibleRows(compareRows,"主手",filter,q,selected).map(r=>r.item.id).sort((a,b)=>a-b);
assert.deepEqual(visible("special",""),[9801,9803]);
assert.deepEqual(visible("missing",""),[9803]);
assert.deepEqual(visible("all","9802"),[9802]);
assert.deepEqual(visible("missing","9803",["9801"]),[9801,9803]);
assert.equal(expansion.catalogWeaponEffectRows({id:"spec-2"},compareData,"theory",new Set([9803])).some(x=>x.item.id===9803),true);

const missingInput={items:[{...plainWeapon,engineMissingEffect:true},{...missingTextWeapon,engineMissingEffect:false}],prof:wp,meta:{client_build:"fixture"}};
const blockedMissingCatalog=expansion.normalizeGearCatalog(missingInput,null,new Set([9803]));
assert.equal(blockedMissingCatalog.items.find(x=>x.id===9803).engineMissingEffect,true);
assert.equal(expansion.catalogWeaponEffectRows({id:"spec-2"},blockedMissingCatalog).length,0,"missing effect cannot bypass release-evidence gate");
// Isolate the classification/candidate test from the release admission gate.
// A catalog without a client build is only a unit-test input, not a live catalog.
const missingCatalog={...expansion.normalizeGearCatalog({...missingInput,meta:{}},null,new Set([9803])),meta:missingInput.meta};
const ordinary=missingCatalog.items.find(x=>x.id===9802),missing=missingCatalog.items.find(x=>x.id===9803);
assert.equal(ordinary.engineMissingEffect,false);
assert.equal(missing.engineMissingEffect,true);
assert.equal(expansion.catalogHasSpecial(ordinary),false);
assert.equal(expansion.catalogHasSpecial(missing),true);
assert.ok(expansion.catalogEffectReview({id:"spec-2"},missing).includes("缺失效果"));
assert.equal(expansion.catalogWeaponEffectRows({id:"spec-2"},missingCatalog).some(x=>x.item.id===9803&&x.missing),true);
const missingCards=expansion.catalogEffectCandidates({id:"spec-2"},new Map([["主手",[{id:"9803",review:""}]]]),missingCatalog);
assert.ok(missingCards.get("主手").find(x=>x.id==="9803").review.includes("缺失效果"));
assert.ok(missingCards.get("副手").find(x=>x.id==="9803").review.includes("缺失效果"));
assert.equal(expansion.catalogEffectCandidates({id:"spec-20"},new Map(),missingCatalog).size,0);
const missingOnlyArmor={id:9804,slot:"Trinket",item_class:"Armor",subclass:"Miscellaneous",engineMissingEffect:true};
assert.equal(expansion.catalogHasSpecial(missingOnlyArmor),true);
assert.ok(expansion.catalogEffectReview({id:"spec-2"},missingOnlyArmor).includes("缺失效果"));
console.log("PASS: verified AV mace and complete proc candidate enumeration for both hands");


// Main BiS and combat gear use the same visible-card safety gate.
const sharedCard=new Function("auditRoleReview","modelScore",section("function auditCandidateCard(","function auditCandidateModel(")+"return auditCandidateCard;")((id,x)=>x.bad?"職責不符":"",(x,w,h)=>({total:w.test+(h?.base||0)}));
const sharedModel={weights:{test:2},hitBySlot:{腿部:{base:1}}};
assert.equal(sharedCard("spec-12",{catalogVerified:true,bad:true},sharedModel,"腿部",true).review,"職責不符");
assert.equal(sharedCard("spec-12",{catalogVerified:true},sharedModel,"腿部",true).model.total,3);
assert.ok(sharedCard("spec-12",{catalogVerified:false},sharedModel,"腿部",true).review);
assert.ok(sharedCard("spec-12",{catalogVerified:true},null,"腿部",true).review);
assert.ok(sharedCard("spec-12",{catalogVerified:true},sharedModel,"腿部",false).review);
assert.equal(sharedCard("spec-12",{catalogVerified:true,review:"效果待核"},sharedModel,"腿部",true).review,"效果待核");
console.log("PASS: shared visible and combat candidate role and evidence gates");

// A zero post-cap hit weight must not erase previously positive, legitimate slots.
const hitSpec={id:"spec-2"},hitBase={"敏捷":1,"命中等級":2},hitTrial={"敏捷":1,"命中等級":0};
const hitItems=[itemForPlan(9901,"Head","Plate",0,{hit:10}),itemForPlan(9902,"Chest","Plate",20),itemForPlan(9903,"Finger","Miscellaneous",0,{hit:5}),itemForPlan(9904,"Finger","Miscellaneous",2),itemForPlan(9905,"Head","Plate",0),itemForPlan(9906,"Shoulder","Plate",0)];
const baselineHitArmor=expansion.catalogArmorPlan(hitSpec,hitItems,planProf,hitBase);
const zeroHitArmor=expansion.catalogArmorPlan(hitSpec,hitItems,planProf,hitTrial,{hitBaselineWeights:hitBase});
assert.equal(baselineHitArmor.filled,4);assert.equal(zeroHitArmor.filled,4);
assert.equal(zeroHitArmor.groups.find(g=>g.slot==="頭部").picks[0].item.id,9901);
assert.equal(zeroHitArmor.groups.find(g=>g.slot==="肩部").picks.length,0);
assert.equal(zeroHitArmor.total,22);
assert.equal(expansion.catalogArmorPlan(hitSpec,hitItems,planProf,hitTrial).filled,2);
const hitArmorTieRecords=[
 itemForPlan(9930,"Head","Plate",10,{item_set:"HitA",hit:0}),
 itemForPlan(9940,"Head","Plate",10,{item_set:"HitA",hit:12}),
 itemForPlan(9931,"Chest","Plate",10,{item_set:"HitA",hit:0}),
 itemForPlan(9941,"Chest","Plate",10,{item_set:"HitA",hit:10}),
 itemForPlan(9932,"Finger","Miscellaneous",10,{hit:0}),
 itemForPlan(9942,"Finger","Miscellaneous",10,{hit:8}),
 itemForPlan(9943,"Finger","Miscellaneous",10,{hit:7})
];
const hitArmorTieOpts={hitBaselineWeights:hitBase};
const hitArmorTiePlan=expansion.catalogArmorPlan(hitSpec,hitArmorTieRecords,planProf,hitTrial,hitArmorTieOpts);
const hitArmorTiePools=expansion.catalogSetPools(hitSpec,hitArmorTieRecords,planProf,hitTrial,hitArmorTieOpts);
const hitArmorTieIds=picks=>picks.map(p=>p.item.id).sort((a,b)=>a-b);
assert.deepEqual(hitArmorTieIds(hitArmorTiePlan.groups.flatMap(g=>g.picks)),[9940,9941,9942,9943]);
assert.deepEqual(hitArmorTieIds(setScreen.catalogExactSetPlans(hitArmorTiePools,"HitA",2).get(2).picks),[9940,9941,9942,9943]);
assert.deepEqual(hitArmorTieIds(multiSet.catalogMultiSetAlternative(hitArmorTiePools,[{name:"HitA",minimum:2}]).picks),[9940,9941,9942,9943]);
assert.equal(hitArmorTiePlan.total,40);
const coverageRecords=[itemForPlan(9950,"Head","Plate",20,{hit:0}),itemForPlan(9951,"Head","Plate",3,{hit:10}),itemForPlan(9952,"Chest","Plate",-30,{hit:10})];
const coverageWeights={"敏捷":1,"命中等級":1};
const coverageBase=expansion.catalogArmorPlan(hitSpec,coverageRecords,planProf,coverageWeights);
const coveragePicks=coverageBase.groups.flatMap(g=>g.picks.map(p=>({...p,slot:g.slot})));
const coverageHigh=expansion.catalogArmorPlan(hitSpec,coverageRecords,planProf,{"敏捷":1,"命中等級":4},{hitBaselineWeights:coverageWeights,hitArmorCoverage:coveragePicks});
assert.equal(coverageHigh.filled,coverageBase.filled);
assert.deepEqual(hitArmorTieIds(coverageHigh.groups.flatMap(g=>g.picks)),[9951]);

assert.deepEqual(hitArmorTieIds(expansion.catalogArmorPlan(hitSpec,hitArmorTieRecords,planProf,hitTrial).groups.flatMap(g=>g.picks)),[9930,9931,9932,9942]);

const onlyHitWeapons=[weaponForPlan(9911,"Main Hand","One-Handed Sword",40,{hit:8}),weaponForPlan(9912,"Off Hand","One-Handed Sword",30,{hit:4})];
const zeroHitWeapons=expansion.catalogWeaponPlan(hitSpec,onlyHitWeapons,wp,{"命中等級":0},{hitBaselineWeights:{"命中等級":1},hitMeleeCoverage:"主手|副手"});
assert.deepEqual(zeroHitWeapons.melee.picks.map(p=>p.item.id),[9911,9912]);assert.equal(zeroHitWeapons.total,0);
const hitTieOptions={hitBaselineWeights:{"命中等級":1},hitMeleeCoverage:"主手|副手"};
const hitTieDual=expansion.catalogWeaponPlan(hitSpec,[weaponForPlan(9909,"Main Hand","One-Handed Sword",40),weaponForPlan(9910,"Off Hand","One-Handed Sword",30),...onlyHitWeapons],wp,{"命中等級":0},hitTieOptions);
assert.deepEqual(hitTieDual.melee.picks.map(p=>p.item.id),[9911,9912]);
const hitTieTwo=expansion.catalogWeaponPlan({id:"spec-1"},[weaponForPlan(9913,"Two-Hand","Two-Handed Sword",50),weaponForPlan(9914,"Two-Hand","Two-Handed Sword",40,{hit:12})],wp,{"命中等級":0},hitTieOptions);
assert.deepEqual(hitTieTwo.melee.picks.map(p=>p.item.id),[9914]);
assert.equal(hitTieTwo.total,0);

const hitScenario=new Function(section("function catalogHitRating(","function catalogHitCoverage(")+";return catalogHitScenarioScore;")();
const hitPick=(hit,total)=>({item:{hit},score:{total}});
assert.deepEqual(hitScenario([hitPick(20,100)],15,5,2,0),{hit:20,needed:10,shortfall:0,excess:10,total:80});
assert.deepEqual(hitScenario([hitPick("20",100)],15,5,2,0),{hit:20,needed:10,shortfall:0,excess:10,total:80});
assert.deepEqual(hitScenario([hitPick(" 20.5 ",101)],15,5,2,0),{hit:20.5,needed:10,shortfall:0,excess:10.5,total:80});
for(const value of [".5","+0.5","0.5","0.50"])assert.deepEqual(hitScenario([hitPick(value,10)],1,0,2,0),{hit:0.5,needed:1,shortfall:0.5,excess:0,total:10});
assert.deepEqual(hitScenario([hitPick("10.",20)],5,0,2,0),{hit:10,needed:5,shortfall:0,excess:5,total:10});

for(const bad of [true,[],{}, "", "0x10", "1e2", -1, Infinity])assert.equal(hitScenario([hitPick(bad,100)],15,5,2,0),null);
assert.equal(hitScenario([hitPick(1e308,1e308)],15,5,2,0),null);
console.log("PASS: zero-hit weight preserves eligible armor and weapon coverage; rejects invalid hit numbers");
const refineArmor=new Function(section("function questChoiceGroup(","function questSourceText(")+section("function catalogSetName(","function catalogSetPools(")+section("function catalogHitRating(","function catalogHitCoverage(")+";return catalogHitRefineArmor;")();
const hitRow=(id,position,hit,total,item_set="")=>({item:{id,hit,item_set},position,slot:position,score:{total}});
const refineA=hitRow(9960,"頭部",0,20),refineB=hitRow(9961,"頭部",20,30),refineC=hitRow(9962,"頭部",10,24);
const refinePools=new Map([["頭部",[refineA,refineB,refineC]]]);
for(const factor of [1,0,.25,.5,.75,1.5,2,4]){
 const top=[refineA,refineB,refineC].sort((a,b)=>(b.score.total-b.item.hit*(1-factor))-(a.score.total-a.item.hit*(1-factor)))[0];
 assert.notEqual(top.item.id,refineC.item.id);
}
const refineSeed=[refineA],refineResult=refineArmor(refineSeed,refinePools,10,0,1,0);
assert.equal(refineResult.score.total,24);assert.equal(refineResult.changes,1);assert.equal(refineResult.picks[0].item.id,9962);assert.equal(refineSeed[0].item.id,9960);
const setSeed=[hitRow(9970,"頭部",0,20,"A"),hitRow(9971,"胸部",0,10,"A")];
const setRefinePools=new Map([...refinePools,["胸部",[setSeed[1]]]]);
assert.equal(refineArmor(setSeed,setRefinePools,10,0,1,0,"A",2).changes,0);
const ringSeed=[hitRow(275968,"戒指",0,5),hitRow(9972,"戒指",0,3)];
const ringPool=new Map([["戒指",[...ringSeed,hitRow(275969,"戒指",0,100),hitRow(9973,"戒指",0,4)]]]);
const ringRefine=refineArmor(ringSeed,ringPool,10,0,1,0);
assert.equal(ringRefine.score.total,104);assert.deepEqual(ringRefine.picks.map(p=>p.item.id).sort((a,b)=>a-b),[9973,275969]);
assert.equal(refineArmor([refineC],refinePools,10,0,1,0).changes,0);
const weaponPoolsForHit=new Function(section("const rogueProfiles=","function syncWeaponCards")+section("const expandedGear=","let gearCatalogPromise=")+section("function catalogHitZeroEligible(","function catalogHitEquipment(")+";return {catalogWeaponPools,catalogWeaponPlan,catalogHitRefineArmor};")();
const hitWeaponFixtures=[weaponForPlan(9980,"Main Hand","One-Handed Sword",20),weaponForPlan(9981,"Main Hand","One-Handed Sword",10,{hit:20}),weaponForPlan(9982,"Main Hand","One-Handed Sword",14,{hit:10}),weaponForPlan(9983,"Off Hand","One-Handed Sword",15),weaponForPlan(9984,"Two-Hand","Two-Handed Sword",100,{hit:10})];
const hitWeaponWeights={"主手DPS":1,"副手DPS":1,"命中等級":1};
const hitWeaponPools=weaponPoolsForHit.catalogWeaponPools(hitSpec,hitWeaponFixtures,wp,hitWeaponWeights);
assert.equal(hitWeaponPools.get("雙手武器").length,0);
const hitWeaponSeed=weaponPoolsForHit.catalogWeaponPlan(hitSpec,hitWeaponFixtures,wp,hitWeaponWeights).melee.picks;
assert.deepEqual(hitWeaponSeed.map(p=>p.item.id),[9981,9983]);
const weaponRefined=weaponPoolsForHit.catalogHitRefineArmor(hitWeaponSeed,new Map(),10,0,1,0,"",0,hitWeaponPools);
assert.deepEqual(weaponRefined.picks.map(p=>p.item.id),[9982,9983]);
assert.equal(weaponRefined.score.total,39);
assert.deepEqual(hitWeaponSeed.map(p=>p.item.id),[9981,9983]);
const twoWeaponWeights={"雙手DPS":1,"命中等級":1};
const twoFixtures=[weaponForPlan(9985,"Two-Hand","Two-Handed Sword",20),weaponForPlan(9986,"Two-Hand","Two-Handed Sword",10,{hit:20}),weaponForPlan(9987,"Two-Hand","Two-Handed Sword",14,{hit:10})];
const twoPools=weaponPoolsForHit.catalogWeaponPools({id:"spec-1"},twoFixtures,wp,twoWeaponWeights);
const twoSeed=weaponPoolsForHit.catalogWeaponPlan({id:"spec-1"},twoFixtures,wp,twoWeaponWeights).melee.picks;
assert.deepEqual(weaponPoolsForHit.catalogHitRefineArmor(twoSeed,new Map(),10,0,1,0,"",0,twoPools).picks.map(p=>p.item.id),[9987]);
const setWeapon=hitRow(9988,"主手",0,100,"A");
assert.equal(refineArmor([setWeapon,setSeed[0]],setRefinePools,10,0,1,0,"A",2,new Map([["主手",[setWeapon]]])),null);
const swapMain=hitRow(9990,"主手",0,8),swapOff=hitRow(9991,"副手",10,18);
const swapPool=new Map([["主手",[swapMain,hitRow(9991,"主手",10,24)]],["副手",[swapOff,hitRow(9990,"副手",0,7)]]]);
const swapResult=refineArmor([swapMain,swapOff],new Map(),10,0,1,0,"",0,swapPool);
assert.deepEqual(swapResult.picks.map(p=>p.item.id),[9991,9990]);assert.equal(swapResult.score.total,31);
const transitionTwo=hitRow(9992,"雙手武器",0,20),transitionMain=hitRow(9993,"主手",5,12),transitionOff=hitRow(9994,"副手",5,12);
const transitionPools=new Map([["雙手武器",[transitionTwo]],["主手",[transitionMain]],["副手",[transitionOff]]]);
const transitionResult=refineArmor([transitionTwo],new Map(),10,0,1,0,"",0,transitionPools,{allowOne:true,allowTwo:true});
assert.deepEqual(transitionResult.picks.map(p=>p.item.id),[9993,9994]);assert.equal(transitionResult.score.total,24);
assert.equal(refineArmor([transitionTwo],new Map(),10,0,1,0,"",0,transitionPools,{allowOne:false,allowTwo:true}).changes,0);
const strongTwo=hitRow(9995,"雙手武器",10,30);
const reversePools=new Map([...transitionPools,["雙手武器",[strongTwo]]]);
assert.deepEqual(refineArmor([transitionMain,transitionOff],new Map(),10,0,1,0,"",0,reversePools,{allowOne:true,allowTwo:true}).picks.map(p=>p.item.id),[9995]);
assert.equal(refineArmor([transitionMain,transitionOff],new Map(),10,0,1,0,"",0,reversePools,{allowOne:true,allowTwo:false}).changes,0);
const jointHead=hitRow(9996,"頭部",0,20,"Joint"),jointChest=hitRow(9997,"胸部",0,30),jointLeg=hitRow(9998,"腿部",0,10,"Joint");
const jointHeadAlt=hitRow(9999,"頭部",0,40),jointChestAlt=hitRow(10000,"胸部",0,25,"Joint");
const jointSeed=[jointHead,jointChest,jointLeg],jointPools=new Map([["頭部",[jointHead,jointHeadAlt]],["胸部",[jointChest,jointChestAlt]],["腿部",[jointLeg]]]);
assert.equal(refineArmor(jointSeed,new Map([["頭部",[jointHead,jointHeadAlt]],["胸部",[jointChest]],["腿部",[jointLeg]]]),10,0,1,0,"Joint",2).changes,0);
const jointResult=refineArmor(jointSeed,jointPools,10,0,1,0,"Joint",2);
assert.equal(jointResult.score.total,75);assert.equal(jointResult.setCount,2);assert.equal(jointResult.changes,1);
assert.deepEqual(jointResult.picks.map(p=>p.item.id),[9999,10000,9998]);
assert.deepEqual(jointSeed.map(p=>p.item.id),[9996,9997,9998]);
const capHead=hitRow(10001,"頭部",0,20),capChest=hitRow(10002,"胸部",10,20),capHeadAlt=hitRow(10003,"頭部",10,25),capChestAlt=hitRow(10004,"胸部",0,19);
const capJoint=refineArmor([capHead,capChest],new Map([["頭部",[capHead,capHeadAlt]],["胸部",[capChest,capChestAlt]]]),10,0,1,0);
assert.equal(capJoint.score.total,44);assert.equal(capJoint.changes,1);
// The earlier top-16/top-8 shortlist misses the mid-hit offhand below.
const exactPairMain=hitRow(11000,"主手",5,5),exactPairTwo=hitRow(11001,"雙手武器",0,21),exactPairOff=hitRow(11002,"副手",5,19);
const exactPairDistractors=[...Array.from({length:20},(_,i)=>hitRow(11100+i,"副手",10,20)),...Array.from({length:10},(_,i)=>hitRow(11200+i,"副手",0,15))];
const exactPairPools=new Map([["主手",[exactPairMain]],["副手",[...exactPairDistractors,exactPairOff]],["雙手武器",[exactPairTwo]]]);
const exactPairResult=refineArmor([exactPairTwo],new Map(),10,0,1,0,"",0,exactPairPools,{allowOne:true,allowTwo:true});
assert.equal(exactPairResult.score.total,24);assert.deepEqual(exactPairResult.picks.map(p=>p.item.id),[11000,11002]);
// Same-hit highest score may be incompatible with main; use the next legal one.
const pairConflictPools=new Map([["主手",[exactPairMain]],["副手",[hitRow(11000,"副手",5,50),exactPairOff]],["雙手武器",[exactPairTwo]]]);
assert.deepEqual(refineArmor([exactPairTwo],new Map(),10,0,1,0,"",0,pairConflictPools,{allowOne:true,allowTwo:true}).picks.map(p=>p.item.id),[11000,11002]);
const exactArmorHead=hitRow(12000,"頭部",0,20),exactArmorChest=hitRow(12001,"胸部",10,20),exactArmorHeadAlt=hitRow(12002,"頭部",5,24),exactArmorChestAlt=hitRow(12003,"胸部",5,19);
const armorDistractors=[...Array.from({length:8},(_,i)=>hitRow(12100+i,"胸部",10,20)),...Array.from({length:8},(_,i)=>hitRow(12200+i,"胸部",0,15))];
const exactArmorPools=new Map([["頭部",[exactArmorHead,exactArmorHeadAlt]],["胸部",[exactArmorChest,...armorDistractors,exactArmorChestAlt]]]);
const exactArmorResult=refineArmor([exactArmorHead,exactArmorChest],exactArmorPools,10,0,1,0);
assert.equal(exactArmorResult.score.total,43);assert.deepEqual(exactArmorResult.picks.map(p=>p.item.id),[12002,12003]);
const mixedWeapon=hitRow(12004,"雙手武器",10,20),mixedWeaponAlt=hitRow(12005,"雙手武器",0,19,"Joint"),mixedHead=hitRow(12006,"頭部",0,20,"Joint"),mixedHeadAlt=hitRow(12007,"頭部",10,25);
const mixedPools=new Map([["頭部",[mixedHead,mixedHeadAlt]]]),mixedWeapons=new Map([["雙手武器",[mixedWeapon,mixedWeaponAlt]]]);
const mixedResult=refineArmor([mixedHead,mixedWeapon],mixedPools,10,0,1,0,"",0,mixedWeapons);
assert.equal(mixedResult.score.total,44);assert.deepEqual(mixedResult.picks.map(p=>p.item.id),[12007,12005]);
assert.equal(refineArmor([mixedHead,mixedWeapon],mixedPools,10,0,1,0,"Joint",1,mixedWeapons).changes,0);
// Switching weapon mode and another occupied slot must be evaluated together.
const modeHead=hitRow(13001,"頭部",0,20,"Keep"),modeHeadAlt=hitRow(13002,"頭部",10,25),modeTwo=hitRow(13003,"雙手武器",0,19),modeMain=hitRow(13004,"主手",5,10),modeOff=hitRow(13005,"副手",5,10);
const modeArmor=new Map([["頭部",[modeHead,modeHeadAlt]]]),modeWeapons=new Map([["雙手武器",[modeTwo]],["主手",[modeMain]],["副手",[modeOff]]]),bothModes={allowOne:true,allowTwo:true};
const modeForward=refineArmor([modeHead,modeMain,modeOff],modeArmor,10,0,1,0,"",0,modeWeapons,bothModes);
assert.equal(modeForward.score.total,44);assert.deepEqual(modeForward.picks.map(p=>p.item.id),[13002,13003]);assert.equal(modeForward.changes,1);
assert.equal(refineArmor([modeHead,modeMain,modeOff],modeArmor,10,0,1,0,"Keep",1,modeWeapons,bothModes).changes,0);
assert.equal(refineArmor([modeHead,modeMain,modeOff],modeArmor,10,0,1,0,"",0,modeWeapons,{allowOne:true,allowTwo:false}).changes,0);
const modeTwoOld=hitRow(13006,"雙手武器",10,20),modeMainNew=hitRow(13007,"主手",0,10),modeOffNew=hitRow(13008,"副手",0,9);
const reverseModeWeapons=new Map([["雙手武器",[modeTwoOld]],["主手",[modeMainNew]],["副手",[hitRow(13007,"副手",0,15),modeOffNew]]]);
const modeReverse=refineArmor([modeHead,modeTwoOld],modeArmor,10,0,1,0,"",0,reverseModeWeapons,bothModes);
assert.equal(modeReverse.score.total,44);assert.deepEqual(modeReverse.picks.map(p=>p.item.id),[13002,13007,13008]);assert.equal(modeReverse.changes,1);
assert.equal(refineArmor([modeHead,modeTwoOld],modeArmor,10,0,1,0,"",0,reverseModeWeapons,{allowOne:false,allowTwo:true}).changes,0);
console.log("PASS: atomic weapon-mode plus other-slot swaps, compatibility and set threshold");
// Mandatory dual wield: each individual and each two-slot swap loses,
// but redistributing ten hit across all three occupied positions wins.
const tripleMain=hitRow(13101,"主手",10,20),tripleOff=hitRow(13102,"副手",0,20),tripleHead=hitRow(13103,"頭部",0,20,"Keep");
const tripleMainAlt=hitRow(13104,"主手",0,16),tripleOffAlt=hitRow(13105,"副手",5,23),tripleHeadAlt=hitRow(13106,"頭部",5,23);
const tripleArmor=new Map([["頭部",[tripleHead,tripleHeadAlt]]]),tripleWeapons=new Map([["主手",[tripleMain,tripleMainAlt]],["副手",[tripleOff,tripleOffAlt]],["雙手武器",[hitRow(13107,"雙手武器",0,100)]]]);
const tripleSeed=[tripleHead,tripleMain,tripleOff],mandatoryPair={allowOne:true,allowTwo:false};
for(const modes of [mandatoryPair,null]){
 const triple=refineArmor(tripleSeed,tripleArmor,10,0,1,0,"",0,tripleWeapons,modes);
 assert.equal(triple.score.total,62);
 assert.deepEqual(triple.picks.map(p=>p.item.id),[13106,13104,13105]);
 assert.equal(triple.changes,1);
}
assert.equal(refineArmor(tripleSeed,tripleArmor,10,0,1,0,"Keep",1,tripleWeapons,mandatoryPair).changes,0);
assert.deepEqual(tripleSeed.map(p=>p.item.id),[13103,13101,13102]);
// A higher raw-score offhand sharing the new main ID must be skipped.
const tripleConflict=new Map([...tripleWeapons,["副手",[tripleOff,hitRow(13104,"副手",5,100),tripleOffAlt]]]);
const tripleLegal=refineArmor(tripleSeed,tripleArmor,10,0,1,0,"",0,tripleConflict,mandatoryPair);
// The conflicting offhand is legal with the OLD main, so ensure the resulting gear stays legal.
assert.equal(new Set(tripleLegal.picks.map(p=>p.item.id)).size,3);
console.log("PASS: mandatory pair three-position hit-cap swaps preserve constraints");
// Three simultaneous armor swaps can improve the capped score while
// every single or pair swap loses or ties, even under a set constraint.
const blockOld=[hitRow(14001,"頭部",10,20,"A"),hitRow(14002,"胸部",0,20,"A"),hitRow(14003,"腿部",0,20)];
const blockNew=[hitRow(14004,"頭部",0,16),hitRow(14005,"胸部",5,23,"A"),hitRow(14006,"腿部",5,23,"A")];
const blockPools=new Map(blockOld.map((p,i)=>[p.position,[p,blockNew[i]]]));
const blockBefore=JSON.stringify(blockOld);
const block=refineArmor(blockOld,blockPools,10,0,1,0,"A",2);
assert.equal(block.score.total,62);assert.equal(block.setCount,2);assert.equal(block.changes,1);
assert.deepEqual(block.picks.map(p=>p.item.id),[14004,14005,14006]);assert.equal(JSON.stringify(blockOld),blockBefore);
const blockFn=new Function(section("function questChoiceGroup(","function questSourceText(")+section("function catalogSetName(","function catalogSetPools(")+section("function catalogHitRating(","function catalogHitCoverage(")+";return {catalogHitArmorBlock,catalogHitScenarioScore};")();
assert.equal(blockFn.catalogHitArmorBlock(blockOld,blockPools,10,0,1,0,"A",2,1),null);
const blockFixed=hitRow(14007,"戒指",3,30,"A"),withRing=new Map([...blockPools,["戒指",[blockFixed]]]);
for(const cap of [0,5,10,15,20])for(const after of [0,.5,1]){
 const seed=[...blockOld,blockFixed],result=blockFn.catalogHitArmorBlock(seed,withRing,cap,2,1,after,"A",2);
 let brute=-Infinity;
 for(let mask=0;mask<8;mask++){
  const picks=[...blockOld.map((p,i)=>mask&(1<<i)?blockNew[i]:p),blockFixed];
  if(picks.filter(p=>p.item.item_set==="A").length<2)continue;
  brute=Math.max(brute,blockFn.catalogHitScenarioScore(picks,cap,2,1,after).total);
 }
 assert.equal(result.score.total,brute);assert.equal(result.picks[3].item.id,14007);
}
const conflictBlock=new Map(blockPools);conflictBlock.set("胸部",[...blockPools.get("胸部"),hitRow(14004,"胸部",0,99)]);
const groupBlock=new Map(conflictBlock);
groupBlock.set("頭部",[...groupBlock.get("頭部"),hitRow(13965,"頭部",0,60)]);
groupBlock.set("腿部",[...groupBlock.get("腿部"),hitRow(13966,"腿部",5,70),hitRow(13968,"腿部",5,69)]);
// Compare against exhaustive legal search, keeping distinct conflict states.
for(const cap of [0,5,10,15,20])for(const after of [0,.5,1])for(const [name,required] of [["",0],["A",2]]){
 let brute=-Infinity;
 for(const h of groupBlock.get("頭部"))for(const c of groupBlock.get("胸部"))for(const l of groupBlock.get("腿部")){
  const picks=[h,c,l],ids=picks.map(p=>p.item.id);
  if(new Set(ids).size!==3||ids.filter(id=>[13965,13966,13968].includes(id)).length>1)continue;
  if(name&&picks.filter(p=>p.item.item_set===name).length<required)continue;
  brute=Math.max(brute,blockFn.catalogHitScenarioScore(picks,cap,2,1,after).total);
 }
 const best=blockFn.catalogHitArmorBlock(blockOld,groupBlock,cap,2,1,after,name,required);
 assert.equal(best.score.total,brute);
 assert.equal(new Set(best.picks.map(p=>p.item.id)).size,3);
 assert.ok(best.picks.filter(p=>[13965,13966,13968].includes(p.item.id)).length<=1);
}
assert.equal(blockFn.catalogHitArmorBlock(blockOld,groupBlock,10,0,1,0,"",0,1),null);
console.log("PASS: cross-slot duplicate and exclusive-group states match exhaustive legal search");
console.log("PASS: bounded multi-slot armor hit-cap optimization matches exhaustive search, preserves gear and set minimum");
// A two-handed weapon, an occupied ranged/relic slot and armor can
// jointly improve the capped score when every individual/pair swap loses.
const mixedBlockOld=[hitRow(15001,"頭部",0,20,"Keep"),hitRow(15002,"雙手武器",10,20),hitRow(15003,"遠程",0,20)];
const mixedBlockNew=[hitRow(15004,"頭部",5,23,"Keep"),hitRow(15005,"雙手武器",0,16),hitRow(15006,"聖物",5,23)];
const mixedBlockArmor=new Map([["頭部",[mixedBlockOld[0],mixedBlockNew[0]]]]);
const mixedBlockWeapons=new Map([["雙手武器",[mixedBlockOld[1],mixedBlockNew[1]]],["遠程",[mixedBlockOld[2]]],["聖物",[mixedBlockNew[2]]]]);
const mixedBlockResult=refineArmor(mixedBlockOld,mixedBlockArmor,10,0,1,0,"Keep",1,mixedBlockWeapons,{allowOne:false,allowTwo:true});
assert.equal(mixedBlockResult.score.total,62);assert.equal(mixedBlockResult.changes,1);assert.equal(mixedBlockResult.setCount,1);
assert.deepEqual(mixedBlockResult.picks.map(x=>x.item.id),[15004,15005,15006]);
assert.deepEqual(mixedBlockResult.picks.map(x=>x.position),["頭部","雙手武器","聖物"]);
assert.deepEqual(mixedBlockOld.map(x=>x.item.id),[15001,15002,15003]);
const singleShared=refineArmor([mixedBlockOld[2]],new Map(),10,0,1,0,"",0,mixedBlockWeapons);
assert.equal(singleShared.picks[0].position,"聖物");
assert.equal(singleShared.score.total,23);
const sharedConflicts=new Map([...mixedBlockWeapons,["聖物",[hitRow(15002,"聖物",5,100)]]]);
const sharedSafe=refineArmor(mixedBlockOld,mixedBlockArmor,10,0,1,0,"Keep",1,sharedConflicts,{allowOne:false,allowTwo:true});
assert.equal(new Set(sharedSafe.picks.map(x=>x.item.id)).size,3);
assert.equal(sharedSafe.picks.filter(x=>["遠程","聖物"].includes(x.position)).length,1);
for(const cap of [0,5,10,15,20])for(const after of [0,.5,1]){
 const best=blockFn.catalogHitArmorBlock(mixedBlockOld,mixedBlockArmor,cap,2,1,after,"Keep",1,250000,mixedBlockWeapons);
 let brute=-Infinity;
 for(let mask=0;mask<8;mask++){
  const candidate=mixedBlockOld.map((p,i)=>mask&(1<<i)?mixedBlockNew[i]:p);
  brute=Math.max(brute,blockFn.catalogHitScenarioScore(candidate,cap,2,1,after).total);
 }
 assert.equal(best.score.total,brute);
}
console.log("PASS: occupied mixed armor/weapon/relic hit-cap block matches exhaustive search");
 // Both jewelry positions and one armor slot may have to change together.
 // The old fixed-jewelry block could not find this legal improvement.
 for(const slot of ["戒指","飾品"]){
  const h=hitRow(16001,"頭部",10,20,"Keep"),hn=hitRow(16002,"頭部",0,16,"Keep");
  const a=hitRow(16003,slot,0,20),b=hitRow(16004,slot,0,20);
  const an=hitRow(slot==="戒指"?275968:13965,slot,5,23,"Keep"),bn=hitRow(16006,slot,5,23,"Keep");
  const conflict=hitRow(slot==="戒指"?275969:13966,slot,5,22,"Keep");
  const pool=new Map([["頭部",[h,hn]],[slot,[a,b,an,bn,conflict]]]);
  const seed=[a,h,b],original=JSON.stringify(seed);
  const result=refineArmor(seed,pool,10,0,1,0,"Keep",1);
  assert.equal(result.score.total,62);assert.equal(result.changes,1);
  assert.equal(result.setCount,3);assert.equal(JSON.stringify(seed),original);
  assert.deepEqual(result.picks.map(p=>p.position),[slot,"頭部",slot]);
  for(const cap of [0,5,10,15,20])for(const after of [0,.5,1])for(const required of [0,1,2,3]){
   let brute=-Infinity;
   for(const x of pool.get(slot))for(const y of pool.get(slot))for(const z of pool.get("頭部")){
    if(x.item.id===y.item.id||[an.item.id,conflict.item.id].includes(x.item.id)&&[an.item.id,conflict.item.id].includes(y.item.id))continue;
    const candidate=[x,z,y];
    if(candidate.filter(p=>p.item.item_set==="Keep").length<required)continue;
    brute=Math.max(brute,blockFn.catalogHitScenarioScore(candidate,cap,2,1,after).total);
   }
   const best=blockFn.catalogHitArmorBlock(seed,pool,cap,2,1,after,"Keep",required);
   assert.equal(best.score.total,brute);
   assert.equal(new Set(best.picks.map(p=>p.item.id)).size,3);
   assert.equal(best.picks.filter(p=>p.position===slot).length,2);
  }
 }
 // The fallback should preserve the earlier result when the jewelry
 // search runs over its work cap. The baseline armor search needs 10 steps.
 const manyRings=Array.from({length:25},(_,i)=>hitRow(17000+i,"戒指",0,30));
 const fallbackSeed=[...blockOld,...manyRings.slice(0,2)];
 const fallbackPool=new Map([...blockPools,["戒指",manyRings]]);
 const fallback=blockFn.catalogHitArmorBlock(fallbackSeed,fallbackPool,10,0,1,0,"A",2,20);
 assert.equal(fallback.score.total,122);
 assert.deepEqual(fallback.picks.slice(3).map(p=>p.item.id),[17000,17001]);
 console.log("PASS: joint ring/trinket hit-cap search and bounded fallback match legal exhaustive cases");
 // All four positions must change at once; no single, pair, or
 // weapon-pair-plus-one-armor move improves this seed.
 const pairBlockOld=[hitRow(18001,"主手",10,20),hitRow(18002,"副手",0,20),hitRow(18003,"頭部",0,20,"Keep"),hitRow(18004,"胸部",0,20,"Keep")];
 const pairBlockNew=[hitRow(18005,"主手",0,13),hitRow(18006,"副手",4,23),hitRow(18007,"頭部",3,22.5,"Keep"),hitRow(18008,"胸部",3,22.5,"Keep")];
 const pairBlockArmor=new Map(pairBlockOld.slice(2).map((p,i)=>[p.position,[p,pairBlockNew[i+2]]]));
 const pairBlockWeapons=new Map(pairBlockOld.slice(0,2).map((p,i)=>[p.position,[p,pairBlockNew[i]]]));
 const pairBefore=JSON.stringify(pairBlockOld);
 const pairFull=refineArmor(pairBlockOld,pairBlockArmor,10,0,1,0,"Keep",2,pairBlockWeapons,{allowOne:true,allowTwo:false});
 assert.equal(pairFull.score.total,81);assert.equal(pairFull.changes,1);
 assert.deepEqual(pairFull.picks.map(p=>p.item.id),pairBlockNew.map(p=>p.item.id));
 assert.equal(JSON.stringify(pairBlockOld),pairBefore);
 // Different scores for the same weapon ID in each hand must not be
 // merged, nor may that ID be equipped in both hands.
 const duplicateMain=hitRow(18006,"主手",4,27);
 const duplicateOff=hitRow(18005,"副手",0,25);
 const crossWeapons=new Map([["主手",[...pairBlockWeapons.get("主手"),duplicateMain]],["副手",[...pairBlockWeapons.get("副手"),duplicateOff]],["雙手武器",[hitRow(18009,"雙手武器",0,999)]]]);
 for(const cap of [0,5,10,15,20])for(const after of [0,.5,1])for(const required of [0,2]){
  let brute=-Infinity;
  for(const m of crossWeapons.get("主手"))for(const o of crossWeapons.get("副手"))for(const h of pairBlockArmor.get("頭部"))for(const c of pairBlockArmor.get("胸部")){
   if(m.item.id===o.item.id)continue;
   brute=Math.max(brute,blockFn.catalogHitScenarioScore([m,o,h,c],cap,2,1,after).total);
  }
  const best=blockFn.catalogHitArmorBlock(pairBlockOld,pairBlockArmor,cap,2,1,after,"Keep",required,250000,crossWeapons);
  assert.equal(best.score.total,brute);
  assert.equal(new Set(best.picks.map(p=>p.item.id)).size,4);
  assert.deepEqual(best.picks.map(p=>p.position),["主手","副手","頭部","胸部"]);
 }
 // Over-budget jewelry must not prevent the smaller weapon/armor
 // search from discovering the four-way improvement.
 const pairFallbackSeed=[...pairBlockOld,...manyRings.slice(0,2)];
 const pairFallbackPools=new Map([...pairBlockArmor,["戒指",manyRings]]);
 const pairFallback=blockFn.catalogHitArmorBlock(pairFallbackSeed,pairFallbackPools,10,0,1,0,"Keep",2,50,pairBlockWeapons);
 assert.equal(pairFallback.score.total,141);
 assert.deepEqual(pairFallback.picks.slice(4).map(p=>p.item.id),[17000,17001]);
 console.log("PASS: main/offhand and armor joint search preserves mode, hand-specific scoring, and legal fallback");
 // Switching weapon mode and two armor slots together can be necessary.
 const switchArmorOld=[hitRow(19001,"頭部",0,20,"Keep"),hitRow(19002,"胸部",0,20,"Keep")];
 const switchArmorNew=[hitRow(19003,"頭部",5,24,"Keep"),hitRow(19004,"胸部",5,24,"Keep")];
 const switchArmor=new Map(switchArmorOld.map((p,i)=>[p.position,[p,switchArmorNew[i]]]));
 const switchMain=hitRow(19005,"主手",10,20),switchOff=hitRow(19006,"副手",0,20),switchTwo=hitRow(19007,"雙手武器",0,33);
 const switchWeapons=new Map([["主手",[switchMain]],["副手",[switchOff]],["雙手武器",[switchTwo]]]);
 const switchSeed=[...switchArmorOld,switchMain,switchOff];
 const both={allowOne:true,allowTwo:true};
 const switchResult=refineArmor(switchSeed,switchArmor,10,0,1,0,"Keep",2,switchWeapons,both);
 assert.equal(switchResult.score.total,81);assert.equal(switchResult.changes,1);
 assert.deepEqual(switchResult.picks.map(p=>p.item.id),[19003,19004,19007]);
 assert.equal(refineArmor(switchSeed,switchArmor,10,0,1,0,"Keep",2,switchWeapons,{allowOne:true,allowTwo:false}).score.total,80);
 const reverseTwo=hitRow(19008,"雙手武器",10,40),reverseMain=hitRow(19009,"主手",0,17),reverseOff=hitRow(19010,"副手",0,16);
 const reverseWeapons=new Map([["主手",[reverseMain]],["副手",[reverseOff]],["雙手武器",[reverseTwo]]]);
 const reverseSeed=[...switchArmorOld,reverseTwo];
 const reverseResult=refineArmor(reverseSeed,switchArmor,10,0,1,0,"Keep",2,reverseWeapons,both);
 assert.equal(reverseResult.score.total,81);assert.equal(reverseResult.changes,1);
 assert.deepEqual(reverseResult.picks.map(p=>p.item.id),[19003,19004,19009,19010]);
 assert.equal(refineArmor(reverseSeed,switchArmor,10,0,1,0,"Keep",2,reverseWeapons,{allowOne:false,allowTwo:true}).score.total,80);
 // A candidate in the new hand configuration can conflict with an old
 // armor item, yet become legal after the joint swap.
 const crossMain=hitRow(19001,"主手",0,17);
 const crossModeWeapons=new Map([["主手",[crossMain,reverseMain]],["副手",[reverseOff,hitRow(19001,"副手",0,18)]],["雙手武器",[reverseTwo]]]);
 for(const cap of [0,5,10,15,20])for(const after of [0,.5,1])for(const [seed,weapons] of [[switchSeed,switchWeapons],[reverseSeed,crossModeWeapons]]){
  let brute=-Infinity;
  const options=[...weapons.get("雙手武器").map(p=>[p]),...weapons.get("主手").flatMap(m=>weapons.get("副手").map(o=>[m,o]))];
  for(const h of switchArmor.get("頭部"))for(const c of switchArmor.get("胸部"))for(const w of options){
   const rows=[h,c,...w];if(new Set(rows.map(p=>p.item.id)).size!==rows.length)continue;
   brute=Math.max(brute,blockFn.catalogHitScenarioScore(rows,cap,2,1,after).total);
  }
  const best=blockFn.catalogHitArmorBlock(seed,switchArmor,cap,2,1,after,"Keep",2,250000,weapons,both);
  assert.equal(best.score.total,brute);
  assert.equal(new Set(best.picks.map(p=>p.item.id)).size,best.picks.length);
  assert.equal(best.picks.filter(p=>["主手","副手","雙手武器"].includes(p.position)).reduce((n,p)=>n+(p.position==="雙手武器"?2:1),0),2);
 }
 console.log("PASS: alternate melee mode plus multi-slot optimization matches exhaustive legal search");
const exclusivePair=refineArmor([hitRow(10005,"戒指",0,10),hitRow(10006,"戒指",0,10)],new Map([["戒指",[hitRow(10005,"戒指",0,10),hitRow(10006,"戒指",0,10),hitRow(275968,"戒指",0,100),hitRow(275969,"戒指",0,99)]]]),10,0,1,0);
assert.equal(exclusivePair.score.total,110);
assert.equal(new Set(exclusivePair.picks.map(p=>p.item.id)).size,2);
console.log("PASS: joint armor swaps escape set-count and hit-cap local optima while honoring ring exclusivity");
console.log("PASS: capped-score weapon refinement honors hand eligibility, original gear and armor-only set count");
console.log("PASS: actual capped-score armor refinement, linear-envelope counterexample, set threshold and exclusive ring constraints");


// Explicit EP import and the automatic default use one mapping, without mixing builds.
const mappedArm=expansion.catalogEpWeights("spec-1","twohand",epFixture.profiles[0]);
assert.deepEqual(mappedArm,armWeights);
assert.equal(expansion.catalogEpWeights("spec-1","arms_raid",epFixture.profiles[0]),null);
assert.equal(expansion.catalogEpWeights("spec-26","general",epFixture.profiles[0]),null);
const catEP={spec:"spec-26",variant:"cat",panelWeights:{"敏捷":0.65},rawStats:{HitRating:0.52,CritRating:0.51,HasteRating:0.39},rawPseudo:{MainHandDps:2.14}};
assert.deepEqual(expansion.catalogEpWeights("spec-26","general",catEP),{"敏捷":0.65,"命中等級":0.52,"致命一擊等級":0.51,"急速等級":0.39,"雙手DPS":2.14});
assert.equal(expansion.catalogEpWeights("spec-26","feral_onehand",catEP),null);
const rogueEP={spec:"spec-12",variant:"subtlety",panelWeights:{"敏捷":1.93},rawStats:{HitRating:2.12},rawPseudo:{MainHandDps:10.47,OffHandDps:2.27}};
assert.deepEqual(expansion.catalogEpWeights("spec-12","backstab",rogueEP),{"敏捷":1.93,"命中等級":2.12,"主手DPS":10.47,"副手DPS":2.27});
assert.equal(expansion.catalogEpWeights("spec-12","hemo",rogueEP),null);
const hunterEP={spec:"spec-7",variant:"turret",panelWeights:{"敏捷":2},rawPseudo:{MainHandDps:10,RangedDps:3.29}};
assert.deepEqual(expansion.catalogEpWeights("spec-7","pet",hunterEP),{"敏捷":2,"遠程DPS":3.29});
console.log("PASS: shared default and manual EP mapping preserves hit ratings and role-specific hand DPS");

// Changing weights must rerank every eligible record, including candidates
// that would not survive the main page's default twelve-item shortlist.
const optimizerItems=Array.from({length:16},(_,i)=>itemForPlan(99500+i,"Head","Plate",100-i,{strength:i===15?500:1,source_summary:"Drop in dungeon"}));
optimizerItems.push(itemForPlan(99520,"Head","Plate",1,{strength:1000,faction:"Horde",source_summary:"Drop in dungeon"}),itemForPlan(99521,"Head","Plate",1,{strength:2000,required_level:61,source_summary:"Drop in dungeon"}),itemForPlan(99522,"Head","Plate",1,{strength:700,source_summary:"World drop"}),itemForPlan(99523,"Chest","Plate",1,{strength:3000,source_summary:"Drop in dungeon"}));
const optData={items:optimizerItems,prof:planProf,meta:{client_build:"fixture"}};
const optDefault=expansion.catalogSupplementSlots(hitSpec,new Map(),optData,{"敏捷":1},null,12,"budget").get("頭部");
assert.equal(optDefault.length,12);assert.ok(!optDefault.some(x=>x.id==="99515"));
const optAll=expansion.catalogOptimizerRows(hitSpec,optData,"頭部",{"力量":1},"budget");
assert.equal(optAll.length,16);assert.equal(optAll.sort((a,b)=>b.stats["力量"]-a.stats["力量"])[0].id,"99515");
assert.ok(!optAll.some(x=>["99520","99521","99522","99523"].includes(x.id)));
assert.ok(expansion.catalogOptimizerRows(hitSpec,optData,"頭部",{"力量":1},"theory").some(x=>x.id==="99522"));
assert.deepEqual(expansion.catalogOptimizerRows(hitSpec,null,"頭部",{"力量":1}),[]);
const optEffects={...optData,items:[itemForPlan(99524,"Trinket","Miscellaneous",0,{effects:"Use: increases attack power",source_summary:"Drop in dungeon"})]};
assert.ok(expansion.catalogOptimizerRows(hitSpec,optEffects,"飾品",{"力量":1})[0].review);
const optMixed={...optData,items:[
 itemForPlan(99526,"Trinket","Miscellaneous",0,{strength:30,effects:"Use: increases attack power",source_summary:"Drop in dungeon"}),
 itemForPlan(99527,"Trinket","Miscellaneous",0,{strength:20,item_set:"Fixture Set",source_summary:"Drop in dungeon"}),
 itemForPlan(99528,"Trinket","Miscellaneous",0,{strength:10,source_summary:"Drop in dungeon"})]};
const optMixedRows=expansion.catalogOptimizerRows(hitSpec,optMixed,"飾品",{"力量":1});
assert.ok(optMixedRows.find(x=>x.id==="99526").review);
assert.ok(optMixedRows.find(x=>x.id==="99527").review);
assert.equal(optMixedRows.find(x=>x.id==="99528").review,"");
const optWeapon={...optData,prof:wp,items:[weaponForPlan(99525,"One-Hand","One-Handed Sword",40,{source_summary:"Drop in dungeon"})]};
assert.equal(expansion.catalogOptimizerRows(hitSpec,optWeapon,"主手",{"主手DPS":1})[0].slot,"主手");
assert.equal(expansion.catalogOptimizerRows(hitSpec,optWeapon,"副手",{"副手DPS":1})[0].slot,"副手");
const procWeapon={...optWeapon,items:[weaponForPlan(99529,"One-Hand","One-Handed Sword",40,{strength:20,effects:"Chance on hit: deals damage",source_summary:"Drop in dungeon"})]};
for(const [position,key] of [["主手","主手DPS"],["副手","副手DPS"]])assert.match(expansion.catalogOptimizerRows(hitSpec,procWeapon,position,{[key]:1,"力量":1})[0].review,/武器特殊效果/);
console.log("PASS: full optimizer candidate pool reranks previously truncated equipment and preserves eligibility and effect review");
const optHit={...optData,items:[
 itemForPlan(99530,"Head","Plate",0,{strength:10,hit:20,source_summary:"Drop in dungeon"}),
 itemForPlan(99531,"Head","Plate",0,{strength:25,hit:0,source_summary:"Drop in dungeon"})]};
const hitWeights={"力量":1,"命中等級":2,"命中機率":999};
const hitUncapped=expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights);
assert.equal(hitUncapped[0].optimizerScore.total,50);
assert.equal(hitUncapped[0].optimizerScore.parts["命中等級"],40);
const hitCapped=expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights,"theory",{base:15,cap:20});
assert.equal(hitCapped[0].optimizerScore.total,20);
assert.equal(hitCapped[0].optimizerScore.parts["命中等級"],10);
assert.equal(hitCapped[1].optimizerScore.total,25);
assert.equal(expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights,"theory",{base:25,cap:20})[0].optimizerScore.total,10);
assert.equal(expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights,"theory",{base:0,cap:0})[0].optimizerScore.total,10);
assert.ok(expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights,"theory",{base:-1,cap:20})[0].optimizerScore.incomplete);
assert.ok(expansion.catalogOptimizerRows(hitSpec,optHit,"頭部",hitWeights,"theory",{base:0,cap:NaN})[0].optimizerScore.incomplete);
console.log("PASS: full catalog optimizer hit rating cap, zero cap, overcap, invalid inputs, no percentage conversion");

// Production catalog admission: live acquisition evidence is separate from client stats and Classic source text.
const phaseFixture={id:99001,name:"Unknown future item",source_summary:"Drop in dungeon",source_types:["drop"],item_class:"Armor",slot:"Head",subclass:"Plate",strength:100};
for(const v of [{available:false},{is_obtainable:"false"},{release_phase:2},{phase:"Phase 3"},{availability_status:"not released"},{source_summary:"地深獸穴"},{source_summary:"海加爾山之巔"},{source_summary:"奧妮克希亞巢穴"},{required_materials:["Malleable Essence of Nature"]},{source_status:"drop unconfirmed"}])assert.ok(expansion.catalogPreRaidReason({...phaseFixture,...v}));
const uncertain=expansion.catalogApplyAvailability(phaseFixture,true);
assert.ok(expansion.catalogAvailabilityReason(uncertain));
assert.equal(expansion.catalogPlanSourceAllowed(uncertain),false);
const currentMace=expansion.catalogApplyAvailability(expansion.catalogVerifiedMace({}),true);
assert.equal(expansion.catalogAvailabilityReason(currentMace),"");
assert.ok(expansion.catalogPlanSourceAllowed(currentMace));
const knownWorld=expansion.catalogApplyAvailability({id:2244,name:"Krol Blade",source_summary:"World drop",source_types:["world_drop"],bonding:"Binds when equipped"},true);
assert.equal(expansion.catalogAvailabilityReason(knownWorld),"");
assert.ok(expansion.catalogPlanSourceAllowed(knownWorld));
assert.equal(expansion.catalogPlanSourceAllowed(knownWorld,{profile:"budget"}),false);
assert.ok(expansion.catalogAvailabilityReason(expansion.catalogApplyAvailability({...knownWorld,availability_status:"unreleased"},true)));
assert.ok(expansion.catalogAvailabilityReason(expansion.catalogApplyAvailability({...knownWorld,id:99999},true)));
assert.ok(expansion.catalogAvailabilityReason(expansion.catalogApplyAvailability({...phaseFixture,name:"Lionheart Helm",source_summary:"Crafted: Blacksmithing"},false)));
const craftedEvidence=expansion.catalogApplyAvailability({...phaseFixture,name:"Lionheart Helm",source_summary:"Crafted: Blacksmithing",source_types:["crafted"]},true);
assert.equal(expansion.catalogAvailabilityReason(craftedEvidence),"");
assert.ok(expansion.catalogPlanSourceAllowed(craftedEvidence));
console.log("PASS: phase exclusions, exact live item evidence, source corroboration, budget and duplicate-name safety");

const obsNow=Date.parse("2026-11-29T00:00:00Z"),obsRow={id:99001,rel:"dropped_by",kind:"npc",sourceId:9019,installs:3,lastSeen:"2026-11-28T00:00:00.000Z"},obsSnapshot={format:"tomb-everloot-acquisition/1",scope:"global-not-tw-specific",source:"https://everloot.app/api/edges",license:"https://creativecommons.org/licenses/by-sa/4.0/",dataAsOf:new Date(obsNow).toISOString(),rows:[obsRow]};
const obs=expansion.catalogObservedIndex(obsSnapshot,obsNow);
assert.equal(obs.size,1);
for(const bad of [{installs:2},{id:"99001"},{lastSeen:"2026-10-01T00:00:00Z"},{kind:"quest"},{sourceId:0}])assert.equal(expansion.catalogObservedIndex({...obsSnapshot,rows:[{...obsRow,...bad}]},obsNow).size,0);
assert.equal(expansion.catalogObservedIndex(obsSnapshot,obsNow+8*86400000).size,0);
const liveItem=expansion.catalogApplyAvailability(phaseFixture,true,obs.get("99001"));
assert.equal(liveItem.releaseEvidence,"everloot-observed");
assert.ok(liveItem.source_summary.includes("NPC ID 9019"));
assert.ok(liveItem.availability.includes("非台服獨立確認"));
assert.ok(expansion.catalogPlanSourceAllowed(liveItem));
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,estimated:1},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,release_phase:2},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,faction:"Horde"},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,id:99002},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_summary:"Vendor"},true,[{...obsRow,rel:"sold_by"}])),false);
assert.ok(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_summary:"Alliance vendor"},true,[{...obsRow,rel:"sold_by"}])));
console.log("PASS: observed acquisition exact ID, age, phase, faction and vendor restrictions");

const liveCasterProf={Mage:{armor:{Cloth:1},weapons:["Staff"]}},liveCasterSpec={id:"spec-19"},knownCaster={id:99881,name:"Observed caster fixture",item_class:"Armor",slot:"Head",subclass:"Cloth",source_summary:"Drop in dungeon",spell_damage:12},unknownCaster={...knownCaster,id:99882,name:"Unverified caster fixture",spell_damage:999},futureCaster={...knownCaster,id:99883,name:"Future caster fixture",spell_damage:9999,release_phase:2};
const casterRows=expansion.casterCatalogSlots(liveCasterSpec,{prof:liveCasterProf,meta:{client_build:"fixture"},items:[expansion.catalogApplyAvailability(knownCaster,true,[{...obsRow,id:99881}]),expansion.catalogApplyAvailability(unknownCaster,true),expansion.catalogApplyAvailability(futureCaster,true)]},{"法術傷害":1}).get("頭部");
assert.deepEqual(casterRows.map(x=>x.id),["99881","99882"]);
assert.equal(casterRows[0].review,"");
assert.ok(casterRows[1].review);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({id:272411,name:"Arcanoweave Cloak",source_summary:"Vendor: Pix Xizzix"},true)),false);
console.log("PASS: caster confirmed candidates stay ahead of high-scoring research and future items; vendor faction uncertainty");

{
for(const phase of ["Phase 10","11","Stage 19","Tier 20",2])assert.ok(expansion.catalogPreRaidReason({...phaseFixture,phase}));
const unknownObserved=expansion.catalogApplyAvailability({...phaseFixture,source_summary:"Unknown source",source_status:"drop unconfirmed"},true,[obsRow]);
assert.equal(unknownObserved.releaseEvidence,"everloot-observed");
assert.ok(expansion.catalogPlanSourceAllowed(unknownObserved));
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_summary:"Unknown source; Molten Core"},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_status:"unreleased"},true,[obsRow])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({id:12592,name:"Blackblade of Shahram",source_summary:"Drop in dungeon"},true)),false);
const coverageData={meta:{client_build:"fixture"},prof:planProf,items:[liveItem,uncertain,unknownObserved]};
const releaseCoverage=expansion.catalogAcquisitionCoverage(coverageData);
assert.equal(releaseCoverage.theory,2);assert.equal(releaseCoverage.specs.length,28);assert.equal(releaseCoverage.kinds["everloot-observed"],2);
console.log("PASS: observed source can resolve uncertainty but not future content; phase 10+ and hotfix-only restrictions; coverage report");
}

{
const weights={"力量":1,"命中等級":2,"命中機率":999},a={id:99971,name:"Hit fixture",item_class:"Armor",slot:"Head",subclass:"Plate",strength:10,hit:20,source_summary:"Drop in dungeon"},b={...a,id:99972,name:"Strength fixture",strength:25,hit:0};
const data={meta:{client_build:"fixture"},prof:planProf,items:[a,b]},hit={"頭部":{base:15,cap:20}};
assert.equal(expansion.catalogRankWithHit(a,"頭部",weights,"spec-2",hit["頭部"]).total,20);
assert.equal(expansion.catalogRankWithHit(b,"頭部",weights,"spec-2",hit["頭部"]).total,25);
const rows=expansion.catalogSupplementSlots({id:"spec-2"},new Map(),data,weights,null,1,"theory",hit);
assert.equal(rows.get("頭部")[0].id,"99972");
const scorer=new Function("auditRoleReview","modelScore","catalogRankWithHit",section("function auditCandidateCard(","function auditCandidateModel(")+"return auditCandidateCard;")(()=>"",()=>{throw Error("must not use legacy scorer for raw catalog");},expansion.catalogRankWithHit);
const card=expansion.catalogOptimizerRows({id:"spec-2"},data,"頭部",weights,"theory",hit["頭部"]).find(x=>x.id==="99971");
const main=scorer("spec-2",card,{weights,hitRatingBySlot:hit,hitBySlot:{"頭部":{base:100,cap:0}}},"頭部",true);
assert.equal(main.model.total,card.optimizerScore.total);
assert.equal(main.model.parts["命中等級"],10);
assert.equal(main.model.parts["命中機率"],undefined);
assert.equal(scorer("spec-2",card,{weights,hitRatingBySlot:{"頭部":{base:25,cap:20}}},"頭部",true).model.total,10);
console.log("PASS: shared raw-catalog scoring and pre-shortlist hit cap for BiS, optimizer and combat export");
}

{
const base={id:99001,name:"Mixed source fixture",source_summary:"World drop; Drop in dungeon",source_types:["world_drop"],item_class:"Armor",slot:"Head",subclass:"Plate",strength:10};
const route={...obsRow,sourceHint:{zone:"Blackrock Depths",name:"Named boss",classicChance:10}};
const live=expansion.catalogApplyAvailability(base,true,[route]);
assert.ok(expansion.catalogPlanSourceAllowed(live,{profile:"budget"}));
assert.ok(live.source_summary.includes("非永恆掉率"));
for(const sourceHint of [{...route.sourceHint,classicChance:0.01},{...route.sourceHint,zone:"Molten Core"},{...route.sourceHint,zone:"Unknown"},{...route.sourceHint,classicChance:"10"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...route,sourceHint}]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,required_reputation:"Exalted"},true,[route]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,rep_rank:"Revered"},true,[route]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,release_phase:2},true,[route]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,faction:"Horde"},true,[route]),{profile:"budget"}),false);
console.log("PASS: corroborated targeted dungeon budget route, rare world drops and hard restrictions");
const curatedBase={id:11631,name:"Stoneshell Guard",source_summary:"World drop",source_types:["world_drop"],item_class:"Armor",slot:"Shield",subclass:"Shield",strength:7};
const curated=expansion.catalogApplyAvailability(curatedBase,true);
assert.equal(curated.releaseEvidence,"observed");
assert.ok(curated.source_summary.includes("Lord Roccor"));
assert.ok(curated.availability.includes("非永恆掉率"));
assert.ok(curated.verifiedSources.includes("https://foreverdb.net/item/11631"));
assert.equal(expansion.catalogPlanSourceAllowed(curated,{profile:"budget"}),true);
for(const change of [{estimated:1},{faction:"Horde"},{release_phase:2},{catalogConflict:true},{required_reputation:"Exalted"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...curatedBase,...change},true),{profile:"budget"}),false);
for(const change of [{id:998888},{name:"Wrong name"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...curatedBase,...change},true)),false);
const noRate=expansion.catalogApplyAvailability({...curatedBase,id:11765,name:"Pyremail Wristguards"},true);
assert.equal(expansion.catalogPlanSourceAllowed(noRate),true);
assert.equal(expansion.catalogPlanSourceAllowed(noRate,{profile:"budget"}),false);
const stamp=new Date().toISOString(),contradiction={id:11631,sourceId:1,installs:3,rel:"dropped_by",kind:"npc",lastSeen:stamp,sourceHint:{name:"Lord Roccor",zone:"Blackrock Depths",classicChance:25},liveRate:{windows:100,drops:2,reporters:3,dataAsOf:stamp}};
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(curatedBase,true,[contradiction]),{profile:"budget"}),false);
// A plain dungeon-drop tag must not bypass the curated rate gate.
const plainDungeon={...curatedBase,source_summary:"Drop in dungeon",source_types:["drop"]};
const plainNoRate=expansion.catalogApplyAvailability({...plainDungeon,id:11765,name:"Pyremail Wristguards"},true);
assert.equal(expansion.catalogPlanSourceAllowed(plainNoRate),true);
assert.equal(expansion.catalogPlanSourceAllowed(plainNoRate,{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(plainDungeon,true,[contradiction])),true);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(plainDungeon,true,[contradiction]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(plainDungeon,true),{profile:"budget"}),true);
const measuredPlain=expansion.catalogApplyAvailability({...plainDungeon,id:99001,name:"Measured plain drop"},true,[{...contradiction,id:99001}]);
assert.equal(expansion.catalogPlanSourceAllowed(measuredPlain),true);
assert.equal(expansion.catalogPlanSourceAllowed(measuredPlain,{profile:"budget"}),false);
const curatedCoverage=expansion.catalogAcquisitionCoverage({meta:{client_build:"fixture"},prof:planProf,items:[curated,noRate]});
assert.equal(curatedCoverage.curatedDungeonObserved,2);assert.equal(curatedCoverage.dungeonRoutes,1);
const furyCoverage=curatedCoverage.specs.find(x=>x.spec==="spec-2");
assert.equal(furyCoverage.defaultBuild,"dual");
assert.ok(furyCoverage.variants.some(x=>x.build==="fury_twohand"));
assert.ok(furyCoverage.anyBuildTheory>=furyCoverage.theory);
assert.ok(furyCoverage.anyBuildBudget>=furyCoverage.budget);
assert.deepEqual(furyCoverage.positions,furyCoverage.variants.find(x=>x.build==="dual").positions);
assert.ok(curatedCoverage.specs.every(x=>x.variants.length>0&&x.variants.every(v=>Array.isArray(v.budgetPositions))));
const justice=expansion.catalogApplyAvailability({id:11815,name:"Hand of Justice",item_class:"Armor",slot:"Trinket",subclass:"Miscellaneous",source_summary:"World drop",effects:"Chance on hit: extra attack"},true);
assert.equal(justice.releaseEvidence,"observed");
assert.ok(justice.source_summary.includes("Emperor Dagran Thaurissan"));
assert.ok(justice.availability.includes("20%"));
assert.equal(expansion.catalogPlanSourceAllowed(justice,{profile:"budget"}),true);
assert.equal(expansion.catalogPlanSourceAllowed({...justice,estimated:1}),false);
const magma=expansion.catalogApplyAvailability({id:11803,name:"Force of Magma",item_class:"Weapon",slot:"Two-Hand",subclass:"Two-Handed Mace",source_summary:"Unknown source",estimated:1},true);
assert.ok(magma.source_summary.includes("Bael'Gar"));
assert.equal(expansion.catalogPlanSourceAllowed(magma),false);
const wind=expansion.catalogApplyAvailability({id:11819,name:"Second Wind",item_class:"Armor",slot:"Trinket",source_summary:"World drop"},true);
assert.ok(wind.source_summary.includes("Golem Lord Argelmach"));
assert.equal(expansion.catalogPlanSourceAllowed(wind,{profile:"budget"}),true);
const sword=expansion.catalogApplyAvailability({id:11817,name:"Lord General's Sword",item_class:"Weapon",slot:"One-Hand",source_summary:"World drop"},true);
assert.ok(sword.source_summary.includes("General Angerforge"));
assert.equal(expansion.catalogPlanSourceAllowed(sword,{profile:"budget"}),true);
const unobserved=expansion.catalogApplyAvailability({id:11684,name:"Ironfoe",source_summary:"Drop in dungeon"},true);
assert.equal(expansion.catalogPlanSourceAllowed(unobserved),false);

}

{
const stamp=new Date().toISOString(),base={id:99001,name:"Measured source fixture",source_summary:"World drop",source_types:["world_drop"],item_class:"Armor",slot:"Head",subclass:"Plate",strength:10},row={...obsRow,lastSeen:stamp,liveRate:{windows:100,drops:20,reporters:3,dataAsOf:stamp}};
const rate=expansion.catalogMeasuredRoute(row);assert.ok(rate.qualified);assert.equal(rate.rate,.2);
const live=expansion.catalogApplyAvailability(base,true,[row]);assert.ok(expansion.catalogPlanSourceAllowed(live,{profile:"budget"}));assert.ok(live.source_summary.includes("20/100"));assert.ok(live.source_summary.includes("成本仍待核"));
for(const change of [{windows:20,drops:10},{windows:100,drops:2},{reporters:2},{windows:1,drops:2},{dataAsOf:"2026-11-05T00:00:00Z"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...row,liveRate:{...row.liveRate,...change}}]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,phase:2},true,[row]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,faction:"Horde"},true,[row]),{profile:"budget"}),false);
const rows=expansion.catalogEffectCandidates({id:"spec-2"},new Map([["主手",[{id:"9801",review:"",model:{total:50}}]]]),procData);
assert.equal(rows.get("主手").length,1);assert.ok(rows.get("主手")[0].effectNote);assert.equal(rows.get("主手")[0].review,"");assert.equal(rows.get("主手")[0].model.total,50);
const set=expansion.catalogEffectCandidates({id:"spec-2"},new Map(),{meta:{client_build:"fixture"},prof:planProf,items:[{...base,id:99970,item_set:"Set",source_summary:"Drop in dungeon"}]});
assert.ok(set.get("頭部")?.[0].effectReview);
console.log("PASS: measured farming sample gate, hard restrictions, existing-effect annotation and generic set research");
}

{
const missing=nativeImport.combatEffectCoverage({items:[{id:19323},{id:19323},{id:9467},{id:11684},{}]});
assert.deepEqual(missing,[9467,19323]);
assert.ok(nativeImport.combatEffectCoverageText(missing).includes("不能判定實戰BiS"));
assert.ok(nativeImport.combatEffectCoverageText([]).includes("不代表"));
const a=[{owner:"player",kind:"spellId",id:1,damage:120},{owner:"player",kind:"itemId",id:2,damage:30}],b=[{owner:"player",kind:"spellId",id:1,damage:150},{owner:"player",kind:"itemId",id:3,damage:60}];
const only=nativeImport.combatActionOnly(a,b,"damage",60);
assert.equal(only.candidateOnly[0].id,3);assert.equal(only.candidateOnly[0].rate,1);assert.equal(only.baselineOnly[0].rate,.5);
assert.equal(nativeImport.combatActionDelta(a,b,"damage",60).length,1);
assert.equal(nativeImport.combatActionOnly(a,[...b,b[1]],"damage",60).candidateOnly.length,0);
const marked={...scopedResult,effectCoverageCommit:combat.combatPresetCommit,cases:scopedResult.cases.map(x=>({...x,missingEffectItemIds:[19323]}))};
assert.deepEqual(batchImport.combatGuildBatchResults(marked,"spec-1").groups[0].base.missingEffectItemIds,[19323]);
assert.throws(()=>batchImport.combatGuildBatchResults({...marked,cases:marked.cases.map(x=>({...x,missingEffectItemIds:[11684]}))},"spec-1"),/缺失效果/);
assert.equal(batchImport.combatGuildBatchResults(scopedResult,"spec-1").groups[0].base.missingEffectItemIds,null);
const setMarked={...marked,cases:marked.cases.map(x=>({...x,missingSetThresholds:[{setId:162,threshold:4}]}))};
assert.deepEqual(batchImport.combatGuildBatchResults(setMarked,"spec-1").groups[0].base.missingSetThresholds,[{setId:162,threshold:4}]);
assert.equal(batchImport.combatGuildBatchResults(scopedResult,"spec-1").groups[0].base.missingSetThresholds,null);
for(const invalid of [[{setId:162,threshold:3}],[{setId:162,threshold:4},{setId:162,threshold:4}],"unknown"])assert.throws(()=>batchImport.combatGuildBatchResults({...setMarked,cases:setMarked.cases.map(x=>({...x,missingSetThresholds:invalid}))},"spec-1"),/缺失套裝/);
const setFixture={items:Array.from({length:17},(_,i)=>i<5?{id:100+i}:{})},setMeta={setIds:{100:162,101:162,102:162,103:162,104:162}};
assert.deepEqual(nativeImport.combatMissingSetCoverage(setFixture,setMeta),[{setId:162,threshold:4},{setId:162,threshold:5}]);
assert.deepEqual(nativeImport.combatMissingSetCoverage({items:setFixture.items.map((x,i)=>i===4?{}:x)},setMeta),[{setId:162,threshold:4}]);
assert.deepEqual(nativeImport.combatMissingSetCoverage({items:setFixture.items.map((x,i)=>i>=3?{}:x)},setMeta),[]);
assert.equal(nativeImport.combatMissingSetCoverage(setFixture,{setIds:{100:162}}),null);
assert.equal(nativeImport.combatMissingSetCoverage(setFixture,{}),null);
assert.match(nativeImport.combatMissingSetCoverageText(null),/未核對/);

console.log("PASS: pinned missing effects, one-sided action evidence and batch coverage provenance");
}

{assert.deepEqual(nativeImport.combatMissingEnchants({items:[{enchant:7940},{enchant:1898},{enchant:7940},{enchant:99}]}),[1898,7940]);assert.deepEqual(nativeImport.combatMissingSetThresholds(162,4),[4]);assert.deepEqual(nativeImport.combatMissingSetThresholds(162,5),[4,5]);assert.deepEqual(nativeImport.combatMissingSetThresholds(162,3),[]);console.log("PASS pinned enchant and set missing thresholds");}

{
const base={...phaseFixture,source_summary:"World drop",source_types:["world_drop"]};
const q={...obsRow,rel:"reward_from",kind:"quest",sourceId:42,sourceHint:{name:"Quest",zone:"Westfall",rank:"Alliance",questFaction:"Alliance",questMinLevel:20}};
const live=expansion.catalogApplyAvailability(base,true,[q]);
assert.ok(expansion.catalogPlanSourceAllowed(live,{profile:"budget"}));assert.ok(live.source_summary.includes("前置任務"));
for(const hint of [{...q.sourceHint,questFaction:"Horde",rank:"Horde"},{...q.sourceHint,questFaction:null,rank:"Both; Mage only"},{...q.sourceHint,questMinLevel:61},{...q.sourceHint,zone:"Molten Core"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...q,sourceHint:hint}])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,faction:"Horde"},true,[q])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,phase:2},true,[q])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,id:99002},true,[q])),false);
console.log("PASS: observed alliance quest route, class/level/raid restrictions and exact ID");
}

{
const q={...obsRow,rel:"reward_from",kind:"quest",sourceHintConflict:true};
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_summary:"Alliance quest",source_types:["quest"]},true,[q])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(phaseFixture,true,[{...obsRow,sourceHint:{name:"Boss",zone:"Molten Core",classicChance:50}}])),false);
assert.ok(expansion.catalogFactionReason({...phaseFixture,faction:"Alliance",required_faction:"Horde"}));
assert.equal(expansion.catalogFactionReason({...phaseFixture,faction:"Alliance/Horde"}),"");
for(const field of ["faction_restriction","side","availability","release_status","required_phase","content_phase","released","is_released","required_materials"]){
 const data=expansion.normalizeGearCatalog({items:[phaseFixture,{...phaseFixture,[field]:field==="released"?false:"conflicting"}]});
 assert.equal(data.items[0].catalogConflict,true,field);
}
const stamp=new Date().toISOString(),rate={...obsRow,lastSeen:stamp,sourceHint:{name:"Boss",zone:"Blackrock Depths",classicChance:25},liveRateConflict:true};
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...phaseFixture,source_summary:"World drop"},true,[rate]),{profile:"budget"}),false);
const known=expansion.catalogApplyAvailability({id:2244,name:"Krol Blade",source_summary:"World drop"},true,[{...obsRow,id:2244,rel:"reward_from",kind:"quest",sourceHint:{name:"Quest",zone:"Westfall",rank:"Alliance",questFaction:"Alliance",questMinLevel:20}}]);
assert.equal(known.releaseEvidence,"market");assert.ok(known.verifiedSources.some(x=>x.includes("everloot.app")));assert.ok(expansion.catalogPlanSourceAllowed(known,{profile:"budget"}));
console.log("PASS: hard source conflicts, duplicate restrictions and combined exact live/static evidence");
}

{
const now=new Date().toISOString(),snap={...obsSnapshot,dataAsOf:now,rows:[{...obsRow,lastSeen:now},{...obsRow,id:99002,lastSeen:now}]};
const data=expansion.normalizeGearCatalog({meta:{client_build:"fixture"},prof:planProf,items:[{...phaseFixture,estimated:1},{...phaseFixture,id:99002,release_phase:2},{...phaseFixture,id:99003}]},snap);
const research=expansion.catalogObservedResearch(data);
assert.deepEqual(research.map(r=>String(r.item.id)),["99001","99002"]);
assert.equal(research[0].reason,"經典推定數值");assert.equal(research[0].routes[0].sourceId,9019);
assert.ok(research.every(r=>!expansion.catalogPlanSourceAllowed(r.item)));
assert.equal(expansion.catalogObservedResearch(expansion.normalizeGearCatalog({meta:{client_build:"fixture"},prof:planProf,items:[phaseFixture]},null)).length,0);
assert.ok(expansion.gearCatalogTags({source_summary:"Drop: named boss | World drop: uncommon",source_types:["drop"]}).includes("掉落"));
assert.deepEqual(expansion.gearCatalogTags({source_summary:"World drop: uncommon",source_types:["drop"]}),["世界掉落"]);
console.log("PASS observed-but-unverified research isolation and mixed source tags");
}


{
const stamp=new Date().toISOString();
const base={id:99001,name:"Budget route audit",item_class:"Armor",slot:"Head",subclass:"Plate",source_summary:"Drop in dungeon",source_types:["drop"]};
const row={...obsRow,lastSeen:stamp,sourceHint:{name:"Boss",zone:"Blackrock Depths",classicChance:25}};
const rate={windows:100,drops:20,reporters:3,dataAsOf:stamp};
for(const [label,change] of [
 ["unidentified drop",{sourceHint:undefined}],
 ["rare legacy route",{sourceHint:{...row.sourceHint,classicChance:1}}],
 ["conflicting rate",{liveRateConflict:true}],
 ["conflicting source",{sourceHintConflict:true,liveRate:rate}],
 ["invalid sample",{liveRate:{...rate,reporters:2}}],
 ["zero drops",{liveRate:{...rate,drops:0}}],
 ["stale sample",{liveRate:{...rate,dataAsOf:"2026-11-05T00:00:00Z"}}]
]){
 const item=expansion.catalogApplyAvailability(base,true,[{...row,...change}]);
 assert.equal(expansion.catalogPlanSourceAllowed(item),true,label+" remains theory candidate");
 assert.equal(expansion.catalogPlanSourceAllowed(item,{profile:"budget"}),false,label);
 assert.equal(item.observedRoutes.length,1,label+" evidence retained");
}
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[row]),{profile:"budget"}),true);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...row,liveRate:rate}]),{profile:"budget"}),true);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...row,liveRateConflict:true},{...row,sourceId:9999,sourceHint:{...row.sourceHint,name:"Other boss"}}]),{profile:"budget"}),true);
const curated={...base,id:11631,name:"Stoneshell Guard"};
const exact={...row,id:11631,sourceHint:{...row.sourceHint,name:"Lord Roccor"},liveRateConflict:true};
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(curated,true,[exact]),{profile:"budget"}),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(curated,true,[{...exact,sourceHint:{...exact.sourceHint,name:"Other boss"}}]),{profile:"budget"}),true);
const quest={...row,rel:"reward_from",kind:"quest",sourceId:42,sourceHint:{name:"Quest",zone:"Westfall",rank:"Alliance",questFaction:"Alliance",questMinLevel:20}};
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...row,liveRateConflict:true},quest]),{profile:"budget"}),true);
console.log("PASS: rejected route retention, conflicting samples, independent alternatives and exact boss identity");
}


{
const identity={owner:"角色",kind:"itemId",id:11815,tag:0,rank:0,passive:true};
const measured={...identity,damage:600,hits:3},unmeasured={...identity,hits:2};
for(const missing of [unmeasured,{...unmeasured,damage:null},{...unmeasured,damage:-1},{...unmeasured,damage:NaN}]){
 const a=[missing],b=[measured];
 assert.deepEqual(nativeImport.combatActionCoverage(a,b,"damage"),{matched:0,baselineOnly:0,candidateOnly:0,ambiguous:1});
 assert.deepEqual(nativeImport.combatActionCoverage(b,a,"damage"),{matched:0,baselineOnly:0,candidateOnly:0,ambiguous:1});
 assert.equal(nativeImport.combatActionOnly(a,b,"damage",60).candidateOnly.length,0);
 assert.equal(nativeImport.combatActionOnly(b,a,"damage",60).baselineOnly.length,0);
 assert.equal(nativeImport.combatActionDelta(a,b,"damage",60).length,0);
 assert.equal(nativeImport.combatActionDelta(a,b,"hits",60)[0].delta,1);
}
assert.equal(nativeImport.combatActionDelta([measured,unmeasured],[measured],"damage",60).length,0);
assert.equal(nativeImport.combatActionCoverage([measured,unmeasured],[measured],"damage").ambiguous,1);
assert.equal(nativeImport.combatActionOnly([unmeasured,measured],[{...identity,id:2,damage:120}],"damage",60).baselineOnly.length,0);
assert.equal(nativeImport.combatActionOnly([{...identity,id:2,damage:120}],[measured],"damage",60).candidateOnly[0].rate,10);
assert.equal(nativeImport.combatActionDelta([{...measured,damage:0}],[measured],"damage",60)[0].delta,10);
assert.deepEqual(nativeImport.combatActionCoverage([unmeasured],[unmeasured],"damage"),{matched:0,baselineOnly:0,candidateOnly:0,ambiguous:0});
console.log("PASS: action identity independent of metric, missing versus zero, duplicate rows and genuine one-sided evidence");
}


{
const meta={items:{1:[1,0,0,4],6:[13,4,9,0],7:[14,0,0,0],13:[13,4,9,0]},enchants:{99:true},suffixes:{"-15":true}};
const make=items=>({type:"SimTypeIndividual",raid:{parties:[{players:[{dpsWarrior:{},rotation:{type:"TypeAPL"},equipment:{items},talentsString:"fixture"}]}]},encounter:{targets:[{}],duration:180},simOptions:{iterations:50}});
const p=r=>r.raid.parties[0].players[0];
const compact=[{id:1,random_suffix:-15},{id:6,enchant:99,random_suffix:-15},{id:7}];
const full=Array.from({length:17},(_,i)=>i===0?compact[0]:i===14?compact[1]:i===16?compact[2]:{});
for(const items of [compact,full]){
 const input=make(items),original=JSON.stringify(input);
 const plan=nativeImport.nativeProcBatchPlan(input,"spec-1","雙手武器",[13],"guild-50k",meta);
 assert.equal(plan.removedEnchant,99);assert.equal(plan.removedSuffix,-15);
 assert.equal(plan.batch.cases.length,2);
 assert.deepEqual(p(plan.batch.cases[0].request).equipment.items[14],{id:6});
 assert.deepEqual(p(plan.batch.cases[1].request).equipment.items[14],{id:13});
 for(const c of plan.batch.cases){
  assert.deepEqual(p(c.request).equipment.items[0],{id:1,randomSuffix:-15});
  assert.deepEqual(p(c.request).equipment.items[16],{id:7});
 }
 assert.equal(nativeImport.nativeBrowserBatchJobs(plan.batch,"spec-1",meta,200).length,2);
 assert.equal(JSON.stringify(input),original);
}
assert.throws(()=>nativeImport.nativeProcBatchPlan(make([{id:6,randomSuffix:0,random_suffix:-15}]),"spec-1","雙手武器",[13],"guild-50k",meta),/互相矛盾/);
const swap=make(compact);p(swap).enableItemSwap=true;
assert.throws(()=>nativeImport.nativeProcBatchPlan(swap,"spec-1","雙手武器",[13],"guild-50k",meta),/換裝/);
console.log("PASS: proc comparison accepts canonicalized compact and full addon equipment without losing other slot modifiers");
}


{
const meta={items:{1:[1,0,0,4],6:[13,4,9,0],13:[13,4,9,0]},enchants:{99:true},suffixes:{"-15":true}};
const make=items=>({type:"SimTypeIndividual",raid:{parties:[{players:[{dpsWarrior:{},rotation:{type:"TypeAPL"},equipment:{items}}]}]},encounter:{targets:[{}],duration:180},simOptions:{iterations:50}});
const p=r=>r.raid.parties[0].players[0];
const full=x=>Array.from({length:17},(_,i)=>i===0?{id:1}:i===14?{id:6}:i===16?x:{});
for(const item of [{id:1,enchantId:99},{id:1,gems:[7]},{id:1,suffix:-15},{id:0,enchantId:99},{id:0,gemIds:[7]}]){
 const items=[{id:6},item];
 assert.throws(()=>nativeImport.nativeImportGear({items},meta),/第 2 筆裝備含未支援的欄位/);
 assert.throws(()=>nativeImport.nativeCharacterRequest(make(items),null,"spec-1",meta),/未支援的欄位/);
 assert.throws(()=>nativeImport.nativeProcBatchPlan(make(items),"spec-1","雙手武器",[13],"guild-50k",meta),/未支援的欄位/);
}
for(const item of [{id:0,enchantId:99},{id:0,gems:[7]}]){
 const raw=make(full(item));
 assert.throws(()=>nativeImport.nativeBrowserRequest(raw,"spec-1","guild-50k",50,1,meta),/第 17 筆裝備含未支援的欄位/);
}
const valid=[{id:1,random_suffix:-15},{id:6,enchant:99},{id:0,enchant:0,randomSuffix:0},null];
const original=JSON.stringify(valid),normalized=nativeImport.nativeImportGear({items:valid},meta);
assert.deepEqual(normalized.items[0],{id:1,randomSuffix:-15});
assert.deepEqual(normalized.items[14],{id:6,enchant:99});
assert.equal(normalized.items.length,17);
assert.equal(JSON.stringify(valid),original);
const sameAlias=nativeImport.nativeImportGear({items:[{id:1,randomSuffix:-15,random_suffix:-15}]},meta);
assert.equal(sameAlias.items[0].randomSuffix,-15);
assert.throws(()=>nativeImport.nativeImportGear({items:[{id:1,randomSuffix:0,random_suffix:-15}]},meta),/互相矛盾/);
assert.deepEqual(p(nativeImport.nativeBrowserRequest(make(normalized.items),"spec-1","guild-50k",50,1,meta)).equipment,normalized);
console.log("PASS: reject silently discarded equipment fields across import, proc and browser simulation");
}


{
const base={spec:"spec-1",scenario:"guild-50k",label:"test",iterations:200,duration:60,dps:100,targetCount:1,targetHealth:50000,targetLevel:60,inFrontOfTarget:false,nativeMetrics:{dps:100},settings:"ui/specs/warrior/settings.json",apl:"ui/specs/warrior/apl.json"};
const snapshot=cases=>({format:1,release:"v1.0.12",commit:combat.combatPresetCommit,cases});
assert.equal(combat.combatPresetCases(snapshot([base]),"spec-1").length,1);
for(const patch of [{targetHealth:300000},{targetLevel:63},{targetCount:5},{duration:180},{inFrontOfTarget:true},{targetHealth:undefined},{targetCount:undefined},{targetLevel:undefined},{inFrontOfTarget:undefined}]){
 const wrong={...base,...patch};
 assert.equal(combat.combatPresetCases(snapshot([wrong]),"spec-1").length,0);
 assert.equal(combat.combatGuildCoverage(snapshot([wrong]),"spec-1")[0].ok,0);
}
const tank={...base,spec:"spec-3",inFrontOfTarget:true};
assert.equal(combat.combatPresetCases(snapshot([tank]),"spec-3").length,1);
assert.equal(combat.combatPresetCases(snapshot([{...tank,inFrontOfTarget:false}]),"spec-3").length,0);
assert.equal(combat.combatPresetCases(snapshot([{...base,scenario:undefined,targetHealth:undefined}]),"spec-1").length,1);
const setCase=(pieces,duration)=>({pieces,duration,iterations:200,metrics:{dps:100+pieces*10,dpsStdev:1}});
const setTrial={thresholds:[2,4],cases:[setCase(0,180),setCase(2,180),setCase(4,180)]};
assert.equal(confidence.nativeSetComparison(setTrial,"dps",60),null);
assert.equal(confidence.nativeSetComparison(setTrial,"dps",180).firstConfirmed,2);
assert.equal(confidence.nativeSetComparison({...setTrial,cases:[setCase(0,60),setCase(2,180),setCase(4,60)]},"dps",60).firstConfirmed,4);
assert.equal(confidence.nativeSetComparison(setTrial,"dps").firstConfirmed,2);
console.log("PASS: standard encounter identity gates preset cards and native set trial durations");
}


{
const pick=(id,name,total,slot)=>({item:{id,item_set:name},score:{total},slot});
const pools=new Map([["頭部",[pick(90001,"A",9,"頭部"),pick(90002,"Old",10,"頭部")]],["胸部",[pick(90003,"B alias",9,"胸部"),pick(90004,"Old",10,"胸部")]],["肩部",[pick(90005,"C",9,"肩部"),pick(90006,"",10,"肩部")]]]);
const base=[...pools.values()].map(rows=>rows[1]),fixed=[pick(90007,"A alias",10,"主手"),pick(90008,"Old",10,"遠程")],effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:1},{pieces:2}]},{name:"B",alternativeName:"B alias",bonuses:[{pieces:1}]},{name:"C",bonuses:[{pieces:1}]},{name:"Old",bonuses:[{pieces:1},{pieces:2},{pieces:3}]}];
const old=JSON.stringify({base,fixed,effects,pools:[...pools]});
const single=setScreen.catalogSetShortlist(pools,effects,base,fixed).find(x=>x.name==="A"&&x.count===1);
assert.deepEqual(single?.activation,{gained:[{name:"A",pieces:2}],lost:[{name:"Old",pieces:3}]});
const dual=setScreen.catalogDualSetShortlist(pools,effects,base,12,fixed).rows.find(x=>x.sets.map(y=>y.name).sort().join(",")==="A,B");
assert.deepEqual(dual?.activation,{gained:[{name:"A",pieces:2},{name:"B",pieces:1}],lost:[{name:"Old",pieces:2},{name:"Old",pieces:3}]});
const triple=setScreen.catalogTripleSetShortlist(pools,effects,base,12,fixed).rows.find(x=>x.sets.map(y=>y.name).sort().join(",")==="A,B,C");
assert.deepEqual(triple?.activation,{gained:[{name:"A",pieces:2},{name:"B",pieces:1},{name:"C",pieces:1}],lost:[{name:"Old",pieces:2},{name:"Old",pieces:3}]});
assert.deepEqual(setScreen.catalogSetActivationDelta(base,base,effects,fixed),{gained:[],lost:[]});
assert.deepEqual(setScreen.catalogSetActivationDelta(base,single.picks,effects,fixed),single.activation);
assert.deepEqual(setScreen.catalogSetActivationDelta(base,single.picks,effects),{gained:[{name:"A",pieces:1}],lost:[{name:"Old",pieces:2}]});
assert.equal(JSON.stringify({base,fixed,effects,pools:[...pools]}),old);
console.log("PASS: consistent single dual triple set activation accounting with unchanged weapon set pieces");
}


{
const p=(id,name,total,slot)=>({item:{id,item_set:name},score:{total},slot});
const pools=new Map([["頭部",[p(91001,"A",9,"頭部"),p(91002,"",10,"頭部")]],["胸部",[p(91003,"B",9,"胸部"),p(91004,"",10,"胸部")]],["肩部",[p(91005,"C",9,"肩部"),p(91006,"",10,"肩部")]]]);
const base=[...pools.values()].map(rows=>rows[1]),fixed=[p(91007,"A alias",10,"主手"),p(91008,"B",10,"副手")],effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:1},{pieces:2},{pieces:3}]},{name:"B",bonuses:[{pieces:2}]},{name:"C",bonuses:[{pieces:1}]}];
const scan=setScreen.catalogSetShortlist(pools,effects,base,fixed);
assert.deepEqual(scan.map(x=>[x.name,x.count,x.fixedCount,x.threshold]).sort(),[["A",1,1,2],["B",1,1,2],["C",1,0,1]]);
assert.deepEqual(setScreen.catalogSetShortlist(pools,effects,base).map(x=>x.name).sort(),["A","C"]);
const dual=setScreen.catalogDualSetShortlist(pools,effects,base,12,fixed).rows.find(x=>x.sets.map(y=>y.name).sort().join(",")==="A,B");
assert.equal(dual?.required,2);
assert.deepEqual(dual?.thresholds.map(x=>[x.name,x.count,x.threshold]).sort(),[["A",1,2],["B",1,2]]);
const triple=setScreen.catalogTripleSetShortlist(pools,effects,base,12,fixed).rows.find(x=>x.sets.map(y=>y.name).sort().join(",")==="A,B,C");
assert.equal(triple?.required,3);
assert.deepEqual(triple?.activation.gained,[{name:"A",pieces:2},{name:"B",pieces:2},{name:"C",pieces:1}]);
const study=setScreen.catalogSetTierComparison(pools,"A",1,[{pieces:1,value:100},{pieces:2,value:3}],true,1);
assert.equal(study.rows[0].bonus,3);assert.equal(study.rows[0].net,2);assert.deepEqual(study.rows[0].active,[{pieces:2,value:3}]);
const missingBase=setScreen.catalogSetTierComparison(pools,"A",1,[{pieces:1,value:null},{pieces:2,value:3}],true,1);
assert.equal(missingBase.firstActiveWin,1);
const missingNew=setScreen.catalogSetTierComparison(pools,"A",1,[{pieces:1,value:100},{pieces:2,value:null}],true,1);
assert.equal(missingNew.rows[0].net,null);
const onlyFixed=setScreen.catalogSetTierComparison(pools,"A",1,[{pieces:1,value:100}],true,1);
assert.equal(onlyFixed.rows[0].bonus,0);assert.equal(onlyFixed.firstActiveWin,null);assert.equal(onlyFixed.rows[0].net,-1);
console.log("PASS: fixed weapon set contributions lower required armor counts and never double count baseline bonuses");
}

const jointSet=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogWeaponSetShortlist};")();

{
const p=(id,name,total,position)=>({item:{id,item_set:name},score:{total},slot:position,position});
const armor=new Map([["頭部",[p(98001,"",10,"頭部"),p(98002,"A",8,"頭部")]],["胸部",[p(98003,"Old",10,"胸部"),p(98004,"A",7,"胸部")]]]);
const base=[armor.get("頭部")[0],armor.get("胸部")[0]],fixed=[p(98005,"Old",20,"主手"),p(98006,"",15,"副手")];
const candidates=new Map([["主手",[p(98007,"A alias",19,"主手"),p(98008,"A",18,"主手"),p(98006,"A",99,"主手")]],["副手",[p(98009,"B",14,"副手")]],["雙手武器",[p(98010,"A",100,"雙手武器")]]]);
const effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:2},{pieces:3}]},{name:"Old",bonuses:[{pieces:2}]},{name:"B",bonuses:[{pieces:1}]}];
const original=JSON.stringify({base,fixed,armor:[...armor],candidates:[...candidates]});
const rows=jointSet.catalogWeaponSetShortlist(armor,candidates,effects,base,fixed);
const a=rows.find(x=>x.name==="A"&&x.threshold===2),a3=rows.find(x=>x.name==="A"&&x.threshold===3),b=rows.find(x=>x.name==="B");
assert.equal(rows.length,3);
assert.equal(a.candidate.item.id,98007);assert.equal(a.required,3);assert.equal(a.total,52);
assert.deepEqual(a.armor.map(p=>p.item.id),[98002,98003]);
assert.deepEqual(a.weapons.map(p=>p.item.id),[98007,98006]);
assert.deepEqual(a.activation,{gained:[{name:"A",pieces:2}],lost:[{name:"Old",pieces:2}]});
assert.equal(a3.required,6);assert.equal(b.required,1);
assert.deepEqual(b.armor,base);assert.equal(b.weapons[0].item.id,98005);
assert.equal(rows.every(x=>x.weapons.length===2&&new Set([...x.armor,...x.weapons].map(p=>p.item.id)).size===4),true);
assert.equal(rows.some(x=>x.candidate.item.id===98010),false);
assert.equal(jointSet.catalogWeaponSetShortlist(armor,candidates,[...effects,{name:"Conflict",alternativeName:"A alias",bonuses:[{pieces:2}]}],base,fixed).some(x=>x.name==="A"),false);
assert.equal(JSON.stringify({base,fixed,armor:[...armor],candidates:[...candidates]}),original);
console.log("PASS: joint weapon and armor threshold research, alias resolution, duplicate rejection, and lost bonuses");
}

const pairedSet=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogPairedWeaponSetShortlist};")();

{
const p=(id,name,total,position)=>({item:{id,item_set:name},score:{total},slot:position,position});
const armor=new Map([["頭部",[p(99001,"",10,"頭部"),p(99002,"A",8,"頭部")]],["胸部",[p(99003,"Old",10,"胸部")]]]);
const baseline=[armor.get("頭部")[0],armor.get("胸部")[0]],fixed=[p(99005,"Old",20,"主手"),p(99006,"",15,"副手"),p(99011,"",3,"遠程")];
const wp=new Map([["主手",[p(99007,"A alias",19,"主手"),p(99008,"A",18,"主手"),p(99011,"A",100,"主手"),p(99005,"A",99,"主手")]],["副手",[p(99007,"A",18,"副手"),p(99009,"A",17.5,"副手"),p(99006,"A",99,"副手")]],["雙手武器",[p(99010,"A",100,"雙手武器")]]]);
const effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:2},{pieces:3},{pieces:4}]},{name:"Old",bonuses:[{pieces:2}]}];
const prior=JSON.stringify({baseline,fixed,armor:[...armor],wp:[...wp]});
const rows=pairedSet.catalogPairedWeaponSetShortlist(armor,wp,effects,baseline,fixed),two=rows.find(x=>x.threshold===2),three=rows.find(x=>x.threshold===3);
assert.equal(rows.length,2);
assert.deepEqual(two.candidate.map(p=>p.item.id),[99007,99009]);
assert.deepEqual(two.weapons.map(p=>p.item.id),[99007,99009,99011]);
assert.equal(two.total,59.5);assert.equal(two.required,0);
assert.deepEqual(two.armor,baseline);
assert.deepEqual(two.activation,{gained:[{name:"A",pieces:2}],lost:[{name:"Old",pieces:2}]});
assert.equal(three.total,57.5);assert.equal(three.required,.5);
assert.deepEqual(three.armor.map(p=>p.item.id),[99002,99003]);
assert.deepEqual(three.activation.gained,[{name:"A",pieces:2},{name:"A",pieces:3}]);
assert.equal(rows.some(x=>x.threshold===4),false);
assert.equal(pairedSet.catalogPairedWeaponSetShortlist(armor,wp,effects,baseline,[fixed[0],fixed[2]]).length,0);
assert.equal(pairedSet.catalogPairedWeaponSetShortlist(armor,wp,effects,baseline,[p(99901,"",40,"雙手武器"),fixed[2]]).length,0);
assert.equal(pairedSet.catalogPairedWeaponSetShortlist(armor,wp,[...effects,{name:"collision",alternativeName:"A alias",bonuses:[{pieces:2}]}],baseline,fixed).length,0);
assert.equal(JSON.stringify({baseline,fixed,armor:[...armor],wp:[...wp]}),prior);
console.log("PASS: same-set paired hand swaps preserve ranged slot, reject duplicates, and reach otherwise missed thresholds");
}

const mixedSet=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogMixedWeaponSetShortlist};")();

{
const p=(id,name,total,position)=>({item:{id,item_set:name},score:{total},slot:position,position});
const armor=new Map([["頭部",[p(88001,"",10,"頭部"),p(88002,"A",8,"頭部"),p(88003,"B",9,"頭部")]],["胸部",[p(88004,"Old",10,"胸部"),p(88005,"A",6,"胸部"),p(88006,"B",7,"胸部")]]]);
const base=[armor.get("頭部")[0],armor.get("胸部")[0]],fixed=[p(88007,"Old",20,"主手"),p(88008,"",15,"副手"),p(88009,"",3,"遠程")];
const wp=new Map([["主手",[p(88010,"A alias",19,"主手"),p(88009,"A",100,"主手")]],["副手",[p(88010,"B",20,"副手"),p(88011,"B",14,"副手"),p(88008,"B",99,"副手")]]]);
const effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:2},{pieces:3}]},{name:"B",bonuses:[{pieces:2}]},{name:"Old",bonuses:[{pieces:2}]}];
const prior=JSON.stringify({base,fixed,armor:[...armor],wp:[...wp]});
const scan=mixedSet.catalogMixedWeaponSetShortlist(armor,wp,effects,base,fixed);
assert.equal(scan.tested,1);assert.equal(scan.rows.length,1);
const x=scan.rows[0];
assert.deepEqual(x.targets,[{name:"A",pieces:2},{name:"B",pieces:2}]);
assert.deepEqual(x.weapons.map(p=>p.item.id),[88010,88011,88009]);
assert.deepEqual(x.armor.map(p=>p.item.id),[88002,88006]);
assert.equal(x.total,51);assert.equal(x.required,7);
assert.deepEqual(x.activation,{gained:[{name:"A",pieces:2},{name:"B",pieces:2}],lost:[{name:"Old",pieces:2}]});
assert.equal(mixedSet.catalogMixedWeaponSetShortlist(armor,wp,effects,base,[fixed[0],fixed[2]]).rows.length,0);
assert.equal(mixedSet.catalogMixedWeaponSetShortlist(armor,wp,[...effects,{name:"Conflict",alternativeName:"A alias",bonuses:[{pieces:1}]}],base,fixed).rows.length,0);
assert.equal(mixedSet.catalogMixedWeaponSetShortlist(armor,wp,effects,base,fixed,13).rows.length,0);
const one=effects.map(x=>x.name==="A"||x.name==="B"?{...x,bonuses:[{pieces:1}]}:x);
const direct=mixedSet.catalogMixedWeaponSetShortlist(armor,wp,one,base,fixed).rows[0];
assert.deepEqual(direct.armor,base);assert.equal(direct.required,2);
assert.equal(JSON.stringify({base,fixed,armor:[...armor],wp:[...wp]}),prior);
console.log("PASS: cross-set paired melee search simultaneously meets both thresholds with compatible armor and weapons");
}

const convertedSet=new Function(section("function questChoiceGroup(","function questSourceText(")+section("const catalogArmorGroups=","function catalogPlanText(")+";return {catalogConvertedWeaponSetShortlist};")();

{
const p=(id,name,total,position)=>({item:{id,item_set:name},score:{total},slot:position,position});
const armor=new Map([["頭部",[p(87001,"",10,"頭部"),p(87002,"A",8,"頭部")]],["胸部",[p(87003,"Old",10,"胸部")]]]);
const base=[armor.get("頭部")[0],armor.get("胸部")[0]],two=p(87004,"Old",40,"雙手武器"),main=p(87005,"A alias",20,"主手"),off=p(87006,"A",16,"副手"),extra=p(87007,"",4,"遠程");
const wp=new Map([["主手",[main]],["副手",[p(87005,"A",99,"副手"),off,p(87008,"",18,"副手"),p(87007,"A",100,"副手")]],["雙手武器",[p(87009,"B",35,"雙手武器"),two]]]);
const effects=[{name:"A",alternativeName:"A alias",bonuses:[{pieces:2},{pieces:3}]},{name:"Old",bonuses:[{pieces:2}]},{name:"B",bonuses:[{pieces:1}]}],modes={allowOne:true,allowTwo:true,requirePair:false,requireTwo:false};
const prior=JSON.stringify({base,wp:[...wp],armor:[...armor]});
const rows=convertedSet.catalogConvertedWeaponSetShortlist(armor,wp,effects,base,[two,extra],modes);
const direct=rows.find(x=>x.threshold===2&&x.weapons[1].item.id===87006),three=rows.find(x=>x.threshold===3);
assert.equal(rows.length,3);
assert.deepEqual(direct.weapons.map(p=>p.item.id),[87005,87006,87007]);
assert.equal(direct.required,4);assert.deepEqual(direct.armor,base);
assert.deepEqual(direct.activation,{gained:[{name:"A",pieces:2}],lost:[{name:"Old",pieces:2}]});
assert.equal(three.required,6);assert.deepEqual(three.armor.map(p=>p.item.id),[87002,87003]);
const reverse=convertedSet.catalogConvertedWeaponSetShortlist(armor,wp,effects,base,[main,off,extra],modes);
const b=reverse.find(x=>x.name==="B");
assert.deepEqual(b.weapons.map(p=>p.item.id),[87009,87007]);
assert.equal(b.required,1);assert.deepEqual(b.activation,{gained:[{name:"B",pieces:1}],lost:[{name:"A",pieces:2}]});
for(const patch of [{allowOne:false},{allowTwo:false},{requirePair:true},{requireTwo:true}])assert.equal(convertedSet.catalogConvertedWeaponSetShortlist(armor,wp,effects,base,[two,extra],{...modes,...patch}).length,0);
assert.equal(convertedSet.catalogConvertedWeaponSetShortlist(armor,wp,effects,base,[two,main,extra],modes).length,0);
assert.equal(JSON.stringify({base,wp:[...wp],armor:[...armor]}),prior);
console.log("PASS: legal melee layout conversions activate set thresholds while preserving ranged and rejecting forbidden modes");
}


{
const p=(id,name,total,position)=>({item:{id,item_set:name},score:{total},slot:position,position});
const base=[p(86001,"",10,"頭部")],armor=new Map([["頭部",base]]),fixed=[p(86002,"",30,"雙手武器")],main=p(86003,"A",25,"主手"),effects=[{name:"A",bonuses:[{pieces:1}]}],modes={allowOne:true,allowTwo:true,requirePair:false,requireTwo:false};
for(const score of [-5,0,5]){
 const off=p(86004,"",score,"副手"),wp=new Map([["主手",[main]],["副手",[off]]]);
 const rows=convertedSet.catalogConvertedWeaponSetShortlist(armor,wp,effects,base,fixed,modes);
 assert.equal(rows.length,1);
 assert.equal(rows[0].total,35+Math.max(0,score));
 assert.equal(rows[0].weapons.length,score<0?1:2);
 assert.equal(rows[0].required,Math.max(0,5-score*(score>0?1:0)));
 assert.deepEqual(rows[0].activation.gained,[{name:"A",pieces:1}]);
}
console.log("PASS: optional offhand cannot displace a higher scoring single-hand set layout");
}

{
const releaseRows=new Function(section("function releaseBisRows(","function releaseBisProgress(")+";return releaseBisRows;")();
const fixture=Array.from({length:28},(_,i)=>({spec:"spec-"+(i+1),theoryCandidates:12,budgetCandidates:0,anyBuildTheory:15,anyBuildBudget:1,buildVariants:2,nativeCases:0,nativeFailures:0,scenarioCases:{"guild-50k":0},itemMeasured:i===0?2:undefined,itemEffectComplete:i===0?0:undefined,draftAdmitted:i===0?15:undefined,draftOccupied:i===0?16:undefined,healerPending:i===3}));
const rows=releaseRows({specs:fixture.reverse()});assert.equal(rows.length,28);assert.equal(rows[0].spec,"spec-1");assert.equal(rows[0].budget,0);assert.equal(rows[0].anyTheory,15);assert.deepEqual(rows[0].scenarios,[0,null,null]);assert.equal(rows[3].healerPending,true);assert.equal(rows[0].items,2);assert.equal(rows[0].effects,0);assert.equal(rows[0].draftAdmitted,15);assert.equal(rows[0].draftOccupied,16);assert.equal(rows[1].items,null);assert.equal(rows[1].budgetDraftAdmitted,null);assert.deepEqual(releaseRows({specs:fixture.slice(1)}),[]);assert.deepEqual(releaseRows({specs:[...fixture.slice(1),fixture[1]]}),[]);
console.log("PASS: published all-spec BiS progress distinguishes zero, missing, and healer blockers");
}

{
const base={id:99001,name:"Vendor fixture",source_summary:"Unknown source",item_class:"Armor",slot:"Head",subclass:"Plate",strength:10};
const v={...obsRow,rel:"sold_by",pinnedVendor:{commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",itemName:base.name,name:"Merchant",zone:"Westfall",faction:"Alliance",phase:1,hasRepOrPvp:false}};
const x=expansion.catalogApplyAvailability(base,true,[v]);assert.equal(expansion.catalogPlanSourceAllowed(x),true);assert.equal(expansion.catalogPlanSourceAllowed(x,{profile:"budget"}),false);assert.ok(x.source_summary.includes("Merchant"));
for(const change of [{faction:"Horde"},{phase:2},{itemName:"Wrong"},{hasRepOrPvp:true},{zone:"Molten Core"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...v,pinnedVendor:{...v.pinnedVendor,...change}}])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,estimated:1},true,[v])),false);assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,phase:2},true,[v])),false);
console.log("PASS: observed exact vendor cross-check does not bypass faction, price, or phase gates");
}

{
const readProc=new Function(section("function catalogPinnedProcIndex(","function catalogWeaponEffectKind(")+";return {catalogPinnedProcIndex,catalogPinnedProcNote};")();
const row={id:999,name:"Proc",kind:"ppm",rate:1,status:"vanilla-carryover"},data={pinnedProcRates:{commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",rows:[row]}};
const m=readProc.catalogPinnedProcIndex(data);assert.equal(m.size,1);assert.ok(readProc.catalogPinnedProcNote({pinnedProcRate:m.get("999")}).includes("經典沿用"));
assert.equal(readProc.catalogPinnedProcIndex({pinnedProcRates:{...data.pinnedProcRates,rows:[row,{...row,rate:2}]}}).size,0);
assert.equal(readProc.catalogPinnedProcIndex({pinnedProcRates:{...data.pinnedProcRates,commit:"bad"}}).size,0);
assert.equal(expansion.catalogWeaponEffectKind({id:999,item_class:"Weapon",pinnedProcRate:m.get("999")}),"引擎觸發資料");
console.log("PASS: pinned proc evidence retained without fabricated combat score");
}

{
const record={id:999,name:"Proc",item_class:"Weapon",slot:"Two-Hand",subclass:"Staff"};
const snap={pinnedProcRates:{commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",rows:[{id:999,name:"Proc",kind:"ppm",rate:1,status:"game-files"}]}};
const data=expansion.normalizeGearCatalog({meta:{client_build:"fixture"},items:[record],prof:planProf},snap);
assert.equal(data.items[0].pinnedProcRate.status,"game-files");assert.equal(expansion.catalogAcquisitionCoverage(data,snap).pinnedProcMatched,1);
assert.equal(expansion.normalizeGearCatalog({meta:{client_build:"fixture"},items:[{...record,name:"Different"}],prof:planProf},snap).items[0].pinnedProcRate,undefined);
console.log("PASS: proc evidence is shared between CI audit and browser");
}

{
const base={id:99001,name:"Quest fixture",source_summary:"Unknown source",item_class:"Armor",slot:"Head",subclass:"Plate",strength:10};
const q={...obsRow,rel:"reward_from",kind:"quest",pinnedQuest:{commit:"3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",itemName:base.name,name:"Quest",zone:"Westfall",faction:"Alliance",itemFaction:"Both",phase:1,hasRepOrPvp:false}};
const x=expansion.catalogApplyAvailability(base,true,[q]);assert.equal(expansion.catalogPlanSourceAllowed(x),true);assert.equal(expansion.catalogPlanSourceAllowed(x,{profile:"budget"}),false);
for(const patch of [{faction:"Horde"},{itemFaction:"Horde"},{phase:2},{zone:"Silithus"},{zone:"Onyxia's Lair"},{hasRepOrPvp:true},{itemName:"Wrong"}])assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...q,pinnedQuest:{...q.pinnedQuest,...patch}}])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability({...base,estimated:1},true,[q])),false);
assert.equal(expansion.catalogPlanSourceAllowed(expansion.catalogApplyAvailability(base,true,[{...q,sourceHintConflict:true}])),false);
console.log("PASS: observed pinned quest source remains conservative about phase, faction, and cost");
}

{
 const prof={Priest:{armor:{Cloth:1},weapons:["Staff"]}};
 const item=(id,slot,healing,extra={})=>({id,name:"Heal "+id,slot,subclass:slot==="Finger"?"Miscellaneous":"Cloth",item_class:"Armor",quality:3,source_summary:"World drop",healing,...extra});
 const records=[item(13965,"Finger",20),item(13966,"Finger",19),item(99001,"Finger",18),item(99002,"Head",10),item(99003,"Head",200,{estimated:1}),item(99004,"Head",500,{subclass:"Plate"}),{id:99005,name:"Heal staff",slot:"Two-Hand",subclass:"Staff",item_class:"Weapon",quality:3,source_summary:"World drop",healing:12,dps:1},{id:99006,name:"Damage staff",slot:"Two-Hand",subclass:"Staff",item_class:"Weapon",quality:3,source_summary:"World drop",dps:999}];
 const draft=expansion.healerDraftPlan({id:"spec-13"},{items:records,prof},null,"healing");
 assert.equal(draft.researchOnly,true);
 assert.deepEqual(draft.groups.find(g=>g.slot==="戒指").picks.map(p=>p.item.id),[13965,99001]);
 assert.equal(draft.groups.find(g=>g.slot==="頭部").picks[0].item.id,99002);
 assert.deepEqual(draft.hands.map(p=>p.item.id),[99005]);
 assert.equal(draft.armorFilled,3);
 assert.equal(expansion.healerDraftPlan({id:"spec-19"},{items:records,prof},null),null);
 console.log("PASS: healer partial-stat drafts exclude damage-only weapons, invalid armor and exclusive jewelry");
}

{
 const prof=Object.fromEntries(["Warrior","Paladin","Hunter","Rogue","Priest","Shaman","Mage","Warlock","Druid"].map(k=>[k,{}]));
 const data={items:[{id:1}],prof,meta:{client_build:"1.60.1.71139"}};
 assert.equal(expansion.currentForeverGearCatalog(data),true);
 for(const build of ["1.15.8","3.4.3","1.60.1.71037","1.60.1.99999","fixture"])assert.equal(expansion.currentForeverGearCatalog({...data,meta:{client_build:build}}),false);
 console.log("PASS: current Forever gear catalog requires exact approved client build");
}

{
 const prof=Object.fromEntries(["Warrior","Paladin","Hunter","Rogue","Priest","Shaman","Mage","Warlock","Druid"].map(k=>[k,{armor:{},weapons:["Thrown","Two-Handed Sword"]}]));
 const item=(slot,subclass,item_class="Weapon")=>({slot,subclass,item_class});
 const eligible=(id,x,position="")=>expansion.gearCatalogEligible({id},x,prof,position);
 assert.equal(eligible("spec-7",item("Thrown","Thrown")),false);
 assert.equal(eligible("spec-11",item("One-Hand","One-Handed Axe")),true);
 assert.equal(eligible("spec-11",item("Two-Hand","Two-Handed Sword")),false);
 assert.equal(eligible("spec-26",item("Two-Hand","Polearm")),true);
 assert.equal(eligible("spec-26",item("One-Hand","Polearm")),false);
 assert.equal(eligible("spec-13",item("Relic","Idol","Armor")),false);
 assert.equal(eligible("spec-28",item("Relic","Idol","Armor")),true);
 assert.equal(eligible("spec-16",item("Relic","Totem","Armor")),true);
 assert.equal(eligible("spec-19",item("Ranged","Wand")),true);
 assert.equal(eligible("spec-5",item("Shield","Shield","Armor")),true);
 assert.equal(eligible("spec-17",item("Off Hand","One-Handed Axe")),false);
 console.log("PASS: pinned Forever weapon qualifications override legacy proficiency");
}

{
 const {validatedHealerNativeStats}=new Function(section("const healerNativeStatFields=","let healerNativeStatsPromise=")+";return {validatedHealerNativeStats};")();
 const v={intellect:10,healingPower:20,spellDamage:5,spirit:10,critRating:0,hasteRating:0,mana:100,mp5:0};
 const row={spec:"spec-13",talents:"005-3",referenceHeadId:1,reference:v,comparison:{id:2,name:"Fixture",stats:{...v,healingPower:25}}};
 const data={format:"tomb-healer-stat-research/1",commit:"pin",build:"1.60.1.71139",rows:[row]};
 assert.equal(validatedHealerNativeStats(data,"spec-13","pin",data.build),row);
 assert.equal(validatedHealerNativeStats(data,"spec-14","pin",data.build),null);
 assert.equal(validatedHealerNativeStats(data,"spec-13","wrong",data.build),null);
 assert.equal(validatedHealerNativeStats({...data,rows:[row,row]},"spec-13","pin",data.build),null);
 for(const bad of [null,"25",NaN,Infinity]){
  assert.equal(validatedHealerNativeStats({...data,rows:[{...row,comparison:{...row.comparison,stats:{...v,healingPower:bad}}}]},"spec-13","pin",data.build),null);
 }
 assert.equal(validatedHealerNativeStats({...data,rows:[{...row,comparison:null}]},"spec-13","pin",data.build).comparison,null);
 const multi={...row,comparison:null,slotComparisons:[{position:0,slot:"Head",referenceId:1,id:2,name:"Fixture",reference:v,stats:v,candidateCount:1}],slotGaps:Array.from({length:13},(_,i)=>({position:i+1,reason:"no-eligible-candidate"}))};
 assert.equal(validatedHealerNativeStats({...data,rows:[multi]},"spec-13","pin",data.build),multi);
 assert.equal(validatedHealerNativeStats({...data,rows:[{...multi,slotGaps:multi.slotGaps.slice(1)}]},"spec-13","pin",data.build),null);
 assert.equal(validatedHealerNativeStats({...data,rows:[{...multi,slotComparisons:[...multi.slotComparisons,...multi.slotComparisons]}]},"spec-13","pin",data.build),null);

 const attempted={...multi,slotComparisons:[{...multi.slotComparisons[0],candidateCount:3,attemptedCount:2}]};
 assert.equal(validatedHealerNativeStats({...data,rows:[attempted]},"spec-13","pin",data.build),attempted);
 for(const bad of [0,4,1.5,"2",null]){
  assert.equal(validatedHealerNativeStats({...data,rows:[{...attempted,slotComparisons:[{...attempted.slotComparisons[0],attemptedCount:bad}]}]},"spec-13","pin",data.build),null);
 }
 const gap={...multi,slotGaps:[{position:1,reason:"native-error",attemptedCount:5},...multi.slotGaps.slice(1)]};
 assert.equal(validatedHealerNativeStats({...data,rows:[gap]},"spec-13","pin",data.build),gap);
 for(const invalid of [{reason:"native-error",attemptedCount:6},{reason:"no-eligible-candidate",attemptedCount:1}]){
  assert.equal(validatedHealerNativeStats({...data,rows:[{...gap,slotGaps:[{position:1,...invalid},...gap.slotGaps.slice(1)]}]},"spec-13","pin",data.build),null);
 }
 const first=attempted.slotComparisons[0];
 const sampled={...attempted,slotComparisons:[{...first,totalAttempts:3,samples:[{id:first.id,name:first.name,stats:first.stats,attempt:2},{id:999,name:"Other",stats:first.stats,attempt:3}]}]};
 assert.equal(validatedHealerNativeStats({...data,rows:[sampled]},"spec-13","pin",data.build),sampled);
 const sx=sampled.slotComparisons[0];
 for(const invalid of [{totalAttempts:2},{samples:[]},{samples:[sx.samples[0],{...sx.samples[1],id:first.id}]},{samples:[{...sx.samples[0],attempt:1},sx.samples[1]]},{samples:[{...sx.samples[0],stats:{...first.stats,mana:first.stats.mana+1}},sx.samples[1]]}]){
  assert.equal(validatedHealerNativeStats({...data,rows:[{...sampled,slotComparisons:[{...sx,...invalid}]}]},"spec-13","pin",data.build),null);
 }
 console.log("PASS: native healer static stat provenance and finite values");
}

{
 const healer=fs.readFileSync(path.join(__dirname,"..","scripts","healer-stat-research.cjs"),"utf8");
 const a=healer.indexOf("function measureSlot("),b=healer.indexOf("const timer=setTimeout",a);
 assert.ok(a>=0&&b>a);
 const measureSlot=new Function("const slots=['Head'];"+healer.slice(a,b)+";return measureSlot;")();
 const player={equipment:{items:[{id:1,enchant:9},{id:99}]}};
 const candidates=[{id:2,name:"bad"},{id:3,name:"valid"},{id:4,name:"later"}];
 const calls=[];
 const result=measureSlot(player,0,1,candidates,p=>{
  assert.deepEqual(p.equipment.items[1],{id:99});
  assert.equal(p.equipment.items[0].enchant,undefined);
  const id=p.equipment.items[0].id;calls.push(id);
  if(id===2)throw Error("invalid candidate");
  return {mana:id*100};
 });
 assert.equal(result.comparison.id,3);
 assert.equal(result.comparison.candidateCount,3);
 assert.equal(result.comparison.attemptedCount,2);
 assert.deepEqual(calls,[1,2,3]);
 assert.equal(player.equipment.items[0].enchant,9);
 const gap=measureSlot(player,0,1,candidates,p=>{
  if(p.equipment.items[0].id!==1)throw Error("invalid candidate");
  return {mana:100};
 },2);
 assert.equal(gap.reason,"native-error");assert.equal(gap.attemptedCount,2);
 assert.match(gap.detail,/2: invalid candidate/);
 const badReference=measureSlot(player,0,1,candidates,()=>{throw Error("bad reference");});
 assert.equal(badReference.reason,"native-error");
 assert.match(badReference.detail,/^Reference:/);
 assert.equal(badReference.attemptedCount,undefined);
 const all=measureSlot(player,0,1,[...candidates,{id:5,name:"valid2"},{id:6,name:"bad2"},{id:7,name:"unmeasured"}],p=>{
  const id=p.equipment.items[0].id;
  if(id===2||id===6)throw Error("invalid");
  return {mana:id*100};
 },5,true).comparison;
 assert.equal(all.id,3);assert.equal(all.attemptedCount,2);assert.equal(all.totalAttempts,5);
 assert.deepEqual(all.samples.map(x=>[x.id,x.attempt]),[[3,2],[4,3],[5,4]]);
 assert.equal(all.candidateCount,6);
 console.log("PASS: healer native candidate retry and bounded multi-candidate samples");
}

{
 const healer=fs.readFileSync(path.join(__dirname,"..","scripts","healer-stat-research.cjs"),"utf8");
 const {priestWeaponLayouts,measurePriestWeapons}=new Function(healer.slice(healer.indexOf("function priestWeaponLayouts("),healer.indexOf("const timer=setTimeout"))+";return {priestWeaponLayouts,measurePriestWeapons};")();
 const spec="spec-13",gear={items:Array.from({length:17},()=>({}))};
 gear.items[14]={id:100,enchant:9};gear.items[16]={id:200,enchant:8};
 const items={},setIds={100:0,200:0},catalog={items:[]};
 function add(id,hand,family,label,slot="One-Hand"){
  items[id]=[13,hand,family,0,0,60,5];setIds[id]=0;
  catalog.items.push({id,name:"Item "+id,allowedSpecs:[spec],allowedWeaponPositions:{[spec]:[label]},item_class:"Weapon",slot,healing:id});
 }
 add(1,4,8,"雙手武器");add(2,1,2,"主手");add(3,3,5,"副手","Held In Off-hand");
 add(4,1,8,"主手");add(5,3,4,"副手");add(6,4,4,"雙手武器");
 const plan=priestWeaponLayouts(spec,gear,catalog,{items,setIds});
 assert.deepEqual(plan.counts,{staff:1,pair:1});
 const result=measurePriestWeapons({equipment:gear},plan,p=>{
  assert.equal(p.equipment.items[16].enchant,8);assert.equal(p.equipment.items[14].enchant,undefined);
  assert.equal(p.equipment.items[15].id,p.equipment.items[14].id===1?undefined:3);
  return {mana:100};
 });
 assert.equal(result.samples.length,2);assert.equal(gear.items[14].enchant,9);
 assert.equal(priestWeaponLayouts(spec,gear,catalog,{items,setIds:{...setIds,100:9}}).reason,"reference-conflict-or-set");
 console.log("PASS: native priest legal weapon layouts and fixed comparison");
}

{
 const healer=fs.readFileSync(path.join(__dirname,"..","scripts","healer-stat-research.cjs"),"utf8");
 const {priestSetPlans,measurePriestSets}=new Function("structuredClone","const slots=['Head','Neck','Shoulder','Back','Chest','Wrist','Hands','Waist','Legs','Feet','Finger','Finger','Trinket','Trinket'],types=[1,2,3,4,5,6,7,8,9,10,11,11,12,12];"+healer.slice(healer.indexOf("function priestSetPlans("),healer.indexOf("const timer=setTimeout"))+";return {priestSetPlans,measurePriestSets};")(structuredClone);
 const gear={items:Array.from({length:17},()=>({}))},meta={items:{},setIds:{},baselineItems:{}},catalog={items:[]};
 for(const [p,slot] of [[0,"Head"],[2,"Shoulder"],[4,"Chest"]]){
  const old=100+p;gear.items[p]={id:old,enchant:9};
  for(const [id,setId] of [[old,0],[200+p,42],[300+p,0]]){
   meta.items[id]=[p+1,0,0,1,0,60,5];meta.setIds[id]=setId;meta.baselineItems[id]=["Item "+id,60,3,setId?"Fixture":""];
   if(id!==old)catalog.items.push({id,name:"Item "+id,allowedSpecs:["spec-13"],slot,item_class:"Armor",healing:id});
  }
 }
 const registry=[{id:42,name:"Fixture",bonuses:[{pieces:2},{pieces:3},{pieces:5}]}];
 const plan=priestSetPlans("spec-13",gear,catalog,meta,registry);
 assert.equal(plan.eligibleCount,1);assert.deepEqual(plan.plans[0].reachable,[2,3]);
 assert.deepEqual(plan.plans[0].cases.map(x=>x.count),[0,1,2,3]);
 const measured=measurePriestSets({equipment:gear},plan,p=>{assert.equal(p.equipment.items[0].enchant,undefined);return {mana:100};});
 assert.equal(measured.sets[0].samples.length,4);assert.equal(gear.items[0].enchant,9);
 const valid=new Function(section("function validPriestSetResearch(","function priestSetResearchView(")+";return validPriestSetResearch;")();
 assert.equal(valid(measured,x=>x.mana===100),true);
 assert.equal(valid({...measured,sets:[{...measured.sets[0],samples:measured.sets[0].samples.slice(1)}]},x=>x.mana===100),false);
 console.log("PASS: native priest registered set thresholds and matched scatter controls");
}

{
 const healer=fs.readFileSync(path.join(__dirname,"..","scripts","healer-stat-research.cjs"),"utf8");
 const {parseHealerEffectCoverage,healerEffectCoverage}=new Function(healer.slice(healer.indexOf("function parseHealerEffectCoverage("),healer.indexOf("let effectCoverage=null;"))+";return {parseHealerEffectCoverage,healerEffectCoverage};")();
 const manifest={format:"tomb-engine-effect-coverage/1",commit:"pin",missingItemIds:[1],missingEnchantIds:[9],missingSetBonuses:{"42":[2,4]}};
 const coverage=parseHealerEffectCoverage(manifest,"pin");
 assert.equal(parseHealerEffectCoverage(manifest,"wrong"),null);
 assert.equal(parseHealerEffectCoverage({...manifest,missingItemIds:[1,1]},"pin"),null);
 const gear=Array.from({length:17},()=>({}));gear[0]={id:1,enchant:9};gear[1]={id:2};
 const meta={setIds:{1:42,2:42},baselineItems:{1:["A",60,3,"Set"],2:["B",60,3,"Set"]}};
 const result=healerEffectCoverage(gear,coverage,meta);
 assert.deepEqual(result,{commit:"pin",missingEffectItemIds:[1],missingEffectEnchantIds:[9],missingSetThresholds:[{setId:42,threshold:2}]});
 assert.equal(healerEffectCoverage(gear,coverage,{...meta,setIds:{1:42}}).missingSetThresholds,null);
 assert.equal(healerEffectCoverage(gear,null,meta),null);
 const valid=new Function(section("function validHealerEffectCoverage(","function healerEffectCoverageView(")+";return validHealerEffectCoverage;")();
 assert.equal(valid(result,"pin"),true);assert.equal(valid(result,"wrong"),false);
 assert.equal(valid({...result,missingSetThresholds:[{setId:42,threshold:2},{setId:42,threshold:2}]},"pin"),false);
 console.log("PASS: exact healer configuration effect omission coverage, provenance and unknown set identity");
}

{
 const {extractProbe}=require("../scripts/healer-cast-probe.cjs");
 const p={dtps:{avg:100},actions:[{id:{spellId:10917},targets:[{manualCasts:3,healing:900,castTimeMs:4500}]}],resources:[{id:{spellId:10917},type:"ResourceTypeMana",gain:-600}]};
 const raw={iterationsDone:1,avgIterationDuration:30,raidMetrics:{parties:[{players:[p]}]}};
 const x=extractProbe(raw,10917);assert.equal(x.casts,3);assert.equal(x.manaSpent,600);
 assert.throws(()=>extractProbe(raw,25314));assert.throws(()=>extractProbe({...raw,iterationsDone:0},10917));
 assert.throws(()=>extractProbe({...raw,raidMetrics:{parties:[{players:[{...p,dtps:{avg:0}}]}]}},10917));
 const valid=new Function(section("function validatedHealerCastProbe(","let healerCastProbePromise=")+";return validatedHealerCastProbe;")();
 const data={format:"tomb-healer-cast-probe/1",commit:"pin",build:"build",rows:[{spec:"spec-13",spellId:10917,...x}],failed:[{spec:"spec-13",spellId:25314,reason:"missing"},{spec:"spec-14",spellId:10917,reason:"missing"},{spec:"spec-14",spellId:25314,reason:"missing"}]};
 assert.equal(valid(data,"pin","build"),data);assert.equal(valid({...data,failed:[]},"pin","build"),null);
 console.log("PASS: native healer single-cast evidence gates and incomplete result rejection");
}

{
 const {extractSelfHealResources}=require("../scripts/healer-cast-probe.cjs");
 const resources=[{id:{spellId:10917},type:"ResourceTypeHealth",gain:900,actualGain:300},{id:{spellId:10917},type:"ResourceTypeMana",gain:-600,actualGain:-600},{id:{otherId:"OtherActionManaRegen"},type:"ResourceTypeMana",gain:150,actualGain:120}];
 const x=extractSelfHealResources({resources,secondsOomAvg:2},10917,900,30);
 assert.deepEqual(x,{effectiveHealing:300,overhealing:600,totalManaSpent:600,actualManaGained:120,netManaUsed:480,secondsOom:2});
 assert.equal(extractSelfHealResources({resources},10917,1000,30).effectiveHealing,null);
 assert.equal(extractSelfHealResources({resources:[{...resources[0],actualGain:901}]},10917,900,30).effectiveHealing,null);
 assert.equal(extractSelfHealResources({resources:[{...resources[0],actualGain:undefined}]},10917,900,30).effectiveHealing,0);
 assert.equal(extractSelfHealResources({resources,secondsOomAvg:31},10917,900,30).secondsOom,null);
 const validate=new Function(section("function validHealerProbeResources(","let healerCastProbePromise=")+";return validatedHealerCastProbe;")();
 const row={spec:"spec-13",spellId:10917,plannedDuration:30,casts:3,healing:900,castTimeMs:4500,manaSpent:600,dtps:100,duration:30,...x};
 const failed=["spec-13","spec-14"].flatMap(spec=>[10917,25314].flatMap(spellId=>[30,180].map(plannedDuration=>({spec,spellId,plannedDuration,reason:"unavailable"})))).filter(y=>!(y.spec===row.spec&&y.spellId===row.spellId&&y.plannedDuration===30));
 const data={format:"tomb-healer-cast-probe/2",commit:"pin",build:"build",rows:[row],failed};
 assert.equal(validate(data,"pin","build"),data);
 assert.equal(validate({...data,rows:[{...row,overhealing:599}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[{...row,netManaUsed:479}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[{...row,plannedDuration:180,duration:180}],failed:failed.map(y=>y.spec===row.spec&&y.spellId===row.spellId&&y.plannedDuration===180?{...y,plannedDuration:30}:y)},"pin","build"),null);
 console.log("PASS: self-heal actual health and mana evidence, long-probe gating");
}

{
 const healer=fs.readFileSync(path.join(__dirname,"..","scripts","healer-stat-research.cjs"),"utf8");
 const {auditedPriestCandidates,loadPriestResearch}=new Function("const slots=['Head'],types=[1];"+healer.slice(healer.indexOf("function auditedPriestCandidates("),healer.indexOf("// A rejected item"))+";return {auditedPriestCandidates,loadPriestResearch};")();
 const gear={items:[{id:100},...Array.from({length:16},()=>({}))]},meta={items:{1:[1,0,0,1,0,60,5],2:[1,0,0,1,0,60,5],3:[1,0,0,1,0,60,5]},setIds:{1:0,2:0,3:42},baselineItems:{1:["A",60,3,""],2:["B",60,3,""],3:["C",60,3,"Set"]}};
 const catalog={items:[1,2,3,4].map(id=>({id,name:String(id),slot:"Head",item_class:"Armor",allowedSpecs:["spec-13"],nativeResearchOnly:id===2}))};
 const a=auditedPriestCandidates("spec-13",0,gear,catalog,meta);
 assert.deepEqual(a.candidates.map(x=>x.id),[1]);assert.equal(a.considered,4);
 assert.deepEqual(a.reasons,{"candidate-restriction":1,"set-or-unknown-membership":1,"missing-native-item":1});
 assert.deepEqual(auditedPriestCandidates("spec-13",0,gear,catalog,meta,true).candidates.map(x=>x.id),[2]);
 assert.equal(loadPriestResearch({format:"tomb-native-research/1",commit:"stale",build:"build",items:[]},"pin","build"),null);
 const validate=new Function(section("function validPriestSlotAudit(","function priestResearchFallbackView(")+";return validPriestSlotAudit;")();
 const audit=Array.from({length:14},(_,position)=>({position,considered:4,eligible:1,reasons:a.reasons}));
 assert.equal(validate(audit,[{position:0,candidateCount:1}]),true);
 assert.equal(validate(audit,[{position:0,candidateCount:2}]),false);
 assert.equal(validate(audit.map((x,i)=>i===0?{...x,eligible:2}:x),[]),false);
 console.log("PASS: native priest candidate diagnostic and research tier separation");
}

{
 const {engineAdmissionAudit}=require("../scripts/audit-engine-admission.cjs");
 const data={format:"tomb-acquisition-admitted/1",build:"build",items:[{id:1,name:"A",allowedSpecs:["spec-13"],budgetAdmitted:true},{id:2,name:"B",allowedSpecs:["spec-13","spec-14"]}]};
 const meta={metadataVersion:2,items:{1:[1,0,0,1,0,60]}};
 const audit=engineAdmissionAudit(data,meta,"pin","build");
 assert.equal(audit.total,2);assert.equal(audit.nativePresent,1);assert.deepEqual(audit.specs[12],{spec:"spec-13",admitted:2,nativePresent:1,missingIds:[2],budgetAdmitted:1});
 assert.equal(audit.specs[13].nativePresent,0);assert.equal(audit.specs.length,28);
 assert.throws(()=>engineAdmissionAudit(data,meta,"pin","wrong"));
 assert.throws(()=>engineAdmissionAudit({...data,items:[...data.items,data.items[0]]},meta,"pin","build"));
 const {selectProbeSpell,parseProbeJson}=require("../scripts/healer-cast-probe.cjs");
 const id={spellId:10917,tag:7};
 const res={raidStats:{parties:[{players:[{metadata:{spells:[{id,isCastable:true,isFriendly:true}]}}]}]}};
 assert.equal(selectProbeSpell(res,10917),id);assert.throws(()=>selectProbeSpell(res,25314));assert.throws(()=>parseProbeJson(null,"ComputeStats"));
 assert.throws(()=>parseProbeJson(JSON.stringify({error:{message:"fixture"}}),"RaidSim"));
 console.log("PASS: full specialization engine admission audit and healer spell metadata gate");
}

{
 const {admissionReviewBand,summarizeMissing,engineAdmissionAudit}=require("../scripts/audit-engine-admission.cjs");
 assert.deepEqual(admissionReviewBand({quality:"0",item_level:"20",required_level:10}),{quality:0,itemLevel:20,requiredLevel:10,band:"poor-common"});
 assert.equal(admissionReviewBand({quality:"",item_level:false}).band,"unknown-quality");
 assert.equal(admissionReviewBand({quality:"",item_level:false}).itemLevel,null);
 const rows=[{id:1,...admissionReviewBand({quality:1,item_level:20})},{id:2,...admissionReviewBand({quality:3,item_level:45})},{id:3,...admissionReviewBand({quality:2,item_level:55})},{id:4,...admissionReviewBand({})}];
 assert.deepEqual(summarizeMissing(rows),{bands:{"poor-common":1,uncommon:1,"rare-or-higher":1,"unknown-quality":1},levels:{"under-40":1,"40-49":1,"50-or-higher":1,unknown:1},priorityIds:[2,3,4]});
 const catalog={format:"tomb-acquisition-admitted/1",build:"b",items:[{id:1,name:"A",quality:1,item_level:20,allowedSpecs:["spec-13"]}]};
 assert.equal(engineAdmissionAudit(catalog,{metadataVersion:2,items:{}},"p","b").specs[12].admitted,1);
 console.log("PASS: missing-engine quality and level audit never changes admission");
}
{
 const engine=fs.readFileSync(path.join(__dirname,"..","scripts","build-browser-engine.sh"),"utf8");
 const shell=fs.readFileSync(path.join(__dirname,"..","scripts","run-healer-research.sh"),"utf8");
 const workflow=fs.readFileSync(path.join(__dirname,"..",".github","workflows","static.yml"),"utf8");
 assert.ok(!engine.includes("healer-cast-probe.cjs"));
 assert.ok(engine.includes("wasm-engine-smoke.cjs")&&engine.includes("native-engine/manifest.json"));
 assert.ok(workflow.includes("id: healer_research")&&workflow.includes("timeout-minutes: 46")&&workflow.includes("HEALER_RESEARCH_OUTCOME"));
 const generalSet=workflow.indexOf("name: Run native guild set-versus-scatter threshold trials"),generalItem=workflow.indexOf("name: Run controlled single-item native research trials"),optionalHealer=workflow.indexOf("name: Run optional native healer research independently");
 assert.ok(generalSet>=0&&generalSet<generalItem&&generalItem<optionalHealer);
 assert.ok(optionalHealer<workflow.indexOf("name: Write public build status")&&workflow.indexOf("name: Write public build status")<workflow.indexOf("name: Deploy to GitHub Pages"));
 const evidenceUpload=workflow.indexOf("name: Save BiS research evidence separately from Pages");
 assert.ok(evidenceUpload>workflow.indexOf("name: Write public build status")&&evidenceUpload<workflow.indexOf("name: Deploy to GitHub Pages"));
 const evidenceStep=workflow.slice(evidenceUpload,workflow.indexOf("name: Report verified browser-engine availability"));
 assert.ok(evidenceStep.includes("if: always() && !cancelled()")&&evidenceStep.includes("continue-on-error: true")&&evidenceStep.includes("actions/upload-artifact@v4"));
 for(const file of ["site-status.json","acquisition-coverage.json","item-trials.json","healer-joint-probe.json"])assert.ok(evidenceStep.includes(file));
 assert.ok(shell.includes("timeout --kill-after=10s 40m")&&shell.includes("hashlib.file_digest"));
 const probe=fs.readFileSync(path.join(__dirname,"..","scripts","healer-cast-probe.cjs"),"utf8");
 assert.ok(shell.includes('preset_root="$root/../wowsims-presets/source"'));
 assert.ok(shell.includes('"$site/scripts/healer-cast-probe.cjs" "$tmp" "$site" "$root" "$preset_root"'));
 assert.ok(probe.includes('[__filename,dir,site,root,presetRoot,"worker"'));
 assert.ok(probe.includes('path.join(presetRoot,"ui/specs/priest/healer")'));
 assert.ok(probe.includes('["-C",presetRoot,"rev-parse","HEAD"]'));
 console.log("PASS: sparse native healer probe checkout wiring");
}

{
 const {extractAllyProbe}=require("../scripts/healer-cast-probe.cjs");
 const healer={name:"Priest native probe",unitIndex:0,actions:[{id:{spellId:10917},targets:[{unitIndex:1,manualCasts:3,healing:900,castTimeMs:4500}]}],resources:[{id:{spellId:10917},type:"ResourceTypeMana",gain:-600,actualGain:-600}]};
 const receiver={name:"Priest controlled receiver",unitIndex:1,dtps:{avg:100},resources:[{id:{spellId:10917},type:"ResourceTypeHealth",gain:900,actualGain:300}]};
 const result={iterationsDone:1,avgIterationDuration:180,raidMetrics:{parties:[{players:[healer,receiver]}]}};
 const x=extractAllyProbe(result,10917);assert.equal(x.effectiveHealing,300);assert.equal(x.overhealing,600);assert.equal(x.manaSpent,600);
 assert.throws(()=>extractAllyProbe({...result,raidMetrics:{parties:[{players:[healer,{...receiver,unitIndex:0}]}]}},10917));
 assert.throws(()=>extractAllyProbe({...result,raidMetrics:{parties:[{players:[{...healer,dtps:{avg:1}},receiver]}]}},10917));
 assert.throws(()=>extractAllyProbe({...result,raidMetrics:{parties:[{players:[healer,{...receiver,resources:[]}]}]}},10917));
 const validate=new Function(section("function validHealerProbeResources(","function validatedHealerCastProbe(")+section("function validatedHealerAllyProbe(","let healerAllyProbePromise=")+";return validatedHealerAllyProbe;")();
 const row={...x,spec:"spec-13",spellId:10917,plannedDuration:180};
 const failed=[{spec:"spec-13",spellId:25314},{spec:"spec-14",spellId:10917},{spec:"spec-14",spellId:25314}].map(y=>({...y,plannedDuration:180,reason:"missing"}));
 const data={format:"tomb-healer-ally-probe/1",commit:"p",build:"b",rows:[row],failed};
 assert.equal(validate(data,"p","b"),data);assert.equal(validate({...data,rows:[{...row,effectiveHealing:null}]},"p","b"),null);
 console.log("PASS: native ally healing target attribution and resource validation");
}

{
 const {healthPolicyRotation,extractPolicyProbe}=require("../scripts/healer-cast-probe.cjs");
 const meta={raidStats:{parties:[{players:[{metadata:{spells:[10917,25314].map(spellId=>({id:{spellId},isCastable:true,isFriendly:true}))}}]}]}};
 const rotation=healthPolicyRotation(meta,"55-85");
 assert.equal(rotation[0].action.condition.cmp.rhs.const.val,"0.55");
 assert.equal(rotation[1].action.condition.cmp.rhs.const.val,"0.85");
 assert.equal(rotation[0].action.condition.cmp.lhs.currentHealthPercent.sourceUnit.index,1);
 assert.throws(()=>healthPolicyRotation(meta,"bad"));
 const healer={name:"Priest native probe",unitIndex:0,actions:[{id:{spellId:10917},targets:[{unitIndex:1,manualCasts:3,healing:900,castTimeMs:4500}]}],resources:[{id:{spellId:10917},type:"ResourceTypeMana",gain:-600,actualGain:-600}]};
 const receiver={name:"Priest controlled receiver",unitIndex:1,dtps:{avg:100},resources:[{id:{spellId:10917},type:"ResourceTypeHealth",gain:900,actualGain:300}]};
 const result={iterationsDone:1,avgIterationDuration:180,raidMetrics:{parties:[{players:[healer,receiver]}]}};
 const x=extractPolicyProbe(result);assert.equal(x.effectiveHealing,300);assert.equal(x.skills[1].casts,0);assert.equal(x.totalManaSpent,600);
 const both={...result,raidMetrics:{parties:[{players:[{...healer,actions:[...healer.actions,{id:{spellId:25314},targets:[{unitIndex:1,manualCasts:2,healing:1000,castTimeMs:5000}]}],resources:[...healer.resources,{id:{spellId:25314},type:"ResourceTypeMana",gain:-500,actualGain:-500}]},{...receiver,resources:[...receiver.resources,{id:{spellId:25314},type:"ResourceTypeHealth",gain:1000,actualGain:400}]}]}]}};
 const y=extractPolicyProbe(both);assert.equal(y.effectiveHealing,700);assert.equal(y.totalManaSpent,1100);assert.equal(y.casts,5);
 const validate=new Function(section("function validHealerProbeResources(","function validatedHealerCastProbe(")+section("function validatedHealerPolicyProbe(","let healerPolicyProbePromise=")+";return validatedHealerPolicyProbe;")();
 const row={...y,spec:"spec-13",policy:"55-85",plannedDuration:180};
 const failed=[{spec:"spec-13",policy:"70-90"},{spec:"spec-14",policy:"55-85"},{spec:"spec-14",policy:"70-90"}].map(z=>({...z,plannedDuration:180,reason:"missing"}));
 const data={format:"tomb-healer-policy-probe/1",commit:"p",build:"b",rows:[row],failed};
 assert.equal(validate(data,"p","b"),data);assert.equal(validate({...data,rows:[{...row,effectiveHealing:701}]},"p","b"),null);
 console.log("PASS: native health threshold APL and non-duplicated resource totals");
}

{
 const {matchedPriestGear,priestGearProbePlan}=require("../scripts/healer-cast-probe.cjs");
 const original={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:99}))};
 const arms=matchedPriestGear(original,1,2,100);
 assert.deepEqual(arms.control.items[1],{id:2});assert.deepEqual(arms.variant.items[1],{id:100});
 assert.equal(original.items[1].enchant,99);assert.deepEqual(arms.control.items[0],arms.variant.items[0]);
 assert.throws(()=>matchedPriestGear(original,1,2,3));assert.throws(()=>matchedPriestGear(original,1,99,100));
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",slotComparisons:[{position:1,referenceId:2,samples:[{id:100,stats:{}}]}]}]};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[{id:100,name:"Candidate",allowedSpecs:["spec-13"]}]};
 assert.equal(priestGearProbePlan("spec-13",stat,catalog).candidateId,100);
 assert.equal(priestGearProbePlan("spec-14",stat,catalog),null);
 assert.equal(priestGearProbePlan("spec-13",stat,{...catalog,items:[{...catalog.items[0],nativeResearchOnly:true}]}),null);
 console.log("PASS: priest matched gear enchant isolation and acquisition tier gate");
}

{
 const {priestGearProbePlans}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",slotComparisons:[3,1,1].map(position=>({position,referenceId:position+10,samples:[{id:position+100,stats:{}}]}))}]};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[101,103].map(id=>({id,name:"Candidate",allowedSpecs:["spec-13"]}))};
 assert.deepEqual(priestGearProbePlans("spec-13",stat,catalog).map(x=>x.position),[1,3]);
 assert.deepEqual(priestGearProbePlans("spec-14",stat,catalog),[]);
 console.log("PASS: all measured admitted positions with duplicate slot guard");
}

{
 const {priestWeaponCombatPlans,matchedPriestWeapons}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const samples=[{kind:"staff",mainId:100,mainName:"Staff",offId:0},{kind:"pair",mainId:101,mainName:"Mace",offId:102,offName:"Held"},{kind:"pair",mainId:101,mainName:"Mace",offId:103,offName:"Set held"}];
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",weaponLayouts:{samples}}]};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[100,101,102,103].map((id,i)=>({id,allowedSpecs:["spec-13"],allowedWeaponPositions:{"spec-13":[["雙手武器","主手","副手","副手"][i]]}}))};
 const meta={metadataVersion:2,items:{100:[13,4,8,0,0,60,5],101:[13,1,4,0,0,60,5],102:[13,3,5,0,0,60,5],103:[13,3,5,0,0,60,5]},setIds:{100:0,101:0,102:0,103:0},baselineItems:{100:["Staff",60,3,""],101:["Mace",60,3,""],102:["Held",60,3,""],103:["Set held",60,3,"Name-only set"]}};
 const plan=priestWeaponCombatPlans("spec-13",stat,catalog,meta);assert.equal(plan.length,1);assert.equal(plan[0].pair.offId,102);
 const original={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:99}))};
 const arms=matchedPriestWeapons(original,100,101,102);
 assert.deepEqual(arms.control.items.slice(14,16),[{id:100},{}]);assert.deepEqual(arms.variant.items.slice(14,16),[{id:101},{id:102}]);
 assert.equal(original.items[14].enchant,99);assert.deepEqual(arms.control.items[16],arms.variant.items[16]);
 assert.throws(()=>matchedPriestWeapons(original,100,101,1));assert.throws(()=>matchedPriestWeapons(original,100,101,101));
 console.log("PASS: priest weapon combat layout admission, set identity and enchant isolation");
}

{
 const {priestGearProbePlans}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const slot=(position,id)=>({position,referenceId:position+10,samples:[{id,stats:{}}]});
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",slotComparisons:[slot(1,101)],researchFallback:{available:true,rows:[slot(0,100),slot(1,101),slot(2,102)]}}]};
 const catalog={format:"tomb-native-research/1",commit,build,items:[100,101,102].map(id=>({id,name:"Research",allowedSpecs:["spec-13"],nativeResearchOnly:id!==102}))};
 assert.deepEqual(priestGearProbePlans("spec-13",stat,catalog,true).map(x=>[x.position,x.candidateId,x.researchOnly]),[[0,100,true]]);
 assert.deepEqual(priestGearProbePlans("spec-13",stat,catalog),[]);
 assert.deepEqual(priestGearProbePlans("spec-13",stat,{...catalog,commit:"stale"},true),[]);
 const validate=new Function(section("function validatedHealerGearProbe(","let healerGearProbePromise=")+";return validatedHealerGearProbe;")();
 const planning=["spec-13","spec-14"].map(spec=>({spec,eligiblePositions:spec==="spec-13"?[0]:[],plannedPositions:spec==="spec-13"?[0]:[],reason:"fixture"}));
 const failed=[{spec:"spec-13",position:0,policy:"70-90",plannedDuration:180,researchOnly:true,reason:"fixture"}];
 const data={format:"tomb-healer-research-gear-probe/1",commit,build,planning,rows:[],failed};
 assert.equal(validate(data,commit,build,true),data);
 assert.equal(validate(data,commit,build),null);
 assert.equal(validate({...data,failed:[{...failed[0],researchOnly:false}]},commit,build,true),null);
 assert.equal(validate({...data,format:"tomb-healer-gear-probe/2"},commit,build),null);
 console.log("PASS: acquisition-pending combat samples remain separate from admitted gear");
}

{
 const {matchedPriestGear,matchedPriestWeapons}=require("../scripts/healer-cast-probe.cjs");
 const fixture=()=>({items:Array.from({length:17},(_,i)=>({id:i+1,enchant:99}))});
 const original=fixture();original.items[10]={id:13965};
 assert.throws(()=>matchedPriestGear(original,11,12,13966),/duplicates or conflicts/);
 assert.throws(()=>matchedPriestWeapons(original,100,101,13968),/duplicates or conflicts/);
 assert.doesNotThrow(()=>matchedPriestGear(original,10,13965,13966));
 original.items[11]={id:13966};
 assert.throws(()=>matchedPriestGear(original,0,1,100),/duplicates or conflicts/);
 const duplicate=fixture();duplicate.items[3]={id:5};
 assert.throws(()=>matchedPriestGear(duplicate,0,1,100),/duplicates or conflicts/);
 const empty=fixture();empty.items[15]={};
 assert.doesNotThrow(()=>matchedPriestGear(empty,0,1,100));
 assert.throws(()=>matchedPriestGear(empty,0,1,0));
 console.log("PASS: priest armor and weapon comparisons share exclusive-item and duplicate guards");
}

{
 const {priestGearProbePlans,runPriestGearAttempts}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",slotComparisons:[{position:0,referenceId:10,samples:[100,100,101,102].map(id=>({id,stats:{}}))}]}]};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[100,101,102].map(id=>({id,allowedSpecs:["spec-13"]}))};
 const plans=priestGearProbePlans("spec-13",stat,catalog,false,2);
 assert.deepEqual(plans.map(x=>x.candidateId),[100,101]);
 const pairs=[1,2,3].map(seed=>({seed,control:{},variant:{}}));
 const budget={remaining:1},calls=[];
 const execute=p=>{calls.push(p.candidateId);if(p.candidateId===100)throw Error("bad candidate");return {pairs};};
 const r=runPriestGearAttempts(plans,execute,budget);
 assert.equal(r.candidateId,101);assert.equal(r.priorFailures[0].candidateId,100);assert.deepEqual(calls,[100,101]);assert.equal(budget.remaining,0);
 const fail=runPriestGearAttempts(plans,execute,budget);assert.equal(fail.candidateId,100);assert.equal(fail.reason,"bad candidate");
 const untouched={remaining:1};assert.equal(runPriestGearAttempts(plans,()=>({pairs}),untouched).candidateId,100);assert.equal(untouched.remaining,1);
 const wrong=runPriestGearAttempts(plans,()=>({pairs:[...pairs].reverse()}),{remaining:1});assert.equal(wrong.candidateId,101);assert.equal(wrong.priorFailures.length,1);assert.ok(wrong.reason);
 console.log("PASS: bounded alternate priest combat candidate preserves failures and never chooses by outcome");
}

{
 const {priestSetCombatPlan,matchedPriestSet}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139";
 const positions=[{position:0,setId:100,scatterId:200},{position:1,setId:101,scatterId:201}];
 const set={id:42,name:"Fixture",positions,thresholds:[2],reachable:[2],samples:[{count:0,stats:{}},{count:2,stats:{}}]};
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec:"spec-13",setResearch:{sets:[set]}}]};
 const gear={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:9}))};
 const meta={metadataVersion:2,items:{},setIds:{},baselineItems:{}};
 for(const x of gear.items)meta.setIds[x.id]=0;
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[]};
 for(const p of positions)for(const [id,sid] of [[p.setId,42],[p.scatterId,0]]){
  meta.items[id]=[p.position+1,0,0,1,0,60,5];meta.setIds[id]=sid;meta.baselineItems[id]=["Fixture",60,3,sid?"Fixture":""];
  catalog.items.push({id,item_class:"Armor",slot:["Head","Neck"][p.position],allowedSpecs:["spec-13"]});
 }
 const plan=priestSetCombatPlan("spec-13",stat,catalog,meta);
 assert.equal(plan.count,2);assert.equal(plan.setId,42);
 const arms=matchedPriestSet(gear,plan.positions,2,42,meta);
 assert.deepEqual(arms.control.items.slice(0,2),[{id:200},{id:201}]);assert.deepEqual(arms.variant.items.slice(0,2),[{id:100},{id:101}]);
 assert.equal(gear.items[0].enchant,9);assert.deepEqual(arms.control.items[2],arms.variant.items[2]);
 assert.equal(priestSetCombatPlan("spec-13",stat,{...catalog,items:catalog.items.slice(1)},meta),null);
 assert.equal(priestSetCombatPlan("spec-13",{...stat,commit:"stale"},catalog,meta),null);
 assert.throws(()=>matchedPriestSet(gear,positions,3,42,meta));
 assert.throws(()=>matchedPriestSet(gear,[positions[0],{...positions[1],position:0}],2,42,meta));
 assert.throws(()=>matchedPriestSet(gear,positions,2,42,{...meta,setIds:{...meta.setIds,3:42}}));
 const validate=new Function("function validHealerEffectCoverage(){return true;}"+section("function validatedHealerSetProbe(","let healerSetProbePromise=")+";return validatedHealerSetProbe;")();
 const row={...plan,spec:"spec-13",policy:"70-90",plannedDuration:180,reason:"fixture"};
 const data={format:"tomb-healer-set-probe/1",commit,build,planning:[{spec:"spec-13",planned:{setId:42,count:2},reason:"sampled"},{spec:"spec-14",planned:null,reason:"none"}],rows:[],failed:[row]};
 assert.equal(validate(data,commit,build),data);assert.equal(validate({...data,failed:[]},commit,build),null);
 assert.equal(validate({...data,failed:[{...row,count:1}]},commit,build),null);
 console.log("PASS: admitted priest set threshold combat planning and exact scatter/set configurations");
}

{
 const {priestSetCombatPlans,priestSetCombatPlan}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139",spec="spec-13";
 const slots=["Head","Neck","Shoulder","Back"],positions=slots.map((_,position)=>({position,setId:100+position,scatterId:200+position}));
 const meta={metadataVersion:2,items:{},setIds:{},baselineItems:{}},catalog={format:"tomb-acquisition-admitted/1",build,items:[]};
 for(const p of positions)for(const [id,sid] of [[p.setId,42],[p.scatterId,0]]){
  meta.items[id]=[p.position+1,0,0,1,0,60,5];meta.setIds[id]=sid;meta.baselineItems[id]=["Fixture",60,3,sid?"Fixture":""];
  catalog.items.push({id,item_class:"Armor",slot:slots[p.position],allowedSpecs:[spec]});
 }
 const set={id:42,name:"Fixture",positions,thresholds:[1,2,3,4],reachable:[4,2,1,3,2],samples:[0,1,2,4].map(count=>({count,stats:{}}))};
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec,setResearch:{sets:[set]}}]};
 const plans=priestSetCombatPlans(spec,stat,catalog,meta);
 assert.deepEqual(plans.map(p=>p.count),[1,2,4]);assert.equal(priestSetCombatPlan(spec,stat,catalog,meta).count,1);
 assert.ok(plans.every(p=>JSON.stringify(p.positions)===JSON.stringify(positions)));
 const validate=new Function("function validHealerEffectCoverage(){return true;}"+section("function validatedHealerSetProbe(","let healerSetProbePromise=")+";return validatedHealerSetProbe;")();
 const eligible=plans.map(({setId,count})=>({setId,count})),failed=plans.map(p=>({...p,spec,policy:"70-90",plannedDuration:180,reason:"fixture"}));
 const data={format:"tomb-healer-set-probe/2",commit,build,planning:[{spec,eligible,planned:eligible,reason:"sampled"},{spec:"spec-14",eligible:[],planned:[],reason:"none"}],rows:[],failed};
 assert.equal(validate(data,commit,build),data);assert.equal(validate({...data,failed:failed.slice(1)},commit,build),null);
 assert.equal(validate({...data,failed:[...failed,failed[0]]},commit,build),null);
 assert.equal(validate({...data,failed:[failed[0],{...failed[1],positions:[...positions].reverse()},failed[2]]},commit,build),null);
 assert.equal(validate({...data,planning:[{...data.planning[0],planned:eligible.slice(1)},data.planning[1]]},commit,build),null);
 assert.equal(validate({...data,planning:[{...data.planning[0],eligible:[...eligible].reverse()},data.planning[1]]},commit,build),null);
 console.log("PASS: multiple priest set thresholds share the same scatter layout and complete evidence accounting");
}

{
 const {priestAccessoryPlan,matchedPriestAccessories}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139",spec="spec-13";
 const gear={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:9}))};
 const meta={metadataVersion:2,items:{},setIds:{},baselineItems:{}},catalog={format:"tomb-acquisition-admitted/1",build,items:[]};
 for(const id of [11,12,13965,13966,200]){
  meta.items[id]=[11,0,0,1,0,60,5];meta.setIds[id]=0;meta.baselineItems[id]=["Ring",60,3,""];
  if(id>17)catalog.items.push({id,name:"Ring "+id,item_class:"Armor",slot:"Finger",allowedSpecs:[spec]});
 }
 const slot=(position,ids)=>({position,slot:"Finger",referenceId:position+1,samples:ids.map(id=>({id}))});
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec,slotComparisons:[slot(10,[13965]),slot(11,[13965,13966,200])]}]};
 const p=priestAccessoryPlan(spec,"Finger",stat,catalog,meta,gear);
 assert.deepEqual(p.candidateIds,[13965,200]);assert.deepEqual(p.referenceAcquisitionUnverified,[11,12]);
 const arms=matchedPriestAccessories(gear,p.kind,p.referenceIds,p.candidateIds,meta);
 assert.deepEqual(arms.control.items.slice(10,12),[{id:11},{id:12}]);assert.deepEqual(arms.variant.items.slice(10,12),[{id:13965},{id:200}]);
 assert.equal(gear.items[10].enchant,9);assert.deepEqual(arms.control.items[12],arms.variant.items[12]);
 assert.throws(()=>matchedPriestAccessories(gear,"Finger",[11,12],[13965,13966],meta));
 assert.throws(()=>matchedPriestAccessories(gear,"Finger",[11,12],[13965,13965],meta));
 assert.equal(priestAccessoryPlan(spec,"Finger",stat,{...catalog,items:catalog.items.filter(x=>x.id!==200)},meta,gear),null);
 assert.equal(priestAccessoryPlan(spec,"Finger",{...stat,commit:"stale"},catalog,meta,gear),null);
 assert.equal(priestAccessoryPlan(spec,"Trinket",stat,catalog,meta,gear),null);
 const validate=new Function(section("function validatedHealerAccessoryProbe(","let healerAccessoryProbePromise=")+";return validatedHealerAccessoryProbe;")();
 const planning=[spec,"spec-14"].flatMap(s=>["Finger","Trinket"].map(kind=>({spec:s,kind,planned:s===spec&&kind==="Finger"?{referenceIds:p.referenceIds,candidateIds:p.candidateIds}:null,reason:s===spec&&kind==="Finger"?"sampled":"none"})));
 const row={...p,spec,policy:"70-90",plannedDuration:180,reason:"fixture"};
 const data={format:"tomb-healer-accessory-probe/1",commit,build,planning,rows:[],failed:[row]};
 assert.equal(validate(data,commit,build),data);assert.equal(validate({...data,failed:[]},commit,build),null);
 assert.equal(validate({...data,failed:[{...row,candidateIds:[13965,13966]}]},commit,build),null);
 console.log("PASS: whole accessory pair native planning, exclusivity and evidence accounting");
}

{
 const {priestAccessoryPlans,priestAccessoryPlan}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139",spec="spec-13";
 const gear={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 const meta={metadataVersion:2,items:{},setIds:{},baselineItems:{}},catalog={format:"tomb-acquisition-admitted/1",build,items:[]};
 for(const id of [11,12,100,101,102]){
  meta.items[id]=[11,0,0,1,0,60,5];meta.setIds[id]=0;meta.baselineItems[id]=["Ring",60,3,""];
  if(id>17)catalog.items.push({id,name:"Ring "+id,item_class:"Armor",slot:"Finger",allowedSpecs:[spec]});
 }
 const slot=position=>({position,slot:"Finger",referenceId:position+1,samples:[100,101,102].map(id=>({id}))});
 const stat={format:"tomb-healer-stat-research/1",commit,build,rows:[{spec,slotComparisons:[slot(10),slot(11)]}]};
 const plans=priestAccessoryPlans(spec,"Finger",stat,catalog,meta,gear);
 assert.deepEqual(plans.map(p=>p.candidateIds),[[100,101],[100,102],[101,102]]);
 assert.deepEqual(priestAccessoryPlan(spec,"Finger",stat,catalog,meta,gear),plans[0]);
 assert.deepEqual(priestAccessoryPlans(spec,"Finger",{...stat,commit:"stale"},catalog,meta,gear),[]);
 const validate=new Function(section("function validatedHealerAccessoryProbe(","let healerAccessoryProbePromise=")+";return validatedHealerAccessoryProbe;")();
 const eligible=plans.map(({referenceIds,candidateIds})=>({referenceIds,candidateIds}));
 const planning=[spec,"spec-14"].flatMap(s=>["Finger","Trinket"].map(kind=>({spec:s,kind,eligible:s===spec&&kind==="Finger"?eligible:[],planned:s===spec&&kind==="Finger"?eligible:[],reason:s===spec&&kind==="Finger"?"sampled":"none"})));
 const failed=plans.map(p=>({...p,spec,policy:"70-90",plannedDuration:180,reason:"fixture"}));
 const data={format:"tomb-healer-accessory-probe/2",commit,build,planning,rows:[],failed};
 assert.equal(validate(data,commit,build),data);assert.equal(validate({...data,failed:failed.slice(1)},commit,build),null);
 assert.equal(validate({...data,failed:[...failed,failed[0]]},commit,build),null);
 assert.equal(validate({...data,planning:[{...planning[0],eligible:[...eligible,{...eligible[0],candidateIds:[101,100]}]},...planning.slice(1)]},commit,build),null);
 assert.equal(validate({...data,planning:[{...planning[0],planned:eligible.slice(0,2)},...planning.slice(1)]},commit,build),null);
 assert.equal(validate({...data,failed:[{...failed[0],candidateIds:[101,100]},...failed.slice(1)]},commit,build),null);
 console.log("PASS: multiple accessory combinations, shared references and complete evidence accounting");
}

{
 const {healerWorkerBudget}=require("../scripts/healer-cast-probe.cjs");
 let time=0;const calls=[];
 const budget=healerWorkerBudget(100,()=>time,(cmd,args,options)=>{calls.push(options);return {status:0,stdout:"ok"};});
 const options={timeout:45,maxBuffer:1000};
 assert.equal(budget.run("node",[],options).status,0);
 assert.equal(calls[0].timeout,45);assert.equal(calls[0].killSignal,"SIGKILL");
 time=80;assert.equal(budget.run("node",[],options).status,0);assert.equal(calls[1].timeout,20);
 assert.equal(budget.limited,false);
 time=100;assert.match(budget.run("node",[],options).error.message,/not started/);assert.equal(calls.length,2);assert.equal(budget.limited,true);
 time=0;const timed=healerWorkerBudget(10,()=>time,()=>({status:null,error:{code:"ETIMEDOUT"}}));
 assert.match(timed.run("node",[],options).error.message,/during worker/);assert.equal(timed.limited,true);
 const ordinary=healerWorkerBudget(100,()=>time,()=>({status:null,error:{code:"ETIMEDOUT"}}));
 assert.equal(ordinary.run("node",[],options).error.code,"ETIMEDOUT");assert.equal(ordinary.limited,false);
 assert.throws(()=>healerWorkerBudget(0));
 const source=fs.readFileSync(path.join(__dirname,"..","scripts","healer-cast-probe.cjs"),"utf8");
 const admitted=source.indexOf("runGearResearch(false);"),accessory=source.indexOf('console.log("Native healer accessory probe"'),research=source.indexOf("runGearResearch(true);");
 assert.ok(admitted>=0&&admitted<accessory&&accessory<research);
 assert.ok(source.includes("healerWorkerBudget(38*60*1000)"));
 const checkpoint=source.indexOf("  publishJoint();"),activation=source.indexOf("  // Keep activation results separate"),pressure=source.indexOf("  // Keep the multi-pressure study"),local=source.indexOf("  // Optional local search"),singleDual=source.indexOf("  const dualRows=[]");
 assert.ok(checkpoint>=0&&checkpoint<activation);
 assert.ok(pressure>activation&&singleDual>pressure&&local>singleDual&&local<research);
 assert.equal(source.match(/  publishJoint\(\);/g).length,5);
 console.log("PASS: bounded healer workers, explicit exhaustion and admitted-first scheduling");
}

{
 const {selectActivePriestTrinket,priestTrinketAction,priestTrinketCasts}=require("../scripts/healer-cast-probe.cjs");
 const item={id:{itemId:100,tag:2},isCastable:true,isMajorCooldown:true,isFriendly:true};
 const preflight=spells=>({raidStats:{parties:[{players:[{metadata:{spells}}]}]}});
 const action=selectActivePriestTrinket(preflight([{...item,id:{spellId:100}},item]),[100,101]);
 assert.deepEqual(action,{id:{itemId:100,tag:2},friendly:true});
 assert.deepEqual(priestTrinketAction(action),{action:{castFriendlySpell:{spellId:action.id,target:{type:"Self"}}}});
 assert.deepEqual(priestTrinketAction({...action,friendly:false}),{action:{castSpell:{spellId:action.id}}});
 assert.throws(()=>selectActivePriestTrinket(preflight([item,item]),[100]));
 assert.throws(()=>selectActivePriestTrinket(preflight([{...item,prepullOnly:true}]),[100]));
 assert.throws(()=>selectActivePriestTrinket(preflight([item]),[101]));
 const result=actions=>({raidMetrics:{parties:[{players:[{name:"Priest native probe",actions}]}]}});
 assert.equal(priestTrinketCasts(result([{id:action.id,targets:[{manualCasts:2}]},{id:action.id,isPassive:true,targets:[{manualCasts:10}]},{id:{itemId:100},targets:[{manualCasts:9}]}]),action),2);
 assert.equal(priestTrinketCasts(result([]),action),0);
 assert.throws(()=>priestTrinketCasts(result([{id:action.id,targets:[{manualCasts:-1}]}]),action));
 const validate=new Function("function validHealerEffectCoverage(){return true;}"+section("function validatedHealerActiveTrinketProbe(","let healerActiveTrinketProbePromise=")+";return validatedHealerActiveTrinketProbe;")();
 const row={spec:"spec-13",candidateIds:[100,101],candidateNames:["A","B"],policy:"70-90",plannedDuration:180,reason:"fixture"};
 const data={format:"tomb-healer-active-trinket-probe/1",commit:"pin",build:"build",planning:[{spec:"spec-13",candidateIds:[100,101],reason:"sampled"},{spec:"spec-14",candidateIds:null,reason:"none"}],rows:[],failed:[row]};
 assert.equal(validate(data,"pin","build"),data);
 assert.equal(validate({...data,failed:[]},"pin","build"),null);
 assert.equal(validate({...data,failed:[{...row,candidateIds:[101,100]}]},"pin","build"),null);
 console.log("PASS: exact native trinket action identity and cast evidence");
}

{
 const {priestTrinketAction,sameTrinketControl}=require("../scripts/healer-cast-probe.cjs");
 const action={id:{itemId:100,tag:0},friendly:true};
 const mana=priestTrinketAction(action,"mana-70").action,health=priestTrinketAction(action,"health-70").action;
 assert.deepEqual(mana.condition.cmp.lhs,{currentManaPercent:{sourceUnit:{type:"Self"}}});
 assert.deepEqual(health.condition.cmp.lhs,{currentHealthPercent:{sourceUnit:{type:"Player",index:1}}});
 assert.equal(mana.condition.cmp.rhs.const.val,"0.7");
 assert.equal(health.condition.cmp.op,"OpLe");
 assert.deepEqual(mana.castFriendlySpell,priestTrinketAction(action).action.castFriendlySpell);
 assert.throws(()=>priestTrinketAction(action,"unknown"));
 const control={itemCasts:0,duration:180,dtps:100,effectiveHealing:100,overhealing:1,totalManaSpent:10,actualManaGained:5,netManaUsed:5,secondsOom:0,casts:2,healing:101};
 const pairs=[1,2,3].map(seed=>({seed,control:{...control},variant:{...control,itemCasts:1}}));
 assert.equal(sameTrinketControl(pairs,pairs),true);
 assert.equal(sameTrinketControl(pairs,pairs.slice(1)),false);
 assert.equal(sameTrinketControl(pairs,pairs.map(p=>({...p,control:{...control,itemCasts:1}}))),false);
 assert.equal(sameTrinketControl(pairs,pairs.map(p=>({...p,control:{...control,netManaUsed:6}}))),false);
 const validate=new Function("function validHealerEffectCoverage(){return true;}"+section("function validatedHealerTrinketTiming(","let healerTrinketTimingPromise=")+";return validatedHealerTrinketTiming;")();
 const row={spec:"spec-13",candidateIds:[100,101],candidateNames:["A","B"],action,policy:"70-90",plannedDuration:180,reason:"fixture"};
 const data={format:"tomb-healer-trinket-timing-probe/1",commit:"pin",build:"build",planning:[{spec:"spec-13",candidateIds:[100,101],action,policies:["mana-70","health-70"],reason:"sampled"},{spec:"spec-14",candidateIds:null,action:null,policies:[],reason:"none"}],rows:[],failed:[{...row,timing:"mana-70"},{...row,timing:"health-70"}]};
 assert.equal(validate(data,"pin","build"),data);
 assert.equal(validate({...data,failed:data.failed.slice(0,1)},"pin","build"),null);
 assert.equal(validate({...data,failed:[data.failed[0],{...data.failed[1],action:{...action,id:{itemId:101,tag:0}}}]},"pin","build"),null);
 console.log("PASS: native trinket conditional timing and common control verification");
}

{
 const {dualTrinketOrder,verifiedDualTrinketPairs}=require("../scripts/healer-cast-probe.cjs");
 const actions=[100,101].map(itemId=>({id:{itemId,tag:0},friendly:true}));
 assert.deepEqual(dualTrinketOrder(actions,"second-only"),[actions[1]]);
 assert.deepEqual(dualTrinketOrder(actions,"first-then-second"),actions);
 assert.deepEqual(dualTrinketOrder(actions,"second-then-first"),[actions[1],actions[0]]);
 assert.throws(()=>dualTrinketOrder([actions[0],actions[0]],"second-only"));
 const arm={duration:180,dtps:100,casts:2,healing:100,effectiveHealing:80,overhealing:20,totalManaSpent:50,actualManaGained:10,netManaUsed:40,secondsOom:0,skills:[{spellId:10917,casts:2,healing:100,effectiveHealing:80,overhealing:20,manaSpent:50},{spellId:25314,casts:0,healing:0,effectiveHealing:0,overhealing:0,manaSpent:0}]};
 const count=(a,b)=>({...arm,itemCastsBySlot:[a,b],itemCasts:a+b});
 const pairs=(a,b)=>[1,2,3].map(seed=>({seed,control:count(0,0),variant:count(a,b)}));
 const second=pairs(0,2),dual=pairs(1,0);
 assert.equal(verifiedDualTrinketPairs(second,"second-only"),true);
 assert.equal(verifiedDualTrinketPairs(dual,"first-then-second"),true);
 assert.equal(verifiedDualTrinketPairs(dual,"second-only"),false);
 assert.equal(verifiedDualTrinketPairs(pairs(0,0),"first-then-second"),false);
 assert.equal(verifiedDualTrinketPairs(pairs(1,2).map(p=>({...p,control:count(0,1)})),"first-then-second"),false);
 assert.equal(verifiedDualTrinketPairs(dual.map(p=>({...p,variant:{...p.variant,itemCasts:4}})),"first-then-second"),false);
 const firstPairs=pairs(2,0).map(p=>({seed:p.seed,control:{...arm,itemCasts:0},variant:{...arm,itemCasts:2}}));
 const base={spec:"spec-13",candidateIds:[100,101],candidateNames:["A","B"],firstAction:actions[0],policy:"70-90",plannedDuration:180,effectCoverage:null};
 const policies=["second-only","first-then-second","second-then-first"];
 const single={...base,strategy:"second-only",actions,pairs:second,firstPairs};
 const both={...base,strategy:"first-then-second",actions,pairs:dual,firstPairs,secondPairs:second};
 const failure={...base,strategy:"second-then-first",reason:"fixture"};
 const data={format:"tomb-healer-dual-trinket-probe/1",commit:"pin",build:"build",planning:[{spec:"spec-13",candidateIds:[100,101],firstAction:actions[0],policies,reason:"sampled"},{spec:"spec-14",candidateIds:null,firstAction:null,policies:[],reason:"none"}],rows:[single,both],failed:[failure]};
 const validate=new Function("function validHealerEffectCoverage(){return true;}"+section("function validHealerProbeResources(","function validatedHealerCastProbe(")+section("function validatedHealerPolicyProbe(","let healerPolicyProbePromise=")+section("function validatedHealerDualTrinketProbe(","let healerDualTrinketProbePromise=")+";return validatedHealerDualTrinketProbe;")();
 assert.equal(validate(data,"pin","build"),data);
 assert.equal(validate({...data,rows:[single,{...both,secondPairs:pairs(0,3)}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[single,{...both,pairs:pairs(0,0)}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[single,{...both,pairs:dual.map(p=>({...p,control:{...p.control,dtps:101}}))}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[both],failed:[{...base,strategy:"second-only",reason:"missing"},failure]},"pin","build"),null);
 assert.equal(validate({...data,failed:[]},"pin","build"),null);
 console.log("PASS: dual native item activation order, independently verified second item, nonadditive comparison");
}

{
 const {priestItemAuraEvidence}=require("../scripts/healer-cast-probe.cjs");
 const item=(itemId,tag=0)=>({id:{itemId,tag}});
 const pf=auras=>({raidStats:{parties:[{players:[{metadata:{auras}}]}]}});
 const result=auras=>({iterationsDone:1,avgIterationDuration:180,raidMetrics:{parties:[{players:[{name:"Priest native probe",auras},{name:"Priest controlled receiver",auras:[{...item(101),procsAvg:9,uptimeSecondsAvg:100}]}]}]}});
 const evidence=priestItemAuraEvidence(pf([item(100),item(100,2),item(101)]),result([{...item(100),procsAvg:3,uptimeSecondsAvg:30},item(100,2)]),[100,101]);
 assert.deepEqual(evidence,[{itemId:100,status:"observed",auras:[{tag:0,status:"observed",activations:3,uptimeSeconds:30},{tag:2,status:"observed",activations:0,uptimeSeconds:0}]},{itemId:101,status:"partial",auras:[{tag:0,status:"missing-metric",activations:null,uptimeSeconds:null}]}]);
 assert.equal(priestItemAuraEvidence(pf([]),result([]),[100])[0].status,"no-exact-item-aura");
 assert.equal(priestItemAuraEvidence(pf([]),result([item(100)]),[100])[0].status,"unreconciled");
 assert.equal(priestItemAuraEvidence(pf([item(100),item(100)]),result([item(100)]),[100])[0].status,"unreconciled");
 assert.equal(priestItemAuraEvidence(pf([item(100)]),result([{...item(100),uptimeSecondsAvg:181}]),[100])[0].auras[0].status,"invalid-metric");
 assert.equal(priestItemAuraEvidence(pf([item(100)]),result([{...item(100),procsAvg:null}]),[100])[0].auras[0].status,"invalid-metric");
 assert.equal(priestItemAuraEvidence(null,result([]),[100])[0].status,"unavailable");
 const validate=new Function(section("function validPriestItemAuraEvidence(","function healerItemAuraEvidenceView(")+";return validPriestItemAuraEvidence;")();
 assert.equal(validate(evidence,[100,101],180),true);
 assert.equal(validate(evidence,[101,100],180),false);
 assert.equal(validate([{...evidence[0],auras:[{...evidence[0].auras[0],uptimeSeconds:181}]},evidence[1]],[100,101],180),false);
 assert.equal(validate([evidence[0],{...evidence[1],status:"observed"}],[100,101],180),false);
 assert.equal(validate([evidence[0],{...evidence[1],auras:[{tag:0,status:"missing-metric",activations:0,uptimeSeconds:0}]}],[100,101],180),false);
 console.log("PASS: exact wearer item aura attribution, zero vs missing metrics, uptime bounds");
}

{
 const {priestLinkedSpellAuraEvidence}=require("../scripts/healer-cast-probe.cjs");
 const pf=auras=>({raidStats:{parties:[{players:[{metadata:{auras}}]}]}});
 const r=auras=>({iterationsDone:1,avgIterationDuration:180,raidMetrics:{parties:[{players:[{name:"Priest native probe",auras}]}]}});
 const spell=spellId=>({id:{spellId}});
 const gear=[{id:100},{id:101},{id:200}],links={100:[500,501],101:[502],200:[501]};
 const p=pf([spell(500),spell(501)]),result=r([{...spell(500),procsAvg:2,uptimeSecondsAvg:30},spell(501)]);
 const evidence=priestLinkedSpellAuraEvidence(p,result,[100,101],gear,links);
 assert.deepEqual(evidence,[{itemId:100,status:"partial",spells:[{spellId:500,status:"observed",auras:[{tag:0,status:"observed",activations:2,uptimeSeconds:30}]},{spellId:501,status:"shared-equipped-link",auras:[]}]},{itemId:101,status:"partial",spells:[{spellId:502,status:"not-registered",auras:[]}]}]);
 assert.equal(priestLinkedSpellAuraEvidence(p,result,[100],gear,null)[0].status,"unavailable");
 assert.equal(priestLinkedSpellAuraEvidence(p,result,[100],gear,{100:[500,500]})[0].status,"unavailable");
 assert.equal(priestLinkedSpellAuraEvidence(p,result,[100],gear,{})[0].status,"no-db-link");
 assert.equal(priestLinkedSpellAuraEvidence(p,r([]),[100],gear,{100:[500]})[0].spells[0].auras[0].status,"missing-metric");
 assert.equal(priestLinkedSpellAuraEvidence(p,r([spell(500)]),[100],gear,{100:[500]})[0].spells[0].auras[0].activations,0);
 const validate=new Function(section("function validPriestItemAuraEvidence(","function healerItemAuraEvidenceView(")+section("function validPriestLinkedSpellAuraEvidence(","function healerLinkedSpellAuraView(")+";return validPriestLinkedSpellAuraEvidence;")();
 assert.equal(validate(evidence,[100,101],180),true);
 assert.equal(validate(evidence,[101,100],180),false);
 assert.equal(validate([{...evidence[0],status:"observed"},evidence[1]],[100,101],180),false);
 assert.equal(validate([{...evidence[0],spells:[{...evidence[0].spells[1],auras:[{tag:0}]}]},evidence[1]],[100,101],180),false);
 console.log("PASS: pinned database spell aura links, shared ownership and zero/missing distinction");
}

{
 const {priestAuraTrialIds}=require("../scripts/healer-cast-probe.cjs");
 const gear=Array.from({length:17},(_,i)=>({id:i+1}));gear[15]={};
 assert.deepEqual(priestAuraTrialIds(gear,[14,15]),[15]);
 assert.deepEqual(priestAuraTrialIds(gear,[8,2,4]),[9,3,5]);
 assert.throws(()=>priestAuraTrialIds(gear,[14,14]));
 assert.throws(()=>priestAuraTrialIds(gear,[17]));
 assert.throws(()=>priestAuraTrialIds(gear.slice(1),[1]));
 const validate=new Function(section("function validPriestItemAuraEvidence(","function healerItemAuraEvidenceView(")+section("function validPriestLinkedSpellAuraEvidence(","function healerLinkedSpellAuraView(")+section("function validPriestAuraPairs(","function healerAuraPairDetails(")+";return validPriestAuraPairs;")();
 const arm=ids=>({duration:180,itemAuraEvidence:ids.map(itemId=>({itemId,status:"no-exact-item-aura",auras:[]})),linkedSpellAuraEvidence:ids.map(itemId=>({itemId,status:"no-db-link",spells:[]}))});
 const pairs=[1,2,3].map(seed=>({seed,control:arm([15]),variant:arm([100,101])}));
 assert.equal(validate(pairs,[15],[100,101]),true);
 assert.equal(validate(pairs,[15],[101,100]),false);
 assert.equal(validate(pairs,[15,0],[100,101]),false);
 assert.equal(validate(pairs.slice(1),[15],[100,101]),false);
 assert.equal(validate(pairs.map(p=>({...p,variant:{...p.variant,linkedSpellAuraEvidence:null}})),[15],[100,101]),false);
 assert.equal(validate(pairs.map(p=>({...p,seed:1})),[15],[100,101]),false);
 console.log("PASS: single slot, staff versus offhand, and set layout aura scope validation");
}

{
 const {priestPressureOutcome,validPressureSamples}=require("../scripts/healer-cast-probe.cjs");
 const healer={name:"Priest native probe",chanceOfDeath:0},receiver={name:"Priest controlled receiver",chanceOfDeath:1,dtps:{avg:200}};
 const result={iterationsDone:1,avgIterationDuration:180,raidMetrics:{parties:[{players:[healer,receiver]}]}};
 const death=priestPressureOutcome(result);
 assert.deepEqual(death,{status:"death",duration:180,dtps:200,healerDied:false,receiverDied:true});
 assert.throws(()=>priestPressureOutcome({...result,iterationsDone:2}));
 assert.throws(()=>priestPressureOutcome({...result,avgIterationDuration:120}));
 const samples=[1,2,3].map(seed=>({seed,...death}));
 assert.equal(validPressureSamples(samples),true);assert.equal(validPressureSamples(samples.slice(1)),false);
 assert.equal(validPressureSamples(samples.map(p=>({...p,receiverDied:false}))),false);
 const validate=new Function(section("function validHealerProbeResources(","function validatedHealerCastProbe(")+section("function validatedHealerPolicyProbe(","let healerPolicyProbePromise=")+section("function validatedHealerPressureProbe(","let healerPressureProbePromise=")+";return validatedHealerPressureProbe;")();
 const all=["spec-13","spec-14"].flatMap(spec=>[200,400,600].flatMap(baseDamage=>["55-85","70-90"].map(policy=>({spec,baseDamage,policy,swingSeconds:2,plannedDuration:180}))));
 const data={format:"tomb-healer-pressure-probe/1",commit:"pin",build:"build",rows:[{...all[0],samples}],failed:all.slice(1).map(x=>({...x,reason:"fixture"}))};
 assert.equal(validate(data,"pin","build"),data);
 assert.equal(validate({...data,failed:data.failed.slice(1)},"pin","build"),null);
 assert.equal(validate({...data,rows:[{...data.rows[0],baseDamage:999}]},"pin","build"),null);
 assert.equal(validate({...data,rows:[{...data.rows[0],samples:samples.map(p=>({...p,receiverDied:false}))}]},"pin","build"),null);
 const survived={status:"survived",duration:180,dtps:100,casts:2,healing:100,effectiveHealing:80,overhealing:20,totalManaSpent:50,actualManaGained:10,netManaUsed:40,secondsOom:0,receiverHealth:null,skills:[{spellId:10917,casts:2,healing:100,effectiveHealing:80,overhealing:20,manaSpent:50},{spellId:25314,casts:0,healing:0,effectiveHealing:0,overhealing:0,manaSpent:0}]};
 const mixed=[{seed:1,...survived},{seed:2,...death},{seed:3,status:"failed",reason:"fixture"}];
 assert.equal(validate({...data,rows:[{...data.rows[0],samples:mixed}]},"pin","build").rows.length,1);
 assert.equal(validate({...data,rows:[{...data.rows[0],samples:[{...mixed[0],effectiveHealing:90},...mixed.slice(1)]}]},"pin","build"),null);
 console.log("PASS: pressure scenario accounting, death versus missing evidence, surviving policy metrics");
}

{
 const {priestJointDraft,slimPriestJointDraft}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139",spec="spec-13";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:99}))};original.items[15]={};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[{id:100,slot:"Head",budgetAdmitted:true},{id:101,slot:"Neck",budgetAdmitted:true},{id:102,slot:"Shoulder",budgetAdmitted:false}].map(x=>({...x,item_class:"Armor",allowedSpecs:[spec]}))};
 const meta={metadataVersion:2,items:{100:[1,0,0,1,0,60,5],101:[2,0,0,1,0,60,5],102:[3,0,0,1,0,60,5]}};
 const arm={duration:180,effectiveHealing:100,netManaUsed:50,secondsOom:0};
 const rows=[100,101,102].map((candidateId,position)=>({spec,policy:"70-90",plannedDuration:180,position,referenceId:position+1,candidateId,pairs:[1,2,3].map(seed=>({seed,control:arm,variant:{...arm,effectiveHealing:110}}))}));
 const evidence={gear:{format:"tomb-healer-gear-probe/3",commit,build,rows}};
 const theory=priestJointDraft(spec,"theory",original,catalog,meta,evidence),budget=priestJointDraft(spec,"budget",original,catalog,meta,evidence);
 assert.deepEqual(theory.changedPositions,[0,1,2]);assert.deepEqual(budget.changedPositions,[0,1]);
 assert.deepEqual(budget.candidateIds.slice(0,3),[100,101,3]);assert.deepEqual(budget.control.items[0],{id:1});assert.deepEqual(budget.variant.items[1],{id:101});assert.equal(budget.variant.items[2].enchant,99);assert.equal(original.items[0].enchant,99);
 assert.ok(budget.retainedUnverified.includes(2));assert.equal(priestJointDraft(spec,"budget",original,{...catalog,items:catalog.items.slice(0,1)},meta,evidence),null);
 assert.equal(priestJointDraft(spec,"theory",original,catalog,meta,{gear:{...evidence.gear,commit:"stale"}}),null);
 const validate=new Function(section("function validatedHealerJointProbe(","let healerJointProbePromise=")+";return validatedHealerJointProbe;")();
 const planning=["spec-13","spec-14"].flatMap(spec=>["theory","budget"].map(profile=>({spec,profile,policy:"70-90",plannedDuration:180,plan:spec==="spec-13"?slimPriestJointDraft(profile==="theory"?theory:budget):null,reason:spec==="spec-13"?"sampled":"none"})));
 const data={format:"tomb-healer-joint-probe/1",commit,build,planning,rows:[],failed:planning.filter(x=>x.plan).map(x=>({...x,reason:"fixture"}))};
 assert.equal(validate(data,commit,build),data);assert.equal(validate({...data,failed:data.failed.slice(1)},commit,build),null);
 assert.equal(validate({...data,planning:[{...planning[0],plan:{...planning[0].plan,changedPositions:[0]}},...planning.slice(1)]},commit,build),null);
 console.log("PASS: measured joint layout, budget admission, retained reference and independent evidence");
}

{
 const {priestJointComparablePlans,slimPriestJointDraft}=require("../scripts/healer-cast-probe.cjs");
 const commit="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e",build="1.60.1.71139",spec="spec-13";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1,enchant:99,randomSuffix:7}))};original.items[15]={};
 const catalog={format:"tomb-acquisition-admitted/1",build,items:[{id:100,slot:"Head",budgetAdmitted:true},{id:101,slot:"Neck",budgetAdmitted:true},{id:102,slot:"Shoulder",budgetAdmitted:false}].map(x=>({...x,item_class:"Armor",allowedSpecs:[spec]}))};
 const meta={metadataVersion:2,items:{100:[1,0,0,1,0,60,5],101:[2,0,0,1,0,60,5],102:[3,0,0,1,0,60,5]}};
 const arm={duration:180,dtps:100,effectiveHealing:100,overhealing:10,totalManaSpent:60,actualManaGained:10,netManaUsed:50,secondsOom:0,casts:2,healing:110};
 const rows=[100,101,102].map((candidateId,position)=>({spec,policy:"70-90",plannedDuration:180,position,referenceId:position+1,candidateId,pairs:[1,2,3].map(seed=>({seed,control:arm,variant:{...arm,effectiveHealing:110}}))}));
 const evidence={gear:{format:"tomb-healer-gear-probe/3",commit,build,rows}};
 const [theory,budget]=priestJointComparablePlans(spec,original,catalog,meta,evidence);
 assert.deepEqual(theory.commonStrippedPositions,[0,1,2]);assert.deepEqual(budget.commonStrippedPositions,[0,1,2]);assert.deepEqual(theory.control,budget.control);
 assert.deepEqual(budget.variant.items[2],{id:3});assert.equal(budget.variant.items[3].randomSuffix,7);assert.equal(original.items[2].enchant,99);
 assert.equal(budget.allOccupiedSlotsAdmitted,false);
 const validate=new Function(section("function validatedHealerJointProbe(","let healerJointProbePromise=")+";return {validatedHealerJointProbe,compareHealerJointProfiles};")();
 const planning=["spec-13","spec-14"].flatMap(spec=>["theory","budget"].map(profile=>({spec,profile,policy:"70-90",plannedDuration:180,plan:spec==="spec-13"?slimPriestJointDraft(profile==="theory"?theory:budget):null,reason:spec==="spec-13"?"sampled":"none"})));
 const data={format:"tomb-healer-joint-probe/2",commit,build,planning,rows:[],failed:planning.filter(x=>x.plan).map(x=>({...x,reason:"fixture"}))};
 assert.equal(validate.validatedHealerJointProbe(data,commit,build),data);
 assert.equal(validate.validatedHealerJointProbe({...data,planning:[planning[0],{...planning[1],plan:{...planning[1].plan,commonStrippedPositions:[0,1]}},...planning.slice(2)]},commit,build),null);
 const make=(p,h)=>({spec,profile:p.profile,plan:slimPriestJointDraft(p),pairs:[1,2,3].map(seed=>({seed,control:{...arm},variant:{...arm,effectiveHealing:h}}))});
 const a=make(theory,120),b=make(budget,110);
 assert.equal(validate.compareHealerJointProfiles(a,b).deltas.effectiveHealing,10);
 assert.equal(validate.compareHealerJointProfiles(a,b).fullyAdmitted,false);
 assert.equal(validate.compareHealerJointProfiles(a,{...b,pairs:b.pairs.map(p=>({...p,control:{...arm,dtps:101}}))}),null);
 assert.equal(validate.compareHealerJointProfiles(a,{...b,plan:{...b.plan,commonStrippedPositions:[0,1]}}),null);
 // A dominated direct replacement must not be selected merely to fill another slot.
 const withShoulder=(changes)=>({gear:{...evidence.gear,rows:rows.map((row,i)=>i!==2?row:{...row,pairs:row.pairs.map(p=>({...p,variant:{...p.control,...changes}}))})}});
 const dominated=priestJointComparablePlans(spec,original,catalog,meta,withShoulder({effectiveHealing:90,netManaUsed:60,secondsOom:1}));
 assert.equal(dominated.find(p=>p.profile==="theory").candidateIds[2],3);
 assert.deepEqual(dominated[0].commonStrippedPositions,[0,1]);
 const tradeoff=priestJointComparablePlans(spec,original,catalog,meta,withShoulder({effectiveHealing:90,netManaUsed:40,secondsOom:0}));
 assert.equal(tradeoff.find(p=>p.profile==="theory").candidateIds[2],102);
 const manaDominated=priestJointComparablePlans(spec,original,catalog,meta,withShoulder({effectiveHealing:100,netManaUsed:60,secondsOom:0}));
 assert.equal(manaDominated.find(p=>p.profile==="theory").candidateIds[2],3);
 // Identical staff controls must have one absolute score across all pair rivals.
 const weaponCatalog={...catalog,items:[...catalog.items,...[[200,"雙手武器"],[201,"主手"],[202,"副手"],[203,"主手"],[204,"副手"]].map(([id,hand])=>({id,item_class:"Weapon",allowedSpecs:[spec],allowedWeaponPositions:{[spec]:[hand]},budgetAdmitted:true}))]};
 const weaponMeta={...meta,items:{...meta.items,200:[13,4,8,0,0,60,5],201:[13,1,2,0,0,60,5],202:[13,3,5,0,0,60,5],203:[13,1,2,0,0,60,5],204:[13,3,5,0,0,60,5]}};
 const weaponRow=(mainId,offId,changes)=>({spec,policy:"70-90",plannedDuration:180,staff:{mainId:200},pair:{mainId,offId},pairs:[1,2,3].map(seed=>({seed,control:{...arm},variant:{...arm,...changes}}))});
 const weaponEvidence={...evidence,weapons:{format:"tomb-healer-weapon-probe/2",commit,build,rows:[weaponRow(201,202,{effectiveHealing:80}),weaponRow(203,204,{effectiveHealing:110})]}};
 const weaponWinner=priestJointComparablePlans(spec,original,weaponCatalog,weaponMeta,weaponEvidence)[0];
 assert.deepEqual(weaponWinner.candidateIds.slice(14,16),[203,204]);
 const mismatched=JSON.parse(JSON.stringify(weaponEvidence));mismatched.weapons.rows[1].pairs[0].control.effectiveHealing=101;
 assert.deepEqual(priestJointComparablePlans(spec,original,weaponCatalog,weaponMeta,mismatched)[0].candidateIds.slice(14,16),[15,0]);
 const tied={...weaponEvidence,weapons:{...weaponEvidence.weapons,rows:[weaponRow(201,202,{effectiveHealing:110,secondsOom:2,netManaUsed:30}),weaponRow(203,204,{effectiveHealing:110,secondsOom:0,netManaUsed:40})]}};
 assert.deepEqual(priestJointComparablePlans(spec,original,weaponCatalog,weaponMeta,tied)[0].candidateIds.slice(14,16),[203,204]);
 const manaTie={...tied,weapons:{...tied.weapons,rows:[weaponRow(201,202,{effectiveHealing:110,secondsOom:0,netManaUsed:30}),weaponRow(203,204,{effectiveHealing:110,secondsOom:0,netManaUsed:40})]}};
 assert.deepEqual(priestJointComparablePlans(spec,original,weaponCatalog,weaponMeta,manaTie)[0].candidateIds.slice(14,16),[201,202]);
 // Theory-only alternatives with a different control cannot block an eligible budget group.
 const splitCatalog={...weaponCatalog,items:[...weaponCatalog.items,...[[205,"雙手武器"],[206,"主手"],[207,"副手"]].map(([id,hand])=>({id,item_class:"Weapon",allowedSpecs:[spec],allowedWeaponPositions:{[spec]:[hand]},budgetAdmitted:false}))]};
 const splitMeta={...weaponMeta,items:{...weaponMeta.items,205:[13,4,8,0,0,60,5],206:[13,1,2,0,0,60,5],207:[13,3,5,0,0,60,5]}};
 const splitEvidence={...weaponEvidence,weapons:{...weaponEvidence.weapons,rows:[...weaponEvidence.weapons.rows,{...weaponRow(206,207,{effectiveHealing:120}),staff:{mainId:205}}]}};
 const splitPlans=priestJointComparablePlans(spec,original,splitCatalog,splitMeta,splitEvidence);
 assert.deepEqual(splitPlans.find(p=>p.profile==="theory").candidateIds.slice(14,16),[15,0]);
 assert.deepEqual(splitPlans.find(p=>p.profile==="budget").candidateIds.slice(14,16),[203,204]);
 // An individually favorable third set piece cannot silently change a measured two-piece arm.
 const setCatalog={...catalog,items:[...catalog.items,...[[300,"Head"],[301,"Neck"],[302,"Shoulder"],[310,"Head"],[311,"Neck"],[320,"Back"]].map(([id,slot])=>({id,slot,item_class:"Armor",allowedSpecs:[spec],budgetAdmitted:true}))]};
 const setMeta={...meta,items:{...meta.items,300:[1,0,0,1,0,60,5],301:[2,0,0,1,0,60,5],302:[3,0,0,1,0,60,5],310:[1,0,0,1,0,60,5],311:[2,0,0,1,0,60,5],320:[4,0,0,1,0,60,5]},setIds:Object.fromEntries([...original.items.map(x=>x.id).filter(Boolean),100,101,102,310,311,320].map(id=>[id,0]).concat([[300,42],[301,42],[302,42]])),baselineItems:{310:[0,0,0,""],311:[0,0,0,""]}};
 const setRow={spec,policy:"70-90",plannedDuration:180,setId:42,count:2,positions:[{position:0,setId:300,scatterId:310},{position:1,setId:301,scatterId:311}],pairs:[1,2,3].map(seed=>({seed,control:arm,variant:{...arm,effectiveHealing:120}}))};
 const singleRow=(position,candidateId)=>({spec,policy:"70-90",plannedDuration:180,position,referenceId:position+1,candidateId,pairs:[1,2,3].map(seed=>({seed,control:arm,variant:{...arm,effectiveHealing:110}}))});
 const setEvidence={sets:{format:"tomb-healer-set-probe/3",commit,build,rows:[setRow]},gear:{...evidence.gear,rows:[singleRow(2,302),singleRow(3,320)]}};
 for(const plan of priestJointComparablePlans(spec,original,setCatalog,setMeta,setEvidence)){
  assert.deepEqual(plan.candidateIds.slice(0,4),[300,301,3,320]);
  assert.equal(plan.candidateIds.filter(id=>setMeta.setIds[id]===42).length,2);
  assert.equal(plan.components.some(c=>c.kind==="set"),true);
 }
 assert.equal(priestJointComparablePlans(spec,original,setCatalog,setMeta,setEvidence).length,2);
 console.log("PASS: profile-specific admissibility and measured set piece count preservation");
 console.log("PASS: absolute weapon ranking, common-control rejection and mana tie-breaks");
 // Active item results are separate, and must reproduce the full candidate baseline.
 const {verifiedJointTrinketTrial}=require("../scripts/healer-cast-probe.cjs");
 const jointRow={spec,plan:{candidateIds:original.items.map(x=>x.id??0),retainedUnverified:[]},pairs:[1,2,3].map(seed=>({seed,variant:{...arm}}))};
 const trial={status:"measured",action:{id:{itemId:13,tag:0},friendly:true},pairs:[1,2,3].map(seed=>({seed,control:{...arm,itemCasts:0},variant:{...arm,effectiveHealing:105,itemCasts:1}}))};
 assert.equal(verifiedJointTrinketTrial(jointRow,trial),true);
 assert.equal(verifiedJointTrinketTrial(jointRow,{...trial,action:{id:{itemId:999,tag:0},friendly:true}}),false);
 assert.equal(verifiedJointTrinketTrial(jointRow,{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,netManaUsed:51}}))}),false);
 assert.equal(verifiedJointTrinketTrial(jointRow,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,itemCasts:0}}))}),false);
 assert.equal(verifiedJointTrinketTrial(jointRow,{...trial,pairs:trial.pairs.slice(1)}),false);
 const validActive=new Function("validatedHealerPolicyProbe",section("function validJointTrinketTrial(","function validatedHealerJointProbe(")+";return validJointTrinketTrial;")(()=>true);
 assert.equal(validActive({...jointRow,activeTrial:trial},commit,build),true);
 assert.equal(validActive({...jointRow,activeTrial:undefined},commit,build),true);
 assert.equal(validActive({...jointRow,activeTrial:{status:"failed",reason:"fixture"}},commit,build),true);
 assert.equal(validActive({...jointRow,plan:{...jointRow.plan,retainedUnverified:[12]},activeTrial:trial},commit,build),false);
 assert.equal(validActive({...jointRow,activeTrial:{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,itemCasts:1}}))}},commit,build),false);
 // Dual trials reuse the independently measured first and second item identities.
 const {verifiedJointDualTrial}=require("../scripts/healer-cast-probe.cjs");
 const dualRow={...jointRow,activeTrial:trial};
 const secondAction={id:{itemId:14,tag:0},friendly:false};
 const dual=(strategy,counts)=>({strategy,timing:strategy,status:"measured",action:trial.action,actions:[trial.action,secondAction],pairs:trial.pairs.map(p=>({...p,control:{...p.control,itemCastsBySlot:[0,0]},variant:{...p.variant,itemCastsBySlot:counts,itemCasts:counts[0]+counts[1]}}))});
 const second=dual("second-only",[0,1]),firstPriority=dual("first-then-second",[1,1]),secondPriority=dual("second-then-first",[0,2]);
 assert.equal(verifiedJointDualTrial(dualRow,second,"second-only"),true);
 assert.equal(verifiedJointDualTrial(dualRow,firstPriority,"first-then-second"),true);
 assert.equal(verifiedJointDualTrial(dualRow,dual("second-only",[1,1]),"second-only"),false);
 assert.equal(verifiedJointDualTrial(dualRow,{...second,actions:[trial.action,trial.action]},"second-only"),false);
 assert.equal(verifiedJointDualTrial(dualRow,{...second,pairs:second.pairs.map(p=>({...p,control:{...p.control,netManaUsed:51}}))},"second-only"),false);
 const validDual=new Function("validatedHealerPolicyProbe",section("function validJointTrinketTrial(","function validatedHealerJointProbe(")+";return validJointDualTrials;")(()=>true);
 const dualTrials=[second,firstPriority,secondPriority];
 assert.equal(validDual({...dualRow,dualTrials},commit,build),true);
 assert.equal(validDual({...dualRow,dualTrials:[firstPriority,second,secondPriority]},commit,build),false);
 assert.equal(validDual({...dualRow,dualTrials:[{strategy:"second-only",status:"failed",reason:"fixture"},firstPriority,secondPriority]},commit,build),false);
 assert.equal(validDual({...dualRow,dualTrials:[{strategy:"second-only",status:"failed",reason:"fixture"},{strategy:"first-then-second",status:"not-run",reason:"fixture"},{strategy:"second-then-first",status:"not-run",reason:"fixture"}]},commit,build),true);
 assert.equal(validDual({...dualRow,dualTrials:[second,{...firstPriority,actions:[trial.action,{...secondAction,id:{itemId:14,tag:1}}]},secondPriority]},commit,build),false);
 assert.equal(validDual({...dualRow,dualTrials:[second,firstPriority,{...secondPriority,pairs:secondPriority.pairs.map(p=>({...p,variant:{...p.variant,itemCasts:99}}))}]},commit,build),false);
 // Conditional strategies may legitimately have no casts, while ready-first may not.
 const {verifiedJointTimingTrial}=require("../scripts/healer-cast-probe.cjs");
 const timing=(strategy,h,mana,casts)=>({timing:strategy,status:"measured",action:trial.action,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,effectiveHealing:h,netManaUsed:mana,itemCasts:casts}}))});
 const manaTiming=timing("mana-70",100,50,0),healthTiming=timing("health-70",110,45,1);
 assert.equal(verifiedJointTimingTrial(dualRow,manaTiming,"mana-70"),true);
 assert.equal(verifiedJointTimingTrial(dualRow,healthTiming,"health-70"),true);
 assert.equal(verifiedJointTrinketTrial(dualRow,manaTiming),false);
 assert.equal(verifiedJointTimingTrial(dualRow,manaTiming,"health-70"),false);
 assert.equal(verifiedJointTimingTrial(dualRow,{...manaTiming,action:secondAction},"mana-70"),false);
 const strategyFns=new Function("validatedHealerPolicyProbe",section("function validJointTrinketTrial(","function validatedHealerJointProbe(")+";return {validJointTimingTrials,rankJointTrinketStrategies};")(()=>true);
 const fullRow={...dualRow,dualTrials,timingTrials:[manaTiming,healthTiming]};
 assert.equal(strategyFns.validJointTimingTrials(fullRow,commit,build),true);
 assert.equal(strategyFns.validJointTimingTrials({...fullRow,timingTrials:[healthTiming,manaTiming]},commit,build),false);
 const ranked=strategyFns.rankJointTrinketStrategies(fullRow,commit,build);
 assert.equal(ranked.complete,true);assert.equal(ranked.options.length,7);assert.equal(ranked.best.strategy,"health-70");
 const partial=strategyFns.rankJointTrinketStrategies({...fullRow,timingTrials:[manaTiming,{timing:"health-70",status:"failed",reason:"fixture"}]},commit,build);
 assert.equal(partial.complete,false);assert.equal(partial.options.length,6);
 const fallback=strategyFns.rankJointTrinketStrategies({...fullRow,activeTrial:{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,itemCasts:1}}))}},commit,build);
 assert.equal(fallback.options.length,1);assert.equal(fallback.best.strategy,"no-use");
 const lower=timing("health-70",90,45,1);
 const baselineWins=strategyFns.rankJointTrinketStrategies({...dualRow,pairs:dualRow.pairs.map(p=>({...p,variant:{...p.variant,effectiveHealing:120}})),timingTrials:[manaTiming,lower]},commit,build);
 assert.equal(baselineWins.best.strategy,"no-use");
 // Optimised cross-profile differences use only jointly measured strategies.
 const compareOptimized=new Function("validatedHealerPolicyProbe",section("function validJointTrinketTrial(","let healerJointProbePromise=")+";return compareHealerJointOptimized;")(()=>true);
 const profileRow=(profile,patch={})=>({...fullRow,profile,policy:"70-90",plannedDuration:180,plan:{...fullRow.plan,commonStrippedPositions:[0,1],referenceIds:original.items.map(x=>x.id??0),allOccupiedSlotsAdmitted:true},pairs:fullRow.pairs.map(p=>({...p,control:{...arm}})),...patch});
 const optTheory=profileRow("theory"),optBudget=profileRow("budget",{timingTrials:[manaTiming,{timing:"health-70",status:"failed",reason:"fixture"}]});
 const commonOpt=compareOptimized(optTheory,optBudget,commit,build);
 assert.equal(commonOpt.complete,false);assert.equal(commonOpt.commonStrategies.length,6);
 assert.deepEqual(commonOpt.coverage,{theory:7,budget:6});
 assert.equal(commonOpt.theory.strategy,"first-only");assert.equal(commonOpt.budget.strategy,"first-only");
 assert.equal(commonOpt.deltas.effectiveHealing,0);assert.equal(commonOpt.fullyAdmitted,true);
 const completeOpt=compareOptimized(optTheory,profileRow("budget"),commit,build);
 assert.equal(completeOpt.complete,true);assert.equal(completeOpt.theory.strategy,"health-70");
 assert.equal(compareOptimized(optTheory,profileRow("budget",{activeTrial:undefined}),commit,build),null);
 assert.equal(compareOptimized(optTheory,profileRow("budget",{policy:"55-85"}),commit,build),null);
 assert.equal(compareOptimized(optTheory,{...optBudget,pairs:optBudget.pairs.map(p=>({...p,control:{...p.control,dtps:999}}))},commit,build),null);
 assert.equal(compareOptimized(optTheory,{...optBudget,plan:{...optBudget.plan,allOccupiedSlotsAdmitted:false}},commit,build).fullyAdmitted,false);
 // Revert a single measured group while preserving the shared control and strip union.
 const {priestJointAblations,slimPriestJointAblation,verifiedJointAblation}=require("../scripts/healer-cast-probe.cjs");
 const ablations=priestJointAblations(weaponWinner,spec,weaponCatalog,weaponMeta);
 assert.equal(ablations.length,3);assert.equal(ablations[0].kind,"weapon");
 assert.deepEqual(ablations[0].candidateIds.slice(14,16),[15,0]);
 assert.deepEqual(ablations[0].control,weaponWinner.control);
 assert.deepEqual(ablations[0].variant.items[14],{id:15});
 assert.deepEqual(ablations[0].variant.items[15],{});
 assert.deepEqual(weaponWinner.candidateIds.slice(14,16),[203,204]);
 const aRow={...make(weaponWinner,120),policy:"70-90",plannedDuration:180};
 const abTrial={ablation:slimPriestJointAblation(ablations[0]),status:"measured",pairs:aRow.pairs.map(p=>({...p,variant:{...p.variant,effectiveHealing:125}}))};
 assert.equal(verifiedJointAblation(aRow,abTrial,ablations[0]),true);
 assert.equal(verifiedJointAblation(aRow,{...abTrial,pairs:abTrial.pairs.map(p=>({...p,control:{...p.control,netManaUsed:51}}))},ablations[0]),false);
 const abValidate=new Function("validatedHealerPolicyProbe",section("function validatedJointAblations(","function compareHealerJointOptimized(")+";return validatedJointAblations;")(()=>true);
 assert.deepEqual(abValidate({...aRow,ablationTrials:[abTrial]},commit,build),[abTrial]);
 assert.equal(abValidate({...aRow,ablationTrials:[abTrial,abTrial]},commit,build),null);
 assert.equal(abValidate({...aRow,ablationTrials:[{...abTrial,ablation:{...abTrial.ablation,candidateIds:weaponWinner.candidateIds}}]},commit,build),null);
 assert.equal(abValidate({...aRow,ablationTrials:[{...abTrial,pairs:abTrial.pairs.map(p=>({...p,control:{...p.control,dtps:101}}))}]},commit,build),null);
 assert.deepEqual(abValidate(aRow,commit,build),[]);
 // Acquisition admission is recomputed for the restored items, not inherited.
 assert.equal(ablations[0].allOccupiedSlotsAdmitted,false);
 assert.ok(ablations[0].unverifiedPositions.includes(14));
 assert.ok(ablations[0].unverifiedPositions.includes(15));
 const rankLayouts=new Function("validatedHealerPolicyProbe",section("function validatedJointAblations(","function compareHealerJointOptimized(")+";return rankJointAdmittedLayouts;")(()=>true);
 assert.equal(rankLayouts({...aRow,ablationTrials:[abTrial]},commit,build).best,null);
 const admittedRow={...aRow,plan:{...aRow.plan,retainedUnverified:[],allOccupiedSlotsAdmitted:true}};
 const admittedTrial={...abTrial,ablation:{...abTrial.ablation,unverifiedPositions:[],allOccupiedSlotsAdmitted:true}};
 assert.equal(rankLayouts({...admittedRow,ablationTrials:[admittedTrial]},commit,build).best.id,"revert-"+abTrial.ablation.index);
 assert.equal(rankLayouts({...admittedRow,ablationTrials:[abTrial]},commit,build).best.id,"original");
 const legacy={...abTrial,ablation:Object.fromEntries(Object.entries(abTrial.ablation).filter(([k])=>!["unverifiedPositions","allOccupiedSlotsAdmitted"].includes(k)))};
 assert.equal(rankLayouts({...admittedRow,ablationTrials:[legacy]},commit,build).best.id,"original");
 assert.equal(rankLayouts({...aRow,ablationTrials:[admittedTrial]},commit,build),null);
 assert.equal(rankLayouts({...admittedRow,ablationTrials:[{...admittedTrial,ablation:{...admittedTrial.ablation,unverifiedPositions:[14]}}]},commit,build),null);
 console.log("PASS: profile-specific alternative admission and admitted-only layout ranking");
 console.log("PASS: bounded full joint reversion preserves control, identity and evidence isolation");
 console.log("PASS: common verified strategies and fair optimised theory-budget comparison");
 console.log("PASS: full joint timing zero-cast, coverage and validated strategy ranking");
 console.log("PASS: full joint dual trinket strategy, identity, count and dependency gates");
 console.log("PASS: full joint trinket activation identity, control and cast gates");
 console.log("PASS: joint profile common strip union and matched control comparison");
}

{
 const winner=new Function(section("function nativeSetUncertainty(","function nativeSetComparison(")+section("function verifiedObservedEnchantWinner(","function nativeItemTrialView(")+";return verifiedObservedEnchantWinner;")();
 const arm=(dps,sd=1)=>({duration:180,iterations:100,metrics:{dps,dpsStdev:sd,tps:dps,tpsStdev:sd,dtps:20,death:0},missingEffectItemIds:[],missingEffectEnchantIds:[],missingSetThresholds:[]});
 const rows=[11,12,13].map((id,i)=>({spec:"spec-1",profile:"theory",position:0,itemId:1,sourceRequestFile:"same",sampledEnchantIds:[11,12,13],enchantId:id,status:"measured",control:arm(100),variant:arm([110,130,120][i]),sampleWinnerEnchantId:12}));
 const replace=(i,patch)=>rows.map((r,j)=>j===i?{...r,...patch}:r);
 assert.equal(winner(rows,"dps"),12);
 assert.equal(winner([...rows].reverse(),"dps"),12);
 assert.equal(winner(rows.slice(0,2),"dps"),null);
 assert.equal(winner(replace(2,{control:arm(101)}),"dps"),null);
 assert.equal(winner(replace(2,{variant:arm(129.5,2)}),"dps"),null);
 assert.equal(winner(replace(2,{variant:{...arm(120),missingEffectEnchantIds:[13]}}),"dps"),null);
 assert.equal(winner(replace(1,{sampleWinnerEnchantId:13}),"dps"),null);
 assert.equal(winner(replace(2,{variant:{...arm(120),duration:179}}),"dps"),null);
 assert.equal(winner(replace(2,{variant:{...arm(120),iterations:101}}),"dps"),null);
 assert.equal(winner(replace(2,{variant:{...arm(120),metrics:{dps:120}}}),"dps"),null);
 assert.equal(winner(rows.map(r=>({...r,variant:arm(80),sampleWinnerEnchantId:0})),"dps"),0);
 assert.equal(winner(rows,"tank"),12);
 assert.equal(winner(replace(1,{variant:{...arm(130),metrics:{...arm(130).metrics,dtps:21}}}),"tank"),null);
 assert.equal(winner(rows,"heal"),null);
 assert.equal(winner([null],"dps"),null);
 // A difference that clears the old 1.96 pairwise bound but not the 2.64
 // family-wise bound must not be published as a three-candidate winner.
 const marginal=rows.map((r,i)=>({...r,control:arm(100,10),variant:arm([110,114.5,109][i],10)}));
 assert.equal(winner(marginal,"dps"),null);
 console.log("PASS: independent enchant sample ranking, family-wise uncertainty and tank survival");
}

{
 const {priestRetainedEnchantPlan,verifiedRetainedEnchantTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 original.items[0].enchant=101;original.items[0].randomSuffix=7;original.items[2].enchant=102;
 const plan={candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[2],variant:structuredClone(original)};
 delete plan.variant.items[2].enchant;
 const meta={enchants:{"101":true,"102":true},setIds:Object.fromEntries(original.items.map(x=>[x.id,0])),baselineItems:Object.fromEntries(original.items.map(x=>[x.id,[0,0,0,""]]))};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const expected=priestRetainedEnchantPlan(plan,original,meta,coverage);
 assert.deepEqual(expected.enchant,{position:0,itemId:1,enchantId:101,researchOnly:true,acquisitionVerified:false});
 assert.deepEqual(expected.control,plan.variant);
 assert.deepEqual(expected.variant.items[0],{id:1,randomSuffix:7});
 assert.deepEqual(expected.variant.items.slice(1),plan.variant.items.slice(1));
 assert.equal(plan.variant.items[0].enchant,101);
 assert.equal(priestRetainedEnchantPlan(plan,original,meta,{...coverage,enchants:new Set([101])}),null);
 assert.equal(priestRetainedEnchantPlan(plan,original,{...meta,enchants:{}},coverage),null);
 assert.equal(priestRetainedEnchantPlan({...plan,commonStrippedPositions:[0,2]},original,meta,coverage),null);
 assert.equal(priestRetainedEnchantPlan({...plan,variant:{items:plan.variant.items.map((x,i)=>i===0?{...x,randomSuffix:8}:x)}},original,meta,coverage),null);
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const row={pairs:[1,2,3].map(seed=>({seed,control:{...arm,effectiveHealing:3400},variant:{...arm}}))};
 const trial={enchant:expected.enchant,controlEffectCoverage:expected.controlEffectCoverage,candidateEffectCoverage:expected.candidateEffectCoverage,pairs:[1,2,3].map(seed=>({seed,control:{...arm},variant:{...arm,netManaUsed:450}}))};
 assert.equal(verifiedRetainedEnchantTrial(row,trial,expected),true);
 assert.equal(verifiedRetainedEnchantTrial(row,{...trial,enchant:{...trial.enchant,enchantId:999}},expected),false);
 assert.equal(verifiedRetainedEnchantTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,netManaUsed:401}}))},expected),false);
 assert.equal(verifiedRetainedEnchantTrial(row,{...trial,pairs:trial.pairs.slice(0,2)},expected),false);
 assert.equal(verifiedRetainedEnchantTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,secondsOom:181}}))},expected),false);
 console.log("PASS: exact retained priest enchant identity, no gear mutation and matched full-layout baseline");
}

{
 const {priestReplacementEnchantPlans,verifiedRetainedEnchantTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 original.items[0].enchant=103;
 const plan={candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[0,2,14],variant:structuredClone(original)};
 plan.candidateIds[0]=101;plan.variant.items[0]={id:101};
 plan.candidateIds[2]=102;plan.variant.items[2]={id:102};
 plan.candidateIds[14]=115;plan.variant.items[14]={id:115};
 const rec=(patch={})=>({name:"Healing Power",type:1,extraTypes:[],classes:[5],enchantType:0,requiredProfession:0,phase:1,sourceCount:1,...patch});
 const items=Object.fromEntries([...original.items,...plan.variant.items].map(x=>[x.id,[x.id===101?1:x.id===102?3:13,0,0,""]]));
 const meta={metadataVersion:2,items,enchants:Object.fromEntries([101,102,103,104,105,106,107,108,109,110,111].map(x=>[x,true])),enchantRecords:{
  "101":[rec()],"102":[rec({name:"Intellect"})],"103":[rec({name:"Other observed"})],"104":[rec({requiredProfession:1})],"105":[rec({classes:[8]})],"106":[rec({type:3})],"107":[rec(),rec({name:"Ambiguous"})],"108":[rec({sourceCount:0})],"109":[rec({enchantType:1})],"110":[rec({name:"Stamina"})],"111":[rec({type:13})]
 },setIds:Object.fromEntries(Object.keys(items).map(x=>[x,0])),baselineItems:items};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const plans=priestReplacementEnchantPlans(plan,original,meta,coverage);
 assert.deepEqual(plans.map(x=>x.enchant.enchantId),[103,101]);
 assert.equal(plans[0].enchant.observed,true);
 assert.equal(plans[1].enchant.observed,false);
 assert.deepEqual(plans[0].control,plan.variant);
 assert.deepEqual(plans[0].variant.items[0],{id:101,enchant:103});
 assert.deepEqual(plans[0].variant.items.slice(1),plan.variant.items.slice(1));
 assert.deepEqual(plan.variant.items[0],{id:101});
 const missing={...coverage,enchants:new Set([101,102,103,106])};
 assert.deepEqual(priestReplacementEnchantPlans(plan,original,meta,missing),[]);
 assert.deepEqual(priestReplacementEnchantPlans(plan,original,{...meta,metadataVersion:1},coverage),[]);
 assert.deepEqual(priestReplacementEnchantPlans({...plan,commonStrippedPositions:[14]},original,meta,coverage),[]);
 assert.deepEqual(priestReplacementEnchantPlans({...plan,commonStrippedPositions:[0],variant:{items:plan.variant.items.map((x,i)=>i===0?{...x,enchant:999}:x)}},original,meta,coverage),[]);
 assert.deepEqual(priestReplacementEnchantPlans(plan,original,{...meta,enchantRecords:{"107":[rec(),rec({requiredProfession:1})]}},coverage),[]);
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const row={pairs:[1,2,3].map(seed=>({seed,variant:{...arm}}))};
 const t={enchant:plans[0].enchant,controlEffectCoverage:plans[0].controlEffectCoverage,candidateEffectCoverage:plans[0].candidateEffectCoverage,pairs:[1,2,3].map(seed=>({seed,control:{...arm},variant:{...arm,netManaUsed:380}}))};
 assert.equal(verifiedRetainedEnchantTrial(row,t,plans[0]),true);
 assert.equal(verifiedRetainedEnchantTrial(row,t,plans[1]),false);
 console.log("PASS: priest replacement enchant samples, native compatibility, bounded candidates and exact baseline");
}

{
 const {priestReplacementEnchantPlans}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 original.items[14].enchant=201;
 const plan={candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[14,15,16],variant:structuredClone(original)};
 plan.candidateIds[14]=101;plan.variant.items[14]={id:101};plan.candidateIds[15]=0;plan.variant.items[15]={};
 const rec=(patch={})=>({name:"Healing Power",type:13,extraTypes:[],classes:[5],enchantType:0,requiredProfession:0,phase:1,sourceCount:1,...patch});
 const records={"201":[rec({enchantType:4})],"202":[rec({enchantType:1})],"203":[rec()],"204":[rec({enchantType:2})],"205":[rec({enchantType:5})],"206":[rec({type:14})],"207":[rec({classes:[8]})],"208":[rec({requiredProfession:1})]};
 const items=Object.fromEntries([...original.items,...plan.variant.items].filter(x=>x.id).map(x=>[x.id,[13,1,4,"",0,60]]));
 items[101]=[13,4,8,0,0,60];items[16]=[13,3,5,0,0,60];
 const meta={metadataVersion:2,items,enchants:Object.fromEntries(Object.keys(records).map(x=>[x,true])),enchantRecords:records,setIds:Object.fromEntries(Object.keys(items).map(x=>[x,0])),baselineItems:Object.fromEntries(Object.keys(items).map(x=>[x,[0,0,0,""]]))};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const sample=(p=plan,m=meta,c=coverage,kind="weapon")=>priestReplacementEnchantPlans(p,original,m,c,kind);
 const staff=sample();
 assert.deepEqual(staff.map(x=>x.enchant.enchantId),[201,202]);
 assert.equal(staff[0].enchant.weaponHand,4);
 assert.equal(staff[0].enchant.weaponType,8);
 assert.deepEqual(staff[0].variant.items[14],{id:101,enchant:201});
 assert.deepEqual(staff[0].variant.items[15],{});
 assert.deepEqual(staff[0].control,plan.variant);
 assert.deepEqual(sample(plan,meta,coverage,"armor"),[]);
 const one=structuredClone(plan);one.candidateIds[15]=16;one.variant.items[15]={id:16};
 const mace={...meta,items:{...items,101:[13,1,4,0,0,60]}};
 const dagger={...meta,items:{...items,101:[13,2,2,0,0,60]}};
 assert.deepEqual(sample(one,mace).map(x=>x.enchant.enchantId),[203]);
 assert.deepEqual(sample(one,dagger).map(x=>x.enchant.enchantId),[203]);
 assert.deepEqual(sample(one,meta),[]);
 assert.deepEqual(sample(one,{...mace,items:{...mace.items,16:[13,2,2,0,0,60]}}),[]);
 assert.deepEqual(sample(plan,{...meta,items:{...items,101:[14,1,4,0,5,60]}}),[]);
 assert.deepEqual(sample(plan,{...meta,items:{...items,101:[13,4,4,0,0,60]}}),[]);
 assert.deepEqual(sample(plan,meta,{...coverage,enchants:new Set([201,202])}).map(x=>x.enchant.enchantId),[203]);
 assert.deepEqual(sample({...plan,commonStrippedPositions:[15,16]}),[]);
 assert.deepEqual(plan.variant.items[14],{id:101});
 console.log("PASS: priest weapon enchants distinguish staff, one-hand, held offhand and wand");
}

{
 const {priestReplacementEnchantPlans,priestEnchantSampleWinner,priestCombinedEnchantPlan,verifiedCombinedEnchantTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 const plan={candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[0,14,15],variant:structuredClone(original)};
 for(const [pos,id] of [[0,101],[14,115],[15,0]]){plan.candidateIds[pos]=id;plan.variant.items[pos]=id?{id}:{};}
 const rec=(type,name)=>({type,name,extraTypes:[],classes:[5],enchantType:0,requiredProfession:0,phase:1,sourceCount:1});
 const items=Object.fromEntries([...original.items,...plan.variant.items].filter(x=>x.id).map(x=>[x.id,[1,0,0,0,0,60]]));items[115]=[13,4,8,0,0,60];
 const meta={metadataVersion:2,items,enchants:{"101":true,"102":true,"201":true},enchantRecords:{"101":[rec(1,"Healing Power")],"102":[rec(1,"Intellect")],"201":[rec(13,"Healing Power")]},setIds:Object.fromEntries(Object.keys(items).map(x=>[x,0])),baselineItems:Object.fromEntries(Object.keys(items).map(x=>[x,[0,0,0,""]]))};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const a=priestReplacementEnchantPlans(plan,original,meta,coverage,"armor"),w=priestReplacementEnchantPlans(plan,original,meta,coverage,"weapon");
 assert.deepEqual(a.map(x=>x.enchant.enchantId),[101,102]);
 assert.deepEqual(w.map(x=>x.enchant.enchantId),[201]);
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const row={pairs:[1,2,3].map(seed=>({seed,variant:{...arm}}))};
 const sample=(p,patch={})=>({status:"measured",enchant:p.enchant,controlEffectCoverage:p.controlEffectCoverage,candidateEffectCoverage:p.candidateEffectCoverage,pairs:[1,2,3].map(seed=>({seed,control:{...arm},variant:{...arm,...patch}}))});
 const aa=[sample(a[0],{effectiveHealing:3600,netManaUsed:390}),sample(a[1],{effectiveHealing:3550,netManaUsed:395})],ww=[sample(w[0],{effectiveHealing:3500,netManaUsed:380})];
 assert.equal(priestEnchantSampleWinner(row,aa,a),101);
 assert.equal(priestEnchantSampleWinner(row,ww,w),201);
 assert.equal(priestEnchantSampleWinner(row,aa.slice(0,1),a),null);
 assert.equal(priestEnchantSampleWinner(row,[aa[0],aa[0]],a),null);
 assert.equal(priestEnchantSampleWinner(row,[aa[0],{...aa[1],status:"failed"}],a),null);
 assert.equal(priestEnchantSampleWinner(row,[aa[0],sample(a[1],{effectiveHealing:3700,netManaUsed:410})],a),null);
 assert.equal(priestEnchantSampleWinner(row,[sample(a[0]),sample(a[1])],a),null);
 assert.equal(priestEnchantSampleWinner(row,[{...aa[0],pairs:aa[0].pairs.map((p,i)=>i===2?{...p,variant:{...p.variant,effectiveHealing:3400}}:p)},aa[1]],a),null);
 assert.equal(priestEnchantSampleWinner(row,[aa[0],{...aa[1],pairs:aa[1].pairs.map(p=>({...p,control:{...p.control,netManaUsed:401}}))}],a),null);
 const joint=priestCombinedEnchantPlan(plan,original,meta,coverage,101,201);
 assert.deepEqual(joint.enchants.map(e=>[e.position,e.enchantId]),[[0,101],[14,201]]);
 assert.deepEqual(joint.control,plan.variant);
 assert.deepEqual(joint.variant.items[0],{id:101,enchant:101});
 assert.deepEqual(joint.variant.items[14],{id:115,enchant:201});
 assert.deepEqual(joint.variant.items[15],{});
 assert.deepEqual(plan.variant.items[0],{id:101});
 assert.equal(priestCombinedEnchantPlan(plan,original,meta,coverage,999,201),null);
 assert.equal(priestCombinedEnchantPlan(plan,original,meta,{...coverage,items:new Set([101])},101,201),null);
 const t={...sample(a[0],{effectiveHealing:3660,netManaUsed:370}),enchants:joint.enchants,controlEffectCoverage:joint.controlEffectCoverage,candidateEffectCoverage:joint.candidateEffectCoverage};
 assert.equal(verifiedCombinedEnchantTrial(row,t,joint),true);
 assert.equal(verifiedCombinedEnchantTrial(row,{...t,enchants:[...t.enchants].reverse()},joint),false);
 assert.equal(verifiedCombinedEnchantTrial(row,{...t,pairs:t.pairs.slice(1)},joint),false);
 console.log("PASS: complete priest enchant sample dominance and independent combined layout evidence");
}

{
 const {verifiedEnchantActivationTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const coverage={commit:pin,missingEffectItemIds:[],missingEffectEnchantIds:[],missingSetThresholds:[]};
 const enchants=[{position:0,enchantId:101,itemId:1001},{position:14,enchantId:201,itemId:1002}];
 const expected={enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage};
 const action={id:{itemId:301,tag:0},friendly:true};
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const pairs=(a,b)=>[1,2,3].map(seed=>({seed,control:{...arm,...a},variant:{...arm,...b}}));
 const combined={status:"measured",enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage,pairs:pairs({}, {effectiveHealing:3600,netManaUsed:380,healing:3700})};
 const base={status:"measured",action,pairs:pairs({itemCasts:0},{itemCasts:2,effectiveHealing:3550,netManaUsed:390,healing:3650})};
 const ids=Array(17).fill(1);ids[12]=301;ids[13]=302;
 const row={plan:{candidateIds:ids},pairs:pairs({},{}),combinedEnchantTrial:combined,activeTrial:base};
 const trial={status:"measured",action,timing:"ready",enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage,pairs:pairs({itemCasts:0,effectiveHealing:3600,netManaUsed:380,healing:3700},{itemCasts:2,effectiveHealing:3670,netManaUsed:365,healing:3770})};
 assert.equal(verifiedEnchantActivationTrial(row,trial,expected),true);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,action:{id:{itemId:302,tag:0},friendly:true}},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,timing:"mana-70"},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,enchants:[...enchants].reverse()},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,controlEffectCoverage:null},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,netManaUsed:381}}))},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,itemCasts:0}}))},expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,pairs:trial.pairs.slice(0,2)},expected),false);
 assert.equal(verifiedEnchantActivationTrial({...row,activeTrial:{status:"failed"}},trial,expected),false);
 assert.equal(verifiedEnchantActivationTrial({...row,combinedEnchantTrial:{...combined,pairs:pairs({netManaUsed:401},{effectiveHealing:3600,netManaUsed:380,healing:3700})}},trial,expected),false);
 assert.equal(verifiedEnchantActivationTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,secondsOom:181}}))},expected),false);
 console.log("PASS: priest enchant and trinket four-cell controls reject mismatched actions, seeds, casts and coverage");
}

{
 const {verifiedEnchantDualTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const coverage={commit:pin,missingEffectItemIds:[],missingEffectEnchantIds:[],missingSetThresholds:[]};
 const enchants=[{position:0,enchantId:101,itemId:1001},{position:14,enchantId:201,itemId:1002}];
 const expected={enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage};
 const action={id:{itemId:301,tag:0},friendly:true},actions=[action,{id:{itemId:302,tag:0},friendly:false}];
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const pairs=(a,b)=>[1,2,3].map(seed=>({seed,control:{...arm,...a},variant:{...arm,...b}}));
 const e={effectiveHealing:3600,netManaUsed:380,healing:3700},off={itemCasts:0},on={itemCasts:2};
 const combined={status:"measured",enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage,pairs:pairs({},e)};
 const base={status:"measured",action,pairs:pairs(off,on)};
 const single={status:"measured",action,timing:"ready",enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage,pairs:pairs({...e,...off},{...e,...on})};
 const ids=Array(17).fill(1);ids[12]=301;ids[13]=302;
 const strategy="second-only",zero={itemCasts:0,itemCastsBySlot:[0,0]},second={itemCasts:2,itemCastsBySlot:[0,2]};
 const baseline={status:"measured",strategy,timing:strategy,action,actions,pairs:pairs(zero,second)};
 const row={plan:{candidateIds:ids},pairs:pairs({},{}),combinedEnchantTrial:combined,activeTrial:base,enchantActivationTrial:single,dualTrials:[baseline]};
 const trial={status:"measured",strategy,timing:strategy,action,actions,enchants,controlEffectCoverage:coverage,candidateEffectCoverage:coverage,pairs:pairs({...e,...zero},{...e,...second})};
 assert.equal(verifiedEnchantDualTrial(row,trial,expected,strategy),true);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,actions:[...actions].reverse()},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,timing:"first-then-second"},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,itemCastsBySlot:[1,1]}}))},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,variant:{...p.variant,itemCasts:3}}))},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,pairs:trial.pairs.map(p=>({...p,control:{...p.control,netManaUsed:381}}))},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,enchants:[]},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,candidateEffectCoverage:null},expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial({...row,dualTrials:[]},trial,expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial({...row,enchantActivationTrial:{status:"failed"}},trial,expected,strategy),false);
 assert.equal(verifiedEnchantDualTrial(row,{...trial,pairs:trial.pairs.slice(1)},expected,strategy),false);
 const priority="first-then-second",pbase={...baseline,strategy:priority,timing:priority,pairs:pairs(zero,{itemCasts:2,itemCastsBySlot:[2,0]})};
 const pTrial={...trial,strategy:priority,timing:priority,pairs:pairs({...e,...zero},{...e,itemCasts:2,itemCastsBySlot:[2,0]})};
 assert.equal(verifiedEnchantDualTrial({...row,dualTrials:[baseline,pbase]},pTrial,expected,priority),true);
 console.log("PASS: enchanted dual trinket exact policies and native per-item cast accounting");
}

{
 const {priestSetEnchantPlan,verifiedSetEnchantTrial}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 const plan={profile:"theory",referenceIds:original.items.map(x=>x.id),candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[0,2,4,14,15],components:[{kind:"set",arm:"variant",positions:[2,4]},{kind:"slot",arm:"variant",positions:[0]},{kind:"weapon",arm:"control",positions:[14,15]}],control:structuredClone(original),variant:structuredClone(original)};
 for(const [pos,id] of [[0,101],[2,103],[4,105],[14,115],[15,0]]){plan.candidateIds[pos]=id;plan.variant.items[pos]=id?{id}:{};}
 const rec=(type,name)=>({type,name,extraTypes:[],classes:[5],enchantType:0,requiredProfession:0,phase:1,sourceCount:1});
 const items=Object.fromEntries([...original.items,...plan.variant.items].filter(x=>x.id).map(x=>[x.id,[1,0,0,0,0,60]]));items[115]=[13,4,8,0,0,60];
 const setIds=Object.fromEntries(Object.keys(items).map(x=>[x,0]));setIds[103]=7;setIds[105]=7;
 const meta={metadataVersion:2,items,enchants:{"101":true,"201":true},enchantRecords:{"101":[rec(1,"Healing Power")],"201":[rec(13,"Healing Power")]},setIds,baselineItems:Object.fromEntries(Object.keys(items).map(x=>[x,[0,0,0,setIds[x]?"Set":""]]))};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const catalog={format:"tomb-acquisition-admitted/1",build:"1.60.1.71139",items:[]};
 const sample=(p=plan,m=meta,c=coverage)=>priestSetEnchantPlan(p,original,m,c,101,201,"spec-13",catalog);
 const e=sample();
 assert.deepEqual(e.setCounts,[{setId:7,candidateCount:2,revertedCount:0}]);
 assert.deepEqual(e.ablation.revertedPositions,[2,4]);
 assert.deepEqual(e.control.items[2],{id:3});
 assert.deepEqual(e.variant.items[4],{id:5});
 assert.deepEqual(e.variant.items[0],{id:101,enchant:101});
 assert.deepEqual(e.variant.items[14],{id:115,enchant:201});
 assert.deepEqual(plan.variant.items[0],{id:101});
 assert.equal(sample({...plan,components:[{kind:"set",arm:"variant",positions:[0,2,4]},...plan.components.slice(1)]}),null);
 assert.equal(sample({...plan,components:[{...plan.components[0],arm:"control"},...plan.components.slice(1)]}),null);
 assert.equal(sample(plan,{...meta,setIds:{...setIds,3:7,5:7},baselineItems:{...meta.baselineItems,3:[0,0,0,"Set"],5:[0,0,0,"Set"]}}),null);
 assert.equal(sample(plan,meta,{...coverage,items:new Set([3])}),null);
 const arm={duration:180,dtps:20,effectiveHealing:3500,overhealing:100,totalManaSpent:500,actualManaGained:100,netManaUsed:400,secondsOom:0,casts:20,healing:3600};
 const pairs=(a,b)=>[1,2,3].map(seed=>({seed,control:{...arm,...a},variant:{...arm,...b}}));
 const combined={status:"measured",enchants:e.enchants,pairs:pairs({}, {})};
 const baseline={status:"measured",ablation:e.ablation,pairs:pairs({}, {netManaUsed:420})};
 const row={pairs:pairs({},{}),combinedEnchantTrial:combined,ablationTrials:[baseline]};
 const t={status:"measured",enchants:e.enchants,ablation:e.ablation,setCounts:e.setCounts,controlEffectCoverage:e.controlEffectCoverage,candidateEffectCoverage:e.candidateEffectCoverage,pairs:pairs({netManaUsed:420},{netManaUsed:400})};
 assert.equal(verifiedSetEnchantTrial(row,t,e),true);
 assert.equal(verifiedSetEnchantTrial(row,{...t,setCounts:[]},e),false);
 assert.equal(verifiedSetEnchantTrial(row,{...t,pairs:pairs({netManaUsed:421},{netManaUsed:400})},e),false);
 assert.equal(verifiedSetEnchantTrial(row,{...t,enchants:[...e.enchants].reverse()},e),false);
 assert.equal(verifiedSetEnchantTrial({...row,ablationTrials:[]},t,e),false);
 console.log("PASS: set-component enchant interaction preserves exact enchanted items and matched reversion controls");
}

{
 const {priestReplacementEnchantPlans,priestAdditionalEnchantGroups}=require("../scripts/healer-cast-probe.cjs");
 const pin="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e";
 const original={items:Array.from({length:17},(_,i)=>({id:i+1}))};
 original.items[2].enchant=202;
 const plan={referenceIds:original.items.map(x=>x.id),candidateIds:original.items.map(x=>x.id),commonStrippedPositions:[0,2,4,5,14],variant:structuredClone(original)};
 for(const [pos,id] of [[0,101],[2,103],[4,105],[14,115]]){plan.candidateIds[pos]=id;plan.variant.items[pos]={id};}
 const rec=type=>({type,name:"Healing Power",extraTypes:[],classes:[5],enchantType:0,requiredProfession:0,phase:1,sourceCount:1});
 const items=Object.fromEntries([...original.items,...plan.variant.items].map(x=>[x.id,[1,0,0,0,0,60]]));items[103]=[3,0,0,0,0,60];items[105]=[5,0,0,0,0,60];
 const enchantRecords={"201":[rec(1)],"202":[rec(3)],"203":[rec(3)],"204":[rec(5)],"205":[rec(5)],"206":[rec(5)],"207":[rec(6)]};
 const meta={metadataVersion:2,items,enchants:Object.fromEntries(Object.keys(enchantRecords).map(x=>[x,true])),enchantRecords,setIds:Object.fromEntries(Object.keys(items).map(x=>[x,0])),baselineItems:Object.fromEntries(Object.keys(items).map(x=>[x,[0,0,0,""]]))};
 const coverage={commit:pin,enchants:new Set(),items:new Set(),sets:{}};
 const primary=priestReplacementEnchantPlans(plan,original,meta,coverage);
 assert.deepEqual(primary.map(x=>x.enchant.enchantId),[202,203]);
 const groups=priestAdditionalEnchantGroups(plan,original,meta,coverage);
 assert.deepEqual(groups.map(g=>g.position),[0,4]);
 assert.deepEqual(groups.map(g=>g.plans.map(p=>p.enchant.enchantId)),[[201],[204,205]]);
 assert.deepEqual(groups[1].plans[0].variant.items[4],{id:105,enchant:204});
 assert.deepEqual(groups[1].plans[0].variant.items[2],{id:103});
 assert.deepEqual(groups[1].plans[0].control,plan.variant);
 assert.deepEqual(plan.variant.items[4],{id:105});
 assert.deepEqual(priestReplacementEnchantPlans(plan,original,meta,coverage,"armor",5),[]);
 assert.deepEqual(priestReplacementEnchantPlans(plan,original,meta,coverage,"armor",14),[]);
 assert.deepEqual(priestAdditionalEnchantGroups(plan,original,meta,{...coverage,enchants:new Set([201,204,205,206])}),[]);
 assert.deepEqual(priestAdditionalEnchantGroups(plan,original,meta,null),[]);
 console.log("PASS: additional priest enchant slot inventory, bounded candidates and unchanged primary sample");
}
