"use strict";

const { COMMAND_CAPABILITIES, capabilityKey } = require("./mcp-action-contracts");
// F025: break-loop help renders the taxonomy and menu from the same single
// source the scaffold uses (scripts/lib/core/break-loop.js), so the two can
// never disagree.
const { renderTaxonomyLines, renderMenuLines } = require("./core/break-loop");
const { renderLearningOwnerLines } = require("./core/learning-owner-routing");

// Command ownership metadata lives with the Command Definitions. Capability
// manifests are validated against this projection, never used to invent it.
const TYPED_COMMAND_NAMES = new Set([
	"catalog",
	"session",
	"route",
	"context",
	"governance",
	"ledger",
	"loop",
	"memory",
	"eval",
	"external",
	"breakglass",
	"runner",
	"contracts",
]);

// Per-command help text shown by `amber <command> --help`.
// Single-line summaries are plain strings; multi-line summaries are arrays
// joined with newlines. Command order is an external CLI contract, while help,
// output policy, and handler binding remain owned by this registration module.
const COMMAND_HELP = {
	catalog: "Read or submit Catalog operations through the shared application service.",
	init: "Create missing Amber starter files without overwriting existing files. Supports --dry-run.",
	audit:
		"Inspect an existing project without writing files. Supports --summary for bounded text output.",
	wiki: [
		"Create missing Wiki starter files, skip existing files, then validate links. Supports --dry-run.",
		"",
		"Subcommands:",
		"  (none)             Scaffold the base wiki skeleton (idempotent).",
		"  knowledge          Knowledge Plan + Structured Knowledge Base (declarative plan format).",
		"    knowledge plan        Pre-flight inspection + propose or update the plan.",
		"    knowledge scaffold    Scaffold docs/wiki/knowledge-plan.json (or --yaml).",
		"    knowledge inspect     Dump the loaded plan.",
		"    knowledge report      Coverage report against declared documents + notes + cards.",
		"    knowledge validate    Schema validation of the plan.",
		"    knowledge build       Materialize structured knowledge pages under docs/wiki/knowledge/.",
		"",
		"Examples:",
		"  amber wiki knowledge plan --target .",
		"  amber wiki knowledge scaffold --target . --yaml",
		"  amber wiki knowledge build --target .",
		"  amber wiki knowledge report --target .",
	],
	handoff: [
		"Regenerate live handoff state or produce the portable handoff bundle.",
		"",
		"Subcommands:",
		"  (none)             Regenerate session-handoff.md from live state and validate it.",
		"  bundle             Write README, summary, evidence, next-actions, risks, recovery commands, and manifest.",
		"  validate           Validate a handoff bundle directory.",
		"",
		"Options:",
		"  --replay-scope <sessionId|runId>   Also write per-attempt replay slices (frozen admission values + replay decisions).",
		"",
		"Examples:",
		"  amber handoff --target path/to/repo",
		"  amber handoff bundle --target path/to/repo",
		"  amber handoff bundle --target path/to/repo --output-dir .amber/handoff/latest",
		"  amber handoff bundle --target path/to/repo --replay-scope run-<sessionId>-<attemptId>",
		"  amber handoff validate --target path/to/repo --bundle-dir .amber/handoff/latest",
	],
	doctor:
		"Run Amber guardrail checks and target classification. Conditional write: when an active memory entry's provenance or booked surface has drifted, doctor marks that entry needs-re-review (registry only; MEMORY.md is never written).",
	drift:
		"CI-native drift gate. Exit 1 if any artifact/wiki/scaffold drift. Supports --scope, --format gh-annotations, --no-fail.",
	plan: [
		"Create a feature-linked vertical-slice plan from a registered feature.",
		"",
		"Required options:",
		"  --target <dir>       Path to the target repository.",
		"  --feature <id>       Feature id (e.g. F001) — must already exist in feature_list.json.",
		"  --title <text>       Short human-readable title for the plan.",
		"",
		"Optional:",
		"  --dry-run            Preview without writing files.",
		"",
		"Examples:",
		'  amber plan --target . --feature F001 --title "Small slice"',
		'  amber plan --target . --feature F002 --title "AccountChargeDrawer dual-step" --dry-run',
	],
	review: "Review a plan against static Amber standards and release-readiness checks.",
	accept: [
		"Accept a reviewed plan and append an Amber evolution record.",
		"",
		"Options:",
		"  --plan <path>       Relative path to the plan to accept.",
		"  --session <id>      Optional session id; prints completion-check status as a warning.",
		"  --strict             When used with --session, turn missing completion-check evidence into errors.",
		"",
		"Example:",
		"  amber accept --target path/to/repo --plan docs/plans/F001-small-slice.md",
		"  amber accept --target path/to/repo --plan docs/plans/F001-small-slice.md --session <session-id>",
	],
	learnings: [
		"Inspect post-accept learning write-back triggers for a feature, or book the review.",
		"Read-only inspection by default; --reviewed books the review on the feature entry.",
		"",
		"Options:",
		"  --feature <id>     Feature to inspect (defaults to the current lifecycle focus).",
		"  --reviewed         Book the learning review (requires --feature; overwrites any prior booking).",
		"  --owner <id>       Durable Amber surface that owns the learned behavior; exactly one is required when booking.",
		"                     Canonical owner routes:",
		...renderLearningOwnerLines("                       "),
		"  --surface <path>   Knowledge surface the review was written to. Repeatable;",
		"                     a single flag also accepts a comma-separated list.",
		"  --json             Emit the machine-readable envelope.",
		"",
		"Boundary: Amber detects and reminds; it never writes knowledge docs itself.",
		"",
		"Examples:",
		"  amber learnings --target .",
		"  amber learnings --target . --feature F001",
		"  amber learnings --target . --feature F001 --reviewed --owner command --surface docs/specs/f001.md",
	],
	"break-loop": [
		"Scaffold and validate a post-mortem for a defect class that recurred after a fix (recurrence >= 2).",
		"The default action scaffolds; `validate` refuses placeholder content.",
		"",
		"Actions:",
		"  (none)             Scaffold docs/quality/break-loops/<date>-<slug>.md; never overwrites an existing file.",
		"  validate           Check every section is filled: ids chosen, write-back surface + test",
		"                     anchor + runnable verification command present.",
		"",
		"Options:",
		"  --issue <n>        Reference number of the recurring issue, required to scaffold (recorded only, no tracker access).",
		'  --title "<t>"      Post-mortem title, required to scaffold; needs at least one ASCII letter or digit (becomes the filename slug).',
		"  --recurrence <n>   How many times the class has come back, required to scaffold; must be >= 2.",
		"  --file <path>      Post-mortem file to validate (validate action).",
		"  --json             Emit the machine-readable envelope.",
		"",
		"Root-cause taxonomy (pick one primary by id):",
		...renderTaxonomyLines("  "),
		"",
		"Prevention-mechanism menu (pick one by id):",
		...renderMenuLines("  "),
		"",
		"Boundary: Amber scaffolds and validates — the analysis is the operator's.",
		"No issue-tracker access, no recurrence auto-detection, no execution.",
		"",
		"Examples:",
		'  amber break-loop --target . --issue 122 --title "Evidence dates drift" --recurrence 2',
		"  amber break-loop validate --target . --file docs/quality/break-loops/2026-08-15-Evidence-dates-drift.md",
	],
	pack: "Inspect or validate declarative workflow packs without executing them.",
	ledger:
		"Export, seal, or verify-anchoring for Amber's tamper-evident ledgers. export emits JSON/CSV/OTLP-JSON for SIEM.",
	profile: [
		"⚠️  DEPRECATED (legacy `inspect` action only): Inspect declarative project profiles. Will be removed in v2 — use 'amber governance' instead.",
		"",
		"NOT deprecated: `profile deployment <show|set|validate|resolve>` declares and reads the",
		"deployment profile (`.amber/profile.json`) and remains the only supported surface for it;",
		"'amber governance' cannot set a deployment profile. Contract: docs/specs/deployment-profiles.md.",
	],
	task: "⚠️  DEPRECATED: Prepare isolated task ledger, evidence, replay, and worktree artifacts. Will be removed in v2.",
	result:
		"⚠️  DEPRECATED: Inspect replayable task result artifacts without relying on chat history. Will be removed in v2.",
	maintenance:
		"Inspect stale docs, wiki lint readiness, scaffold drift, artifact drift, distill candidates, and reviewable maintenance proposals.",
	loop: [
		"Inspect loop contracts, write dry-run ledger previews, and record manual loop evidence without live scheduling.",
		"Loop status accepts one ledger JSON file or a directory and reports bounded no-progress signals without executing anything.",
		"",
		"Examples:",
		"  amber loop inspect --file workflow-packs/safe-amber-bootstrap.pack.json --contract daily-amber-triage --json",
		'  amber loop recommend --target . --goal "continuous improvement" --json',
		"  amber loop run --file workflow-packs/safe-amber-bootstrap.pack.json --contract daily-amber-triage --dry-run --output .amber/loops/daily-amber-triage/ledger-preview.json --json",
		"  amber loop record --file workflow-packs/safe-amber-bootstrap.pack.json --contract daily-amber-triage --trigger-source manual --stop-reason reviewer-gate-required --output .amber/loops/daily-amber-triage/manual-ledger.json --json",
		"  amber loop status --ledger .amber/loops/daily-amber-triage/manual-ledger.json --json",
		"  amber loop status --ledger .amber/loops/daily-amber-triage/history --json",
		"  amber loop validate-loop --contract path/to/contract.json --json",
	],
	route: [
		"Inspect, validate, and dry-run delivery routes from routes/*.route.json.",
		"",
		"Subcommands:",
		"  list                 List all routes (id, version, stage count).",
		"  inspect <id>         Print a route's stage tree and full JSON.",
		"  validate <file>      Validate a route file; non-zero exit on invalid.",
		"  test <id> --dry-run  Print the ordered stage sequence and gate points.",
		"",
		"Examples:",
		"  amber route list",
		"  amber route inspect feature-standard",
		"  amber route validate routes/feature-standard.route.json",
		"  amber route test bugfix-quick --dry-run",
	],
	session: [
		"Manage session lifecycle: start, status, list, abort, continue, complete-check, verify, approve, complete, lease, run, settle.",
		"",
		"Subcommands:",
		'  start (--goal "..." | --feature <id>) [--route <id>] [--budget <n>] [--worktree] [--mode interactive] [--agent <id>]',
		"      Create a new session, write manifest + timeline, optionally create worktree.",
		"      --feature binds a registered feature and derives the goal from its title when --goal is omitted.",
		"  status [<id>]",
		"      Show status of current session or specified session by ID.",
		"  list",
		"      List all sessions in reverse chronological order.",
		"  abort <id>",
		"      Set session status to aborted, write abort event, cleanup worktree.",
		"  continue [<id>]",
		"      Continue a paused or incomplete session from its current stage.",
		"  complete-check --session <id> [--strict]",
		"      Report whether a session has enough evidence to be treated as complete.",
		"  complete --session <id> [--strict]",
		"      Mark a session completed (governance terminal state). Requires complete-check to pass.",
		"  verify --session <id> [--stage <name>] [--command <cmd>] [--result <text>] [--execute] [--budget-minutes <n>]",
		"      Record verification evidence. Without --execute, records a self-reported claim.",
		"      With --execute, runs --command and records the real exit code (default 5-minute",
		"      budget; raise it for long suites, capped at 60).",
		"  approve --session <id> [--gate <gate-id>] [--return-to <stage>]",
		"      Record a gate_passed event so complete-check sees approval evidence. A",
		"      return ruling (--return-to <stage>) instead rewinds the session to before",
		"      the named stage (the gate's own stage or earlier), the gate goes back to",
		"      pending, and the returned stages are redone before the gate re-approves.",
		"  lease --session <id> --owner-id <agent> --token-hash <hash>",
		"      Reacquire the session lease for the current owner: a fresh token and a",
		"      new fence (explicit, owner-bound; ADR-0029 §8.1).",
		"  run --session <id> [--dry-run|--execute]",
		"      Execute the current verb stage (F062). Dry-run resolves without executing.",
		"  settle --session <id> --request-id <id> --attempt-id <id> --request-hash <hash> --result <json>",
		"      Settle a pending host-agent request and advance the cursor on success.",
		"",
		"Session completion flow:",
		'  amber session start --goal "..."',
		"  amber session continue",
		"  amber session verify --session <id>",
		"  amber session approve --session <id> --gate <gate-id>",
		"  amber session complete-check --session <id>",
		"  amber session complete --session <id>",
		"",
		"Route auto-matching:",
		"  Goals are matched against route trigger goalPattern regexes:",
		"    bugfix-quick     — ^(fix|resolve|patch|repair)\\s+.*(bug|defect|issue|error|crash)",
		"    feature-standard — ^(add|implement|create|build)\\s+.*feature",
		"    refactor-safe    — ^(refactor|restructure|clean\\s*up|simplify|extract)\\b",
		"  Pass --route <id> to bypass auto-matching.",
		"",
		"Two-layer approval gates:",
		"  Plan-level:  amber gate --confirm  → edits User Confirmation in the plan .md file.",
		"  Session-level: amber session approve → records gate_passed in the session timeline.",
		"  Both layers must be satisfied for complete-check --strict to pass.",
		"",
		"Examples:",
		'  amber session start --goal "implement user auth" --confirm',
		'  amber session start --goal "fix login bug" --route bugfix-quick --worktree --confirm',
		'  amber session start --goal "add feature" --mode interactive --confirm',
		"  amber session status",
		"  amber session list",
		"  amber session abort <session-id>",
		"  amber session continue",
		"  amber session complete-check --session <session-id>",
		"  amber session verify --session <session-id> --confirm",
		"  amber session approve --session <session-id>",
		"  amber session approve --session <session-id> --gate <gate-id> --return-to <stage>",
		"  amber session run --session <session-id> --dry-run",
		'  amber session settle --session <session-id> --request-id <id> --attempt-id <id> --request-hash <hash> --result \'{"status":"succeeded"}\'',
	],
	migrate: [
		"Backfill version metadata in recognized Amber JSON artifacts, or migrate",
		"legacy state and wiki naming to the Amber Protocol layout.",
		"",
		"Subcommands:",
		"  state        Merge legacy .harness state into .amber without overwriting.",
		"  wiki         Rename docs/wiki/agent/harness.md to amber.md and fix links.",
		"  (none)       Backfill recognized artifacts in .amber, routes, and workflow-packs.",
		"",
		"Options:",
		"  --archive-legacy  Rename .harness to a timestamped backup after clean state migration.",
		"  --dry-run         Preview changes without writing files (artifact mode).",
		"",
		"Examples:",
		"  amber migrate --target <path>",
		"  amber migrate state --target <path>",
		"  amber migrate wiki --target <path>",
	],
	execution: [
		"Validate execution boundaries and integration contracts.",
		"",
		"Subcommands:",
		"  validate-integration  Validate integration contract structure and hardstops.",
		"  readiness             Review plan for execution boundary violations.",
		"",
		"Examples:",
		"  amber execution validate-integration --contract path/to/contract.json --json",
		"  amber execution readiness --plan path/to/plan.md --target path/to/repo --json",
	],
	security: [
		"Run security governance checks in report-only mode.",
		"",
		"Subcommands:",
		"  audit [--target <dir>] [--output <file>]  Generate a security audit report without mutating target code.",
		"",
		"Examples:",
		"  amber security audit --target path/to/repo",
		"  amber security audit --target path/to/repo --output docs/security-audit.md",
	],
	feature: [
		"Add, list, remove features in feature_list.json, record verification evidence, and book feature paths.",
		"",
		"Subcommands:",
		"  add    --id <id> --title <text> [--priority <n>] [--area <area>] [--behavior <text>] [--verify <step>...] [--paths <p,p> | --path <p>]...",
		"         Register a new feature in feature_list.json. To be doctor-valid, pass --area, --behavior, and at least one --verify.",
		"  list",
		"         List all registered features with status.",
		"  remove --id <id>",
		"         Remove a feature from feature_list.json.",
		"  verify --feature <id> [--command <cmd>] [--result <text>] [--notes <text>]",
		"         Record verification evidence for a feature.",
		"  evidence --feature <id>",
		"         List all recorded evidence for a feature.",
		"  paths  --feature <id> [--path <p>]...",
		"         Book paths onto a feature (append-only, comma-splits each value, skips duplicates).",
		"         Without --path it inspects the feature's current paths read-only.",
		"",
		"Examples:",
		'  amber feature add --id F001 --title "User login" --priority 1 --area auth --behavior "User logs in with email" --verify "npm test" --paths src/auth',
		"  amber feature list",
		"  amber feature remove --id F001",
		'  amber feature verify --feature F001 --command "npm test" --result "42 passed"',
		"  amber feature evidence --feature F001",
		"  amber feature paths --target . --feature F001 --path src/new.js",
	],
	clean: [
		"Remove amber-generated files from the target repository (reverse of init).",
		"",
		"Options:",
		"  --dry-run    Preview which files would be removed without deleting them.",
		"",
		"Examples:",
		"  amber clean --target path/to/repo",
		"  amber clean --target path/to/repo --dry-run",
	],
	next: [
		"Infer the repo's position in the Amber lifecycle and print the next command to run (read-only).",
		"",
		"Lifecycle: [audit on existing] → init → governance report → … → verify → approve(--gate id) → handoff bundle → complete-check --strict → session complete → accept → learnings (when write-back triggers matched).",
		"Session evaluation matches complete-check --strict (executed verification + live handoff, not init scaffold).",
		"Existing projects: next recommends a read-only audit first; audit writes no file, so next advances straight to init.",
		"",
		"Options:",
		"  --target <dir>     Path to the target repository.",
		"  --feature <id>     Focus a specific feature's lifecycle.",
		"  --session <id>     Focus a specific session's lifecycle.",
		"  --objective <text> Give an objective; next suggests a matching route and",
		"                     workflow pack from route manifest metadata (read-only advisor).",
		"  --json             Emit the machine-readable envelope.",
		"",
		"With no --feature/--session, next auto-selects a focus and states which it chose.",
		"Without --objective, next is the pure lifecycle inference (unchanged).",
		"",
		"Examples:",
		"  amber next --target .",
		"  amber next --target . --feature F001",
		"  amber next --target . --session <session-id> --json",
		'  amber next --target . --objective "add payment integration"',
		'  amber next --target . --objective "fix login bug" --json',
	],
	explain: [
		"Look up Amber error codes, or regenerate the troubleshooting reference.",
		"",
		"Usage:",
		"  amber explain                 List every error code with its layer.",
		"  amber explain <code>          Show cause + fix for one code (bare suffix ok).",
		"  amber explain --markdown <p>  Write the error-code table to a standalone reference file.",
		"",
		"Examples:",
		"  amber explain",
		"  amber explain AMBER_E_FEATURE_NO_EVIDENCE",
		"  amber explain feature_no_evidence",
		"  amber explain --markdown docs/ERROR_CODES.md",
	],
	hooks: [
		"Manage the opt-in git pre-commit governance guard.",
		"",
		"Subcommands:",
		"  install [--warn-only] [--force]",
		"        Install a .git/hooks/pre-commit guard. --warn-only never blocks; --force overwrites a foreign hook.",
		"  uninstall   Remove the Amber guard (restores any backed-up hook).",
		"  status      Report whether the guard is installed and its mode.",
		"  check [--warn-only]",
		"        Run the governance checks now (this is what the hook invokes).",
		"",
		"  breadcrumb print [--format json|text]",
		"        Render the per-turn <amber-workflow-state> block (read-only; default json envelope).",
		"  breadcrumb install [--platform claude]",
		"        Opt-in merge of the breadcrumb command into .claude/settings.json hooks.UserPromptSubmit.",
		"  breadcrumb uninstall",
		"        Remove the Amber-managed breadcrumb entry; foreign entries are preserved.",
		"  breadcrumb status",
		"        Report whether the breadcrumb hook is installed (and echo its command).",
		"",
		"The breadcrumb is opt-in and never auto-installed (amber init does not add it).",
		"The hook only reads governance metadata; it never runs project build/test commands.",
		"Bypass once with: AMBER_SKIP_HOOKS=1 git commit ... (breadcrumb print is silent too).",
		"",
		"Examples:",
		"  amber hooks install --target .",
		"  amber hooks status --target .",
		"  amber hooks check --target .",
		"  amber hooks uninstall --target .",
		"  amber hooks breadcrumb print --target . --format text",
		"  amber hooks breadcrumb install --target . --platform claude",
		"  amber hooks breadcrumb status --target .",
	],
	governance: [
		"Create, inspect, and report governance controls for a target repository.",
		"",
		"Subcommands:",
		"  docs         Generate governance documents (CODE_OF_CONDUCT.md, CONTRIBUTING.md, GOVERNANCE.md).",
		"  evidence     Export governance evidence from sessions or tasks.",
		"  policy       Show governance policy (defaults and overrides).",
		"  audit        Generate comprehensive audit report with policy, sessions, and executions.",
		"  readiness    Report local governance readiness for higher-autonomy agent work.",
		"  report       Score the delivery loop and emit structured next actions.",
		"",
		"Examples:",
		"  amber governance docs --target path/to/repo",
		"  amber governance docs --target path/to/repo --json",
		"  amber governance evidence --session <id> --output evidence.md",
		"  amber governance evidence --task <id> --output evidence.md --json",
		"  amber governance policy --target path/to/repo",
		"  amber governance policy --target path/to/repo --json",
		"  amber governance audit --target path/to/repo --output audit.md",
		"  amber governance audit --target path/to/repo --output audit.md --since 2025-01-01",
		"  amber governance audit --target path/to/repo --output audit.md --json",
		"  amber governance readiness --target path/to/repo --json",
		"  amber governance readiness --target path/to/repo --output docs/governance-readiness.md",
		"  amber governance report --target path/to/repo",
		"  amber governance report --target path/to/repo --output docs/governance-report.md --confirm",
	],
	status: [
		"Show a curated one-line overview of repo state: git branch, Amber init status,",
		"install freshness, and scaffold/artifact/wiki drift counts. Read-only, thin",
		"front-door — does NOT duplicate doctor or maintenance inspect.",
		"",
		"Options:",
		"  --target <dir>     Path to the target repository.",
		"  --json             Emit machine-readable JSON.",
		"",
		"Examples:",
		"  amber status --target .",
		"  amber status --target . --json",
	],
	sync: [
		"Detect scaffold and artifact drift between installed files and shipped",
		"templates, and prepare distributed sync transport.",
		"",
		"amber sync (no subcommand): drift report between installed files and",
		"shipped templates. Dry-run by default (no changes made). With --execute,",
		"refreshes stale Amber-owned scaffold files and caches customized/",
		"ambiguous proposals.",
		"",
		"Subcommands:",
		"  envelope <pack|unpack|compat|validate>",
		"        Pack a governed artifact into a sync envelope under",
		"        .amber/sync/envelopes/, or validate/unpack/compat-check one.",
		"  session <run|push|pull|list|replay|conflicts|approve|ledger>",
		"        run: pull (admit + apply) then prepare transport. push: prepare",
		"        transport (report-only by default; the report lists envelopes,",
		"        affected paths, and proposed git operations as structured,",
		"        schema-governed ops — schemas/sync-transport-report.schema.json).",
		"        push --execute --yes: ADR-0020 Stage A (F041) governed local",
		"        commit — git add .amber/sync/envelopes + transport decision",
		"        records, then git commit, behind identity, policy, single-use",
		"        approval, and path-and-state confinement gates; every attempt",
		"        is recorded in the hash-chained transport ledger",
		"        (.amber/sync/transport/ledger.jsonl). git push is NEVER",
		"        executed. approve --reviewer <name>: record the single-use",
		"        transport approval. ledger: verify the transport ledger chain.",
		"        pull/replay: apply envelopes through the admission pipeline;",
		"        version/identity/generation/concurrent-edit refusals are",
		"        recorded in .amber/sync/conflicts.jsonl. list: show envelopes.",
		"        conflicts: show the conflict ledger.",
		"",
		"Options:",
		"  --target <dir>     Path to the target repository.",
		"  --execute          (drift refresh / sync session push) Refresh stale",
		"                     Amber-owned files, or run the governed transport",
		"                     commit (requires --yes + a prior approval).",
		"  --yes              Explicit confirmation for governed mutations",
		"                     (non-interactive invocations fail closed without it).",
		"  --json             Emit machine-readable JSON.",
		"",
		"Examples:",
		"  amber sync --target .",
		"  amber sync --target . --execute",
		"  amber sync session run --target .",
		"  amber sync session push --target .",
		"  amber sync session approve --reviewer <name> --target .",
		"  amber sync session push --execute --yes --target .",
		"  amber sync session ledger --target .",
		"  amber sync session conflicts --target .",
	],
	workflow: [
		"Assess agent-workflow effectiveness across five dimensions, separate from",
		"governance readiness. Read-only by default. See ADR-0008.",
		"",
		"Subcommands:",
		"  assess [--format json|markdown] [--output-dir <path>] [--no-sessions]",
		"        Produce a workflow-effectiveness report. Sessions (amber-native)",
		"        are included by default; --no-sessions emits a repository-only",
		"        baseline. --format json is the default output. --output-dir writes",
		"        the report to a file instead of stdout (assess only).",
		"  findings   (P2) List findings from a prior report.",
		"  plan --report <path> --finding <id> [--dry-run]",
		"        Bridge a finding to a dry-run amber plan draft (review before applying).",
		"  compare    (P3) Compare two reports across schema versions.",
		"",
		"Notes:",
		"  --json has no effect on workflow output; use --format to pick json/markdown.",
		"",
		"Examples:",
		"  amber workflow assess --target . --format json",
		"  amber workflow assess --target . --format markdown --output-dir docs/quality/",
		"  amber workflow assess --target . --no-sessions",
	],
	context: [
		"Govern the context write and load paths (ADR-0009/0010/0015): emit distillation",
		"contracts, judge agent output, verify page health, assemble task-scoped Loadouts,",
		"and report metrics. Amber never calls a model — an agent executes the contract.",
		"",
		"Subcommands:",
		"  request --page <id> [--title <t>] [--source <ref>] [--knowledge-kind <kind>] [--supersedes <id>] [--reason <r>] [--max-words <n>] [--force]",
		"        Scan evidence, bundle hash-bearing sources, write a distillation contract",
		"        to .amber/context/requests/. Sources are mutable by default; refs under",
		"        .amber/ and docs/adr/ are immutable (excerpt-snapshotted).",
		"        --source and --supersedes may repeat. --force supersedes an open request.",
		"  ingest --request <id> --payload <file.json>",
		"        Judge the agent's output: schema, citation completeness, payload-to-request",
		"        binding, request-owned scope, and source freshness. The matching request",
		"        is required for every accepted or no-change outcome.",
		'        A payload of {"outcome":"no-change"} rebases hashes without touching content.',
		"  verify [--json]",
		"        Health-check every page: stale / time-stale / tampered / missing /",
		"        obsolete / orphaned, with AMBER_E_CONTEXT_* codes plus separately",
		"        derived lifecycle, expiry, and assurance.",
		"  list / show --page <id> / delete --page <id>",
		"        Inspect or manage accepted pages. list accepts --knowledge-kind <kind>.",
		"  refresh",
		"        Scan pages for source changes and elapsed ttl: cosmetic changes are",
		"        absorbed silently (raw-only), real changes and expired pages generate",
		"        refresh requests (trigger source-change | ttl-expired).",
		"  feedback --page <id> --verdict <contradicted|confirmed> [--note <text>]",
		"        Record append-only knowledge feedback when an injected page contradicts",
		"        (or still matches) the code. Each contradiction since the page's current",
		"        ingest drops its effective confidence one level; the page is not rewritten.",
		"  stats [--window <n>] [--knowledge-kind <kind>]",
		"        Report over .amber/context/events.jsonl: filter rate, pass rate,",
		"        no-change rate, unknown-block share, assurance, and source density.",
		"        --window considers only the last <n> events (trend regression).",
		"  load --route <id> [--feature <id>] [--budget <n>] [--since <ts>] [--page <id>] [--knowledge-kind <kind>] [--plan <path> --role <implement|review>]",
		"        Assemble a task-scoped Loadout: three target-local Required Artifacts plus",
		"        a freshness-gated, budgeted selection of Context Pages, written to",
		"        .amber/context/loadouts/<route>[-<feature>][--<run>].json.",
		"        With --subject <s> --purpose <p> ([--run <id>]) the F069 firewall",
		"        verdict gates every candidate page: allowed pages cite the covering",
		"        grant (id + snapshot + validUntil), denied pages are excluded with",
		"        reason firewall and the closed deny reason (each denial on the",
		"        trail); without --subject the build is byte-identical and the",
		"        artifact carries no firewall section (visibly not grant-governed).",
		"        --run <id> writes a per-run snapshot; the run's page set survives a later",
		"        build without --run, which the held-out leak check depends on.",
		"        With --plan <path> --role <implement|review> (both required together) every",
		"        knowledge surface the plan's `## Context manifests` names for that role is",
		"        required: exactly one current, healthy page must cover it at or after the",
		"        declared freshness floor, else the build exits",
		"        AMBER_E_CONTEXT_LOADOUT_REQUIRED naming the surface, role, and reason",
		"        (missing | ambiguous | unhealthy | superseded | time-expired | stale-floor)",
		"        and writes no file. A plan-declared required page stays in the required",
		"        tier under --since; ordinary --page pins and other pages keep the delta",
		"        filter. A malformed or empty `freshness:` floor is AMBER_E_INVALID_ARG",
		"        before anything is written.",
		"  preview --route <id> [--feature <id>] [--budget <n>] [--since <ts>] [--page <id>] [--knowledge-kind <kind>] [--plan <path> --role <implement|review>]",
		"        Assemble and print the same Loadout without writing files or events.",
		"        Firewall mode (--subject/--purpose) requires `load` — preview never",
		"        carries the firewall section; it prints the ungoverned shape.",
		"  verify --loadout <file>",
		"        Re-check Required Artifacts and required-tier Pages (path and hash) right",
		"        before the agent loads them; missing, escaped, or changed inputs fail closed.",
		"  projection <status|rebuild>",
		"        Check or rebuild the disposable, hash-bound Context index projection.",
		"  benchmark --fixture <file> [--mode <smoke|full>]",
		"        Run deterministic Loadout quality metrics against a target-local fixture.",
		"  source-adapter --fixture <file> [--enable] [--allow-transcript]",
		"        Produce unaccepted Source Bundle candidates from the local fixture adapter.",
		"        Disabled by default; transcript sources require explicit opt-in and redaction.",
		"  retention [--older-than-days <n>]",
		"        Report age, reachability, lineage protection, and eligibility. Never deletes.",
		"",
		"Examples:",
		"  amber context request --target . --page governed-execution",
		"  amber context ingest --target . --request kd-2026-08-07-a3f1 --payload page.json --confirm",
		"  amber context verify --target . --json",
		"  amber context refresh --target .",
		"  amber context load --target . --route feature-standard --feature F015",
		"  amber context load --target . --route feature-standard --subject worker --purpose review",
		"  amber context verify --target . --loadout .amber/context/loadouts/feature-standard-F015.json",
		"  amber context projection status --target .",
		"  amber context benchmark --target . --fixture fixtures/context-benchmark.json",
		"  amber context source-adapter --target . --fixture fixtures/context-source.json --enable",
		"  amber context retention --target . --older-than-days 90",
		'  amber context feedback --target . --page governed-execution --verdict contradicted --note "page predates the new gate" --yes',
		"  amber context stats --target .",
	],
	memory: [
		"Govern the memory write-back pipeline (Governed Memory Layer): request, ingest,",
		"approve, book, and abandon memory entries, plus a read-only status projection.",
		"Amber never writes knowledge docs itself — humans curate MEMORY.md; Amber registers.",
		"",
		"Subcommands:",
		"  request    Produce a memory request (trigger / conversion / escape-hatch / ratification pre-nomination).",
		"             --trigger <id> cites an open nomination and closes it as answered;",
		"             --skip-trigger <id> records that no entry is warranted (closes it as skipped).",
		"  ingest     Mechanically admit request entries into the registry as proposals (all-or-nothing).",
		"  approve    Human, entry-level approval gate (--entry-id, --decision approve|reject, --reason).",
		"  book       Register a MEMORY.md surface hash and promote booked entries to active.",
		"             --ratify --claim <text> ratifies a human direct edit directly.",
		"  abandon    Explicit human abandon of a request or entry (terminal ledger marker).",
		"  status     Read-only two-section projection (entries / surface).",
		"",
		"Boundary: Amber detects, admits, and registers; humans curate MEMORY.md and approve.",
		"",
		"Examples:",
		"  amber memory status --target . --json",
		"  amber memory approve --target . --entry-id <id> --decision approve",
		"  amber memory abandon --target . --entry <id>",
	],
	projection: [
		"Manage rebuildable read-only projections (ADR-0019 D5; ADR-0012 amendment):",
		"Governance Graph, Governed Knowledge Base, and Visualization Workbench.",
		"Projections are derived from canonical Amber artifacts and are never canonical",
		"authority — rebuild() regenerates from canonical state at any time.",
		"",
		"Subcommands:",
		"  rebuild --type <governance-graph|knowledge-base|visualization-workbench>",
		"        Rebuild from canonical artifacts: context pages (.amber/context/pages/),",
		"        plus committed Canonical Artifact revisions for the Governance Graph.",
		"  status --type <type>  Report projection state: missing, current, or drifted.",
		"  strict-query --scope <node> --checkpoint <sha256> --projection-version 1",
		"        --limit <n> --sort id --depth <0|1> [--cursor <cursor>]",
		"        Strict Governance Graph read: exact scope/checkpoint/version,",
		"        expiring cursor, and stale dependency refusal.",
		"  invalidate --subject <scope> --dependency <type:identity[@revision]> --reason <text>",
		"        Append a scoped staleness receipt; history is never rewritten.",
		"  list                  List all projections and their status.",
		"",
		"Examples:",
		"  amber projection rebuild --type governance-graph --target . --json",
		"  amber projection status --type knowledge-base --target . --json",
	],
	knowledge: [
		"Govern the Knowledge Base lifecycle (ADR-0009 amendment; baseline",
		"Governed Knowledge Base bounded context): admission with provenance",
		"and explicit authorization, immutable reviewable records, freshness,",
		"refresh, retirement, and reuse lineage. Queries are exact-scope and",
		"fail closed.",
		"",
		"Subcommands:",
		"  admit --page <id> --auth <authorization>",
		"        Admit a Knowledge Record from a canonical Context Page.",
		"  list                  List all Knowledge Records.",
		"  status --id <record-id>  Report record freshness (fresh/stale).",
		"  retire --id <record-id> --reason <text>",
		"        Retire a record explicitly.",
		"  query --scope <page-id>  Exact-scope query; unknown scope denied.",
		"  graph                 Emit the deterministic knowledge graph (F059;",
		"        F060 code layer): three layers (decision: adr/artifact;",
		"        knowledge: wiki/memory/architecture; implementation: feature/",
		"        code), six verbs (supersedes, builds-on, references, describes,",
		"        imports, anchors), dead-anchor drift findings.",
		"        Read-only, schema-validated (knowledge-graph.schema.json),",
		"        byte-identical on recompute over an unchanged tree.",
		"  search --query <text> [--limit <n>] [--json]",
		"        Read-time document index (0009): three planes — content",
		"        (substring over the full search surface, binaries skipped by",
		"        NUL-byte detection), path (every file path/name is a key,",
		"        curing file-name-invisibility R07/R08), and lexicon (CONTEXT.md",
		"        terms mechanically derived; _Avoid_ tokens findable but never",
		"        suggestion outputs). Boolean-hit + deterministic byte order;",
		"        zero weights, zero model confidence; fail-closed on empty query.",
		"  context-manifest      Render the context-page manifest and validate it against the committed census.",
		"  context-sync [--refresh]",
		"        Idempotently drive context request/ingest/verify for the manifest and rebuild",
		"        the knowledge-base projection. Existing unmanaged pages are never overwritten.",
		"  context-review-sample [--limit <n>] [--output <file>]",
		"        Emit a bounded ADR/wiki/architecture sample with source hashes, page ids,",
		"        verification verdicts, and excerpts for the mandatory HITL checkpoint.",
		"",
		"Examples:",
		"  amber knowledge admit --page p1 --auth human-approve --target . --json",
		"  amber knowledge status --id <record-id> --target . --json",
		"  amber knowledge graph --target . --json",
	],
	phase: [
		"Manage Phase 0-4 gate evidence, promotion, and rollback (#168).",
		"Each phase gate requires complete deterministic evidence; promotion",
		"requires explicit authorization; rollback requires a checkpoint",
		"(destructive rollback is impossible) and records append-only lineage.",
		"",
		"Subcommands:",
		"  evidence --phase <phase-0..phase-4>  Show the gate evidence.",
		"  validate --phase <phase>  Check evidence completeness.",
		"  promote --phase <phase> --auth <authorization>",
		"        Promote with complete evidence + explicit authorization.",
		"  rollback --phase <phase> --checkpoint <id> [--reason <text>]",
		"        Roll back to a checkpoint (never destructive).",
		"  transitions              List append-only lineage.",
		"  invariants               Check invariant non-regression.",
		"",
		"Examples:",
		"  amber phase validate --phase phase-0 --target . --json",
		"  amber phase promote --phase phase-0 --auth human-approve --target . --json",
	],
	artifact: [
		"Admit and read Canonical Planning Artifacts (F049; ADR-0023).",
		"Each revision binds a human-readable Artifact Body to a",
		"machine-actionable Envelope in one atomic admission, settled through",
		"durable prepared/committed/aborted journal records. Only committed",
		"revisions are visible; history is append-only and immutable — there",
		"is no in-place mutation path for a committed revision.",
		"",
		"Registered Artifact Types (closed registry): intent, spec, plan,",
		"decision, gate, policy, eval, eval-result, eval-set. intent, spec, and plan",
		"each have a closed lifecycle of",
		"named transitions — intent: draft -> accepted via --transition",
		"accept; spec/plan: draft -> approved via --transition approve. A",
		"transition is admitted as a new revision (superseding the head); it",
		"never mutates a committed revision. A decision records an",
		"authority act by a Principal (F050): its lifecycle is a single",
		"recorded state (no transitions — an amended Decision is a new",
		"revision of the same identity, admitted fresh), and every Decision",
		"revision binds the acting Principal, verified against the",
		"Principal registry at admission time (amber principal). A gate is a",
		"Gate Contract (F050 #228): draft -> active via --transition",
		"activate, active -> retired via --transition retire; its",
		"machine-actionable content rides the extensions carrier under the",
		"gate namespace (--extension gate.require=...), and `amber gate",
		"evaluate` is that content's deterministic consumer. A policy is a",
		"Policy Contract (F050 #230): draft -> active via --transition",
		"activate, active -> retired via --transition retire; its",
		"deny-wins content rides under extensions.policy and `amber policy",
		"evaluate` is that content's strict-consumption consumer. Eval",
		"definitions use the same draft -> active -> retired lifecycle under",
		"the eval type; eval-result artifacts are recorded immutable suite",
		"outcomes produced by `amber eval admit` and then referenced by normal",
		"replayable Evidence receipts. Eval-set artifacts are held-out",
		"evaluation content (R-ET-4.1) with the same draft -> active ->",
		"retired lifecycle.",
		"",
		"Typed Trace lineage (versioned registry: refines, realizes,",
		"supersedes, decides): a Spec must refine exactly one accepted Intent",
		"revision and a Plan must realize exactly one approved Spec revision",
		"(required planning lineage; a Plan cannot realize an Intent",
		"directly — the omitted-Spec policy). A generic or unregistered",
		"relation cannot satisfy required lineage, and Traces crossing",
		"scope boundaries are rejected. A Decision must decide exactly one",
		"committed revision of a registered type: the decides Trace",
		"qualifies for any registered target type, so it DECLARES the type",
		"itself — --trace decides:<targetType>:<identity>[@<revision>].",
		"",
		"Every read is a verification read: show and list replay the settlement",
		"journal, sweep both halves of every committed pair, cross-check the",
		"committed record's content hash, and walk the trace graph for cycles.",
		"Tampered state fails closed with stable corruption codes instead of",
		"being served; one corrupt artifact fails the whole listing. A crashed",
		"admission (dangling prepared record) is settled deterministically as",
		"aborted — journal-only recovery that never rewrites a Body or Envelope",
		"and stays invisible to reads.",
		"",
		"Subcommands:",
		"  admit --id <identity> --body <markdown>",
		"        Admit a new revision; returns the admission receipt.",
		"        --type <intent|spec|plan|decision|gate> selects the Artifact Type",
		"        (default intent). --expected-head <n> (or --supersedes-revision <n>)",
		"        declares the compare-and-swap precondition: admission fails",
		"        closed as a conflict when the head moved, so concurrent",
		"        editors cannot overwrite or duplicate a committed revision.",
		"        An exact duplicate retry (same Body, provenance, and expected",
		"        head) returns the original receipt with no new revision; the",
		"        same Body with different envelope content fails closed as an",
		"        idempotency conflict. --idempotency-key <key> is optional",
		"        retry metadata — reusing a key with different content fails",
		"        closed; keys never determine artifact identity.",
		"        --transition <name> applies a registered lifecycle transition",
		"        (the new revision carries the target state).",
		"        --trace <type>:<identity>[@<revision>] declares a typed Trace",
		"        (repeatable); the target type is derived from the registered",
		"        Trace contract, and the revision defaults to the target's",
		"        current committed head. A Trace whose contract cannot derive",
		"        the target type (decides) declares it instead:",
		"        --trace decides:<targetType>:<identity>[@<revision>].",
		"        --scope <tag> is an optional confinement tag — Traces are",
		"        confined to one scope.",
		"        --extension <ns>.<key>=<value> carries opaque extension data",
		"        in the Envelope's reserved extensions carrier (repeatable);",
		"        the value is JSON when it parses and a verbatim string",
		"        otherwise, the namespace/key split is on the first dot, and",
		"        a namespace or key shadowing a core Envelope field fails",
		"        closed as an extension collision.",
		"        --decision-kind <acceptance|approval|review> and --principal",
		"        <id> bind a Decision admission (required for --type decision,",
		"        rejected for every other type): the Principal is verified",
		"        against the registry — registered, unrevoked, inside its",
		"        validity window — and snapshotted into the Envelope. An",
		"        acceptance or approval Decision is a human-only authority",
		"        slot: binding a service Principal fails closed, and only a",
		"        review Decision may be carried by a service identity.",
		"  show --id <identity> [--type <type>] [--revision <n>]",
		"        Show a committed revision (verification read: fails closed on",
		"        corrupt settlement, an orphaned pair half, or a cyclic trace).",
		"  list                  List committed artifacts (current revision",
		"        each; a verification read of the whole store — one corrupt",
		"        artifact fails the listing).",
		"",
		"Examples:",
		'  amber artifact admit --id intent/login-bug --body "# Intent: login bug" --target . --json',
		'  amber artifact admit --id intent/login-bug --body "..." --expected-head 1 --transition accept --target .',
		'  amber artifact admit --type spec --id spec/login-spec --body "..." --trace refines:intent/login-bug --target . --json',
		'  amber artifact admit --type plan --id plan/login-plan --body "..." --trace realizes:spec/login-spec --target . --json',
		'  amber artifact admit --id intent/login-bug --body "..." --extension acme.ticket=INT-42 --target . --json',
		'  amber artifact admit --type decision --id decision/login-accepted --body "..." --decision-kind acceptance --principal alice@example.com --trace decides:spec:spec/login-spec --target . --json',
		'  amber artifact admit --type gate --id gate/login-gate --body "# Gate: login readiness" --extension gate.require=\'[{"evidenceType":"spec/login@2","assurance":"observed","threshold":{"value":80,"comparator":"ge"}}]\' --extension gate.owners=\'["alice@example.com"]\' --target . --json',
		"  amber artifact show --id intent/login-bug --revision 1 --target . --json",
		"  amber artifact list --target . --json",
	],
	principal: [
		"Register, inspect, and revoke Principals — the humans and service",
		"identities that can act with authority in this repository (F050).",
		"Every Decision artifact (amber artifact admit --type decision) binds",
		"its acting Principal, verified against this registry at admission",
		"time: registered, unrevoked, and inside its validity window.",
		"",
		"The registry is governed state, not incidental metadata: an",
		"append-only event ledger under .amber/principals/ (registered and",
		"revoked events; no in-place mutation path) protected by a",
		"tamper-evident hash chain (each event binds the previous event's",
		"hash; a fold over an edited ledger fails closed as corruption),",
		"serialized by a short-lived registry write lock (a second writer",
		"in flight fails closed as AMBER_E_PRINCIPAL_REGISTRY_LOCK; a",
		"lock older than 30 s is reclaimed as stale), fail-closed on",
		"corruption and on schema versions this reader does not support,",
		"with a size ceiling (AMBER_PRINCIPAL_MAX_REGISTRY_BYTES; default",
		"1 MiB; an append that would exceed it is refused before any",
		"durable state is touched). A principal id is registered at most",
		"once and revocation is terminal — a revoked id cannot be",
		"re-registered (revocation would otherwise be laundersable).",
		"",
		"Subcommands:",
		"  register --id <id> --kind <human|service>",
		"        Register a Principal. --role, --membership, --capability,",
		"        --scope, --issuer, and the validity window",
		"        --valid-from/--valid-to (ISO-8601 with an explicit zone;",
		"        half-open [from, to)) are optional qualifications; the",
		"        window is evaluated against the admission-time clock when",
		"        a Decision binds the Principal.",
		"  show --id <id>        Show one Principal's record and current",
		"        status: active | revoked | expired | not-yet-valid.",
		"  list                  List every registered Principal with its",
		"        status, in first-registration order.",
		"  revoke --id <id> [--reason <text>]",
		"        Revoke a Principal terminally. A revoked Principal can no",
		"        longer bind new Decisions; already-committed Decisions",
		"        keep their recorded Principal snapshots.",
		"",
		"Examples:",
		"  amber principal register --target . --id alice@example.com --kind human --role tech-lead --scope team-a --json",
		"  amber principal register --target . --id ci-bot --kind service --capability deploy --valid-to 2027-01-01T00:00:00Z --json",
		"  amber principal show --target . --id alice@example.com --json",
		"  amber principal list --target . --json",
		'  amber principal revoke --target . --id ci-bot --reason "rotated credentials" --json',
	],
	eval: [
		"Run deterministic instruction-surface Evals (F050 Evidence; F058).",
		"Version 2 contains four Evals: MCP tool descriptions, QA contract-surface",
		"model independence, the Context quote boundary, and breadcrumb authenticity.",
		"`eval run` is report-only; `eval admit` is the explicit F050 admission path",
		"that writes canonical Eval definition/result artifacts and a replayable",
		"Evidence receipt. Eval is not Approval and cannot widen execution authority.",
		"",
		"Subcommands:",
		"  run [--suite instruction-surface]  Replay the suite against --target.",
		"        Exit 0 when every Eval passes; exit 1 when any Eval has findings.",
		"  admit --producer <principal>  Admit the suite definition/result artifacts",
		"        and record replayable Evidence through the normal receipt ledger.",
		"        Optional: --definition-id, --outcome-id, --evidence-id, --subject.",
		"  list                  List registered Eval identities in the suite.",
		"  show --id <evalId>    Show one Eval definition.",
		"",
		"Examples:",
		"  amber eval run --target . --json",
		"  amber eval admit --target . --producer ci-runner --evidence-id evidence/eval-run --yes --json",
		"  amber eval list --target .",
		"  amber eval show --id eval.instruction-surface.mcp-tool-description --target .",
	],
	evidence: [
		"Record and independently verify Evidence receipts, each binding the",
		"four-level Assurance contract (F050): unavailable | observed |",
		"replayable | verified. A receipt records what actually ran — identity,",
		"producer (a registry-verified Principal snapshot), scope, subject,",
		"inputs, tools, environment, time, status, and outputs — so a reviewer",
		"can assess the claim, not just consume it.",
		"",
		"The ledger is governed state, not incidental output: an append-only",
		"event ledger under .amber/evidence/ (recorded and verified events; no",
		"in-place mutation path) protected by a tamper-evident hash chain (a",
		"fold over an edited ledger fails closed as corruption), serialized by",
		"a short-lived write lock (a second writer in flight fails closed as",
		"AMBER_E_EVIDENCE_REGISTRY_LOCK; a lock older than 30 s is reclaimed",
		"as stale), with a size ceiling (AMBER_EVIDENCE_MAX_REGISTRY_BYTES;",
		"default 1 MiB; an append that would exceed it is refused before any",
		"durable state is touched).",
		"",
		'A claim can never impersonate verification: "verified" is not',
		"recordable (AMBER_E_EVIDENCE_ASSURANCE_FORBIDDEN), only an",
		"independent registered Principal — one whose id differs from the",
		"producer's — can append a verification event, and a producer naming",
		"itself as verifier fails closed (AMBER_E_EVIDENCE_SELF_VERIFICATION).",
		"A replayable receipt must name what it replayed via --replay-of",
		"(deterministic replay provenance; AMBER_E_EVIDENCE_REPLAY_OF_CONFLICT",
		"otherwise). Effective assurance and the verifier list are derived at",
		"read time — a later verification changes what a read returns without",
		"rewriting any event. An evidence id is recorded exactly once; a re-run",
		"is a new receipt.",
		"",
		"Subcommands:",
		"  record --id <id> --producer <principal> --assurance <level> --subject <what>",
		"        Record one receipt. --scope, --input, --tool, --env <key=value>,",
		"        --outputs, --status <pass|fail> (required — the receipt states",
		"        its run outcome explicitly), and --replay-of (required for",
		"        replayable, forbidden otherwise) qualify it.",
		"  verify --id <id> --verifier <principal>",
		"        Append one independent verification event; promotes the",
		"        effective assurance to verified. A verification is recorded",
		"        exactly once per verifier (AMBER_E_EVIDENCE_ALREADY_VERIFIED).",
		"  show --id <id>        Show one derived record (effective assurance,",
		"        verifiers).",
		"  list                  List every derived record in first-recorded",
		"        order.",
		"",
		"Examples:",
		"  amber evidence record --target . --id evidence/run-42 --producer ci-runner --assurance replayable --replay-of eval.instruction-surface --subject eval.instruction-surface --status pass --tool node --env os=linux --outputs 'all evals pass' --json",
		"  amber evidence verify --target . --id evidence/run-42 --verifier reviewer-alice --json",
		"  amber evidence show --target . --id evidence/run-42 --json",
		"  amber evidence list --target . --json",
	],
	approval: [
		"Grant, revoke, consume, and inspect Approvals — the human",
		"authorizations a Decision settles under (F050): scoped, expiring,",
		"revocable, and single-use. One authorization can never be replayed.",
		"",
		"The registry is governed state, not incidental metadata: an",
		"append-only event ledger under .amber/approvals/ (granted, revoked,",
		"and consumed events; no in-place mutation path) protected by a",
		"tamper-evident hash chain (a fold over an edited ledger fails closed",
		"as corruption), serialized by a short-lived write lock (a second",
		"writer in flight fails closed as AMBER_E_APPROVAL_REGISTRY_LOCK; a",
		"lock older than 30 s is reclaimed as stale), fail-closed on",
		"corruption and on schema versions this reader does not support, with",
		"a size ceiling (AMBER_APPROVAL_MAX_REGISTRY_BYTES; default 1 MiB; an",
		"append that would exceed it is refused before any durable state is",
		"touched).",
		"",
		"An Approval is a human-only authorization slot: the approver (and the",
		"revoker) are verified against the Principal registry — registered,",
		"unrevoked, inside their validity window — and must be human; the",
		"verified snapshot is frozen into the event. The validity window is",
		"half-open [validAt, validUntil) under a recorded clock source and the",
		"no-tolerance skew policy: at exactly validUntil the authorization is",
		"already expired. validAt (when the window opens) and recordedAt (when",
		"the record was written) are stored as distinct fields.",
		"",
		"Consumption is atomic with the authorized Decision's settlement: the",
		"consume writer admits one Decision artifact (decisionKind approval,",
		"principal = the approval's frozen approver) and appends the consumed",
		"event binding that Decision's identity and revision — if the",
		"admission fails, no consumed event is written and the authorization",
		"stays unconsumed. A second consumer (racing or serial) fails closed",
		"as AMBER_E_APPROVAL_ALREADY_CONSUMED; consumption is terminal, so a",
		"consumed approval can no longer be revoked. When the approval carries",
		"a scope, the Decision is admitted with that same scope. Derived status",
		"(granted | revoked | consumed | expired) is computed at read time,",
		"never stored.",
		"",
		"Subcommands:",
		"  grant --id <id> --approver <human-principal> --subject <what>",
		"        Grant one authorization. --valid-until <iso> is the required",
		"        expiry instant (ISO-8601; a date-time must carry an explicit",
		"        zone); --scope <tag> is an optional confinement tag.",
		"  revoke --id <id> --revoker <human-principal>",
		"        Revoke terminally (revocation is a human act; history is",
		"        never rewritten).",
		"  consume --id <id> --decision-identity <identity> --body <markdown>",
		"        Settle the authorization as one approval Decision.",
		"        --trace decides:<type>:<identity> names the artifact revision",
		"        the Decision decides (the Decision admission's required",
		"        lineage); --scope must match the approval's scope when it",
		"        carries one.",
		"  show --id <id>        Show one derived record (status, decision",
		"        binding when consumed).",
		"  list                  List every derived record in grant order.",
		"Confirmation proof (issue #340): grant and consume require a human",
		"confirmation before any ledger write. In an interactive terminal",
		"answer the y/N prompt; everywhere else pass --yes to record a flag",
		"confirmation. Without either, the writer is refused loudly as",
		"AMBER_E_APPROVAL_CONFIRMATION_REQUIRED and nothing is written. The",
		"collected proof is recorded on the ledger event as",
		'confirmation.method ("flag (--yes)" or "user (interactive)").',
		"",
		"Examples:",
		"  amber approval grant --target . --id approval/login-42 --approver alice@example.com --subject spec/login@2 --valid-until 2027-01-31 --scope team-a --yes --json",
		"  amber approval consume --target . --id approval/login-42 --decision-identity decision/login-approved --body 'Approved after review.' --trace decides:spec:spec/login --yes --json",
		"  amber approval revoke --target . --id approval/login-42 --revoker alice@example.com --json",
		"  amber approval show --target . --id approval/login-42 --json",
		"  amber approval list --target . --json",
	],
	gate: [
		"Evaluate Gates and inspect their immutable outcomes (F050): the",
		"reviewable contracts admission is decided against — never hidden",
		"weights or model confidence.",
		"",
		"The legacy plan gate is still here: `amber gate --plan <path>",
		"[--confirm]` validates that a plan is tied to feature state and has",
		"user confirmation, or confirms it — a bare `amber gate` with no",
		"evaluate/show/list action routes there unchanged.",
		"",
		"A Gate Contract is a canonical artifact of the registered `gate` type,",
		"admitted through the existing artifact surface: `amber artifact admit",
		"--type gate ... --extension gate.require='[...]'`. Its machine-actionable",
		"content rides the Envelope's extensions carrier under the `gate`",
		"namespace: gate.require (required — a non-empty array of requirement",
		"objects { evidenceType, subject?, assurance?, threshold?, maxAgeMs? }),",
		"gate.anyOf (bounded explicit alternatives: at most 8 sets of at most 8",
		"entries), gate.owners, gate.expires, gate.dependsOn,",
		'gate.maxEvidenceAgeMs, and gate.failBehavior (v1 is deny-only: "deny").',
		"The gate lifecycle is draft -> active via --transition activate,",
		"active -> retired via --transition retire. The evaluator is the",
		"contract's first shape consumer: a malformed contract fails closed",
		"with AMBER_E_GATE_CONTRACT_INVALID (or",
		"AMBER_E_GATE_UNSUPPORTED_COMPARATOR /",
		"AMBER_E_GATE_FAIL_BEHAVIOR_UNSUPPORTED for those specific verdicts).",
		"",
		"Evaluation is deterministic: allOf over gate.require plus bounded",
		"explicit anyOf (>=1 alternative set fully satisfied when anyOf is",
		"declared). A requirement is satisfied only by an Evidence receipt",
		"that joins on the receipt's subject (the requirement's evidenceType,",
		"scoped to the evaluation subject or the requirement's own subject",
		"override), passed (status pass), at or above the required Assurance",
		"level (unavailable < observed < replayable < verified), fresh at the",
		"evaluation clock (age <= maxAgeMs — the requirement's maxAgeMs, else",
		"the gate's maxEvidenceAgeMs; no bound means always fresh), and — when",
		"a threshold is declared — whose LAST output parses and compares true",
		"under the registered comparator (numeric: eq/ne/lt/le/gt/ge over a",
		"strict base-10 decimal string; string: eq/ne/contains exact;",
		'version ordering: lt/le/gt/ge dot-numeric, where "1.2" < "1.10";',
		'eq/ne on string values are exact, so "1.2" != "1.2.0"). An',
		"expired gate (gate.expires at or before the clock, no-tolerance)",
		"refuses to run: AMBER_E_GATE_EXPIRED, no outcome appended.",
		"",
		"Every completed evaluation appends one immutable `evaluated` event to",
		"the hash-chained outcome ledger under .amber/gates/outcomes.jsonl —",
		"a pass is never silently revised, and a fail is recorded (verdict",
		'"fail") rather than dropped: the record IS the audit trail. An',
		"in-place edit breaks the chain and fails every read closed as",
		"AMBER_E_GATE_OUTCOME_REGISTRY_CORRUPT. The ledger is serialized by a",
		"short-lived write lock (AMBER_E_GATE_OUTCOME_REGISTRY_LOCK; a lock",
		"older than 30 s is reclaimed as stale) with a size ceiling",
		"(AMBER_GATE_MAX_OUTCOME_BYTES, default 1 MiB). Every outcome records",
		'its clock source ("injected" with --now, "system" otherwise) and',
		"the fixed skew policy no-tolerance.",
		"",
		"Subcommands:",
		"  evaluate --gate <identity> --subject <subject>",
		"        Evaluate one gate against the recorded Evidence and append",
		"        the outcome. --revision <n> selects the committed gate",
		"        revision (default: the current committed head); --now <iso>",
		"        injects the evaluation clock. A FAIL verdict is a completed",
		"        evaluation, not a command error: the outcome is appended and",
		"        returned with exit code 0.",
		"  show --index <n> | --gate <identity> [--subject <subject>]",
		"        Show one outcome record: by 0-based ledger line (--index),",
		"        or the latest matching --gate (narrowed by --subject).",
		"  list [--gate <identity>] [--subject <subject>] [--verdict <pass|fail>]",
		"        List outcome records in append order, optionally filtered.",
		"",
		"Examples:",
		"  amber gate evaluate --target . --gate gate/login-gate --subject spec/login@2 --json",
		"  amber gate evaluate --target . --gate gate/login-gate --subject spec/login@2 --revision 2 --now 2027-01-31T09:00:00Z --json",
		"  amber gate show --target . --index 0 --json",
		"  amber gate list --target . --gate gate/login-gate --verdict fail --json",
	],
	policy: [
		"Evaluate deny-wins Policy Contracts and inspect immutable Policy Outcomes (F050).",
		"Policy Contracts are canonical artifacts of type `policy`; their machine-actionable",
		"content rides the Envelope extensions carrier under the `policy` namespace.",
		"Strict consumption requires org and tenant policies, with optional repo/play/gate",
		"layers. Lower layers can only tighten the stack: deny rules accumulate,",
		"separation of duties cannot be relaxed, unsupported allow/relax keys fail",
		"closed, and delegations may only be declared by org/tenant policy within",
		"the delegator Principal's own capability and scope.",
		"",
		"Subcommands:",
		"  evaluate --org-policy <id> --tenant-policy <id> --subject <subject>",
		"        --submitter <principal> --capability <capability> --approval <id>",
		"        --gate-outcome-index <n> [--repo-policy <id>] [--play-policy <id>]",
		"        [--gate-policy <id>] [--delegator <principal>] [--now <iso>]",
		"        Resolve the policy stack, consumed Approval, passing Gate Outcome,",
		"        Evidence actors, and optional direct delegation, then append a",
		"        pass/deny Policy Outcome.",
		"  show --index <n>",
		"        Show one Policy Outcome by its 0-based ledger line.",
		"  list [--subject <subject>] [--submitter <principal>]",
		"        [--capability <capability>] [--verdict <pass|deny>]",
		"        List Policy Outcomes in append order, optionally filtered.",
		"",
		"Examples:",
		"  amber policy evaluate --target . --org-policy policy/org --tenant-policy policy/tenant --repo-policy policy/repo --gate-policy policy/login --subject spec/login@2 --submitter dev@example.com --capability release --approval approval/login-42 --gate-outcome-index 0 --json",
		"  amber policy show --target . --index 0 --json",
		"  amber policy list --target . --verdict deny --json",
	],
	adapter: [
		"Register read-only Adapters, record immutable read receipts, and prepare migration candidates (F051).",
		"Adapters declare source owner, supported record types/versions, exact scope,",
		"identity mapping, freshness, and read-only permissions. Pre-Cutover reads",
		"never mutate Canonical Artifacts; migration candidates become normal Artifact admission payloads",
		"and receipts record fresh/stale/unavailable/conflict/unmapped with exact source bytes/digest.",
		"Shadow comparison writes bounded coverage receipts with source and target hashes.",
		"Cutover is a separate human Decision scoped by artifact type, scope, and generation,",
		"bound to resolved comparison evidence, a registered human owner's independent",
		"confirmation, and rollback evidence naming a recorded Evidence receipt;",
		"post-cutover source divergence appends a Finding and degrades reads and",
		"migration candidates.",
		"",
		"Subcommands:",
		"  register --id <id> --adapter-owner <owner> --record-type <type>",
		"        --record-version <v> --scope <scope> --identity-map <strategy>",
		"        --freshness-ms <n> [--allow-path <prefix>] [--adapter-version <v>]",
		"  read --id <id> --source <path> --record-id <id> [--record-type <type>] [--record-version <v>] [--expected-source-hash <hash>] [--scope <scope>]",
		"  candidate --id <id> --source <path> --record-id <id> [--record-type <type>] [--record-version <v>] [--expected-source-hash <hash>] [--scope <scope>]",
		"  compare --id <id> --fixture <json> [--scope <scope>]",
		"  comparisons [--id <adapter-id>] [--scope <scope>]",
		"  cutover --id <id> --cutover-id <id> --artifact-type <type> --generation <gen>",
		"        --comparison-index <n> --decision-identity <identity> --revision <n>",
		"        --confirmed-by <owner> --rollback-evidence <ref> [--scope <scope>]",
		"  rollback --cutover-id <id> --decision-identity <identity> --revision <n>",
		"        --confirmed-by <owner> --evidence <ref>",
		"  cutovers [--id <adapter-id>] [--scope <scope>]",
		"  show --id <id>",
		"  list",
		"  receipts [--id <adapter-id>]",
		"",
		"Examples:",
		"  amber adapter register --target . --id adapter/legacy --adapter-owner legacy-team --record-type legacy-ticket --record-version v1 --scope F051 --identity-map path --freshness-ms 86400000 --allow-path legacy --json",
		"  amber adapter read --target . --id adapter/legacy --source legacy/item.json --record-id legacy-1 --record-version v1 --json",
		"  amber adapter candidate --target . --id adapter/legacy --source legacy/item.json --record-id legacy-1 --record-version v1 --json",
		"  amber adapter compare --target . --id adapter/legacy --fixture fixtures/adapter-shadow.json --json",
		"  amber adapter cutover --target . --id adapter/legacy --cutover-id cutover/legacy-gen-1 --artifact-type intent --generation gen-1 --comparison-index 0 --decision-identity decision/cutover-legacy --revision 1 --confirmed-by legacy-team --rollback-evidence evidence/rollback-plan --json",
	],
	runner: [
		"Register controlled Runners, their closed operation capabilities, and governed",
		"execution requests (F052). A Runner is an EXTERNAL executor identity: id, version,",
		"integrity digest, owner, and closed capabilities (declared effects, path scope",
		"shape, timeout bound, credential requirement, rollback declaration) — never",
		"command text, and Amber never spawns anything (ADR-0022). Registration is a",
		"human-approved governance mutation binding a single-use committed human Decision;",
		"unknown runner, version drift, and integrity mismatch fail closed. A request is",
		"the closed declaration of one intended execution: risk derives from capability",
		"facts through a versioned pinned policy (callers carry no risk field), semantic",
		"refusals are recorded as immutable denied events, and authorization consumes a",
		"single-use F050 Approval whose subject binds exactly one requestHash and",
		"environment (runner-request:<environment>:<requestHash>). Versioned environment",
		"profiles gate admission: development requires an isolated scope, staging admits",
		"allowlisted deploy/rollback only with rollback rehearsal Evidence, production",
		"grants preparation/diagnosis/runbook.* only; credentials are opaque short-lived",
		"handles (never secret values), and the rehearsing party cannot approve its own",
		"rehearsal. Execution settles durably: prepare binds one registered executor to",
		"one authorized request, the external Runner submits one result receipt, and",
		"Amber derives the outcome (attempted|timed-out|failed|committed|rolled-back) —",
		"non-zero exit, signal, timeout, and scope escape fail explicitly, and sandbox",
		"assurance, credential assurance, and result integrity stay separate fields.",
		"",
		"Subcommands:",
		"  register --id <id> --runner-version <v> --integrity <sha256:...>",
		"        --runner-owner <owner> --decision-identity <identity> --revision <n>",
		"  capability --id <runner-id> --runner-version <v> --capability <name>",
		"        --capability-version <v>",
		"        --effect <effect> [--effect <effect> ...] [--path-prefix <prefix> ...]",
		"        --timeout-ms <n> --credential <none|scoped> --rollback <declaration>",
		"        --decision-identity <identity> --revision <n>",
		"  request --id <runner-id> --runner-version <v> --capability <name>",
		"        --capability-version <v> --repository <repo> --path <path> [--path <path> ...]",
		"        --environment <development|staging|production> [--scope <scope>]",
		"        [--input-hash <sha256:...> ...] --timeout-ms <n> --effect <effect> [...]",
		"        --credential <none|scoped> [--credential-handle <id> --credential-purpose <p>",
		"        --credential-scope <s> --credential-expires <iso>] [--rehearsal <evidence-id>]",
		"        --rollback <declaration>",
		"  authorize --request-hash <sha256:...> --approval <id>",
		"        --decision-identity <identity> --body <markdown> [--trace decides:<type>:<identity>]",
		"        [--scope <scope>]",
		"  requests [--environment <env>] [--status <requested|authorized|denied>]",
		"  prepare --request-hash <sha256:...> --id <runner-id> --runner-version <v>",
		"        --integrity <sha256:...>",
		"  settle --request-hash <sha256:...> --receipt <json-file>",
		"  abort --request-hash <sha256:...> --reason <text>",
		"  rolled-back --request-hash <sha256:...> --evidence <evidence-id> --reason <text>",
		"  executions [--status <attempted|timed-out|failed|committed|rolled-back>]",
		"  show --id <id>",
		"  list",
		"",
		"Examples:",
		"  amber runner register --target . --id runner/ci --runner-version 1.0.0 --integrity sha256:<64-hex> --runner-owner platform-team --decision-identity decision/runner-ci --revision 1 --json",
		"  amber runner capability --target . --id runner/ci --runner-version 1.0.0 --capability deploy.staging-web --capability-version 1 --effect deploy --path-prefix deploy/staging --timeout-ms 600000 --credential scoped --rollback runbook/staging-rollback --decision-identity decision/cap-deploy --revision 1 --json",
		"  amber runner request --target . --id runner/ci --runner-version 1.0.0 --capability deploy.staging-web --capability-version 1 --repository repo/main --path deploy/staging/web --environment staging --timeout-ms 300000 --effect deploy --credential scoped --rollback runbook/staging-rollback --json",
		'  amber runner authorize --target . --request-hash sha256:<64-hex> --approval approval/deploy-42 --decision-identity decision/deploy-42 --body "# Authorize" --trace decides:intent:intent/deploy --json',
		"  amber runner show --target . --id runner/ci --json",
	],
	release: [
		"Prepare governed release candidates (F053 T1).",
		"A candidate immutably binds one exact Change (commit + committed Artifact",
		"revisions), recorded Evidence, per-axis Review findings (logic, security,",
		"spec compliance — Evidence references, never approvals), the target",
		"environment, a versioned release Policy artifact, one registered F052",
		"Runner capability pin, the credentials class, and a rollback plan into a",
		"canonical releaseHash. Preparation is a governance write: it never deploys",
		"and touches no git state; any drift invalidates downstream authorization.",
		"",
		"Subcommands:",
		"  prepare --id <release-id> --commit <40-hex> --change-artifact <type>:<identity>@<rev>",
		"        [--change-artifact ...] --evidence-item <evidence-id> [--evidence-item ...]",
		"        --review-logic <evidence-id> --review-security <evidence-id>",
		"        --review-spec <evidence-id> --environment <development|staging|production>",
		"        --release-policy <identity>@<rev> --runner <runner-id> --runner-version <v>",
		"        --capability <name> --capability-version <v> --credential <none|scoped>",
		"        --rollback <evidence-id>",
		"  authorize --id <release-id>",
		"        staging: --approval <id> --decision-identity <identity> --body <markdown>",
		"        [--trace decides:<type>:<identity>] [--scope <scope>] --rehearsal <evidence-id>",
		"        production: --branch-protection <evidence-id> --code-owner <identity>@<rev>",
		"        --release-manager <identity>@<rev> --release-gate-index <n>",
		"        --environment-gate-index <n>",
		"  deploy --id <release-id> --request-hash <sha256:...>",
		"  rollback --id <release-id> --request-hash <sha256:...>",
		"  transactions [--id <release-id>]",
		"  status --id <release-id>",
		"  receipts --id <release-id>",
		"  show --id <release-id>",
		"  list [--environment <env>]",
		"",
		"Examples:",
		"  amber release prepare --target . --id release/web-42 --commit <40-hex> --change-artifact spec:spec/login@2 --evidence-item evidence/test-run --review-logic evidence/review-logic --review-security evidence/review-security --review-spec evidence/review-spec --environment staging --release-policy policy/release@1 --runner runner/ci --runner-version 1.0.0 --capability deploy.staging-web --capability-version 1 --credential scoped --rollback evidence/rollback-plan --json",
		"  amber release show --target . --id release/web-42 --json",
	],
	maintain: [
		"Register Control Band detectors, record deterministic Findings, derive",
		"and triage Trigger Proposals, complete fixes, and roll up (F054 T1-T4).",
		"A detector is a versioned, model-independent Control Band definition —",
		"metric, source, numeric baseline, closed comparator rules (ge|gt|le|lt,",
		"last matching rule wins), evaluation window, scope, cooldown, observation",
		"ceiling, and the one permitted output type (finding) — registered as a",
		"human-approved governance mutation behind a single-use committed Decision.",
		"`detect` is target-read-only: it evaluates one declared observation",
		"fixture against the registered definition; an in-band verdict appends",
		"nothing, and an out-of-band verdict appends one immutable Finding",
		"carrying the detector version, input and baseline hashes, the tier",
		"verdict, and a stable fingerprint (subject + rule version + scope +",
		"window). `propose` derives one immutable Trigger Proposal from one",
		"recorded Finding — never from caller input, structurally never a",
		"canonical artifact: repeats inside the detector's cooldown append the",
		"Finding onto the open proposal instead of duplicating it, and outside",
		"cooldown the open proposal must be triaged before a new one may open.",
		"`triage` binds one open proposal to one committed human Decision under",
		"the closed vocabulary fix|schedule|dismiss: schedule and dismiss",
		"preserve their reasons and close the proposal reviewably, and only fix",
		"returns a CANDIDATE Intent admission payload that must still pass the",
		"normal canonical artifact surface — nothing is auto-admitted. Triage",
		"Decisions are single-use across the maintain ledgers. Staleness is",
		"derived at read time, never edited: findings and proposals read stale",
		"when a newer detector version registers or a later observation",
		"re-presents the fingerprint with different input. `complete` binds a",
		"fix-triaged proposal to committed intent + eval + eval-result pins",
		"(unresolved references refuse), so a shipped fix becomes a regression",
		"signal. `rollup` aggregates counts by tier, status, and staleness",
		"within a declared --limit and marks truncation explicitly. All ledgers",
		"are hash-chained and fail every read closed.",
		"",
		"Subcommands:",
		"  register-detector --id <detector-id> --detector-version <v> --metric <name>",
		"        --source <origin> --baseline <number> --rule <tier>:<ge|gt|le|lt>:<threshold>",
		"        [--rule ...] --window-ms <n> --scope <scope> --cooldown-ms <n>",
		"        --max-observations <n> --decision-identity <identity> --revision <n>",
		"  detect --id <detector-id> --detector-version <v> --subject <subject>",
		"        --window-from <iso> --window-to <iso> --value <number>",
		"        --observation-hash <sha256:...>",
		"  propose --finding-index <n>",
		"  triage --fingerprint <sha256:...> --outcome <fix|schedule|dismiss>",
		"        [--reason <text>] --decision-identity <identity> --revision <n>",
		"  complete --fingerprint <sha256:...> --intent <identity>@<rev>",
		"        --eval <identity>@<rev> --eval-result <identity>@<rev>",
		"  rollup --limit <n>",
		"  detectors",
		"  findings [--id <detector-id>] [--fingerprint <sha256:...>]",
		"  proposals [--fingerprint <sha256:...>]",
		"",
		"Examples:",
		"  amber maintain register-detector --target . --id detector/error-rate --detector-version 1 --metric http-5xx-rate --source observability/api --baseline 10 --rule warn:ge:100 --rule page:ge:500 --window-ms 3600000 --scope service/api --cooldown-ms 3600000 --max-observations 100 --owner alice@example.com --policy policy/error-budget@1 --decision-identity decision/detector-error-rate --revision 1 --json",
		"  amber maintain detect --target . --id detector/error-rate --detector-version 1 --subject service/api --window-from 2026-08-29T00:00:00.000Z --window-to 2026-08-29T01:00:00.000Z --value 120 --observation-hash sha256:<64-hex> --json",
		"  amber maintain propose --target . --finding-index 0 --json",
		'  amber maintain triage --target . --fingerprint sha256:<64-hex> --outcome schedule --reason "next sprint" --decision-identity decision/triage-1 --revision 1 --json',
		"  amber maintain complete --target . --fingerprint sha256:<64-hex> --intent intent/maintain-x@1 --eval eval/maintain-check@1 --eval-result eval-result/maintain-check-run@1 --json",
		"  amber maintain rollup --target . --limit 100 --json",
	],
	retention: [
		"Classify records into governed retention classes, evaluate expiry",
		"deterministically, govern Legal Holds, register Holders, review",
		"deletion candidates with bounded authorization, and settle",
		"coordinated deletion with a minimal Proof (F055 T1-T4).",
		"A classification binds one committed record to a protocol retention",
		"class (ephemeral|operational|governance|audit) whose TTL and legal",
		"basis resolve at classification time from a committed, versioned",
		"tenant retention Policy artifact (its extensions carrier declares",
		"{ retention: { classes: { <class>: { ttlMs, legalBasis } } } }).",
		"Classifications are immutable hash-chained ledger events under",
		".amber/retention/ — re-classification appends, never edits — and",
		"declared secret or personal content refuses classification unless an",
		"explicit minimization marker rides the event: unsafe raw content",
		"never enters a ledger. `evaluate` is deterministic and read-only:",
		"each record's expired-eligible|retained verdict derives from its",
		"latest classification and an injected clock — report-only, nothing",
		"is deleted. A Legal Hold (`hold`) binds scope (one exact record pin",
		"or one subject identity), a preserved reason, and the issuer — the",
		"verified principal of a single-use committed human Decision — and",
		"overrides TTL: evaluation reports a held record as retained-by-hold",
		"naming the hold. `release` is a second single-use human Decision;",
		"a released hold stays listable forever — no silent bypass, no",
		"invisible permanent exception. A Holder (`holder`) declares one",
		"copy-holding surface (canonical-body|raw-output|cache|index|export|",
		"subscription|external) with its registered Adapter pin behind a",
		"single-use human Decision; immutable per version. `candidate` is a",
		"governance-write that enumerates the exact expired-eligible records,",
		"their retention basis, Legal Hold exclusions, every registered",
		"Holder, and the proposed per-Holder effects — content is never",
		"touched — and binds them into a canonical candidateHash. `authorize`",
		"consumes one scoped Approval whose subject is",
		"retention-deletion:<candidateHash> after re-deriving the reviewed",
		"content; any drift refuses. `execute` opens one transaction per",
		"authorized candidate (duplicate execution refuses); every covered",
		"Holder settles independently (`settle`, statuses",
		"settled|refused|failed|unavailable with adapter provenance and a",
		"receipt hash) — the transaction reads deletion-pending while ANY",
		"Holder is unsettled, a settled Holder can never re-settle, and a",
		"retry targets only unsettled Holders. `proof` derives the minimal",
		"Deletion Proof from full coverage only: identity, declared coverage,",
		"receipts, policy/legal pins, settlement time, and a controlled",
		"salted fingerprint — never a public content hash, never deleted",
		"content. Deleted records project as tombstones, and a tombstoned",
		"subject refuses Gate evaluation: historical existence is not",
		"current proof.",
		"",
		"Subcommands:",
		"  classify --record <type>:<identity>@<rev> --retention-class <class>",
		"        --policy <identity>@<rev> [--sensitivity <none|secret|personal>]",
		"        [--minimized]",
		"  evaluate [--now <iso>]",
		"  classifications [--type <type>] [--id <identity>]",
		"  hold --id <hold-id> (--record <type>:<identity>@<rev> | --subject <identity>)",
		"        --reason <text> --decision-identity <identity> --revision <n>",
		"  release --id <hold-id> --decision-identity <identity> --revision <n>",
		"  holds [--status <active|released>]",
		"  holder --id <holder-id> --holder-version <v> --surface <surface>",
		"        --adapter <adapter-id> --adapter-version <v>",
		"        --decision-identity <identity> --revision <n>",
		"  holders",
		"  candidate --id <candidate-id> [--now <iso>]",
		"  authorize --id <candidate-id> --approval <id> --decision-identity <identity>",
		"        --body <markdown> [--trace decides:<type>:<identity>] [--scope <scope>]",
		"  candidates [--status <prepared|authorized>]",
		"  execute --id <transaction-id> --candidate <candidate-id>",
		"  settle --id <transaction-id> --holder <holder-id> --holder-version <v>",
		"        --status <settled|refused|failed|unavailable> --receipt-hash <sha256:...>",
		"  status --id <transaction-id>",
		"  proof --id <transaction-id>",
		"",
		"Examples:",
		"  amber retention classify --target . --record spec:spec/login@2 --retention-class operational --policy policy/tenant-retention@1 --json",
		"  amber retention evaluate --target . --now 2026-08-29T00:00:00.000Z --json",
		"  amber retention classifications --target . --type spec --json",
		'  amber retention hold --target . --id hold/litigation-42 --subject spec/login --reason "litigation hold" --decision-identity decision/hold-42 --revision 1 --json',
		"  amber retention release --target . --id hold/litigation-42 --decision-identity decision/release-42 --revision 1 --json",
		"  amber retention holds --target . --status active --json",
		"  amber retention holder --target . --id holder/canonical-body --holder-version 1 --surface canonical-body --adapter adapter/store --adapter-version 1 --decision-identity decision/holder-1 --revision 1 --json",
		"  amber retention candidate --target . --id deletion/2026-08 --now 2026-08-29T00:00:00.000Z --json",
		'  amber retention authorize --target . --id deletion/2026-08 --approval approval/deletion-42 --decision-identity decision/deletion-42 --body "# Authorize deletion" --json',
		"  amber retention candidates --target . --status prepared --json",
		"  amber retention execute --target . --id deletion-tx/2026-08 --candidate deletion/2026-08 --json",
		"  amber retention settle --target . --id deletion-tx/2026-08 --holder holder/canonical-body --holder-version 1 --status settled --receipt-hash sha256:<64-hex> --json",
		"  amber retention status --target . --id deletion-tx/2026-08 --json",
		"  amber retention proof --target . --id deletion-tx/2026-08 --json",
	],
	external: [
		"Register External Effect contracts, propose exact requests,",
		"authorize them drift-bound, settle governed executions, and",
		"compensate committed effects (F056 T1-T4).",
		"Amber forbids arbitrary account-bearing external operations: the",
		"only thing that can ever execute externally is a registered effect",
		"contract. Each contract declares the external owner, one system",
		"type (ticketing|code-review|notification|deployment|storage), one",
		"registered operation name, the exact external target and scope,",
		"idempotency behavior (idempotent|at-most-once), a credentials class",
		"(none|scoped), the receipt fields the external system must return,",
		"a compensation declaration — a named compensating effect or an",
		"explicit irreversibility marker — a bounded timeout (at most 24h),",
		"and the one registered F051 Adapter pin (id + version, verified at",
		"registration) that owns the API. Registration settles behind a",
		"single-use committed human Decision (acceptance|approval with a",
		"verified principal snapshot) into a hash-chained append-only ledger",
		"under .amber/external/ and is immutable per effect id@version —",
		"changed external semantics register a new version, and stale pins",
		"refuse downstream. No contract field can carry a command,",
		"executable, or remote URL: every external-facing name is a closed",
		'slug (no whitespace, no URL scheme, no shell metacharacters, no ".."',
		"traversal segments), so free-form execution vectors refuse by",
		"construction. `effects` is a read-only projection of the registry",
		"and fails closed on a corrupt ledger.",
		"`propose` is a governance-write that binds one registered effect",
		"version (its current head), the contract's exact target and scope,",
		"the canonical payload hash, the credentials class, and the declared",
		"compensation into a canonical requestHash — review binds exactly",
		"what will happen. Idempotency binds owner + effect + target +",
		"scope + payloadHash: an identical request refuses naming the",
		"existing proposal, so a retry can never create a duplicate external",
		"record. `authorize` consumes one single-use Approval whose subject",
		"binds external-effect:<requestHash> and settles the human Decision",
		"atomically with the consumption; effect-version or Adapter-version",
		"drift since the proposal refuses — a stale authorization can never",
		"ride changed external semantics. `proposals` lists the requests",
		"read-only.",
		"`execute` prepares one execution for an AUTHORIZED request: the",
		"operation, target, scope, and Adapter pin come only from the",
		"reviewed contract snapshot (caller input can never supply a",
		"command, executable, or URL; the request re-derives one last time",
		"so post-authorization drift refuses), and a scoped-credentials",
		"contract binds a short-lived purpose/scope/expiry credential",
		"boundary whose expiry is bounded by the contract timeout — no",
		"handle or value field exists in any stored shape, and",
		"credential-looking material refuses with",
		"AMBER_E_EXTERNAL_CREDENTIAL_LEAK. One execution is open per",
		"request; a committed request never re-executes, and an unconfirmed",
		"(attempted|unknown) outcome retries only under a contract declared",
		"idempotent. `settle` records the Adapter's declared result receipt",
		"(real external record id, request/response digests, declared",
		"status) and Amber — never the adapter — derives the terminal",
		"outcome (denied|attempted|committed|failed|unknown): committed",
		"requires the record id AND response digest (missing output reads",
		"as its refusal, never success), a claimed failure without the",
		"response digest downgrades to attempted, and settled outcomes",
		"never re-settle. `reconcile` is the only path from unknown to",
		"committed: it requires recorded reconciliation Evidence from a",
		"producer independent of the authorizing approver. `status` reads",
		"one execution with its settlement and reconciliation.",
		"`compensate` opens a NEW governed proposal for one committed (or",
		"failed-partial) execution: it rides exactly the compensation the",
		"ORIGINAL contract declared (an irreversible contract refuses), it",
		"records the original execution id as its compensates linkage, one",
		"compensation lineage exists per original, and it then goes through",
		"its own authorization, execution, and receipt — the original",
		"outcome is never rewritten. `transactions` is the read-time",
		"projection joining every execution with its compensation lineage;",
		"`compensated` flips only when a compensating execution actually",
		"committed. Nothing under this command executes an external",
		"operation, MCP surfaces only the approval-required proposal",
		"contract and never spawns it, and the ADR-0020 sync",
		"transport exception stays untouched.",
		"",
		"Subcommands:",
		"  register --id <effect-id> --effect-version <v> --owner <owner>",
		"        --system <system> --operation <operation>",
		"        --external-target <target> --scope <scope>",
		"        --input-schema <json-schema>",
		"        --idempotency <idempotent|at-most-once>",
		"        --credential <none|scoped>",
		"        --receipt-field <name> [--receipt-field <name> ...]",
		"        (--compensation-effect <effect-id> | --irreversible)",
		"        --timeout-ms <n> --adapter <adapter-id> --adapter-version <v>",
		"        --decision-identity <identity> --revision <n>",
		"  effects [--system <system>]",
		"  propose --id <proposal-id> --effect <effect-id>@<version>",
		"        --payload-hash <sha256:...>",
		"  authorize --id <proposal-id> --approval <id>",
		"        --decision-identity <identity> --body <markdown>",
		"        [--trace decides:<type>:<identity>] [--scope <scope>]",
		"  proposals [--status <proposed|authorized>]",
		"  execute --id <execution-id> --request <proposal-id>",
		"        [--credential-purpose <p> --credential-scope <s>",
		"        --credential-expires <iso>] [--now <iso>]",
		"  settle --id <execution-id> --request-digest <sha256:...>",
		"        --status <committed|failed|denied|unknown>",
		"        [--external-record <id>] [--response-digest <sha256:...>]",
		"        [--now <iso>]",
		"  reconcile --id <execution-id> --evidence <evidence-id>",
		"        --external-record <id> [--now <iso>]",
		"  status --id <execution-id>",
		"  compensate --id <proposal-id> --execution <execution-id>",
		"        --payload-hash <sha256:...> [--now <iso>]",
		"  transactions [--request <proposal-id>]",
		"",
		"Examples:",
		'  amber external register --target . --id effect/ticket-comment --effect-version 1 --owner platform-team --system ticketing --operation comment.create --external-target tracker/amber-protocol --scope issues --input-schema \'{"type":"object"}\' --idempotency idempotent --credential scoped --receipt-field commentId --compensation-effect effect/ticket-comment-delete --timeout-ms 30000 --adapter adapter/tracker --adapter-version 1 --decision-identity decision/effect-1 --revision 1 --json',
		"  amber external effects --target . --system ticketing --json",
		"  amber external propose --target . --id request/ticket-comment-288 --effect effect/ticket-comment@1 --payload-hash sha256:<64-hex> --yes --json",
		'  amber external authorize --target . --id request/ticket-comment-288 --approval approval/external-42 --decision-identity decision/external-42 --body "# Authorize external effect" --json',
		"  amber external proposals --target . --status proposed --json",
		"  amber external execute --target . --id execution/ticket-comment-1 --request request/ticket-comment-288 --credential-purpose comment.create --credential-scope tracker/amber-protocol --credential-expires 2026-08-29T00:00:30.000Z --json",
		"  amber external settle --target . --id execution/ticket-comment-1 --external-record TRACK-1234 --request-digest sha256:<64-hex> --response-digest sha256:<64-hex> --status committed --json",
		"  amber external reconcile --target . --id execution/ticket-comment-1 --evidence evidence/reconcile-1 --external-record TRACK-1234 --json",
		"  amber external status --target . --id execution/ticket-comment-1 --json",
		"  amber external compensate --target . --id request/undo-ticket-comment-1 --execution execution/ticket-comment-1 --payload-hash sha256:<64-hex> --json",
		"  amber external transactions --target . --request request/ticket-comment-288 --json",
	],
	breakglass: [
		"Grant, use, settle, review, and list break-glass authorizations",
		"(F057 T1-T4).",
		"Break-glass is a distinct, one-use HUMAN authorization for a",
		"production emergency — never a flag, a reusable token, or an",
		"Agent-granted exception, and neither --yes nor --force ever routes",
		"here. A grant is limited by one registered capability (an F052",
		"runner capability pin runner:<runnerId>@<v>/<name>@<v> or an F056",
		"external effect pin external:<effect-id>@<version>, verified",
		"against its registry — break-glass reaches only what is already",
		"governed, never arbitrary shell or HTTP), the exact target and",
		"scope, environment, purpose, risk (low|medium|high|critical), a",
		"credential class (none|scoped), a short half-open validity window",
		"[validFrom, validUntil) of at most 24h at the injected governance",
		"clock, an incident reference, and a mandatory post-review deadline",
		"within 30 days of the window closing. Granting settles behind a",
		"single-use committed human Decision (acceptance|approval with a",
		"verified principal snapshot; Agents and service identities refuse",
		"the slot — no self-grant) into the hash-chained append-only ledger",
		"under .amber/breakglass/. `revoke` is a second single-use human",
		"Decision that immediately blocks future use with a preserved",
		"reason. Status derives read-time (granted|used|revoked|expired;",
		"a terminal use wins, then revocation) and history is never",
		"rewritten: revoked",
		"and expired grants stay listable forever with their original",
		"content intact. `use` spends the one-use authorization atomically",
		"with the underlying admission under the ledger lock: the reference",
		"must be the ALREADY-AUTHORIZED underlying request (an F056 proposal",
		"id or an F052 runner requestHash) riding exactly the granted",
		"capability at the granted target and scope (and environment for",
		"runner requests) — a grant can never widen itself, a failed",
		"admission never consumes, concurrent callers cannot double-spend,",
		"revoked/not-yet-valid/expired grants refuse at the injected clock,",
		"and the use event records the exact admitted request hash (a",
		"re-chained use outside the window fails every read closed). A used",
		"grant is terminal: it cannot be revoked or re-used, and status",
		"used wins the read-time derivation. Every grant-facing name is a",
		"closed slug and credential-looking material refuses: the audit",
		"trail carries no secret. Nothing under this command executes",
		"anything — the underlying capability still runs only through its",
		"own governed F052/F056 surface.",
		"An emergency attempt cannot disappear: `settle` binds the used",
		"grant to the REAL underlying receipt (an F056 execution id or the",
		"F052 runner request hash) and derives the outcome — including",
		"failures and partial outcomes — and the declared rollback or",
		"compensation linkage from the underlying registry, never from the",
		"caller; a claim without a resolvable reference refuses, and one",
		"settlement per grant records immutably. `review` is the mandatory",
		"human post-review: outcome, necessity, impact, and follow-up",
		"(non-empty, preserved) behind a single-use committed human",
		"Decision, valid only after the grant ENDED (use, revocation, or",
		"expiry) — one review per grant, and a late review is still",
		"recordable but reads flagged. `status` projects the full lifecycle",
		"at the injected clock: the grant with its use, settlement, and",
		"review, plus read-time reviewOverdue (ended + past the declared",
		"deadline + unreviewed) and reviewLate flags — Policy consumers can",
		"fail closed on an overdue review, and review can never be silently",
		"skipped. MCP surfaces only the approval-required grant contract and",
		"never executes it, the ADR-0020 transport exception stays isolated,",
		"and break-glass waives nothing.",
		"",
		"Subcommands:",
		"  grant --id <grant-id> --incident <incident> --purpose <purpose>",
		"        --capability <runner:...|external:...> --exact-target <target>",
		"        --scope <scope> --environment <env>",
		"        --risk <low|medium|high|critical> --credential <none|scoped>",
		"        --valid-from <iso> --valid-until <iso> --review-by <iso>",
		"        --decision-identity <identity> --revision <n> [--now <iso>]",
		"  revoke --id <grant-id> --reason <text>",
		"        --decision-identity <identity> --revision <n> [--now <iso>]",
		"  grants [--status <granted|used|revoked|expired>] [--now <iso>]",
		"  use --id <grant-id> --request <underlying-reference> [--now <iso>]",
		"  show --id <grant-id> [--now <iso>]",
		"  settle --id <grant-id> --receipt <underlying-receipt> [--now <iso>]",
		"  review --id <grant-id> --outcome <text> --necessity <text>",
		"        --impact <text> --follow-up <text>",
		"        --decision-identity <identity> --revision <n> [--now <iso>]",
		"  status --id <grant-id> [--now <iso>]",
		"",
		"Examples:",
		"  amber breakglass grant --target . --id breakglass/incident-42-restore --incident incident/42 --purpose restore-login-service --capability external:effect/ticket-comment@1 --exact-target tracker/amber-protocol --scope issues --environment production --risk high --credential scoped --valid-from 2026-08-29T00:00:00.000Z --valid-until 2026-08-29T01:00:00.000Z --review-by 2026-09-01T00:00:00.000Z --decision-identity decision/breakglass-42 --revision 1 --yes --json",
		'  amber breakglass revoke --target . --id breakglass/incident-42-restore --reason "credential compromise suspected" --decision-identity decision/breakglass-revoke-42 --revision 1 --json',
		"  amber breakglass grants --target . --status granted --now 2026-08-29T00:30:00.000Z --json",
		"  amber breakglass use --target . --id breakglass/incident-42-restore --request request/ticket-comment-288 --now 2026-08-29T00:30:00.000Z --json",
		"  amber breakglass show --target . --id breakglass/incident-42-restore --now 2026-08-29T00:30:00.000Z --json",
		"  amber breakglass settle --target . --id breakglass/incident-42-restore --receipt execution/ticket-comment-1 --json",
		'  amber breakglass review --target . --id breakglass/incident-42-restore --outcome "service restored" --necessity "release path was 40 minutes out" --impact "one ticket comment created" --follow-up "add a standing runbook" --decision-identity decision/breakglass-review-42 --revision 1 --json',
		"  amber breakglass status --target . --id breakglass/incident-42-restore --now 2026-09-01T00:00:00.000Z --json",
	],
	contracts: [
		"Validate the distributed-governance contract registry against its schema and",
		"against itself. Report-only: it reads the registry and the file pointers each",
		"entry claims, writes nothing, and exits 1 on any finding.",
		"",
		"The registry is Amber's own ledger of distributed-governance contracts,",
		"artifacts and invariants, each annotated with a MEASURED implementation status",
		"and a pointer to the file that carries it. It is not the runtime compatibility",
		"check — that is the single minCompatibleVersion comparison in sync-remote.js;",
		"the registry's matrix is a declaration whose outcomes are testable.",
		"",
		"Subcommands:",
		"  validate              Check schema conformance, entry self-consistency, the",
		"                        compatibility matrix, and that every pointer resolves.",
		"                        Optional: --target <amber-checkout>.",
		"",
		"Examples:",
		"  amber contracts validate",
		"  amber contracts validate --json",
		"  amber contracts validate --target path/to/amber-checkout",
	],
	harness: [
		"Admit and inspect Harness Contracts and Runs (F065 H0, ADR-0100/0101). A",
		"Harness Contract is the versioned, immutable total contract of one agent",
		"run; a Run is one auditable bounded execution bound to its Snapshot Hash.",
		"Admission validates schemas and freezes canonical-JSON SHA-256 snapshots",
		"under the harness state area. Nothing here executes anything or grants",
		"authority: the governed gates the contract references stay authoritative.",
		"",
		"Subcommands:",
		"  admit               Validate and admit a contract document. Immutable after",
		"                      admission; only byte-identical re-admission is idempotent.",
		"                      Required: --file <contract.json>.",
		"  inspect             Show one admitted contract with its Snapshot Hash, or",
		"                      list every admitted contract with --all.",
		"                      Required: --contract <id>, or --all.",
		"  start               Create a Run bound to an admitted contract. Optional:",
		"                      --run <id>, --agent <id>, --session <id>, --task <id>.",
		"                      Required: --contract <id>.",
		"                      With --from-loop <loopContractId> (F066): admit the run",
		"                      from the loop's unconsumed approval in its ledger — the",
		"                      six receipt checks point at the real gate artifacts.",
		"                      Optional then: --file <workflow-pack.json>.",
		"  bind                Bind one real loop outcome (the loop ledger's latest",
		"                      executed record) to an admitted/running run: emits",
		"                      execution.* and policy.evaluated events and moves the",
		"                      run to completed/failed. Required: --run <id>",
		"                      --from-loop <loopContractId>.",
		"  tool                Tool declarations (F067, connector ≠ permission): admit",
		"                      a tool whose capability pin resolves through the",
		"                      existing F052/F056 registries (admission grants zero",
		"                      authority), list/inspect admitted tools (Snapshot",
		"                      Hash, tombstones for corrupt records), or check —",
		"                      report-only — which verdict the existing policy",
		"                      surface would give a tool. Subcommands: admit",
		"                      (--file <tool.json>), list, inspect (--tool <id>),",
		"                      check (--tool <id>).",
		"  execution           Execution boundaries (F068/F070, declared/effective/",
		"                      observed comparable): admit an ExecutionContract,",
		"                      prepare the workspace per its declared type (the",
		"                      git-worktree adapter composes the existing worktree",
		"                      seam; local prepares a bounded scratch root — the",
		"                      main checkout is never the default cwd), run ONE",
		"                      governed named command inside the prepared workspace",
		"                      (the four gates stay Core; each attempt appends a",
		"                      deterministic mutation observation and the fold",
		"                      recomputes over the full trail), evaluate — folding",
		"                      observed entries into an ok/violation/unevaluated",
		"                      verdict (observed outside declared BLOCKs, never",
		"                      silently continues) — and release the workspace as",
		"                      a recorded step. Subcommands: admit (--file), list,",
		"                      inspect (--contract | --run), prepare (--contract",
		"                      --run), evaluate (--run [--file observed.json]),",
		"                      run (--run --command-id [--ledger] [--budget-minutes]",
		"                      [--producer] [--request-id]), release (--run).",
		"                      terminate is an explicit F078 REFUSAL: 'terminate'",
		"                      conflates Run cancellation, request settlement, and",
		"                      workspace deletion, so it stays refused (and writes",
		"                      nothing) while pointing at the precise surfaces:",
		"                      cancel (F081, a live owned governed execution with its",
		"                      own Decision), handles (observed pid/lease/fence view),",
		"                      advance --to cancelled, runner execution abort, and",
		"                      execution release. A cancellation reports what it",
		"                      OBSERVED (terminated | already-exited | unknown),",
		"                      retains the workspace, and never rewrites the run's",
		"                      terminal result.",
		"  runtime             EXPERIMENTAL. Bounded H7 maintenance runtime (F080,",
		"                      ADR-0103): a repository-local scheduler for a CLOSED",
		"                      registry of deterministic Amber-internal proposal",
		"                      jobs. Jobs may",
		"                      read the repository and append proposal/evidence/runtime",
		"                      records under .amber/harness/runtime/ only; they never",
		"                      run a target command, dispatch an agent, execute a",
		"                      workflow, or write an external system. The authority",
		"                      tuple is executesAnything=false, schedulesJobs=true,",
		"                      dispatchesAgents=false, writesExternalSystems=false.",
		"                      Schedules bind one committed human Decision, expire,",
		"                      and stay revocable; every wake/skip/result/stop is a",
		"                      typed event on the existing Harness ledger. The local",
		"                      daemon is lease/fence-guarded and self-signals only.",
		"                      Subcommands: jobs; schedule admit (--file) | list |",
		"                      show (--schedule) | revoke (--schedule --decision",
		"                      --reason); tick (--schedule, --now); daemon start",
		"                      (--poll-ms) | stop | status.",
		"  context             Context grants (F069, report-first firewall): admit a",
		"                      grant binding one subject to resource prefixes for one",
		"                      purpose inside a half-open TTL under a classification",
		"                      ceiling; revoke terminally (records stay listable);",
		"                      check — deterministic, label-only — whether subject S",
		"                      may see resource R for purpose P now. Denials land on",
		"                      the trail as context.denied events. Subcommands:",
		"                      admit (--file), list, inspect (--grant <id>), check",
		"                      (--subject --resource --purpose [--classification]",
		"                      [--now] [--run]), revoke (--grant --revoker).",
		"  advance             Move a Run along its closed ten-state machine. Advancing to",
		"                      admitted requires the complete six-check AdmissionReceipt:",
		"                      --check <name:pointer> for identity, contract, policy,",
		"                      context, execution, approval — each pointer citing the",
		"                      existing governed artifact it witnessed.",
		"                      Required: --run <id> --to <state>. Optional: --reason.",
		"  checkpoint          Run-scoped checkpoints (F072 H4): capture a snapshot",
		"                      citing the run/execution record digests and the attempt",
		"                      count (non-final runs only; idempotent per content),",
		"                      list a run's checkpoints, or verify — recovery reads +",
		"                      verifies the run still stands where the checkpoint",
		"                      captured it; a drifted run refuses (fail closed).",
		"                      Checkpoints are snapshots, never ledger events.",
		"                      Subcommands: capture (--run), list (--run), verify",
		"                      (--run [--checkpoint]), inspect (--run --checkpoint).",
		"  attempt             Run-scoped attempt records (F072 H4): every governed",
		"                      attempt is a first-class record (running →",
		"                      completed/failed/refused; terminal records immutable);",
		"                      list reports the no-progress derivation (reported,",
		"                      never enforced). Subcommands: list (--run), inspect",
		"                      (--run --attempt).",
		"  lifecycle           The unified lifecycle view (F072 H4): one read-only",
		"                      mapping of run state/history, loop/session/task",
		"                      provenance (cited from the run's admission pointers),",
		"                      the execution verdict, attempts, and checkpoints,",
		"                      plus the release manifest the run's latest receipt",
		"                      froze (R-ET-5: the versions validated, beside whether",
		"                      they still hold — staleness, never integrity).",
		"                      Writes nothing; corrupt records fail closed.",
		"                      Optional: --run <id> (one run) or omit for every run",
		"                      plus the surface mapping.",
		"  validate            The ValidationReceipt (F073 H5, §16/§51C): a closed",
		"                      deterministic check set (policy/execution/tools/",
		"                      context/evidence/attempts) over the run's own frozen",
		"                      records — pass | fail | not-run, with every not-run",
		"                      disclosing its reason. Optional F077 binding:",
		"                      --eval-result <identity>@<revision> resolves one",
		"                      committed eval-result and adds the eval pass|fail leg",
		"                      plus eval-prefixed pointers to validation.completed.",
		"                      --held-out <identity>@<revision> resolves one committed",
		"                      eval-set and runs the held-out leak check.",
		"                      Without the flag the F073 receipt stays byte-identical;",
		"                      validation never touches the run's state machine.",
		"                      Every receipt also freezes a release manifest (R-ET-5):",
		"                      the code/task/evaluator/provider/model versions it",
		"                      validated, with its sha256, re-derived on read.",
		"                      Subcommands: (--run <id> [--eval-result <id>@<rev>]",
		"                      [--held-out <id>@<rev>]),",
		"                      list (--run <id>).",
		"  replay              Replay as verification, not re-execution (F073 H5,",
		"                      §7/§43): re-derives the six frozen axes (contract/",
		"                      tools/execution/context/policy/attempts) from the",
		"                      run's own records — no chat history, no conversation",
		"                      state — and compares. Per-axis equivalent | drift |",
		"                      unevaluated with the closed §7 drift kinds; a",
		"                      released workspace is the recorded fact, not drift.",
		"                      Subcommands: (--run <id>), list (--run <id>).",
		"  propose-regression  Derive a regression proposal from RECORDED FACTS only",
		"                      (F073 H5, §17): a terminal failed/cancelled run or a",
		"                      drift replay; a clean passing run refuses (proposals",
		"                      are data for human review — eval can never change",
		"                      governance). Required: --run <id>.",
		"  trace               The run's causal line in one view (F074 H6, §35): the",
		"                      run record, its state history, the admission pointers,",
		"                      and the ordered event trail — the same citations",
		"                      inspect --run composes, factored for reading.",
		"                      Required: --run <id>.",
		"  events              The verified harness event stream (F074 H6): one",
		"                      run's trail with --run <id>, or the whole ledger",
		"                      (re-walked chain, fail-closed) without.",
		"  policy              The control-plane policy POSTURE (F074 H6):",
		"                      `harness policy check --run <id>` surfaces the trail's",
		"                      policy verdicts and the run's frozen policy ref —",
		"                      report-only visibility; enforcement stays inside the",
		"                      governed runner, unchanged.",
		"  capabilities        The capability snapshot (F074 H6): the admitted tools",
		"                      with their resolved pins (tombstones for corrupt",
		"                      records) and the registry's snapshot hash. Read-only;",
		"                      admission stays `harness tool admit`.",
		"  eval                A governed ALIAS over the F058 eval surface (F074 H6,",
		"                      §26: eval does not mean authority): without --run,",
		"                      the same instruction-surface suite `amber eval run`",
		"                      produces through the same dispatch path (report-only,",
		"                      never a model call); with --run <id>, the run's eval",
		"                      artifact pointers on record. `eval admit` is NOT",
		"                      aliased — it stays on its own explicitly gated",
		"                      surface.",
		"  legacy              The §52 disposition table (F075): one read-only row",
		"                      per deprecated surface (task prepare / result inspect",
		"                      / profile inspect) naming its mapping onto the",
		"                      harness spine — or its declared absence (profile is",
		"                      a deletion candidate pending an explicit user",
		"                      decision). `harness legacy task --task <id>`",
		"                      projects one legacy task's frozen artifacts (a view",
		"                      with legacy: true, never a Run record);",
		"                      `harness legacy profile` shows that disposition.",
		"  diff                The cross-run comparison (F076, §20):",
		"                      `harness diff --from <runId> --to <runId>` compares",
		"                      two runs over the SAME six replay axes — per-axis",
		"                      same | differs | only-a | only-b, verdict",
		"                      equivalent-world | world-drift | incomparable. The",
		"                      outcome states are reported, never compared into the",
		"                      verdict; response-only (a diff of two immutable",
		"                      records is reproducible by re-running); unrelated",
		"                      declared tasks refuse.",
		"  status              Show one Run with --run <id>, or list runs.",
		"",
		"Examples:",
		"  amber harness admit --file path/to/contract.json --target path/to/repo",
		"  amber harness inspect --contract coding-task --target path/to/repo --json",
		"  amber harness start --contract coding-task --agent worker --target path/to/repo --json",
		"  amber harness advance --run run-abc --to running --target path/to/repo --json",
		"  amber harness status --run run-abc --target path/to/repo --json",
	],
};

