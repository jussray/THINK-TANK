// Read-only exact-head CI observation. This module never authorizes merge or deployment.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SECURITY_RUN = /security|secret|codeql|authority|ruleset|access|defender|devskim|bearer/i;
const PAYMENT_RUN = /stripe|billing|checkout|payment|entitlement|jusspay/i;
const INTERRUPTED = new Set(['cancelled','timed_out','action_required','startup_failure','stale']);

function classifyCurrentBlocker(run) {
  if (run.status !== 'completed' || run.conclusion === 'success') return null;
  let disposition = 'failure-review';
  let recommendedOwner = 'Chief / PromptOS';

  if (SECURITY_RUN.test(run.name)) {
    disposition = 'security-or-authority-review';
    recommendedOwner = 'Founder Control Room / Protect Me Model Two';
  } else if (PAYMENT_RUN.test(run.name)) {
    disposition = 'payment-review';
    recommendedOwner = 'Founder Control Room / JussPay';
  } else if (INTERRUPTED.has(run.conclusion)) {
    disposition = 'interrupted-review';
    recommendedOwner = 'Founder Control Room';
  } else if (run.conclusion === 'skipped' || run.conclusion === 'neutral') {
    disposition = 'conditional-review';
    recommendedOwner = 'Founder Control Room / SOL';
  }

  return {
    runId: run.id,
    attempt: run.attempt,
    workflow: run.name,
    conclusion: run.conclusion,
    disposition,
    recommendedOwner,
    mutationAuthorized: false,
    retryAuthorized: false,
    mergeAuthorized: false,
    deployAuthorized: false,
  };
}

export function summarizeHistory(expectedHead, commits, runs, gaps = []) {
  if (
    !/^[a-f0-9]{40}$/.test(expectedHead) ||
    !Array.isArray(commits) ||
    commits.at(-1) !== expectedHead ||
    new Set(commits).size !== commits.length ||
    commits.some(sha => !/^[a-f0-9]{40}$/.test(sha))
  ) {
    throw new Error('invalid_commit_scope');
  }

  const scope = new Set(commits);
  const unique = new Map();
  const issues = [...gaps];

  for (const run of runs) {
    if (
      !scope.has(run?.head_sha) ||
      !Number.isSafeInteger(run.id) ||
      run.id < 1 ||
      !Number.isSafeInteger(run.run_attempt) ||
      run.run_attempt < 1 ||
      typeof run.name !== 'string' ||
      !run.name ||
      typeof run.status !== 'string'
    ) {
      issues.push('invalid_or_foreign_run');
      continue;
    }

    const row = {
      sha: run.head_sha,
      id: run.id,
      attempt: run.run_attempt,
      name: run.name,
      status: run.status,
      conclusion: run.conclusion ?? null,
    };
    const key = `${row.id}:${row.attempt}`;
    if (unique.has(key) && JSON.stringify(unique.get(key)) !== JSON.stringify(row)) {
      issues.push('conflicting_run_attempt');
      continue;
    }
    unique.set(key, row);
  }

  const observations = [...unique.values()];
  let currentHeadRuns = [];
  const byCommit = commits.map(sha => {
    const attempts = observations.filter(run => run.sha === sha);
    const latest = new Map();
    for (const run of attempts) {
      if (!latest.has(run.id) || latest.get(run.id).attempt < run.attempt) latest.set(run.id, run);
    }
    const current = [...latest.values()];
    if (sha === expectedHead) currentHeadRuns = current;

    const state = !current.length
      ? 'UNKNOWN_NO_RUNS'
      : current.some(run => run.status === 'completed' && run.conclusion !== 'success')
        ? 'NON_SUCCESS_OBSERVED'
        : current.some(run => run.status !== 'completed')
          ? 'PENDING_OBSERVED'
          : 'ALL_OBSERVED_RUNS_SUCCESS';

    return { sha, state, runAttempts: attempts };
  });

  const currentHeadBlockers = currentHeadRuns
    .map(classifyCurrentBlocker)
    .filter(Boolean);

  return {
    contract: 'juss/ci-history-observation@v1',
    head: expectedHead,
    coverage: issues.length ? 'INCOMPLETE' : 'OBSERVED_SCOPE_ONLY',
    gaps: [...new Set(issues)],
    commits: byCommit,
    currentHead: {
      sha: expectedHead,
      state: byCommit.find(commit => commit.sha === expectedHead)?.state ?? 'UNKNOWN_NO_RUNS',
      blockerCount: currentHeadBlockers.length,
      blockers: currentHeadBlockers,
      pendingCount: currentHeadRuns.filter(run => run.status !== 'completed').length,
      mutationAuthorized: false,
      retryAuthorized: false,
      mergeAuthorized: false,
      deployAuthorized: false,
    },
    historicalNonSuccess: observations.filter(
      run => run.status === 'completed' && run.conclusion !== 'success',
    ),
    authorizesMerge: false,
    authorizesDeployment: false,
    productionReadinessProven: false,
  };
}

