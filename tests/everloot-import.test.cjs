const assert=require("node:assert/strict");
const {collect,parseEdge,attachSourceHints,attachPinnedVendorHints,attachPinnedQuestHints,pinnedProcRates,pinnedStatAudit,nativeResearchArmor,nativeResearchWeapon,parseRate,collectRates,collectItemFacts}=require("../scripts/import-everloot.cjs");
const asOf="2026-11-29T00:00:00.000Z",now=Date.parse(asOf),row={fromKind:"item",fromId:11684,rel:"dropped_by",toKind:"npc",toId:9019,evidence:"observed",installs:3,lastSeen:"2026-11-28T00:00:00Z"};
const page=(offset,edges,next=null,total=edges.length+offset)=>({dataAsOf:asOf,offset,edges,next,total,unreachable:false});
(async()=>{
 assert.equal(parseEdge(row,now).id,11684);
 for(const bad of [{evidence:"client"},{installs:2},{installs:"3"},{fromKind:"npc"},{toKind:"item"},{fromId:0},{fromId:"11684"},{lastSeen:"2026-10-20T00:00:00Z"},{lastSeen:"2026-11-30T00:00:00Z"},{rel:"part_of_set"}])assert.equal(parseEdge({...row,...bad},now),null);
 const valid=await collect(async offset=>offset===0?page(0,[row],"next",2):page(1,[{...row,installs:4}]),now);
 assert.equal(valid.complete,true);assert.equal(valid.rows.length,1);assert.equal(valid.rows[0].installs,4);
 const partial=await collect(async offset=>{if(offset)throw Error("429");return page(0,[row],"next",2);},now);
 assert.equal(partial.complete,false);assert.equal(partial.rows.length,1);assert.equal(partial.reason,"fetch_failed");
 for(const p of [{...page(0,[row]),unreachable:true},{...page(0,[row]),dataAsOf:"2026-11-01T00:00:00Z"},{...page(0,[row]),offset:10}]){
 const result=await collect(async()=>p,now);assert.equal(result.rows.length,0);assert.equal(result.complete,false);
 }
 const changed=await collect(async offset=>offset?page(1,[row],null,2):page(0,[row],"next",2),now);
 assert.equal(changed.complete,true);
 let calls=0;const limited=await collect(async offset=>{calls++;return page(offset,[{...row,fromId:11684+offset}],"next",999);},now);
 assert.equal(calls,16);assert.equal(limited.complete,false);assert.equal(limited.reason,"page_budget");
 console.log("PASS: live observation validation, deduplication, rate-limit fallback and bounded pagination");
})().catch(e=>{console.error(e);process.exitCode=1;});

{
const snapshot={rows:[{id:100,rel:"dropped_by",kind:"npc",sourceId:9019},{id:101,rel:"dropped_by",kind:"npc",sourceId:9019},{id:100,rel:"sold_by",kind:"npc",sourceId:9019}]};
const exact={item_id:100,kind:"drop",source_id:9019,name:"Boss",zone:"Blackrock Depths",extra:"boss",chance:10};
const hints=attachSourceHints(snapshot,[exact,{...exact,item_id:102},{...exact,source_id:999}]);
assert.equal(hints.sourceHintMatches,1);assert.equal(hints.rows[0].sourceHint.zone,"Blackrock Depths");
assert.equal(hints.rows[1].sourceHint,undefined);assert.equal(hints.rows[2].sourceHint,undefined);
assert.equal(attachSourceHints(snapshot,[exact,{...exact,zone:"Molten Core"}]).sourceHintMatches,0);
console.log("PASS: exact observed item/source join; no unrelated or conflicting source metadata");
}