const OPTION_PATTERN = /--[a-z][a-z0-9-]*/g;

function optionsIn(text) {
	return [...new Set(String(text || "").match(OPTION_PATTERN) || [])];
}

function optionValuesIn(text) {
	const values = [];
	const pattern = /(--[a-z][a-z0-9-]*)\s+(?:<([^<>]+)>|([a-z0-9-]+(?:\|[a-z0-9-]+)+))/g;
	for (const match of String(text || "").matchAll(pattern)) {
		const choices = match[2] || match[3] || "";
		if (!choices.includes("|")) continue;
		values.push([match[1], choices.split("|")]);
	}
	return values;
}

function splitUsageAlternatives(line) {
	const alternatives = [];
	let start = 0;
	let squareDepth = 0;
	let angleDepth = 0;
	for (let index = 0; index < line.length; index += 1) {
		const character = line[index];
		if (character === "[") squareDepth += 1;
		else if (character === "]") squareDepth = Math.max(0, squareDepth - 1);
		else if (character === "<") angleDepth += 1;
		else if (character === ">") angleDepth = Math.max(0, angleDepth - 1);
		else if (
			character === "|" &&
			squareDepth === 0 &&
			angleDepth === 0 &&
			/\s/.test(line[index - 1] || "") &&
			/\s/.test(line[index + 1] || "")
		) {
			alternatives.push(line.slice(start, index).trim());
			start = index + 1;
		}
	}
	alternatives.push(line.slice(start).trim());
	return alternatives.filter(Boolean);
}

