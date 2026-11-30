// Cross-check the acquisition-admitted catalog with the exact embedded engine index.
// Index presence is not proof of native effect coverage, legal complete gear or TW availability.
"use strict";
const fs=require("node:fs");
function engineAdmissionAudit(catalog,metadata,pin,build){
 if(catalog?.format!=="tomb-acquisition-admitted/1"||catalog.build!==build||!Array.isArray(catalog.items)||metadata?.metadataVersion!==2||!metadata.items||typeof metadata.items!=="object")throw Error("Invalid acquisition or engine metadata");
 const rows=[],seen=new Set();
 for(const x of catalog.items){
  const id=Number(x.id);if(!Number.isSafeInteger(id)||id<=0||seen.has(id)||typeof x.name!=="string"||!Array.isArray(x.allowedSpecs)||x.allowedSpecs.some(s=>!/^spec-(?:[1-9]|1[0-9]|2[0-8])$/.test(s)))throw Error("Invalid or duplicate acquisition item "+id);
  seen.add(id);
  const m=metadata.items[String(id)],present=Array.isArray(m)&&m.length>=6&&m.every(Number.isInteger);
  rows.push({id,name:x.name,slot:x.slot||"",specs:[...new Set(x.allowedSpecs)],nativePresent:present,budgetAdmitted:x.budgetAdmitted===true});
 }
 const specs=Array.from({length:28},(_,i)=>{
  const spec="spec-"+(i+1),own=rows.filter(x=>x.specs.includes(spec)),missing=own.filter(x=>!x.nativePresent);
  return {spec,admitted:own.length,nativePresent:own.length-missing.length,missingIds:missing.map(x=>x.id).sort((a,b)=>a-b),budgetAdmitted:own.filter(x=>x.budgetAdmitted).length};
 });
 return {format:"tomb-engine-admission-audit/1",commit:pin,build,scope:"index presence only; not BiS or effect validation",total:rows.length,nativePresent:rows.filter(x=>x.nativePresent).length,missing:rows.filter(x=>!x.nativePresent),specs};
}
if(require.main===module){
 const [catalog,meta,out,pin,build]=process.argv.slice(2),read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
 const data=engineAdmissionAudit(read(catalog),read(meta),pin,build);
 fs.writeFileSync(out,JSON.stringify(data,null,2)+"\n");
 console.log("Engine admission audit",JSON.stringify({total:data.total,nativePresent:data.nativePresent,specs:data.specs}));
}
module.exports={engineAdmissionAudit};
