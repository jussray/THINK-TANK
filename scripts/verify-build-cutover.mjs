// Read-only, target-specific proof. A Worker display name used as the
// external_script_id may return an empty list for an unrelated identity.
import { pathToFileURL } from 'node:url';

const targets = Object.freeze({
  'secure-front-door': 'think-tank-public-front-door',
  'static-origin': 'think-tank',
});
const tagFormat = /^[a-f0-9]{32}$/;

function completeArray(receipt) {
  const r = receipt?.result;
  if (receipt?.success !== true || !Array.isArray(r) ||
    (receipt.result_info != null &&
      (!Number.isSafeInteger(receipt.result_info.total_count) || receipt.result_info.total_count !== r.length ||
        (receipt.result_info.page ?? 1) !== 1 || (receipt.result_info.total_pages ?? 1) > 1))) {
    throw new Error('Cannot establish complete Cloudflare inventory');
  }
  return r;
}

export async function verifyCutover(target, get) {
  if (!Object.hasOwn(targets, target)) throw new Error('Unknown deploy target');
  const name = targets[target];
  const matches = completeArray(await get('/workers/scripts')).filter(row => row?.id === name);
  if (matches.length !== 1 || !tagFormat.test(matches[0].tag ?? '')) {
    throw new Error('Cannot establish canonical Worker identity');
  }
  const triggers = completeArray(await get('/builds/workers/' + matches[0].tag + '/triggers'));
  if (triggers.length) throw new Error('Trigger still configured for the selected Worker; stop for review');
  return {worker:name,triggers:0,verified:true,providerMutation:false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
  const token = process.env.CLOUDFLARE_WORKERS_BUILDS_READ_TOKEN ?? '';
  try {
    if (!tagFormat.test(account) || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
      throw new Error('Account ID and scoped Workers CI read token are required');
    }
    const get = async path => {
      const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + account + path, {
        method:'GET', redirect:'error', signal:AbortSignal.timeout(15_000),
        headers: { Authorization:'Bearer ' + token, Accept:'application/json' },
      }).catch(() => {throw new Error('Cloudflare inventory read did not complete');});
      if (!response.ok) throw new Error('Cloudflare inventory read failed (HTTP ' + response.status + ')');
      return response.json().catch(() => {throw new Error('Cloudflare inventory response was not valid JSON');});
    };
    const receipt = await verifyCutover(process.env.DEPLOY_TARGET, get);
    console.log(JSON.stringify(receipt));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