function intersectionOf(lists) {
	if (lists.length === 0) return [];
	return [...new Set(lists[0])].filter((value) => lists.every((list) => list.includes(value)));
}

function documentedSubcommands(command) {
	const discovered = new Set();
	const commandPattern = new RegExp(
		`amber\\s+${command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+(?:<([^>]+)>|([a-z][a-z0-9-]*))`,
		"g",
	);
	for (const line of commandUsageLine(command).split("\n").flatMap(splitUsageAlternatives)) {
		for (const match of line.matchAll(commandPattern)) {
			if (match[1]) {
				for (const choice of match[1].split("|")) discovered.add(choice);
			} else if (match[2]) discovered.add(match[2]);
		}
	}

	const help = COMMAND_DEFINITIONS[command]?.help;
	const lines = Array.isArray(help) ? help : [help];
	let inSubcommands = false;
	for (const line of lines) {
		const text = String(line || "");
		const trimmed = text.trim();
		if (["Subcommands:", "Actions:"].includes(trimmed)) {
			inSubcommands = true;
			continue;
		}
		if (inSubcommands && /^[A-Z][A-Za-z -]+:$/.test(trimmed)) {
			inSubcommands = false;
			continue;
		}
		if (!inSubcommands) continue;
		if (!/^ {2}\S/.test(text)) continue;
		for (const alternative of trimmed.split(/\s+\/\s+/)) {
			const match = alternative.match(/^([a-z][a-z0-9-]*)(?:\s|$)/);
			if (match) discovered.add(match[1]);
		}
	}
	return [...discovered].sort();
}

