"use strict";
// Post-deployment check: a successful artifact upload is not proof that
// the public site is serving this run's bytes.
const FILES=["site-status.json","index.html","guild-tools.js"];
function verifyStatus(text,sha,runId){
 const d=JSON.parse(text);
 if(d?.format!=="tomb-site-status/1"||d.commit!==sha||d.runId!==runId||!Number.isFinite(Date.parse(d.builtAt)))throw Error("Published build provenance mismatch");
 return d;
}
async function verifyAttempt({pageUrl,sha,runId,expected,fetcher,attempt=1}){
 if(!/^[0-9a-f]{40}$/.test(sha)||!/^\d+$/.test(runId))throw Error("Invalid expected build identity");
 const base=new URL(pageUrl);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw Error("Invalid Pages URL");
 if(!base.pathname.endsWith("/"))base.pathname+="/";
 verifyStatus(expected["site-status.json"],sha,runId);
 await Promise.all(FILES.map(async file=>{
  const url=new URL(file,base);url.searchParams.set("verify",sha+"-"+runId+"-"+attempt);
  const response=await fetcher(url.toString());
  if(!response.ok)throw Error(file+" returned HTTP "+response.status);
  const actual=await response.text();
  if(file==="site-status.json")verifyStatus(actual,sha,runId);
  if(actual!==expected[file])throw Error(file+" differs from this build");
 }));
}
async function verifyWithRetry(config,{attempts=12,wait=()=>Promise.resolve(),report=()=>{}}={}){
 let last;
 for(let attempt=1;attempt<=attempts;attempt++){
  try{await verifyAttempt({...config,attempt});return attempt;}
  catch(e){last=e;report(attempt,e.message);if(attempt<attempts)await wait();}
 }
 throw Error("Public Pages verification failed: "+(last?.message||"no attempts"));
}
module.exports={FILES,verifyStatus,verifyAttempt,verifyWithRetry};
if(require.main===module){
 const fs=require("node:fs");
 (async()=>{
  const {PAGE_URL,GITHUB_SHA,GITHUB_RUN_ID}=process.env,expected=Object.fromEntries(FILES.map(f=>[f,fs.readFileSync(f,"utf8")]));
  const attempt=await verifyWithRetry({pageUrl:PAGE_URL,sha:GITHUB_SHA,runId:GITHUB_RUN_ID,expected,fetcher:url=>fetch(url,{cache:"no-store",signal:AbortSignal.timeout(10000)})},{wait:()=>new Promise(r=>setTimeout(r,10000)),report:(n,msg)=>console.log("Attempt",n,msg)});
  const msg="Public Pages verified: "+GITHUB_SHA+"; run "+GITHUB_RUN_ID+"; attempt "+attempt+"; status, HTML and guild-tools.js match build.";
  console.log(msg);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,"\n### "+msg+"\n");
 })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