(async()=>{
 const snapshot={dataAsOf:asOf,rows:[{id:11684,rel:"dropped_by",kind:"npc",sourceId:9019},{id:11685,rel:"dropped_by",kind:"npc",sourceId:9019}]};
 const rate={sourceNpcId:9019,itemId:11684,kills:100,drops:20,rate:.2,reporters:3,public:true};
 assert.deepEqual(parseRate(rate,now).liveRate,{windows:100,drops:20,reporters:3,dataAsOf:asOf});
 for(const bad of [{reporters:2},{public:false},{kills:0},{drops:101},{rate:.01},{sourceObjectId:1},{sourceNpcId:"9019"}])assert.equal(parseRate({...rate,...bad},now),null);
 const ratePage=(offset,rates,next=null,total=offset+rates.length)=>({offset,rates,next,total,unreachable:false,dataAsOf:asOf});
 const enriched=await collectRates(snapshot,async()=>ratePage(0,[rate,{...rate,itemId:99999}]),now);
 assert.equal(enriched.rateAudit.matches,1);assert.equal(enriched.rateAudit.complete,true);assert.equal(enriched.rows[0].liveRate.drops,20);assert.equal(enriched.rows[1].liveRate,undefined);
 const conflict=await collectRates(snapshot,async()=>ratePage(0,[rate,{...rate,drops:10,rate:.1}]),now);assert.equal(conflict.rateAudit.matches,0);
 const partial=await collectRates(snapshot,async offset=>{if(offset)throw Error("429");return ratePage(0,[rate],"https://everloot.app/api/rollups/drops?offset=1&limit=500",2);},now);assert.equal(partial.rateAudit.matches,1);assert.equal(partial.rateAudit.complete,false);
 const malicious=await collectRates(snapshot,async()=>ratePage(0,[rate],"https://example.com/api/rollups/drops?offset=1",2),now);assert.equal(malicious.rateAudit.reason,"invalid_pagination");
 console.log("PASS: measured live rate validation, exact source join, conflict, pagination and fallback");
})().catch(e=>{console.error(e);process.exitCode=1;});

{
const snap={rows:[{id:100,rel:"reward_from",kind:"quest",sourceId:42},{id:101,rel:"reward_from",kind:"quest",sourceId:42}]};
const row={item_id:100,kind:"quest",source_id:42,name:"Quest",zone:"Westfall",extra:"Alliance",min_level:20};
const result=attachSourceHints(snap,[row]);assert.equal(result.sourceHintMatches,1);assert.equal(result.rows[0].sourceHint.questFaction,"Alliance");assert.equal(result.rows[0].sourceHint.questMinLevel,20);assert.equal(result.rows[1].sourceHint,undefined);
assert.equal(attachSourceHints(snap,[{...row,extra:"Both; Mage only"}]).rows[0].sourceHint.questFaction,null);
assert.equal(attachSourceHints(snap,[row,{...row,extra:"Horde"}]).sourceHintMatches,0);
console.log("PASS: exact quest source and conservative faction/class metadata");
}

{
const snap={rows:[{id:100,rel:"reward_from",kind:"quest",sourceId:42}]},row={item_id:100,kind:"quest",source_id:42,name:"Quest",zone:"Westfall",extra:"Alliance",min_level:20};
const result=attachSourceHints(snap,[row,{...row,extra:"Horde"}]);assert.equal(result.sourceHintConflicts,1);assert.equal(result.rows[0].sourceHintConflict,true);assert.equal(result.rows[0].sourceHint,undefined);
console.log("PASS: source conflict remains explicit, not missing metadata");
}

{
const snap={rows:[{id:100,rel:"sold_by",kind:"npc",sourceId:42},{id:101,rel:"sold_by",kind:"npc",sourceId:42}]};
const source={soldBy:{npcId:42,npcName:"Merchant",zoneId:5,faction:1}},item={id:100,name:"Fixture",phase:1,sources:[source]};
const db={items:[item],zones:[{id:5,name:"Westfall"}]};
const result=attachPinnedVendorHints(snap,db);assert.equal(result.pinnedVendorMatches,1);assert.equal(result.rows[0].pinnedVendor.faction,"Alliance");assert.equal(result.rows[1].pinnedVendor,undefined);
assert.equal(attachPinnedVendorHints(snap,{...db,items:[{...item,phase:2}]}).pinnedVendorMatches,0);
const conflicted=attachPinnedVendorHints(snap,{...db,items:[{...item,sources:[source,{soldBy:{...source.soldBy,faction:2}}]}]});assert.equal(conflicted.rows[0].pinnedVendorConflict,true);
console.log("PASS: pinned exact phase-one vendor source cross-check");
}

