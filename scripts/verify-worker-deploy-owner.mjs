import {selectWorker,assertNoCompetingBuilds} from './worker-deploy-owner-contract.mjs';
try {
 const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,DEPLOY_TARGET:target}=process.env;
 if(!/^[a-f0-9]{32}$/.test(account||'')||!token)throw Error('Deployment credentials unavailable');
 const root='https://api.cloudflare.com/client/v4/accounts/'+account;
 async function get(path){const r=await fetch(root+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Provider read unavailable (HTTP '+r.status+')');const data=await r.json();if(!data.success||!Array.isArray(data.result)||(data.result_info?.total_pages??1)>1||(data.result_info?.total_count??data.result.length)!==data.result.length)throw Error('Provider inventory incomplete');return data.result;}
 const worker=selectWorker(target,await get('/workers/scripts'));
 assertNoCompetingBuilds(await get('/builds/workers/'+worker.tag+'/triggers'));
 console.log(JSON.stringify({status:'no-competing-trigger-observed',target:worker.name,authorizesDeployment:false}));
} catch(e){console.error('Selected Worker deployment ownership preflight failed: '+e.message);process.exitCode=1;}
