// Derived player-observation data: Everloot https://everloot.app, CC BY-SA 4.0.
const fs=require("node:fs");
const BASE="https://everloot.app/api/edges",LICENSE="https://creativecommons.org/licenses/by-sa/4.0/";
const LAUNCH=Date.parse("2026-11-04T00:00:00Z"),MAX_PAGES=16,LIMIT=500;
const positive=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999;
const timestamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v)?Date.parse(v):NaN;
const relations={dropped_by:new Set(["npc","object"]),sold_by:new Set(["npc"]),reward_from:new Set(["quest"])};
function parseEdge(e,asOf){
 if(!e||e.evidence!=="observed"||e.fromKind!=="item"||!positive(e.fromId)||!positive(e.toId)||!Object.hasOwn(relations,e.rel)||!relations[e.rel].has(e.toKind)||!positive(e.installs)||e.installs<3)return null;
 const last=timestamp(e.lastSeen);
 if(!Number.isFinite(last)||last<LAUNCH||last>asOf)return null;
 return {id:e.fromId,rel:e.rel,kind:e.toKind,sourceId:e.toId,installs:e.installs,lastSeen:new Date(last).toISOString()};
}
async function collect(fetchPage,now=Date.now()){
 const map=new Map();let offset=0,pages=0,dataAsOf=null,complete=false,reason="";
 for(let i=0;i<MAX_PAGES;i++){
  let p;
  try{p=await fetchPage(offset);}catch(e){reason="fetch_failed";break;}
  const asOf=timestamp(p?.dataAsOf);
  if(!p||p.unreachable!==false||!Array.isArray(p.edges)||p.edges.length>LIMIT||p.offset!==offset||!Number.isSafeInteger(p.total)||p.total<0||!Number.isFinite(asOf)||asOf<LAUNCH||asOf>now+300000||now-asOf>7*86400000||!(p.next===null||typeof p.next==="string")){reason="invalid_or_stale_page";break;}
  if(dataAsOf!==null&&asOf!==dataAsOf){reason="snapshot_changed";break;}
  dataAsOf=asOf;pages++;
  for(const row of p.edges){const e=parseEdge(row,asOf);if(!e)continue;const key=[e.id,e.rel,e.kind,e.sourceId].join(":");const old=map.get(key);if(!old||Date.parse(old.lastSeen)<Date.parse(e.lastSeen)||old.lastSeen===e.lastSeen&&old.installs<e.installs)map.set(key,e);}
  if(p.next===null){if(offset+p.edges.length<p.total){reason="truncated_page";break;}complete=true;break;}
  if(!p.edges.length||offset+p.edges.length>=p.total){reason="invalid_pagination";break;}
  offset+=p.edges.length;
 }
 if(!complete&&!reason)reason="page_budget";
 return {format:"tomb-everloot-acquisition/1",credit:"Data from Everloot (https://everloot.app), CC BY-SA 4.0",license:LICENSE,source:BASE,scope:"global-not-tw-specific",dataAsOf:dataAsOf===null?null:new Date(dataAsOf).toISOString(),pages,complete,reason,rows:[...map.values()].sort((a,b)=>a.id-b.id||a.rel.localeCompare(b.rel)||a.sourceId-b.sourceId)};
}
async function run(){
 const out=process.argv[2]||"everloot-acquisition.json";
 // No arbitrary next URL or API token, and at most 16 of the 30 anonymous requests/hour.
 const result=await collect(async offset=>{
  const url=new URL(BASE);url.search=new URLSearchParams({from_kind:"item",evidence:"observed",limit:String(LIMIT),offset:String(offset)});
  const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error",headers:{accept:"application/json"}});
  if(!res.ok)throw Error("HTTP "+res.status);
  const body=await res.text();if(body.length>4000000)throw Error("oversized response");
  return JSON.parse(body);
 });
 fs.writeFileSync(out,JSON.stringify(result,null,2)+"\n");
 console.log("Everloot observations:",result.rows.length,"pages:",result.pages,"complete:",result.complete,"reason:",result.reason||"none","as of:",result.dataAsOf);
}
module.exports={collect,parseEdge};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