{
const a={id:100,name:"Fixture",procRate:{kind:"ProcRateKindPpm",rate:1.5,status:"ProcRateStatusGameFiles"}};
const b={id:101,name:"Other",procRate:{kind:2,rate:20,status:5}};
const rows=pinnedProcRates({items:[a,b,{...a,id:103,procRate:{...a.procRate,rate:-1}}]}).rows;
assert.deepEqual(rows.map(x=>[x.kind,x.rate,x.status]),[["ppm",1.5,"game-files"],["chance",20,"vanilla-carryover"]]);
assert.equal(pinnedProcRates({items:[a,{...a,procRate:{...a.procRate,rate:3}}]}).rows.length,0);
console.log("PASS: pinned proc rate units, evidence grades and conflicts");
}

{
const stats=Array(39).fill(0);stats[0]=12;stats[17]=28;
const item={id:100,name:"Fixture",stats,phase:1,weaponDamageMin:10,weaponDamageMax:30,weaponSpeed:2};
const old={id:100,name:"fixture",estimated:1,strength:10,hit:2};
const out=pinnedStatAudit([old],{items:[item]});assert.equal(out.matches,1);assert.equal(out.phaseOne,1);assert.equal(out.rows[0].weapon.dps,10);assert.equal(out.rows[0].rankingEligible,false);assert.deepEqual(out.rows[0].differences,[{field:"strength",estimated:10,pinned:12},{field:"hit",estimated:2,pinned:28}]);
assert.equal(pinnedStatAudit([{...old,estimated:0}],{items:[item]}).matches,0);assert.equal(pinnedStatAudit([{...old,name:"Other"}],{items:[item]}).matches,0);assert.equal(pinnedStatAudit([old],{items:[item,item]}).matches,0);assert.equal(pinnedStatAudit([old],{items:[{...item,stats:[0]}]}).matches,0);
console.log("PASS: estimated item exact pinned stat audit remains research-only");
}

{
const snapshot={rows:[{id:100,rel:"reward_from",kind:"quest",sourceId:42},{id:101,rel:"reward_from",kind:"quest",sourceId:42}]};
const quest={quest:{id:42,name:"Quest",zoneId:5,faction:1}},item={id:100,name:"Fixture",phase:1,sources:[quest]};
const db={items:[item],zones:[{id:5,name:"Westfall"}]};
const out=attachPinnedQuestHints(snapshot,db);assert.equal(out.pinnedQuestMatches,1);assert.equal(out.rows[0].pinnedQuest.faction,"Alliance");assert.equal(out.rows[1].pinnedQuest,undefined);
assert.equal(attachPinnedQuestHints(snapshot,{...db,items:[{...item,phase:2}]}).pinnedQuestMatches,0);
assert.equal(attachPinnedQuestHints(snapshot,{...db,items:[{...item,sources:[quest,{quest:{...quest.quest,faction:2}}]}]}).rows[0].pinnedQuestConflict,true);
console.log("PASS: exact pinned quest ID, phase and faction evidence");
}

{
const old={id:100,name:"Fixture",estimated:1,strength:10,hit:2};
const item={id:100,name:"Fixture",phase:1,weaponSpeed:2,scalingOptions:{"0":{ilvl:60,stats:{"0":12,"17":28},weaponDamageMin:10,weaponDamageMax:30,unroundedDps:10.1},"65":{ilvl:65,stats:{"0":999}}}};
const result=pinnedStatAudit([old],{items:[item]});assert.equal(result.matches,1);assert.equal(result.rows[0].stats.strength,12);assert.equal(result.rows[0].stats.agility,0);assert.equal(result.rows[0].weapon.dps,10);assert.equal(result.rows[0].weapon.unroundedDps,10.1);assert.equal(result.rows[0].itemLevel,60);assert.equal(result.rows[0].rankingEligible,false);
const malformed=pinnedStatAudit([old],{items:[{...item,scalingOptions:{"65":item.scalingOptions["65"]}}]});assert.equal(malformed.matches,0);assert.equal(malformed.rejections.invalid_base_stats,1);assert.equal(pinnedStatAudit([old],{items:[]}).rejections.missing_id,1);assert.equal(pinnedStatAudit([old],{items:[{...item,name:"Other"}]}).rejections.name_mismatch,1);assert.equal(pinnedStatAudit([old],{items:[{...item,scalingOptions:{"0":{ilvl:60,stats:{"0":"12"}}}}]}).matches,0);
console.log("PASS: current upstream base scaling map and unrounded weapon DPS");
}