/**
 * Read one command's "Subcommands:" help block into per-verb details.
 *
 * The registry documents a verb in one of three layouts, and all three appear
 * today:
 *   `  list                 List all routes …`      (signature, gutter, prose)
 *   `  inspect <id>         Print a route's …`      (signature + prose, same row)
 *   `  start (--goal …)`                            (signature only, prose below)
 *
 * `documentedSubcommands()` already walked this block for the names and
 * discarded everything after them, which is why the generated docs page for
 * every command rendered "Subcommand action for <command>". The prose was
 * never missing; it was parsed and dropped.
 *
 * A continued row belongs to the signature when it starts with a bracket or a
 * flag, and to the summary otherwise — that is the one rule that separates the
 * `--record-version <v>` continuation lines from real sentences.
 *
 * @param {string} command
 * @returns {Record<string, {signature: string, summary: string}>}
 */
function documentedSubcommandDetails(command) {
	const help = COMMAND_DEFINITIONS[command]?.help;
	const lines = Array.isArray(help) ? help : [help];
	const parsed = {};
	let inSubcommands = false;
	let current = null;

	const flush = () => {
		if (!current) return;
		const summary = current.summary.join(" ").replace(/\s+/g, " ").trim();
		const signature = current.signature.replace(/\s+/g, " ").trim();
		for (const name of current.names) parsed[name] = { signature, summary };
		current = null;
	};

	for (const line of lines) {
		const text = String(line || "");
		const trimmed = text.trim();
		if (["Subcommands:", "Actions:"].includes(trimmed)) {
			flush();
			inSubcommands = true;
			continue;
		}
		if (inSubcommands && /^[A-Z][A-Za-z -]+:$/.test(trimmed)) {
			flush();
			inSubcommands = false;
			continue;
		}
		if (!inSubcommands) continue;

		if (/^ {2}\S/.test(text)) {
			flush();
			const names = [];
			for (const alternative of trimmed.split(/\s+\/\s+/)) {
				const match = alternative.match(/^([a-z][a-z0-9-]*)/);
				if (match) names.push(match[1]);
			}
			if (names.length === 0) continue;
			const after = trimmed.slice(trimmed.indexOf(names[0]) + names[0].length).trim();
			const columns = after
				.split(/\s{2,}/)
				.map((part) => part.trim())
				.filter(Boolean);
			const summary = [];
			let signature = "";
			if (columns.length > 1) {
				signature = columns[0];
				summary.push(columns.slice(1).join(" "));
			} else if (columns.length === 1) {
				if (/^[([<]|^-/.test(columns[0])) signature = columns[0];
				else summary.push(columns[0]);
			}
			current = { names, signature, summary };
			continue;
		}

		if (current && /^ {4,}\S/.test(text)) {
			if (/^[([<]|^-/.test(trimmed)) current.signature += ` ${trimmed}`;
			else current.summary.push(trimmed);
		}
	}
	flush();
	return parsed;
}

function requiredOptionsIn(syntax) {
	const required = [];
	let optionalDepth = 0;
	for (let index = 0; index < syntax.length; index += 1) {
		const character = syntax[index];
		if (character === "[") {
			optionalDepth += 1;
			continue;
		}
		if (character === "]") {
			optionalDepth = Math.max(0, optionalDepth - 1);
			continue;
		}
		if (optionalDepth !== 0 || syntax.slice(index, index + 2) !== "--") continue;
		const match = syntax.slice(index).match(/^--[a-z][a-z0-9-]*/);
		if (!match) continue;
		required.push(match[0]);
		index += match[0].length - 1;
	}
	return [...new Set(required)];
}

function invocationLines(command, subcommand) {
	const usageLines = commandUsageLine(command)
		.split("\n")
		.flatMap(splitUsageAlternatives)
		.map((line) => line.trim());
	const help = COMMAND_DEFINITIONS[command]?.help;
	const helpLines = (Array.isArray(help) ? help : [help])
		.flatMap((line) => String(line || "").split(/\s+\/\s+/))
		.map((line) => line.trim());
	const commandPrefix = `amber ${command}`;

	if (!subcommand) {
		const common = usageLines.filter((line) => {
			const normalized = line.replace(/^Usage:\s*/, "").trim();
			return normalized.startsWith(`${commandPrefix} --`) || normalized === commandPrefix;
		});
		return {
			common,
			specific: [],
			syntax: common,
			sharedOptions: [],
			sharedRequiredOptions: [],
		};
	}

	const pathTokens = subcommand.split(/\s+/).filter(Boolean);
	const matchesInvocation = (line) => {
		const normalized = line.replace(/^Usage:\s*/, "").trim();
		let remaining = normalized.startsWith(`${commandPrefix} `)
			? normalized.slice(commandPrefix.length).trim()
			: normalized;
		for (const token of pathTokens) {
			if (remaining === token || remaining.startsWith(`${token} `)) {
				remaining = remaining.slice(token.length).trim();
				continue;
			}
			const choices = remaining.match(/^<([^>]+)>/);
			if (!choices || !choices[1].split("|").includes(token)) return false;
			remaining = remaining.slice(choices[0].length).trim();
		}
		return true;
	};
	const usageSpecific = usageLines.filter(matchesInvocation);
	const helpSpecific = helpLines.filter(matchesInvocation);
	const specific = [...usageSpecific, ...helpSpecific];
	const common = [];
	const sharedOptions = intersectionOf(usageLines.map(optionsIn));
	const sharedRequiredOptions = intersectionOf(usageLines.map(requiredOptionsIn));
	const syntax = [
		...usageSpecific,
		...helpSpecific.filter(
			(line) =>
				!line
					.replace(/^Usage:\s*/, "")
					.trim()
					.startsWith("amber "),
		),
	];
	return { common, specific, syntax, sharedOptions, sharedRequiredOptions };
}

// Project the human-facing Command Definition into the static invocation
// contract consumed by generators and other non-executing adapters. This keeps
// accepted options beside the CLI's own help/usage source instead of adding a
// second skill-only command or flag allowlist.
function commandInvocationContract(command, subcommand = null) {
	if (!COMMAND_DEFINITIONS[command]) return null;
	const lines = invocationLines(command, subcommand);
	const allowedOptions = [
		...new Set([
			...lines.sharedOptions,
			...[...lines.common, ...lines.specific].flatMap(optionsIn),
		]),
	];
	const requiredOptions = [
		...new Set([...lines.sharedRequiredOptions, ...lines.syntax.flatMap(requiredOptionsIn)]),
	];
	const valueEntries = [...lines.common, ...lines.specific].flatMap(optionValuesIn);
	const allowedValues = {};
	for (const [option, values] of valueEntries) {
		allowedValues[option] = [...new Set([...(allowedValues[option] || []), ...values])].sort();
	}
	return Object.freeze({
		command,
		subcommand,
		recognized: subcommand ? lines.specific.length > 0 : lines.common.length > 0,
		allowedOptions: Object.freeze(allowedOptions.sort()),
		requiredOptions: Object.freeze(requiredOptions.sort()),
		allowedValues: Object.freeze(
			Object.fromEntries(
				Object.entries(allowedValues)
					.sort(([left], [right]) => left.localeCompare(right))
					.map(([option, values]) => [option, Object.freeze(values)]),
			),
		),
	});
}

const DEFAULT_SUMMARY = "Run Amber Protocol command.";

const COMMAND_OUTPUT = {
	catalog: {
		usage:
			"Usage: amber catalog <list|get|associate|unassociate|refresh|scan-root> --target <repo> [--kind <kind>] [--id <id>] [--record <json>] [--path <directory>] [--depth <0-4>] [--yes] [--json]",
	},
	init: {
		dryRun: true,
		usage:
			"Usage: amber init --target <repo> [--with-wiki] [--skip-detection] [--json] [--dry-run]",
	},
	audit: { summary: true },
	wiki: { dryRun: true },
	plan: {
		dryRun: true,
		usage: "Usage: amber plan --target <repo> --feature <id> [--title <text>] [--json] [--dry-run]",
	},
	gate: {
		usage: [
			"Usage: amber gate <evaluate|show|list> --target <repo> [--json]  (F050 Gate Contracts)",
			"       amber gate evaluate --target <repo> --gate <identity> --subject <subject> [--revision <n>] [--now <iso>] [--json]",
			"       amber gate show --target <repo> (--index <n> | --gate <identity> [--subject <subject>]) [--json]",
			"       amber gate list --target <repo> [--gate <identity>] [--subject <subject>] [--verdict <pass|fail>] [--json]",
			"       amber gate --target <repo> --plan <relative-plan-path> [--confirm] [--json]  (legacy plan gate)",
		].join("\n"),
	},
	review: { usage: "Usage: amber review --target <repo> --plan <relative-plan-path> [--json]" },
	accept: {
		usage:
			"Usage: amber accept --target <repo> --plan <relative-plan-path> [--session <id>] [--strict] [--json]",
	},
	learnings: {
		usage:
			"Usage: amber learnings --target <repo> [--feature <id>] [--reviewed --owner <id>] [--surface <path>] [--json]",
	},
	"break-loop": {
		usage:
			'Usage: amber break-loop --target <repo> --issue <n> --title "<title>" --recurrence <n> | amber break-loop validate --target <repo> --file <path> [--json]',
	},
	handoff: {
		usage: [
			"Usage: amber handoff --target <repo> [--json]",
			"       amber handoff bundle --target <repo> [--output-dir <dir>] [--replay-scope <sessionId|runId>] [--json]",
			"       amber handoff validate --target <repo> [--bundle-dir <dir>] [--json]",
		].join("\n"),
	},
	explain: { usage: "Usage: amber explain [<code>] [--markdown <path>] [--json]" },
	hooks: {
		usage:
			"Usage: amber hooks <check|install|uninstall|status> --target <repo> | amber hooks breadcrumb <print|install|uninstall|status> --target <repo> [--format json|text] [--platform claude] [--json]",
	},
	loop: {
		usage:
			"Usage: amber loop <inspect|recommend|run|approve|verify-ledger|record|status|validate-loop> [--target <repo>] [--file <pack>] [--contract <id>] [--dry-run|--execute] [--reviewer <name>] [--json]",
	},
	ledger: {
		usage:
			"Usage: amber ledger <export|seal|verify-anchoring> --target <repo> [--format json|csv|otlp-json] [--home loops|routes|sessions|all] [--out <path>] [--reviewer <name>] [--adopt-legacy] [--json]",
	},
	governance: {
		usage: [
			"Usage: amber governance <docs|evidence|policy|audit|readiness|report|standards|rules> [--target <repo>] [--json]",
			"       amber governance report --target <repo> [--output <file> --confirm] [--json]",
			"       amber governance rules <init|inspect|check> --target <repo> [--command <cmd>]",
		].join("\n"),
	},
	route: {
		usage:
			"Usage: amber route <list|inspect|validate|test|approve|verify-ledger> <route-id> [--target <repo>] [--execute] [--stage <name>] [--reviewer <name>] [--json]",
	},
	session: {
		usage:
			"Usage: amber session <start|status|list|abort|continue|complete-check|complete|verify|approve|verify-ledger|lease|run|settle> [--target <repo>] [--session <id>] [--goal <goal>] [--json]",
	},
	status: { usage: "Usage: amber status --target <repo> [--json]" },
	drift: {
		usage:
			"Usage: amber drift --target <repo> [--scope artifact|wiki|scaffold|all] [--format text|json|gh-annotations] [--no-fail] [--json]",
	},
	sync: {
		usage:
			"Usage: amber sync --target <repo> [--execute] [--json] | amber sync envelope <pack|unpack|compat|validate> ... | amber sync session <run|push|pull|list|replay|conflicts> --target <repo> [--json]",
	},
	workflow: {
		usage: [
			"Usage: amber workflow <assess|findings|plan|compare> --target <repo>",
			"       amber workflow assess --target <repo> [--format json|markdown] [--output-dir <path>] [--no-sessions]",
			"       amber workflow findings --target <repo> --report <path>",
			"       amber workflow plan --target <repo> --report <path> --finding <id>",
			"       amber workflow compare --target <repo> --baseline <path> --current <path>",
		].join("\n"),
	},
	next: {
		usage:
			"Usage: amber next --target <repo> [--feature <id>] [--session <id>] [--objective <text>] [--json]",
	},
	memory: {
		usage:
			"Usage: amber memory <request|ingest|approve|book|abandon|status> [--target <repo>] [--json]",
	},
	artifact: {
		usage: [
			"Usage: amber artifact admit --target <repo> --id <identity> --body <markdown> [--type <intent|spec|plan|decision|gate|policy>] [--expected-head <n>] [--supersedes-revision <n>] [--idempotency-key <key>] [--transition <name>] [--trace <type>:<identity>[@<revision>]] [--scope <tag>] [--extension <ns>.<key>=<value>] [--decision-kind <acceptance|approval|review>] [--principal <id>] [--json]",
			"       amber artifact show --target <repo> --id <identity> [--type <type>] [--revision <n>] [--json]",
			"       amber artifact list --target <repo> [--json]",
		].join("\n"),
	},
	principal: {
		usage: [
			"Usage: amber principal register --target <repo> --id <id> --kind <human|service> [--role <role>] [--membership <org>] [--capability <capability>] [--scope <scope>] [--valid-from <iso>] [--valid-to <iso>] [--issuer <name>] [--json]",
			"       amber principal show --target <repo> --id <id> [--json]",
			"       amber principal list --target <repo> [--json]",
			"       amber principal revoke --target <repo> --id <id> [--reason <text>] [--json]",
		].join("\n"),
	},
	eval: {
		usage: [
			"Usage: amber eval <run|list|show|admit> --target <repo> [--json]",
			"       amber eval run --target <repo> [--suite instruction-surface] [--json]",
			"       amber eval admit --target <repo> --producer <principal> [--suite instruction-surface] [--definition-id <identity>] [--outcome-id <identity>] [--evidence-id <id>] [--subject <subject>] --yes [--json]",
			"       amber eval list --target <repo> [--json]",
			"       amber eval show --id <evalId> --target <repo> [--json]",
		].join("\n"),
	},
	evidence: {
		usage: [
			"Usage: amber evidence <record|verify|show|list> --target <repo> [--json]",
			"       amber evidence record --target <repo> --id <id> --producer <principal> --assurance <unavailable|observed|replayable> --subject <what> [--scope <scope>] [--input <text>] [--tool <text>] [--env <key=value>] [--outputs <text>] --status <pass|fail> [--replay-of <definition>] [--json]",
			"       amber evidence verify --target <repo> --id <id> --verifier <principal> [--json]",
			"       amber evidence show --target <repo> --id <id> [--json]",
			"       amber evidence list --target <repo> [--json]",
		].join("\n"),
	},
	approval: {
		usage: [
			"Usage: amber approval <grant|revoke|consume|show|list> --target <repo> [--json]",
			"       amber approval grant --target <repo> --id <id> --approver <human-principal> --subject <what> --valid-until <iso> [--scope <scope>] [--yes] [--json]",
			"       amber approval revoke --target <repo> --id <id> --revoker <human-principal> [--json]",
			"       amber approval consume --target <repo> --id <id> --decision-identity <identity> --body <markdown> [--trace decides:<type>:<identity>[@<revision>]] [--scope <scope>] [--yes] [--json]",
			"       amber approval show --target <repo> --id <id> [--json]",
			"       amber approval list --target <repo> [--json]",
		].join("\n"),
	},
	contracts: {
		usage: "Usage: amber contracts validate [--target <amber-checkout>] [--json]",
	},
	harness: {
		usage: [
			"Usage: amber harness admit --file <contract.json> --target <repo> [--json]",
			"       amber harness inspect (--contract <id> | --all) --target <repo> [--json]",
			"       amber harness start --contract <id> [--from-loop <loopId> [--file <pack.json>]] [--run <id>] [--agent <id>] --target <repo> [--json]",
			"       amber harness bind --run <id> --from-loop <loopId> --target <repo> [--json]",
			"       amber harness tool admit --file <tool.json> --target <repo> [--json]",
			"       amber harness tool (list | inspect --tool <id> | check --tool <id>) --target <repo> [--json]",
			"       amber harness execution admit --file <contract.json> --target <repo> [--json]",
			"       amber harness execution prepare --contract <id> --run <id> --target <repo> [--json]",
			"       amber harness execution evaluate --run <id> [--file observed.json] --target <repo> [--json]",
			"       amber harness execution run --run <id> --command-id <id> [--ledger <name>] [--budget-minutes <n>] [--producer <principal>] [--request-id <id>] --target <repo> [--json]",
			"       amber harness execution release --run <id> --target <repo> [--json]",
			"       amber harness execution cancel --run <id> --decision <identity>@<revision> --reason <text> --target <repo> [--json]",
			"       amber harness execution handles [--run <id>] --target <repo> [--json]",
			"       amber harness execution terminate [--run <id>] --target <repo> [--json]  # explicit refusal; no live handle",
			"       amber harness execution inspect (--contract <id> | --run <id>) --target <repo> [--json]",
			"       amber harness runtime jobs --target <repo> [--json]",
			"       amber harness runtime schedule admit --file <schedule.json> --target <repo> [--json]",
			"       amber harness runtime schedule (list | show --schedule <id>) --target <repo> [--json]",
			"       amber harness runtime schedule revoke --schedule <id> --decision <identity>@<revision> --reason <text> --target <repo> [--json]",
			"       amber harness runtime tick [--schedule <id>] [--now <iso>] --target <repo> [--json]",
			"       amber harness runtime daemon (start [--poll-ms <n>] | stop | status) --target <repo> [--json]",
			"       amber harness context admit --file <grant.json> --target <repo> [--json]",
			"       amber harness context check --subject <s> --resource <prefix> --purpose <p> [--classification <c>] [--now <iso>] [--run <id>] --target <repo> [--json]",
			"       amber harness context revoke --grant <id> --revoker <who> --target <repo> [--json]",
			"       amber harness advance --run <id> --to <state> [--reason <text>] [--check <name:pointer> ...] --target <repo> [--json]",
			"       amber harness checkpoint (capture | list | verify --run <id> [--checkpoint <id>] | inspect --run <id> --checkpoint <id>) --target <repo> [--json]",
			"       amber harness attempt (list --run <id> | inspect --run <id> --attempt <id>) --target <repo> [--json]",
			"       amber harness lifecycle [--run <id>] --target <repo> [--json]",
			"       amber harness validate --run <id> [--eval-result <identity>@<revision>] [--held-out <identity>@<revision>] --target <repo> [--json]",
			"       amber harness replay --run <id> --target <repo> [--json]",
			"       amber harness propose-regression --run <id> --target <repo> [--json]",
			"       amber harness trace --run <id> --target <repo> [--json]",
			"       amber harness events [--run <id>] --target <repo> [--json]",
			"       amber harness policy check --run <id> --target <repo> [--json]",
			"       amber harness capabilities --target <repo> [--json]",
			"       amber harness eval [--run <id>] --target <repo> [--json]",
			"       amber harness legacy [task --task <id> | profile] --target <repo> [--json]",
			"       amber harness diff --from <runId> --to <runId> --target <repo> [--json]",
			"       amber harness status [--run <id>] --target <repo> [--json]",
		].join("\n"),
	},
	policy: {
		usage: [
			"Usage: amber policy <evaluate|show|list> --target <repo> [--json]",
			"       amber policy evaluate --target <repo> --org-policy <id> --tenant-policy <id> --subject <subject> --submitter <principal> --capability <capability> --approval <id> --gate-outcome-index <n> [--repo-policy <id>] [--play-policy <id>] [--gate-policy <id>] [--delegator <principal>] [--now <iso>] [--json]",
			"       amber policy show --target <repo> --index <n> [--json]",
			"       amber policy list --target <repo> [--subject <subject>] [--submitter <principal>] [--capability <capability>] [--verdict pass|deny] [--json]",
		].join("\n"),
	},
	adapter: {
		usage: [
			"Usage: amber adapter <register|read|candidate|compare|comparisons|cutover|rollback|cutovers|show|list|receipts> --target <repo> [--json]",
			"       amber adapter register --target <repo> --id <id> --adapter-owner <owner> --record-type <type> --record-version <version> --scope <scope> --identity-map <strategy> --freshness-ms <ms> [--allow-path <prefix>] [--adapter-version <version>] [--json]",
			"       amber adapter read --target <repo> --id <id> --source <path> --record-id <id> [--record-type <type>] [--record-version <version>] [--expected-source-hash <sha256:...>] [--scope <scope>] [--json]",
			"       amber adapter candidate --target <repo> --id <id> --source <path> --record-id <id> [--record-type <type>] [--record-version <version>] [--expected-source-hash <sha256:...>] [--scope <scope>] [--json]",
			"       amber adapter compare --target <repo> --id <id> --fixture <json> [--scope <scope>] [--json]",
			"       amber adapter comparisons --target <repo> [--id <adapter-id>] [--scope <scope>] [--json]",
			"       amber adapter cutover --target <repo> --id <id> --cutover-id <id> --artifact-type <type> --generation <gen> --comparison-index <n> --decision-identity <identity> --revision <n> --confirmed-by <owner> --rollback-evidence <ref> [--scope <scope>] [--json]",
			"       amber adapter rollback --target <repo> --cutover-id <id> --decision-identity <identity> --revision <n> --confirmed-by <owner> --evidence <ref> [--json]",
			"       amber adapter cutovers --target <repo> [--id <adapter-id>] [--scope <scope>] [--json]",
			"       amber adapter show --target <repo> --id <id> [--json]",
			"       amber adapter list --target <repo> [--json]",
			"       amber adapter receipts --target <repo> [--id <adapter-id>] [--json]",
		].join("\n"),
	},
	release: {
		usage: [
			"Usage: amber release <prepare|authorize|deploy|rollback|transactions|status|receipts|show|list> --target <repo> [--json]",
			"       amber release prepare --target <repo> --id <release-id> --commit <40-hex> --change-artifact <type>:<identity>@<rev> --evidence-item <evidence-id> --review-logic <evidence-id> --review-security <evidence-id> --review-spec <evidence-id> --environment development|staging|production --release-policy <identity>@<rev> --runner <runner-id> --runner-version <version> --capability <name> --capability-version <version> --credential none|scoped --rollback <evidence-id> [--json]",
			"       amber release authorize --target <repo> --id <release-id> [--approval <id>] [--decision-identity <identity>] [--body <markdown>] [--trace <decides:...>] [--scope <scope>] [--rehearsal <evidence-id>] [--branch-protection <evidence-id>] [--code-owner <identity>@<rev>] [--release-manager <identity>@<rev>] [--release-gate-index <n>] [--environment-gate-index <n>] [--json]",
			"       amber release deploy --target <repo> --id <release-id> --request-hash <sha256:...> [--json]",
			"       amber release rollback --target <repo> --id <release-id> --request-hash <sha256:...> [--json]",
			"       amber release transactions --target <repo> [--id <release-id>] [--json]",
			"       amber release status --target <repo> --id <release-id> [--json]",
			"       amber release receipts --target <repo> --id <release-id> [--json]",
			"       amber release show --target <repo> --id <release-id> [--json]",
			"       amber release list --target <repo> [--environment <env>] [--json]",
		].join("\n"),
	},
	runner: {
		usage: [
			"Usage: amber runner <register|capability|request|authorize|requests|prepare|settle|abort|rolled-back|executions|show|list> --target <repo> [--json]",
			"       amber runner register --target <repo> --id <id> --runner-version <version> --integrity <sha256:...> --runner-owner <owner> --decision-identity <identity> --revision <n> [--json]",
			"       amber runner capability --target <repo> --id <runner-id> --runner-version <version> --capability <name> --capability-version <version> --effect <effect> [--effect <effect>] [--path-prefix <prefix>] --timeout-ms <n> --credential none|scoped --rollback <declaration> --decision-identity <identity> --revision <n> [--json]",
			"       amber runner request --target <repo> --id <runner-id> --runner-version <version> --capability <name> --capability-version <version> --repository <repo-id> --path <path> --environment development|staging|production --timeout-ms <n> --effect <effect> --credential none|scoped --rollback <declaration> [--scope <scope>] [--input-hash <sha256:...>] [--credential-handle <id>] [--credential-purpose <purpose>] [--credential-scope <scope>] [--credential-expires <iso>] [--rehearsal <evidence-id>] [--json]",
			"       amber runner authorize --target <repo> --request-hash <sha256:...> --approval <id> --decision-identity <identity> --body <markdown> [--trace <decides:...>] [--scope <scope>] [--json]",
			"       amber runner requests --target <repo> [--environment <env>] [--status requested|authorized|denied] [--json]",
			"       amber runner prepare --target <repo> --request-hash <sha256:...> --id <runner-id> --runner-version <version> --integrity <sha256:...> [--json]",
			"       amber runner settle --target <repo> --request-hash <sha256:...> --receipt <json-file> [--json]",
			"       amber runner abort --target <repo> --request-hash <sha256:...> --reason <text> [--json]",
			"       amber runner rolled-back --target <repo> --request-hash <sha256:...> --evidence <evidence-id> --reason <text> [--json]",
			"       amber runner executions --target <repo> [--status attempted|timed-out|failed|committed|rolled-back] [--json]",
			"       amber runner show --target <repo> --id <id> [--json]",
			"       amber runner list --target <repo> [--json]",
		].join("\n"),
	},
	maintain: {
		usage: [
			"Usage: amber maintain <register-detector|detect|propose|triage|complete|rollup|detectors|findings|proposals> --target <repo> [--json]",
			"       amber maintain register-detector --target <repo> --id <detector-id> --detector-version <version> --metric <name> --source <origin> --baseline <number> --rule <tier>:<ge|gt|le|lt>:<threshold> [--rule ...] --window-ms <n> --scope <scope> --cooldown-ms <n> --max-observations <n> --owner <principal> [--policy <identity>@<revision>] --decision-identity <identity> --revision <n> [--now <iso>] [--json]",
			"       amber maintain detect --target <repo> --id <detector-id> --detector-version <version> --subject <subject> --window-from <iso> --window-to <iso> --value <number> --observation-hash <sha256:...> [--json]",
			"       amber maintain propose --target <repo> --finding-index <n> [--json]",
			"       amber maintain triage --target <repo> --fingerprint <sha256:...> --outcome fix|schedule|dismiss [--reason <text>] --decision-identity <identity> --revision <n> [--json]",
			"       amber maintain complete --target <repo> --fingerprint <sha256:...> --intent <identity>@<rev> --eval <identity>@<rev> --eval-result <identity>@<rev> [--json]",
			"       amber maintain rollup --target <repo> --limit <n> [--json]",
			"       amber maintain detectors --target <repo> [--json]",
			"       amber maintain findings --target <repo> [--id <detector-id>] [--fingerprint <sha256:...>] [--json]",
			"       amber maintain proposals --target <repo> [--fingerprint <sha256:...>] [--json]",
		].join("\n"),
	},
	retention: {
		usage: [
			"Usage: amber retention <classify|evaluate|classifications|hold|release|holds|holder|holders|candidate|authorize|candidates|execute|settle|status|proof> --target <repo> [--json]",
			"       amber retention classify --target <repo> --record <type>:<identity>@<rev> --retention-class ephemeral|operational|governance|audit --policy <identity>@<rev> [--sensitivity none|secret|personal] [--minimized] [--json]",
			"       amber retention evaluate --target <repo> [--now <iso>] [--json]",
			"       amber retention classifications --target <repo> [--type <type>] [--id <identity>] [--json]",
			"       amber retention hold --target <repo> --id <hold-id> (--record <type>:<identity>@<rev> | --subject <identity>) --reason <text> --decision-identity <identity> --revision <n> [--json]",
			"       amber retention release --target <repo> --id <hold-id> --decision-identity <identity> --revision <n> [--json]",
			"       amber retention holds --target <repo> [--status active|released] [--json]",
			"       amber retention holder --target <repo> --id <holder-id> --holder-version <version> --surface canonical-body|raw-output|cache|index|export|subscription|external --adapter <adapter-id> --adapter-version <version> --decision-identity <identity> --revision <n> [--json]",
			"       amber retention holders --target <repo> [--json]",
			"       amber retention candidate --target <repo> --id <candidate-id> [--now <iso>] [--json]",
			"       amber retention authorize --target <repo> --id <candidate-id> --approval <id> --decision-identity <identity> --body <markdown> [--trace <decides:...>] [--scope <scope>] [--json]",
			"       amber retention candidates --target <repo> [--status prepared|authorized] [--json]",
			"       amber retention execute --target <repo> --id <transaction-id> --candidate <candidate-id> [--json]",
			"       amber retention settle --target <repo> --id <transaction-id> --holder <holder-id> --holder-version <version> --status settled|refused|failed|unavailable --receipt-hash <sha256:...> [--json]",
			"       amber retention status --target <repo> --id <transaction-id> [--json]",
			"       amber retention proof --target <repo> --id <transaction-id> [--json]",
		].join("\n"),
	},
	external: {
		usage: [
			"Usage: amber external <register|effects|propose|authorize|proposals|execute|settle|reconcile|status|compensate|transactions> --target <repo> [--json]",
			"       amber external register --target <repo> --id <effect-id> --effect-version <version> --owner <owner> --system ticketing|code-review|notification|deployment|storage --operation <operation> --external-target <target> --scope <scope> --input-schema <json-schema> --idempotency idempotent|at-most-once --credential none|scoped --receipt-field <name> (--compensation-effect <effect-id> | --irreversible) --timeout-ms <n> --adapter <adapter-id> --adapter-version <version> --decision-identity <identity> --revision <n> [--json]",
			"       amber external effects --target <repo> [--system <system>] [--json]",
			"       amber external propose --target <repo> --id <proposal-id> --effect <effect-id>@<version> --payload-hash <sha256:...> --yes [--json]",
			"       amber external authorize --target <repo> --id <proposal-id> --approval <id> --decision-identity <identity> --body <markdown> [--trace <decides:...>] [--scope <scope>] [--json]",
			"       amber external proposals --target <repo> [--status proposed|authorized] [--json]",
			"       amber external execute --target <repo> --id <execution-id> --request <proposal-id> [--credential-purpose <purpose> --credential-scope <scope> --credential-expires <iso>] [--now <iso>] [--json]",
			"       amber external settle --target <repo> --id <execution-id> --request-digest <sha256:...> --status committed|failed|denied|unknown [--external-record <id>] [--response-digest <sha256:...>] [--now <iso>] [--json]",
			"       amber external reconcile --target <repo> --id <execution-id> --evidence <evidence-id> --external-record <id> [--now <iso>] [--json]",
			"       amber external status --target <repo> --id <execution-id> [--json]",
			"       amber external compensate --target <repo> --id <proposal-id> --execution <execution-id> --payload-hash <sha256:...> [--now <iso>] [--json]",
			"       amber external transactions --target <repo> [--request <proposal-id>] [--json]",
		].join("\n"),
	},
	breakglass: {
		usage: [
			"Usage: amber breakglass <grant|revoke|grants|use|show|settle|review|status> --target <repo> [--json]",
			"       amber breakglass grant --target <repo> --id <grant-id> --incident <incident> --purpose <purpose> --capability <runner:...|external:...> --exact-target <target> --scope <scope> --environment <env> --risk low|medium|high|critical --credential none|scoped --valid-from <iso> --valid-until <iso> --review-by <iso> --decision-identity <identity> --revision <n> --yes [--now <iso>] [--json]",
			"       amber breakglass revoke --target <repo> --id <grant-id> --reason <text> --decision-identity <identity> --revision <n> [--now <iso>] [--json]",
			"       amber breakglass grants --target <repo> [--status granted|used|revoked|expired] [--now <iso>] [--json]",
			"       amber breakglass use --target <repo> --id <grant-id> --request <underlying-reference> [--now <iso>] [--json]",
			"       amber breakglass show --target <repo> --id <grant-id> [--now <iso>] [--json]",
			"       amber breakglass settle --target <repo> --id <grant-id> --receipt <underlying-receipt> [--now <iso>] [--json]",
			"       amber breakglass review --target <repo> --id <grant-id> --outcome <text> --necessity <text> --impact <text> --follow-up <text> --decision-identity <identity> --revision <n> [--now <iso>] [--json]",
			"       amber breakglass status --target <repo> --id <grant-id> [--now <iso>] [--json]",
		].join("\n"),
	},
};

const DEFAULT_OUTPUT = Object.freeze({ dryRun: false, summary: false, usage: null });
// ADR-0016 decision 2: Command Definitions are the source, and help, tiers,
// stability, handlers, and the typed command set are projections of them. One
// ordered record per command keeps the public display order (an external CLI
// contract) together with both registry fields, so adding a command edits one
// literal instead of three parallel maps that only a runtime guard reconciles.
//
// `tier` (visibility) and `stability` (F083) are independent axes: stability
// says whether a family is `core` or `experimental`, never which tier it shows
// in. Default help keeps the stability-`core` commands in the `journey`/`core`
// tiers; the six experimental families stay callable and are marked only under
// `amber --all`.
const COMMAND_RECORDS = Object.freeze([
	Object.freeze({ name: "audit", tier: "core", stability: "core" }),
	Object.freeze({ name: "catalog", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "init", tier: "core", stability: "core" }),
	Object.freeze({ name: "doctor", tier: "core", stability: "core" }),
	Object.freeze({ name: "next", tier: "journey", stability: "core" }),
	Object.freeze({ name: "plan", tier: "core", stability: "core" }),
	Object.freeze({ name: "handoff", tier: "core", stability: "core" }),
	Object.freeze({ name: "session", tier: "core", stability: "core" }),
	Object.freeze({ name: "wiki", tier: "expert", stability: "core" }),
	Object.freeze({ name: "gate", tier: "expert", stability: "core" }),
	Object.freeze({ name: "policy", tier: "expert", stability: "core" }),
	Object.freeze({ name: "adapter", tier: "expert", stability: "core" }),
	Object.freeze({ name: "runner", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "release", tier: "expert", stability: "core" }),
	Object.freeze({ name: "maintain", tier: "expert", stability: "core" }),
	Object.freeze({ name: "retention", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "external", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "breakglass", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "review", tier: "expert", stability: "core" }),
	Object.freeze({ name: "accept", tier: "expert", stability: "core" }),
	Object.freeze({ name: "learnings", tier: "expert", stability: "core" }),
	Object.freeze({ name: "break-loop", tier: "expert", stability: "core" }),
	Object.freeze({ name: "pack", tier: "expert", stability: "core" }),
	Object.freeze({ name: "profile", tier: "deprecated", stability: "core" }),
	Object.freeze({ name: "task", tier: "deprecated", stability: "core" }),
	Object.freeze({ name: "result", tier: "deprecated", stability: "core" }),
	Object.freeze({ name: "maintenance", tier: "expert", stability: "core" }),
	Object.freeze({ name: "loop", tier: "expert", stability: "core" }),
	Object.freeze({ name: "ledger", tier: "expert", stability: "core" }),
	Object.freeze({ name: "route", tier: "expert", stability: "core" }),
	Object.freeze({ name: "status", tier: "expert", stability: "core" }),
	Object.freeze({ name: "drift", tier: "expert", stability: "core" }),
	Object.freeze({ name: "sync", tier: "expert", stability: "experimental" }),
	Object.freeze({ name: "migrate", tier: "expert", stability: "core" }),
	Object.freeze({ name: "governance", tier: "expert", stability: "core" }),
	Object.freeze({ name: "execution", tier: "expert", stability: "core" }),
	Object.freeze({ name: "security", tier: "expert", stability: "core" }),
	Object.freeze({ name: "feature", tier: "expert", stability: "core" }),
	Object.freeze({ name: "clean", tier: "expert", stability: "core" }),
	Object.freeze({ name: "explain", tier: "expert", stability: "core" }),
	Object.freeze({ name: "hooks", tier: "expert", stability: "core" }),
	Object.freeze({ name: "workflow", tier: "expert", stability: "core" }),
	Object.freeze({ name: "context", tier: "expert", stability: "core" }),
	Object.freeze({ name: "memory", tier: "expert", stability: "core" }),
	Object.freeze({ name: "projection", tier: "expert", stability: "core" }),
	Object.freeze({ name: "knowledge", tier: "expert", stability: "core" }),
	Object.freeze({ name: "phase", tier: "expert", stability: "core" }),
	Object.freeze({ name: "artifact", tier: "expert", stability: "core" }),
	Object.freeze({ name: "principal", tier: "expert", stability: "core" }),
	Object.freeze({ name: "eval", tier: "expert", stability: "core" }),
	Object.freeze({ name: "evidence", tier: "expert", stability: "core" }),
	Object.freeze({ name: "approval", tier: "expert", stability: "core" }),
	Object.freeze({ name: "contracts", tier: "expert", stability: "core" }),
	Object.freeze({ name: "harness", tier: "expert", stability: "experimental" }),
]);
const VALID_TIERS = new Set(["core", "journey", "deprecated", "expert"]);
const VALID_STABILITIES = new Set(["core", "experimental"]);
// Projections. The export names stay exactly as callers already use them; only
// the source of truth moved. `COMMANDS` carries the canonical public order.
const COMMANDS = Object.freeze(COMMAND_RECORDS.map((record) => record.name));
const COMMAND_TIERS = Object.freeze(
	Object.fromEntries(COMMAND_RECORDS.map((record) => [record.name, record.tier])),
);
const COMMAND_STABILITIES = Object.freeze(
	Object.fromEntries(COMMAND_RECORDS.map((record) => [record.name, record.stability])),
);
// F083: stability is the second registry field carried by each record — `core`
// or `experimental`, never a visibility tier. Both fields now live in the same
// literal as the name, so a missing or orphaned tier/stability is no longer
// representable: there is no second map to fall out of sync.

const commandNames = new Set(COMMANDS);
const missingHelp = COMMANDS.filter((name) => !Object.hasOwn(COMMAND_HELP, name));
const orphanedHelp = Object.keys(COMMAND_HELP).filter((name) => !commandNames.has(name));
const orphanedOutput = Object.keys(COMMAND_OUTPUT).filter((name) => !commandNames.has(name));
// The tier/stability maps are projections of COMMAND_RECORDS, so the four drift
// guards that used to reconcile them with COMMANDS are structurally impossible.
// What stays checkable is the declaration itself: a record whose tier or
// stability falls outside the closed set, or a duplicate name, would silently
// shadow another command's projection.
const invalidRecords = COMMAND_RECORDS.filter(
	(record) => !VALID_TIERS.has(record.tier) || !VALID_STABILITIES.has(record.stability),
).map((record) => record.name);
const duplicateRecords = COMMANDS.filter((name, index, names) => names.indexOf(name) !== index);
if (
	missingHelp.length > 0 ||
	orphanedHelp.length > 0 ||
	orphanedOutput.length > 0 ||
	invalidRecords.length > 0 ||
	duplicateRecords.length > 0
) {
	throw new Error(
		`Invalid Command definitions: missing help [${missingHelp.join(", ")}], orphaned help [${orphanedHelp.join(", ")}], orphaned output [${orphanedOutput.join(", ")}], invalid tier/stability [${invalidRecords.join(", ")}], duplicate command [${duplicateRecords.join(", ")}].`,
	);
}
const COMMAND_DEFINITIONS = Object.freeze(
	Object.fromEntries(
		COMMANDS.map((name) => [
			name,
			Object.freeze({
				name,
				tier: COMMAND_TIERS[name],
				stability: COMMAND_STABILITIES[name],
				typed: TYPED_COMMAND_NAMES.has(name),
				help: COMMAND_HELP[name],
				output: Object.freeze({ ...DEFAULT_OUTPUT, ...(COMMAND_OUTPUT[name] || {}) }),
			}),
		]),
	),
);
const DEFAULT_COMMANDS = Object.freeze(
	COMMANDS.filter(
		(name) =>
			COMMAND_DEFINITIONS[name].stability === "core" &&
			["journey", "core"].includes(COMMAND_DEFINITIONS[name].tier),
	),
);

function commandSummary(command) {
	const help = COMMAND_DEFINITIONS[command]?.help;
	if (help === undefined) {
		return DEFAULT_SUMMARY;
	}
	return Array.isArray(help) ? help.join("\n") : help;
}

function commandUsageLine(command) {
	const definition = COMMAND_DEFINITIONS[command];
	if (!definition) return null;
	if (definition.output.usage) return definition.output.usage;
	const options = ["[--json]"];
	if (definition.output.dryRun) options.push("[--dry-run]");
	if (definition.output.summary) options.push("[--summary]");
	return `Usage: amber ${command} --target <repo> ${options.join(" ")}`;
}

function bindCommandHandlers(handlers) {
	validateCommandRegistry();
	const handlerNames = Object.keys(handlers);
	const missing = COMMANDS.filter((name) => typeof handlers[name] !== "function");
	const orphaned = handlerNames.filter((name) => !COMMAND_DEFINITIONS[name]);
	if (missing.length > 0 || orphaned.length > 0) {
		throw new Error(
			`Invalid Command registration: missing handlers [${missing.join(", ")}], orphaned handlers [${orphaned.join(", ")}].`,
		);
	}
	return Object.freeze(
		Object.fromEntries(
			COMMANDS.map((name) => [
				name,
				Object.freeze({ definition: COMMAND_DEFINITIONS[name], handler: handlers[name] }),
			]),
		),
	);
}

function validateCommandRegistry({
	definitions = COMMAND_DEFINITIONS,
	capabilities = COMMAND_CAPABILITIES,
} = {}) {
	const undefinedCommands = [
		...new Set(
			Object.keys(capabilities)
				.map((key) => key.split("/")[0])
				.filter((command) => !definitions[command]),
		),
	].sort();
	if (undefinedCommands.length > 0) {
		throw new Error(
			`Invalid Command registry: capabilities reference undefined commands [${undefinedCommands.join(", ")}].`,
		);
	}
	const capabilityCommands = new Set(Object.keys(capabilities).map((key) => key.split("/")[0]));
	const typedDefinitions = new Set(
		Object.values(definitions)
			.filter((definition) => definition.typed === true)
			.map((definition) => definition.name),
	);
	const missingCapabilities = [...typedDefinitions]
		.filter((command) => !capabilityCommands.has(command))
		.sort();
	const untypedCapabilities = [...capabilityCommands]
		.filter((command) => !typedDefinitions.has(command))
		.sort();
	if (missingCapabilities.length > 0 || untypedCapabilities.length > 0) {
		throw new Error(
			`Invalid Command registry: typed parity mismatch; missing capabilities [${missingCapabilities.join(", ")}], untyped capabilities [${untypedCapabilities.join(", ")}].`,
		);
	}
	return true;
}

validateCommandRegistry();

const TYPED_COMMANDS = Object.freeze(
	new Set(
		Object.values(COMMAND_DEFINITIONS)
			.filter((definition) => definition.typed === true)
			.map((definition) => definition.name),
	),
);
const KNOWN_UNTYPED_SUBCOMMANDS = Object.freeze(
	new Set([
		"session/list",
		"session/abort",
		"session/continue",
		"session/complete-check",
		"session/complete",
		"session/verify-ledger",
		"route/inspect",
		"route/validate",
		"route/approve",
		"route/verify-ledger",
		"governance/audit",
		"governance/docs",
		"governance/evidence",
		"governance/policy",
		"governance/rules",
		"governance/standards",
		"governance/readiness",
		"loop/inspect",
		"loop/run",
		"loop/approve",
		"loop/verify-ledger",
		"loop/record",
		"loop/status",
		"loop/validate-loop",
		"ledger/seal",
		"ledger/verify-anchoring",
		"ledger/verify",
		"memory/request",
		"memory/ingest",
		"memory/book",
		"context/load",
		"eval/list",
		"eval/show",
		"external/register",
		"external/effects",
		"external/authorize",
		"external/proposals",
		"external/execute",
		"external/settle",
		"external/reconcile",
		"external/status",
		"external/compensate",
		"external/transactions",
		"breakglass/revoke",
		"breakglass/grants",
		"breakglass/use",
		"breakglass/show",
		"breakglass/settle",
		"breakglass/review",
		"breakglass/status",
		// Context/runtime contract §5.4: only the request and settle stages are
		// projected as typed Actions (amber.runner.request / amber.runner.settle,
		// both approval-required). Every other runner subcommand stays CLI
		// surface with no MCP projection and no new authority.
		"runner/register",
		"runner/capability",
		"runner/authorize",
		"runner/requests",
		"runner/prepare",
		"runner/abort",
		"runner/executions",
		"runner/list",
		"runner/rolled-back",
		"runner/show",
		// F065 H0 (ADR-0100/0101): the harness command is CLI-only, untyped — no
		// MCP projection, no COMMAND_CAPABILITIES entries, no new authority.
		"harness/admit",
		"harness/inspect",
		"harness/start",
		"harness/advance",
		"harness/status",
		"harness/bind",
		"harness/tool",
		"harness/execution",
		"harness/context",
	]),
);

function capabilityFor(command, subcommand) {
	return COMMAND_CAPABILITIES[capabilityKey(command, subcommand)] || null;
}

function isGovernedCommand(command) {
	return TYPED_COMMANDS.has(command);
}

function knownSubcommands(command) {
	const prefix = `${command}/`;
	const registered = [
		...new Set([...Object.keys(COMMAND_CAPABILITIES), ...KNOWN_UNTYPED_SUBCOMMANDS]),
	]
		.filter((key) => key.startsWith(prefix))
		.map((key) => key.slice(prefix.length));
	return [...new Set([...registered, ...documentedSubcommands(command)])].sort();
}

module.exports = {
	COMMANDS,
	DEFAULT_COMMANDS,
	COMMAND_TIERS,
	COMMAND_STABILITIES,
	COMMAND_DEFINITIONS,
	TYPED_COMMANDS,
	KNOWN_UNTYPED_SUBCOMMANDS,
	commandSummary,
	documentedSubcommandDetails,
	commandUsageLine,
	commandInvocationContract,
	capabilityFor,
	isGovernedCommand,
	knownSubcommands,
	validateCommandRegistry,
	bindCommandHandlers,
};
