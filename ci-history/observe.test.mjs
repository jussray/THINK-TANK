import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeHistory,collectHistory} from './observe.mjs';

test('exact-head history retains failed attempts and never grants release authority', async () => {
  const old='a'.repeat(40),head='b'.repeat(40);
  const fail={id:1,run_attempt:1,head_sha:old,name:'CI',status:'completed',conclusion:'failure'};
  const green={...fail,run_attempt:2,conclusion:'success'};
  const later={...fail,id:2,head_sha:head,conclusion:'success'};
  const receipt=summarizeHistory(head,[old,head],[fail,green,later]);

  assert.equal(receipt.historicalNonSuccess.length,1);
  assert.equal(receipt.historicalNonSuccess[0].attempt,1);
  assert.equal(receipt.commits[0].state,'ALL_OBSERVED_RUNS_SUCCESS');
  assert.equal(receipt.authorizesMerge,false);
  assert.equal(receipt.authorizesDeployment,false);
  assert.equal(receipt.productionReadinessProven,false);
});

test('foreign, skipped, queued and contradictory evidence fail closed', () => {
  const head='b'.repeat(40);
  const success={id:2,run_attempt:1,head_sha:head,name:'CI',status:'completed',conclusion:'success'};

  const foreign=summarizeHistory(head,[head],[{...success,head_sha:'c'.repeat(40)}]);
  assert.equal(foreign.coverage,'INCOMPLETE');
  assert.equal(foreign.commits[0].state,'UNKNOWN_NO_RUNS');

  const skipped=summarizeHistory(head,[head],[{...success,conclusion:'skipped'}]);
  assert.equal(skipped.commits[0].state,'NON_SUCCESS_OBSERVED');

  const queued=summarizeHistory(head,[head],[{...success,status:'queued',conclusion:null}]);
  assert.equal(queued.commits[0].state,'PENDING_OBSERVED');

  const contradicted=summarizeHistory(head,[head],[success,{...success,conclusion:'failure'}]);
  assert.equal(contradicted.coverage,'INCOMPLETE');
});

test('collector rejects head movement and preserves prior rerun attempts', async () => {
  const old='a'.repeat(40),head='b'.repeat(40);
  const fail={id:1,run_attempt:1,head_sha:old,name:'CI',status:'completed',conclusion:'failure'};
  const green={...fail,run_attempt:2,conclusion:'success'};
  const later={...fail,id:2,head_sha:head,conclusion:'success'};

  const get=async path=>{
    if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:2};
    if(path.includes('/commits?'))return [{sha:old},{sha:head}];
    if(path.includes('/attempts/1'))return fail;
    if(path.includes(`head_sha=${old}`))return {total_count:1,workflow_runs:[green]};
    if(path.includes(`head_sha=${head}`))return {total_count:1,workflow_runs:[later]};
    throw new Error('unexpected request');
  };

  const observed=await collectHistory({repo:'example/repo',pr:7,head,get});
  assert.equal(observed.coverage,'OBSERVED_SCOPE_ONLY');
  assert.equal(observed.historicalNonSuccess.length,1);

  let calls=0;
  await assert.rejects(
    collectHistory({
      repo:'example/repo',
      pr:7,
      head,
      get:async path=>{
        if(path.endsWith('/pulls/7') && ++calls>1)return {head:{sha:old},commits:2};
        return get(path);
      },
    }),
    /head_moved/,
  );
});