(async()=>{
 const snapshot={dataAsOf:asOf,rows:[{id:100}]},build="1.60.1.71139",base={kind:"item_fact",itemId:100,fact:"strength",value:12,clientBuild:build,capturedAt:"2026-11-28T00:00:00Z"};
 const records=[1,2,3].map(i=>({...base,installId:"pub-"+String(i).repeat(32)}));
 const page=records=>({ok:true,offset:0,total:records.length,dataAsOf:asOf,records,next:null});
 const r=await collectItemFacts(snapshot,async()=>page(records),build,now);assert.deepEqual(r.rows,[{id:100,fact:"strength",value:12,reporters:3}]);assert.equal(r.complete,true);assert.ok(!JSON.stringify(r).includes("pub-"));
 for(const bad of [[records[0],records[0],records[1]],[...records,{...records[0],value:13}],[...records.slice(0,2),{...records[2],clientBuild:"1.60.1.70000"}]])assert.equal((await collectItemFacts(snapshot,async()=>page(bad),build,now)).rows.length,0);
 const partial=await collectItemFacts(snapshot,async()=>({...page(records),total:10}),build,now);assert.equal(partial.complete,false);assert.equal(partial.reason,"truncated");
 console.log("PASS: observed tooltip field consensus, exact build, no reporter IDs or inferred zero");
})().catch(e=>{console.error(e);process.exitCode=1;});

{
const x={id:100,name:"Fixture",slot:"Head",item_class:"Armor",estimated:1,source_summary:"observed",strength:999};
const native={id:100,name:x.name,type:1,armorType:4,phase:1,reqLvl:60,scalingOptions:{"0":{ilvl:60,stats:{"0":12}}}};
const stat=pinnedStatAudit([x],{items:[native]}).rows[0];const r=nativeResearchArmor(x,stat,native);assert.equal(r.strength,12);assert.equal(r.nativeResearchOnly,true);assert.equal(r.subclass,"Plate");assert.equal(nativeResearchArmor(x,stat,{...native,factionRestriction:2}),null);assert.equal(nativeResearchArmor(x,stat,{...native,type:3}),null);assert.equal(nativeResearchArmor(x,stat,{...native,requiredProfession:4}),null);assert.equal(nativeResearchArmor(x,{...stat,randomSuffixOptions:true},native),null);
console.log("PASS: native-only research armor uses actual pinned stats without admitting Classic estimates");
}

{
const x={id:101,name:"Fixture Mace",slot:"Two-Hand",subclass:"Two-Handed Mace",item_class:"Weapon",estimated:1,source_summary:"observed"};
const native={id:101,name:x.name,type:13,handType:4,weaponType:4,phase:1,reqLvl:60,weaponSpeed:3,scalingOptions:{"0":{ilvl:60,stats:{"0":12},weaponDamageMin:30,weaponDamageMax:60}}};
const stat=pinnedStatAudit([x],{items:[native]}).rows[0],r=nativeResearchWeapon(x,stat,native);assert.equal(r.dps,15);assert.equal(r.nativeResearchOnly,true);assert.equal(r.strength,12);assert.equal(nativeResearchWeapon(x,stat,{...native,handType:2}),null);assert.equal(nativeResearchWeapon(x,stat,{...native,factionRestriction:2}),null);assert.equal(nativeResearchWeapon(x,stat,{...native,setId:7}),null);assert.equal(nativeResearchWeapon(x,{...stat,weapon:null},native),null);assert.equal(nativeResearchWeapon({...x,subclass:"Two-Handed Sword"},stat,native),null);
console.log("PASS: phase-one observed native weapon research, exact hand and family");
}

