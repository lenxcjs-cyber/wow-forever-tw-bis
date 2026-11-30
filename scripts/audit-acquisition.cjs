"use strict";
const fs=require("node:fs");
const js=fs.readFileSync("guild-tools.js","utf8");
function section(a,b){const start=js.indexOf(a),end=js.indexOf(b,start+a.length);if(start<0||end<0)throw Error("missing "+a);return js.slice(start,end);}
const api=new Function(section("const rogueProfiles=","function syncWeaponCards")+section("const expandedGear=","let gearCatalogPromise=")+section("function catalogHitZeroEligible(","function catalogHitEquipment(")+";return {normalizeGearCatalog,catalogAcquisitionCoverage,catalogObservedResearch,currentForeverGearCatalog,catalogPlanSourceAllowed,catalogRoleReason,gearCatalogEligible};")();
const raw=JSON.parse(fs.readFileSync("gear-catalog.json","utf8")),snapshot=fs.existsSync("everloot-acquisition.json")?JSON.parse(fs.readFileSync("everloot-acquisition.json","utf8")):null;
if(!api.currentForeverGearCatalog(raw))throw Error("invalid or mismatched Forever client build; acquisition audit withheld");
const normalized=api.normalizeGearCatalog(raw,snapshot);
const specs=Array.from({length:28},(_,i)=>({id:"spec-"+(i+1)}));
const admitted=normalized.items.filter(x=>api.catalogPlanSourceAllowed(x)).map(x=>({...x,budgetAdmitted:api.catalogPlanSourceAllowed(x,{profile:"budget"}),allowedSpecs:specs.filter(spec=>!api.catalogRoleReason(spec.id,x)&&api.gearCatalogEligible(spec,x,raw.prof)).map(spec=>spec.id),allowedWeaponPositions:Object.fromEntries(specs.filter(spec=>!api.catalogRoleReason(spec.id,x)).map(spec=>[spec.id,["主手","副手","雙手武器","遠程","聖物"].filter(pos=>api.gearCatalogEligible(spec,x,raw.prof,pos))]).filter(([,positions])=>positions.length))}));
fs.writeFileSync("acquisition-admitted.json",JSON.stringify({format:"tomb-acquisition-admitted/1",build:raw.meta.client_build,items:admitted})+"\n");
const report=api.catalogAcquisitionCoverage(normalized,snapshot);
const researchRows=api.catalogObservedResearch(normalized);
let statAudit=null,nativeDb=null;
if(process.argv[2])try{
 const mainDb=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
 let extra=[];if(process.argv[3])try{const db=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));if(Array.isArray(db.items))extra=db.items;}catch(e){console.warn("Pinned leftover item data unavailable:",e.message);}
 const mainIds=new Set(mainDb.items.map(x=>x.id));
 nativeDb={items:[...mainDb.items,...extra.filter(x=>!mainIds.has(x.id))]};
 statAudit=require("./import-everloot.cjs").pinnedStatAudit(researchRows.map(r=>r.item),nativeDb);
 console.log("Observed estimated item pinned stat audit:",JSON.stringify({...statAudit,rows:undefined}));
}catch(e){console.warn("Pinned stat research unavailable:",e.message);}
const byStatId=new Map((statAudit?.rows||[]).map(r=>[String(r.id),r]));
const nativeResearch=[];
if(statAudit&&nativeDb){
 const index=new Map(nativeDb.items.map(x=>[x.id,x])),{nativeResearchArmor,nativeResearchWeapon}=require("./import-everloot.cjs");
 for(const {item:x} of researchRows){
  // Bypass only estimated-number restriction for this separate research tier.
  if(!api.catalogPlanSourceAllowed({...x,estimated:0})||!x.observedAcquisition?.length)continue;
  const convert=x.item_class==="Weapon"?nativeResearchWeapon:nativeResearchArmor;
  const r=convert(x,byStatId.get(String(x.id)),index.get(Number(x.id)));if(!r)continue;
  r.allowedSpecs=Array.from({length:28},(_,i)=>({id:"spec-"+(i+1)})).filter(spec=>!api.catalogRoleReason(spec.id,x)&&!api.catalogRoleReason(spec.id,r)&&api.gearCatalogEligible(spec,r,raw.prof)).map(spec=>spec.id);
  const handOrRelic=r.item_class==="Weapon"||["Shield","Held In Off-hand","Relic"].includes(r.slot);
  if(handOrRelic)r.allowedWeaponPositions=Object.fromEntries(specs.filter(spec=>r.allowedSpecs.includes(spec.id)).map(spec=>[spec.id,["主手","副手","雙手武器","遠程","聖物"].filter(pos=>api.gearCatalogEligible(spec,x,raw.prof,pos)&&api.gearCatalogEligible(spec,r,raw.prof,pos))]).filter(([,positions])=>positions.length));
  if(r.allowedSpecs.length&&(!handOrRelic||Object.keys(r.allowedWeaponPositions).length))nativeResearch.push(r);
 }
}
fs.writeFileSync("acquisition-native-research.json",JSON.stringify({format:"tomb-native-research/1",build:raw.meta.client_build,commit:statAudit?.commit??null,scope:"simulation only; not TW verified or formal BiS",items:nativeResearch})+"\n");
console.log("Native research armor candidates:",nativeResearch.filter(x=>x.item_class==="Armor").length,"set pieces:",nativeResearch.filter(x=>x.item_set).length);
console.log("Native research weapon candidates:",nativeResearch.filter(x=>x.item_class==="Weapon").length);
const facts=snapshot?.itemFacts?.build===raw.meta.client_build&&Array.isArray(snapshot.itemFacts.rows)?snapshot.itemFacts.rows:[];
const byFactId=new Map();
for(const r of facts){const k=String(r.id),rows=byFactId.get(k)||[];rows.push(r);byFactId.set(k,rows);}
console.log("Observed tooltip field matches in research:",researchRows.filter(r=>byFactId.has(String(r.item.id))).length);
const research=researchRows.map(({item:x,reason,routes})=>({id:x.id,name:x.name,slot:x.slot,requiredLevel:x.required_level??null,quality:x.quality??null,reason,pinnedStatResearch:byStatId.get(String(x.id))||null,observedTooltipFields:byFactId.get(String(x.id))||[],routes:routes.map(r=>({rel:r.rel,kind:r.kind,sourceId:r.sourceId,installs:r.installs,lastSeen:r.lastSeen})),source:"https://everloot.app/database/items/"+x.id}));
fs.writeFileSync("acquisition-research.json",JSON.stringify({format:"tomb-acquisition-research/1",build:raw.meta.client_build,scope:"global-not-tw-specific",dataAsOf:snapshot?.dataAsOf||null,credit:"Data from Everloot (https://everloot.app), CC BY-SA 4.0",pinnedStatAudit:statAudit?{...statAudit,rows:undefined}:null,items:research},null,2)+"\n");
console.log("Observed research records:",research.length);
fs.writeFileSync("acquisition-coverage.json",JSON.stringify(report,null,2)+"\n");
console.log("Acquisition coverage:",JSON.stringify({...report,specs:undefined}));
for(const s of report.specs){
 console.log(s.spec,"eligible",s.theory,"budget",s.budget,"position categories",s.positions.length);
 console.log(s.spec,"all-build union",s.anyBuildTheory,"budget",s.anyBuildBudget,"variants",JSON.stringify(s.variants.map(v=>({build:v.build,theory:v.theory,budget:v.budget,positions:v.positions.length,budgetPositions:v.budgetPositions.length}))));
}
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,"### Current-phase acquisition coverage (not full BiS)\n\nCatalog: "+report.total+"; observed item IDs: "+report.observedItemIds+"; matched IDs: "+report.observedCatalogMatches+"; admitted: "+report.theory+"; budget: "+report.budget+"\n\n| Spec | Theory | Budget | Position categories |\n|---|---:|---:|---:|\n"+report.specs.map(s=>"| "+s.spec+" | "+s.theory+" | "+s.budget+" | "+s.positions.length+" |").join("\n")+"\n");
