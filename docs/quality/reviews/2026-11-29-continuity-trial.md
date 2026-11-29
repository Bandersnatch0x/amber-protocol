# Real-repository continuity trial

Date: 2026-11-29 (Asia/Shanghai)
Session: `7a08d664-4ea7-4f3e-b1ed-8ba0855fd30c`
Scope: investigation and report, followed by the separately delivered #419 repair; this report changes no product code or Feature acceptance.
Delivery: report pending publication; product repair delivered through [PR #420](https://github.com/Bandersnatch0x/amber-protocol/pull/420).

## Task and boundaries

The user authorized a real small-task trial and required removal of temporary files after use. The trial reuses the existing isolated worktree, whose tracked contents initially matched `origin/master` (`1c200e15`). The Session is deliberately unbound: it must not reopen or borrow acceptance from F092 or F093.

The task is to investigate continuation guidance, record a reproducible finding and leave a reviewable report. It does not implement a new Feature, repair #401, dispatch agents or schedule commands. Session completion is distinct from Feature acceptance and from publication of this report.

## Reproduced finding at `1c200e15`

At the trial baseline, all 91 entries in `feature_list.json` were `accepted`. The reproduction command was:

```text
node scripts/amber.js next --target . --feature F093 --json
```

Observed: `focus.othersPending` is 90, rendered as “90 other item(s) pending”. There are zero non-accepted Features. A separate read of the lifecycle projection finds nine outstanding learning reviews (F016, F018, F020, F021, F033, F040, F043, F064, F081); all other Feature lifecycle projections have no next step. Thus 90 is neither the unfinished catalog count nor the remaining lifecycle count. The finding also occurs without explicit Feature focus before starting the new Session.

Source inspection: `scripts/lib/core/lifecycle.js` implements `countOthers` as every Feature whose id differs from the focused id; it does not evaluate remaining work. The display in `scripts/lib/next-command.js` labels that count as pending. This establishes the count/label mismatch. A repair must define what pending means and preserve legitimate new rounds and post-accept learning work; blindly filtering by accepted status would not cover those cases. Whether automatic focus should remain on an accepted Feature is a separate design question, not part of this finding.

## Verification record

- `node scripts/amber.js next --target . --feature F093 --json`: reproduced `othersPending: 90`; direct lifecycle projection found nine post-accept learning steps and no other remaining steps.
- `node scripts/amber.js session verify --session 7a08d664-4ea7-4f3e-b1ed-8ba0855fd30c --stage verify --command 'npm run doctor' --execute --budget-minutes 1 --target . --confirm --json`: exit 0 in 767 ms. The runtime event and session ledger hold the execution evidence.
- `node scripts/amber.js session complete-check --session 7a08d664-4ea7-4f3e-b1ed-8ba0855fd30c --strict --target . --json`: pass for goal, timeline, verification, approvals, work, handoff and blockers. The handoff condition is satisfied by the repository's existing live `session-handoff.md`, whose latest-session summary still names F093. This trial did not rewrite that file.
- Browser on `/governance`: rendered 91 rows; focusing F093 reduced the Feature rows to one and left the unbound trial Session visible; opening its link reached the Session detail and displayed the actual `npm run doctor` result. The page sent no non-GET API requests, and hashes for `feature_list.json` and all pre-existing Session files matched before and after.
- 390×844 viewport: three real-repository home-page screenshots took 210, 172 and 185 ms; each measured `scrollWidth === clientWidth === 390`. The old #401 timeout did not recur in these observations. They are not the original Web E2E case or real-phone coverage, and do not change #401's unresolved status.
- Opened [GitHub issue #419](https://github.com/Bandersnatch0x/amber-protocol/issues/419) with the precise reproduction, distinction from nine outstanding learning reviews, source locations and expected contract. No product code was changed.
- Strict completion check passed; the governed Session was marked completed on 2026-11-29. It did not create or reopen a Feature acceptance round; report publication remained pending.

## Delivered repair and follow-up

[Issue #419](https://github.com/Bandersnatch0x/amber-protocol/issues/419) was resolved by [PR #420](https://github.com/Bandersnatch0x/amber-protocol/pull/420), merged on 2026-11-29 as `8f6246df378723a4f51fb91fa25378c1c0b6a81c`. Repair Session: `086e1fd8-1d36-41dc-8218-e8f2704db868`. The repair changes the human-readable label to `other catalog feature(s)`. The JSON field `focus.othersPending`, its catalog-count semantics and automatic focus selection remain unchanged; no accepted-status filter was introduced.

- Regression coverage: all-accepted and mixed-status catalogs retain the same count; a single-Feature catalog omits the other-Feature count. Removing the wording fix made the regression fail (exit 1); restoring it passed (exit 0).
- Full root suite in an isolated tree based on `1c200e15`, with source/test bytes identical to repair commit `302878803a86ba7bbe52270bd6990e73a9eda7f7`: 4,304 passed, 27 skipped, zero failed (exit 0). The complete 6,609-line log was inspected before deletion. An earlier run had one placement-guard failure caused by this then-untracked report; the report was preserved and the isolated rerun passed.
- Manifests, doctor, generated-agent drift, wiki, changed-file formatting and ESLint checks passed. Doctor retained the existing warning about 11 MEMORY entries without registry bindings. Standards and Spec reviews after the full-suite pass reported no findings.
- [PR CI](https://github.com/Bandersnatch0x/amber-protocol/actions/runs/46213839784): all applicable checks passed; release dry-run and npm publication were skipped by their tag-only configuration. The merged default-branch commit also passed [CI run 46214273130](https://github.com/Bandersnatch0x/amber-protocol/actions/runs/46214273130).
- Follow-up on `8f6246df`: a fresh catalog inspection confirmed 91 accepted Features. `node scripts/amber.js next --target . --feature F093 --json` still reports `focus.othersPending: 90` and no Feature next step, and now renders `Context: feature F093 (90 other catalog feature(s))`. A fresh strict completion check of trial Session `7a08d664-4ea7-4f3e-b1ed-8ba0855fd30c` passed. The original browser trial was not rerun for this documentation follow-up.

The repair Session executed `npm run doctor`. Its individual `node --test` request was denied by the default verification policy; the policy was not relaxed. The isolated full-suite result was recorded as an externally executed result, not represented as a Session-spawned run. Neither Session completion nor the report grants new Feature acceptance. #401 remains unresolved pending a reproducible occurrence.

## Temporary-file cleanup

The screenshots, trace, diagnostic JSON, active-session text, and provisional contract were stored under `.scratch/continuity-trial-20261129/`. After their conclusions were recorded above and in #419, the temporary directory was removed. The repair's temporary `f419-clean-verify` worktree and `.scratch/f419-verify/` logs, patch and PR draft were also removed after the results were retained in PR #420. This report preserves the conclusions and reproduction commands; raw browser artifacts and local test logs are not retained.

## Evidence limits

The original browser observations and timings above come from the dated trial report and local Session provenance; their raw captures and diagnostic JSON have been deleted, so this publication review cannot independently replay or re-inspect them. The linked CI runs and merged commits provide durable evidence for the separate repair. This report does not claim independently verified F050 Evidence or personal browser acceptance by the user, and it does not close #401 or create a new acceptance decision.