{
 const {mergePinnedSourceDatabases}=require("../scripts/import-everloot.cjs");
 const main={items:[{id:1,name:"Main"}],zones:[{id:7,name:"Main Zone"}]};
 const extra={items:[{id:1,name:"Conflict"},{id:2,name:"Extra"}],zones:[{id:7,name:"Wrong"},{id:8,name:"Extra Zone"}]};
 const merged=mergePinnedSourceDatabases(main,extra);
 assert.deepEqual(merged.items,[main.items[0],extra.items[1]]);
 assert.deepEqual(merged.zones,[main.zones[0],extra.zones[1]]);
 assert.equal(main.items.length,1);
 const snapshot={rows:[{id:2,sourceId:99,rel:"reward_from",kind:"quest"}]};
 const additional={items:[{id:2,name:"Extra",phase:1,sources:[{quest:{id:99,name:"Fixture quest",zoneId:8,faction:1}}]}],zones:extra.zones};
 const out=attachPinnedQuestHints(snapshot,mergePinnedSourceDatabases(main,additional));
 assert.equal(out.pinnedQuestMatches,1);assert.equal(out.rows[0].pinnedQuest.zone,"Extra Zone");
 console.log("PASS: complementary pinned Forever source registry preserves main precedence");
}

{
 const fixture={id:150,name:"Fixture",item_class:"Armor",slot:"Shield",subclass:"Shield",estimated:1,source_summary:"observed"};
 const native={id:150,name:fixture.name,type:13,handType:3,weaponType:7,phase:1,reqLvl:60,scalingOptions:{"0":{ilvl:60,stats:{"4":12,"5":12,"27":100}}}};
 const stat=pinnedStatAudit([fixture],{items:[native]}).rows[0];
 const shield=nativeResearchArmor(fixture,stat,native);
 assert.equal(shield.slot,"Shield");assert.equal(shield.subclass,"Shield");assert.equal(shield.armor,100);assert.equal(shield.spell_damage,12);assert.equal(shield.healing,0);
 assert.equal(nativeResearchArmor(fixture,stat,{...native,handType:4}),null);
 assert.equal(nativeResearchArmor({...fixture,subclass:"Miscellaneous"},stat,native),null);
 const held=nativeResearchArmor({...fixture,slot:"Held In Off-hand",subclass:"Miscellaneous"},stat,{...native,weaponType:5});
 assert.equal(held.slot,"Held In Off-hand");
 const relic=nativeResearchArmor({...fixture,slot:"Relic",subclass:"Idol"},stat,{...native,type:14,rangedWeaponType:6});
 assert.equal(relic.subclass,"Idol");
 assert.equal(nativeResearchArmor({...fixture,slot:"Relic",subclass:"Totem"},stat,{...native,type:14,rangedWeaponType:6}),null);
 assert.equal(nativeResearchArmor({...fixture,slot:"Relic",subclass:"Idol"},stat,{...native,type:14,rangedWeaponType:6,factionRestriction:2}),null);
 console.log("PASS: native auxiliary armor slot/family and exact spell damage mapping");
}

{
 const {itemFactPageBudget}=require("../scripts/import-everloot.cjs");
 assert.equal(itemFactPageBudget(7,12),9);
 assert.equal(itemFactPageBudget(16,12),0);
 assert.equal(itemFactPageBudget(1,1),12);
 assert.equal(itemFactPageBudget(undefined,12),0);
 assert.equal(itemFactPageBudget(-1,12),0);
 console.log("PASS: bounded tooltip scan uses remaining shared request quota");
}
(async()=>{
 const build="1.60.1.71139",snapshot={dataAsOf:asOf,rows:[{id:100}]};
 let calls=0;
 const make=(offset,value=12)=>({kind:"item_fact",itemId:100,fact:"strength",value,clientBuild:build,capturedAt:"2026-11-28T00:00:00Z",installId:"pub-"+String(offset+1).repeat(32)});
 const fetchPage=async offset=>{
  calls++;
  return {ok:true,offset,total:4,dataAsOf:asOf,records:[make(offset)],next:offset===3?null:"https://everloot.app/api/corpus/public?kinds=item_fact&offset="+(offset+1)};
 };
 const out=await collectItemFacts(snapshot,fetchPage,build,now,9);
 assert.equal(calls,4);assert.equal(out.complete,true);assert.equal(out.rows[0].reporters,4);
 const conflicting=await collectItemFacts(snapshot,async offset=>({...await fetchPage(offset),records:[make(offset,offset===3?13:12)]}),build,now,9);
 assert.equal(conflicting.rows.length,0);assert.equal(conflicting.conflicts,1);
 console.log("PASS: tooltip consensus across more than two pages rejects later conflicts");
})().catch(e=>{console.error(e);process.exitCode=1;});