export async function collectHistory({ repo, pr, head, get, maxRequests = 160, maxCommits = 100 }) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
    !Number.isSafeInteger(pr) ||
    pr < 1 ||
    !/^[a-f0-9]{40}$/.test(head)
  ) {
    throw new Error('invalid_observation_scope');
  }

  let calls = 0;
  const gaps = [];
  const runs = [];
  const prefix = `/repos/${repo}`;

  async function read(path) {
    if (++calls > maxRequests) throw new Error('request_budget_exceeded');
    return get(prefix + path);
  }

  const start = await read(`/pulls/${pr}`);
  if (start?.head?.sha !== head) throw new Error('head_mismatch');

  const count = start.commits;
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('unknown_commit_count');
  if (count > maxCommits) return summarizeHistory(head, [head], [], ['commit_budget_exceeded']);

  let commits = [];
  for (let page = 1; commits.length < count; page++) {
    const batch = await read(`/pulls/${pr}/commits?per_page=100&page=${page}`);
    if (!Array.isArray(batch) || !batch.length) throw new Error('incomplete_commit_list');
    commits.push(...batch.map(commit => commit.sha));
  }

  if (commits.length !== count || commits.at(-1) !== head) throw new Error('commit_list_mismatch');

  for (const sha of commits) {
    try {
      let seen = 0;
      for (let page = 1; ; page++) {
        const response = await read(`/actions/runs?head_sha=${sha}&per_page=100&page=${page}`);
        if (
          !Array.isArray(response?.workflow_runs) ||
          !Number.isSafeInteger(response.total_count) ||
          response.total_count < 0
        ) {
          throw new Error('invalid_run_page');
        }

        if (response.total_count > 1000) gaps.push(`run_search_cap:${sha}`);

        for (const run of response.workflow_runs) {
          if (run.head_sha !== sha) throw new Error('foreign_head');
          runs.push(run);

          if (!Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) {
            gaps.push(`unknown_attempt:${run.id}`);
            continue;
          }

          for (let attempt = 1; attempt < run.run_attempt; attempt++) {
            const previous = await read(`/actions/runs/${run.id}/attempts/${attempt}`);
            if (
              previous?.id !== run.id ||
              previous.head_sha !== sha ||
              previous.run_attempt !== attempt
            ) {
              throw new Error('attempt_identity_mismatch');
            }
            runs.push(previous);
          }
        }

        seen += response.workflow_runs.length;
        if (seen >= response.total_count || response.workflow_runs.length < 100 || page >= 10) {
          if (seen < response.total_count) gaps.push(`run_page_gap:${sha}`);
          break;
        }
      }
    } catch {
      gaps.push(`observation_failed:${sha}`);
      if (calls > maxRequests) break;
    }
  }

  const end = await get(`${prefix}/pulls/${pr}`);
  if (end?.head?.sha !== head) throw new Error('head_moved');

  return summarizeHistory(head, commits, runs, gaps);
}

async function main() {
  const {
    GITHUB_REPOSITORY: repo,
    PR_NUMBER,
    GITHUB_TOKEN,
    EXPECTED_HEAD: head,
  } = process.env;
  const output = 'artifacts/ci-history-observation.json';
  let receipt;

  try {
    if (!GITHUB_TOKEN) throw new Error('missing_read_token');
    receipt = await collectHistory({
      repo,
      pr: Number(PR_NUMBER),
      head,
      get: async path => {
        const response = await fetch('https://api.github.com' + path, {
          headers: {
            Authorization: 'Bearer ' + GITHUB_TOKEN,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error('github_http_' + response.status);
        return response.json();
      },
    });
  } catch {
    receipt = {
      contract: 'juss/ci-history-observation@v1',
      head,
      coverage: 'INCOMPLETE',
      gaps: ['collection_failed'],
      authorizesMerge: false,
      authorizesDeployment: false,
      productionReadinessProven: false,
    };
    process.exitCode = 1;
  }

  mkdirSync('artifacts', { recursive: true });
  writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify({
    coverage: receipt.coverage,
    gaps: receipt.gaps,
    head: receipt.head,
    authorizesMerge: false,
  }));
  if (receipt.coverage === 'INCOMPLETE') process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
