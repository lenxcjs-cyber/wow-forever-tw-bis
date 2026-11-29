"use strict";
const assert=require("node:assert/strict");
const {verifyAttempt,verifyWithRetry}=require("../scripts/verify-published-site.cjs");
const sha="a".repeat(40),runId="123",status=JSON.stringify({format:"tomb-site-status/1",commit:sha,runId,builtAt:"2026-11-29T00:00:00Z"}),expected={"site-status.json":status,"index.html":"<html>build</html>","guild-tools.js":"// build"};
const base={pageUrl:"https://example.github.io/project",sha,runId,expected};
const fetcher=(override={},urls=[])=>async url=>{
 urls.push(url);const name=url.split("?")[0].split("/").pop(),v=override[name]??expected[name];
 return {ok:typeof v==="string",status:typeof v==="string"?200:v,text:async()=>v};
};
(async()=>{
 const urls=[];await verifyAttempt({...base,fetcher:fetcher({},urls)});
 assert.equal(urls.length,3);assert.ok(urls.every(u=>u.startsWith("https://example.github.io/project/")&&u.includes("verify=")));
 await assert.rejects(()=>verifyAttempt({...base,fetcher:fetcher({"site-status.json":status.replace(sha,"b".repeat(40))})}),/provenance mismatch/);
 await assert.rejects(()=>verifyAttempt({...base,fetcher:fetcher({"site-status.json":status.replace("123","456")})}),/provenance mismatch/);
 await assert.rejects(()=>verifyAttempt({...base,fetcher:fetcher({"site-status.json":status.replace("00:00:00","00:00:01")})}),/differs/);
 await assert.rejects(()=>verifyAttempt({...base,fetcher:fetcher({"guild-tools.js":"// stale"})}),/differs/);
 await assert.rejects(()=>verifyAttempt({...base,fetcher:fetcher({"index.html":404})}),/HTTP 404/);
 await assert.rejects(()=>verifyAttempt({...base,pageUrl:"http://example.com",fetcher:fetcher()}),/Invalid Pages URL/);
 let calls=0,waits=0;const result=await verifyWithRetry({...base,fetcher:async url=>{if(url.endsWith("-1")){calls++;return {ok:false,status:404};}return fetcher()(url);}},{attempts:3,wait:async()=>{waits++;}});
 assert.equal(result,2);assert.equal(calls,3);assert.equal(waits,1);
 await assert.rejects(()=>verifyWithRetry({...base,fetcher:fetcher({"index.html":404})},{attempts:2}),/verification failed/);
 console.log("PASS: public deployment status, exact assets, retry, stale revision and HTTP failure");
})().catch(e=>{console.error(e);process.exitCode=1;});
