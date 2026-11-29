const assert=require("node:assert/strict");
const {collect,parseEdge,attachSourceHints}=require("../scripts/import-everloot.cjs");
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
