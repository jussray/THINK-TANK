// Read-only verification. Never prints binding contents or credentials.
import { inspectFrontdoorVersion } from './frontdoor-version-contract.mjs';
const account = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const token = process.env.CLOUDFLARE_ACCESS_READ_TOKEN || '';
if (!/^[a-f0-9]{32}$/.test(account) || !token.trim()) {
  console.error('Front-door audit credentials missing');
  process.exit(2);
}
const root = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/think-tank-public-front-door';
async function get(path) {
  const res = await fetch(root + path, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error('Cloudflare read-only request failed (HTTP ' + res.status + ')');
  const data = await res.json();
  if (!data.success || !data.result) throw new Error('Cloudflare returned no configuration proof');
  return data.result;
}
try {
  const args=process.argv.slice(2);
  if(args.length>1||(args.length===1&&args[0]!=="--preflight"))throw new Error("Unknown front-door audit argument");
  const [{ deployments }, settings] = await Promise.all([get('/deployments?per_page=1'), get('/settings')]);
  const activeId = deployments?.[0]?.versions?.[0]?.version_id;
  if (!/^[a-f0-9-]{36}$/i.test(activeId || '')) throw new Error('Active version identifier unavailable');
  const version = await get('/versions/' + activeId);
  if(args[0]==="--preflight"){
    const active=deployments?.[0]?.versions;
    if(active?.length!==1||active[0].percentage!==100||version?.id!==activeId||
      !Array.isArray(settings.bindings)||!Array.isArray(version.resources?.bindings))throw new Error("Preflight cannot establish current deployment read access");
    console.log(JSON.stringify({status:"read-access-confirmed",activeVersion:activeId,configurationParityVerified:false}));
  }else{
    console.log(JSON.stringify(inspectFrontdoorVersion({deployments,settings,version})));
  }
} catch (error) {
  console.error('Front-door version verification failed: ' + error.message);
  process.exitCode = 1;
}
