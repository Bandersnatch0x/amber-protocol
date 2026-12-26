"use strict";

// Deep adapter surface for the web console (ADR-0007 / architecture deepening T5).
// Folds lifecycle + completion composition so the web does not recompose
// buildContext → inferNextStep → evaluateLifecycle across the createRequire seam.
// Does NOT re-export LifecycleContext or the primitive builders.

const fs = require("node:fs");
const path = require("node:path");

const { buildContext, inferNextStep, evaluateLifecycle } = require("./core/lifecycle");
const {
	evaluateCompletion,
	formatCompletion,
	isLiveHandoff,
	hasHandoffEvidence,
} = require("./completion-check");
const { runEvidenceCommand } = require("./core/evidence-runner");
const { validateHandoffBundle, defaultBundleDir } = require("./core/handoff-bundle");
const { validateHandoff } = require("./core/audit");
const { renderHandoff } = require("./handoff-command");
const { findMostRecentSession } = require("./session-commands");
const { buildGovernanceReport } = require("./core/governance-report");
const { getFeatureBoard } = require("./core/feature-board");
const { inspectLearningWriteBack } = require("./core/learning-writeback");
const { readSessionManifest } = require("./session-manifest");
const { resolveStateDirForRead } = require("./state-dir-resolver");
const loopPolicy = require("./core/loop-policy");
const loopLedger = require("./core/loop-ledger");
const { isLegalTransition, STATES } = require("./session-state-machine");
// F059 T2–T5 seam-debt repayment: read-only re-exports so the web knowledge
// surfaces (graph reader, recent feed, cited QA, LLM prompt identity) require
// this adapter instead of deep core modules. No extra depth, no writes.
const { buildKnowledgeGraph } = require("./core/knowledge-graph");
const { sha256Hex, canonicalJson } = require("./core/context-hash");
const maintenance = require("./core/maintenance");
// Trusted-control evolution contract §3: the finding-attribution vocabulary and
// validator are the single core authority; the web suggestion surface reaches
// them only through this seam (seam guard). Frozen projection below — the web
// can neither widen the closed enums nor fork the validation.
const findingAttribution = require("./core/finding-attribution");
// Trusted-control evolution contract §6/§8 (F064 Slice 3): the shared V1–V3
// admission invariant and the `suggestion-review` ledger family live in core;
// the web suggestion surface reaches them only through this seam — it can
// neither fork the validity rules nor hand-write chain appends.
const { validateEvolutionAdmission } = require("./core/evolution-validity");
const suggestionReview = require("./core/ledger-suggestion-review");
// Trusted-control evolution contract §9 / E8 (plan Slice 4): recurrence is a
// rate over an exposure denominator, derived once in core. The web suggestion
// surface reaches the derivation only through this seam — it can neither fork
// the rate rule nor fabricate a number where the denominator is unknown.
const recurrence = require("./core/recurrence");
const catalog = require("./catalog");
const workEvidence = require("./work-evidence");
const { dispatchTypedInvocation } = require("./cli-typed-seam");

/**
 * Containment guard for caller-supplied session ids — the CLI-side twin of
 * apps/web/server/lib/safe-path.ts `resolveWithin`. Resolves `sessionId`
 * under `<stateDir>/sessions/` and returns the directory only when it stays
 * inside it. Traversal ids (`../../evil`) and absolute paths return null, so
 * a hostile id is treated exactly like an unknown session (empty state)
 * instead of becoming an out-of-bounds manifest read.
 *
 * @param {string} targetRoot
 * @param {string} sessionId
 * @returns {string | null}
 */
function resolveSessionDirWithin(targetRoot, sessionId) {
	const sessionsDir = path.resolve(resolveStateDirForRead(targetRoot, { quiet: true }), "sessions");
	const resolved = path.resolve(sessionsDir, sessionId);
	const rel = path.relative(sessionsDir, resolved);
	if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
		return null;
	}
	return resolved;
}

/**
 * Fold buildContext + inferNextStep + evaluateLifecycle into one web-shaped DTO.
 * Never returns a raw LifecycleContext handle.
 *
 * @param {string} targetRoot
 * @param {{ feature?: string, session?: string, strict?: boolean, target?: string }} [options]
 * @returns {{
 *   focus: { type: string, id: string | null, autoSelected: boolean, othersPending: number },
 *   nextStep: { id: string, label: string, why?: string, remedy?: string } | null,
 *   lifecycle: Array<{ id: string, label: string, done: boolean }>,
 *   completion?: { status: "pass" | "fail", reasons: string[], missing: string[] },
 * }}
 */
function evaluateLifecycleNext(targetRoot, options = {}) {
	const context = buildContext(targetRoot, options);
	return {
		focus: context.focus,
		nextStep: inferNextStep(context),
		lifecycle: evaluateLifecycle(context),
		...(context.completion ? { completion: context.completion } : {}),
	};
}

/**
 * Fold evaluateCompletion + formatCompletion into a flat completion DTO.
 * Target-first signature preferred by CLI-side / adapter callers.
 *
 * @param {string} projectRoot
 * @param {string} sessionId
 * @param {{ strict?: boolean, target?: string }} [options]
 * @returns {{
 *   status: "pass" | "fail",
 *   reasons: string[],
 *   missing: string[],
 *   text: string,
 *   strict: boolean,
 * }}
 */
function getCompletionStatus(projectRoot, sessionId, options) {
	// No default on `options` so Function.length is 3 (target-first overload).
	// Callers may omit options; treat missing as {}.
	const opts = options || {};
	// strict defaults true to match the web router historical helper.
	const strict = opts.strict !== false;
	const evaluation = evaluateCompletion(projectRoot, sessionId, { strict });
	return {
		...evaluation,
		strict,
		text: formatCompletion(evaluation),
	};
}

/**
 * Read-only fold over the completion-check handoff judgement (live vs scaffold
 * vs missing) plus the handoff-bundle validator. Nothing is written; the bundle
 * preview/validate path only inspects what is already on disk.
 *
 * A missing bundle is a graceful empty state, never a throw.
 *
 * @param {string} targetRoot
 * @param {string} [sessionId]
 * @returns {{
 *   handoffPath: string,
 *   state: "live" | "scaffold" | "missing",
 *   sessionEvidence: boolean,
 *   bundle: {
 *     present: boolean,
 *     valid: boolean,
 *     structureValid: boolean,
 *     deliveryReady: boolean,
 *     readinessScore: number | null,
 *     errors: string[],
 *   },
 * }}
 */
function getHandoffStatus(targetRoot, sessionId) {
	const handoffPath = path.join(targetRoot, "session-handoff.md");
	const live = isLiveHandoff(targetRoot);
	const state = live ? "live" : fs.existsSync(handoffPath) ? "scaffold" : "missing";

	// Session-scoped handoff evidence, mirroring the completion gate's G2 check.
	// The sessionId is traversal-guarded (resolveSessionDirWithin): an escaping
	// id reads as "no session evidence", never as an out-of-bounds manifest read.
	let sessionEvidence = false;
	if (sessionId) {
		const sessionDir = resolveSessionDirWithin(targetRoot, sessionId);
		const loaded = sessionDir ? readSessionManifest(sessionDir) : null;
		if (loaded && !loaded.corrupt && loaded.manifest) {
			sessionEvidence = hasHandoffEvidence(targetRoot, loaded.manifest);
		}
	}

	// Bundle validation is read-only; absent bundle → empty state, not an error.
	const bundleDir = defaultBundleDir(targetRoot);
	let bundle;
	if (!fs.existsSync(bundleDir)) {
		bundle = {
			present: false,
			valid: false,
			structureValid: false,
			deliveryReady: false,
			readinessScore: null,
			errors: [],
		};
	} else {
		const validation = validateHandoffBundle(bundleDir);
		// Same delivery-readiness composition as writeHandoffBundle, minus the write:
		// structure valid AND a coherent live handoff AND a non-blocking decision.
		const structureValid = validation.valid;
		let deliveryReady = false;
		let readinessScore = null;
		if (structureValid) {
			const report = buildGovernanceReport(targetRoot);
			readinessScore = report.scores.overall;
			const handoffValidation = validateHandoff(targetRoot);
			deliveryReady = (handoffValidation.errors || []).length === 0 && report.decision !== "block";
		}
		bundle = {
			present: true,
			valid: structureValid,
			structureValid,
			deliveryReady,
			readinessScore,
			errors: validation.errors,
		};
	}

	return { handoffPath, state, sessionEvidence, bundle };
}

/**
 * Render-only handoff preview: reuses handoff-command's pure renderHandoff so
 * the web can show what `amber handoff` WOULD write without writing anything.
 * Falls back to reading the existing session-handoff.md (marked as such) when
 * live rendering is unavailable.
 *
 * Session id semantics: renderHandoff ALWAYS targets the most recent session
 * and ignores the requested id, so when `source` is "rendered" the returned
 * `sessionId` is the ACTUALLY rendered (most recent) session id — which may
 * differ from the caller's request. The original request is preserved in
 * `requestedSessionId`. For the file fallbacks the actual session is unknown,
 * so `sessionId` echoes the request.
 *
 * @param {string} targetRoot
 * @param {string} [sessionId]
 * @returns {{
 *   sessionId: string | null,
 *   requestedSessionId: string | null,
 *   markdown: string,
 *   source: "rendered" | "session-handoff.md" | "none",
 * }}
 */
function getHandoffPreview(targetRoot, sessionId) {
	const requestedId = sessionId || null;
	try {
		const markdown = renderHandoff(targetRoot);
		// Echo the session the rendered preview actually belongs to (the most
		// recent one), not the request — same lookup renderHandoff performs.
		let renderedId = null;
		try {
			renderedId = findMostRecentSession(targetRoot, {}) || null;
		} catch {
			renderedId = null;
		}
		return {
			sessionId: renderedId,
			requestedSessionId: requestedId,
			markdown,
			source: "rendered",
		};
	} catch {
		const handoffPath = path.join(targetRoot, "session-handoff.md");
		if (fs.existsSync(handoffPath)) {
			try {
				return {
					sessionId: requestedId,
					requestedSessionId: requestedId,
					markdown: fs.readFileSync(handoffPath, "utf8"),
					source: "session-handoff.md",
				};
			} catch {
				// fall through to the empty state
			}
		}
		return {
			sessionId: requestedId,
			requestedSessionId: requestedId,
			markdown: "",
			source: "none",
		};
	}
}

/**
 * Read-only fold over buildGovernanceReport + inspectLearningWriteBack into one
 * web-shaped governance DTO. `options.featureId` is optional: without it the
 * learnings block only reports whether trigger conditions are present for the
 * lifecycle focus. Writes nothing.
 *
 * @param {string} targetRoot
 * @param {{ featureId?: string }} [options]
 * @returns {{
 *   target: string,
 *   generatedAt: string,
 *   decision: "ready" | "warn" | "block",
 *   scores: Record<string, number>,
 *   summary: Record<string, number>,
 *   findings: Array<Record<string, unknown>>,
 *   nextActions: Array<Record<string, unknown>>,
 *   errors: string[],
 *   warnings: string[],
 *   learnings: {
 *     featureId: string | null,
 *     status: string,
 *     hasTriggers: boolean,
 *     matchedCategories: string[],
 *     reviewBooked: boolean,
 *   },
 * }}
 */
function getGovernanceSummary(targetRoot, options = {}) {
	const report = buildGovernanceReport(targetRoot);
	let learnings;
	try {
		const inspection = inspectLearningWriteBack(
			targetRoot,
			options.featureId ? { featureId: options.featureId } : {},
		);
		learnings = {
			featureId: inspection.featureId,
			status: inspection.status,
			hasTriggers: inspection.matchedCategories.length > 0,
			matchedCategories: inspection.matchedCategories,
			reviewBooked: Boolean(
				inspection.learningWriteBack && inspection.learningWriteBack.reviewed === true,
			),
		};
	} catch {
		learnings = {
			featureId: options.featureId || null,
			status: "unavailable",
			hasTriggers: false,
			matchedCategories: [],
			reviewBooked: false,
		};
	}
	return {
		target: report.target,
		generatedAt: report.generatedAt,
		decision: report.decision,
		scores: report.scores,
		summary: report.summary,
		findings: report.readiness.findings,
		nextActions: report.nextActions,
		errors: report.errors,
		warnings: report.warnings,
		learnings,
	};
}

// Completion missing-item → next-action mapping for the web console. In-page
// actions render inside the console; cli-command actions surface the exact
// amber command to run.
const COMPLETION_ACTION_MAP = {
	verification: {
		action: "in-page",
		hint: "Run verification from the console evidence runner.",
	},
	approval: {
		action: "in-page",
		hint: "Approve via the gates view (/gates).",
	},
	handoff: {
		action: "cli-command",
		command: "amber handoff --target .",
		hint: "Regenerate the live session-handoff.md from current repo state.",
	},
};

const COMPLETION_ACTION_FALLBACKS = {
	goal: { hint: 'Start a session with a goal: amber session start --goal "<goal>" --target .' },
	timeline: { hint: "Timeline events are recorded automatically as governed work happens." },
	work: { hint: "Make at least one real change (commit or working-tree edit) during the session." },
	"open blockers": { hint: "Resolve or close the session's open blockers before completing." },
	"manifest not found": {
		hint: "No session manifest yet — start a session: amber session start --target .",
	},
	"manifest is corrupt": {
		hint: "Inspect the session manifest under the state dir; recover or restart the session.",
	},
};

/**
 * Fold getCompletionStatus into actionable web next-steps: each missing item
 * maps to an in-page action or an exact CLI command. When everything passes,
 * a non-completed Session gets `amber session complete --session <id>`.
 * Session lifecycle never promotes failed completion evidence to pass.
 *
 * @param {string} targetRoot
 * @param {string} sessionId
 * @returns {{
 *   status: "pass" | "fail",
 *   sessionCompleted: boolean,
 *   missing: string[],
 *   actions: Array<{ item: string, action: "in-page" | "cli-command", command?: string, hint: string }>,
 * }}
 */
function getCompletionNextActions(targetRoot, sessionId) {
	const completion = getCompletionStatus(targetRoot, sessionId);
	const sessionDir = resolveSessionDirWithin(targetRoot, sessionId);
	const loaded = sessionDir ? readSessionManifest(sessionDir) : null;
	const sessionCompleted = loaded?.manifest?.status === STATES.COMPLETED;
	if (completion.status === "pass") {
		return {
			status: "pass",
			sessionCompleted,
			missing: [],
			actions: sessionCompleted
				? []
				: [
						{
							item: "session-complete",
							action: "cli-command",
							command: `amber session complete --session ${sessionId}`,
							hint: "All completion checks pass — close the session.",
						},
					],
		};
	}
	const actions = completion.missing.map((item) => {
		const mapped = COMPLETION_ACTION_MAP[item];
		if (mapped) return { item, ...mapped };
		const fallback = COMPLETION_ACTION_FALLBACKS[item] || {
			hint: `Resolve the missing completion item: ${item}.`,
		};
		return { item, action: "cli-command", ...fallback };
	});
	return { status: "fail", sessionCompleted, missing: completion.missing, actions };
}

/**
 * Verify-policy fold: loads verify-rules.json for the target and evaluates the
 * command against the deny-wins policy (built-in destructive + composition
 * denies + custom verify-rules). The exact call evidence-runner makes before
 * spawning — so the web surface can neither relax nor fork the gate.
 *
 * @param {string} targetRoot
 * @param {string} command
 * @returns {{ allowed: boolean, reason?: string, matchedRule?: string | null, confidence?: string }}
 */
function evaluateVerifyPolicy(targetRoot, command) {
	return loopPolicy.evaluateVerifyPolicy(command, loopPolicy.loadVerifyPolicyRules(targetRoot));
}

/**
 * Append one hash-chained ledger record through the CLI SSOT (loop-ledger.js),
 * so web-written records verify against the same chain the CLI writes.
 *
 * @param {string} ledgerPath
 * @param {Record<string, unknown>} record
 * @returns {Record<string, unknown>}
 */
function appendVerificationLedgerRecord(ledgerPath, record) {
	return loopLedger.appendLedgerRecord(ledgerPath, record);
}

/**
 * Session-state fold (Issue #130): the web checks transition legality through
 * this seam instead of requiring scripts/lib/session-state-machine.js
 * directly. Delegates to the CLI SSOT predicate unchanged — the web can
 * neither relax nor fork the transition graph.
 *
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
function isLegalSessionTransition(from, to) {
	return isLegalTransition(from, to);
}

/**
 * Narrow projection of the CLI session-state vocabulary used by the web
 * control surface (idle/running pre-normalization and action legality).
 * Frozen so the web cannot mutate the SSOT values.
 */
const SESSION_STATES = Object.freeze({
	CREATED: STATES.CREATED,
	ROUTED: STATES.ROUTED,
	EXECUTING: STATES.EXECUTING,
	PAUSED: STATES.PAUSED,
});

/**
 * Maintenance inspection re-export (F059 recent-changes feed). Delegates
 * through the module object so a test stub on maintenance.inspectMaintenance
 * stays observable — the same late-binding pattern maintenance.js itself uses.
 *
 * @param {string} target
 * @param {string} [registryPath]
 * @returns {Record<string, unknown>}
 */
function inspectMaintenance(target) {
	return maintenance.inspectMaintenance(target);
}

/**
 * Finding-attribution validation delegate (trusted-control evolution contract
 * §3). Returns the core module's problem string or null — the web surface can
 * neither relax nor duplicate the closed-set validation.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function attributionProblem(value) {
	return findingAttribution.attributionProblem(value);
}

/**
 * Frozen projection of the finding-attribution vocabulary so TS consumers can
 * parity-check their local typing boundary against the runtime authority
 * without importing a deep core module.
 */
const FINDING_ATTRIBUTION = Object.freeze({
	ENTRY_SURFACES: findingAttribution.ENTRY_SURFACES,
	IMPACT_SURFACES: findingAttribution.IMPACT_SURFACES,
	RESPONSIBLE_ARTIFACTS: findingAttribution.RESPONSIBLE_ARTIFACTS,
	FIELDS: findingAttribution.FIELDS,
});

/**
 * Shared V1–V3 admission invariant delegate (trusted-control evolution
 * contract §6): mechanical presence/shape checks executed by deterministic
 * code — V1 resolvable evidence, V2 no capability reduction, V3 dual-axis
 * effect statement. Delegates to the core SSOT unchanged; the web can
 * neither relax nor duplicate it. Passing proves form, never semantic truth.
 *
 * @param {{ targetRoot: string, evidenceReferences?: unknown, operations?: unknown, expectedEffect?: unknown }} input
 * @returns {{ ok: true } | { ok: false, code: string, detail: string }}
 */
function validateEvolutionAdmissionForWeb(input) {
	return validateEvolutionAdmission(input);
}

/**
 * Recurrence-measurement delegate (trusted-control evolution contract §9,
 * E8). Derives one declared window's occurrence count, exposure denominator,
 * and rate; `recurrenceRate` is `null` (reported as `unknown`) when the
 * denominator is zero or unavailable — a number is never fabricated, and no
 * before/after improvement claim is computed anywhere. Report-only: the caller
 * carries the numbers, it never scores them.
 *
 * @param {{ occurrences?: unknown, transcriptsScanned?: unknown, window?: unknown }} input
 * @returns {{ occurrences: number, transcriptsScanned: number | null, recurrenceRate: number | null, denominator: "measured" | "unknown", window: string }}
 */
function deriveRecurrenceForWeb(input) {
	return recurrence.deriveRecurrence(input);
}

/**
 * The declared F064 window label (the newest `ceiling` transcript files per
 * host home — the same bound the collector applies).
 *
 * @param {number} ceiling
 * @returns {string}
 */
function transcriptWindowLabelForWeb(ceiling) {
	return recurrence.transcriptWindowLabel(ceiling);
}

/**
 * Frozen projection of the recurrence denominator vocabulary (the runtime
 * authority is core/recurrence.js; the closed state set).
 */
const RECURRENCE = Object.freeze({
	DENOMINATOR_STATES: recurrence.RECURRENCE_DENOMINATOR_STATES,
});

// ── `suggestion-review` ledger family seam (contract §8, F064 Slice 3) ──
// Every delegate below is a pass-through to the family assembled through
// `defineLedgerFamily`; the adapter adds no policy of its own.

/**
 * Record card promotion (§8.2 `proposed`) — idempotent per fingerprint.
 * @param {string} targetRoot
 * @param {{ fingerprint: string, evidence: object[], hosts: string[], operations: object[], attribution: object }} input
 */
function ensureSuggestionProposed(targetRoot, input) {
	return suggestionReview.ensureSuggestionProposed(targetRoot, input);
}

/**
 * Record that admission passed V1–V3 (§8.2 `validated`) — idempotent per
 * fingerprint; the fingerprint payload closes the correlation chain.
 * @param {string} targetRoot
 * @param {{ fingerprint: string }} input
 */
function recordSuggestionValidated(targetRoot, input) {
	return suggestionReview.recordSuggestionValidated(targetRoot, input);
}

/**
 * Record an admission-time validity rejection (§8.2 `rejected` with a
 * `validity:*` reason code and redacted summary) — durable once per
 * fingerprint; repeated failing scans do not grow the ledger.
 * @param {string} targetRoot
 * @param {{ fingerprint: string, reason: string, summary: string }} input
 */
function recordSuggestionValidityRejection(targetRoot, input) {
	return suggestionReview.recordSuggestionValidityRejection(targetRoot, input);
}

/**
 * Record an operator Dismiss (§8.2 `rejected` with the operator dismiss
 * reason) — every dismiss action appends.
 * @param {string} targetRoot
 * @param {{ fingerprint: string, reason: string, summary: string }} input
 */
function recordSuggestionDismissal(targetRoot, input) {
	return suggestionReview.recordSuggestionDismissal(targetRoot, input);
}

/**
 * Record a successful Apply (§8.2 `applied`) with the applied-record digest
 * (paths, before/after hashes — the bytes never ride the ledger).
 * @param {string} targetRoot
 * @param {{ fingerprint: string, applied: Array<{ path: string, beforeHash: string | null, afterHash: string | null }> }} input
 */
function recordSuggestionApplied(targetRoot, input) {
	return suggestionReview.recordSuggestionApplied(targetRoot, input);
}

/**
 * Record a successful Undo (§8.2 `undone`) with the restored-hashes digest.
 * @param {string} targetRoot
 * @param {{ fingerprint: string, restored: Array<{ path: string, hash: string | null }> }} input
 */
function recordSuggestionUndone(targetRoot, input) {
	return suggestionReview.recordSuggestionUndone(targetRoot, input);
}

/**
 * Fold the suggestion-review ledger (fail-closed chain walk + domain fold).
 * A missing ledger reads as empty; corruption throws the typed corrupt code.
 * @param {string} targetRoot
 * @returns {Array<object>} One review record per fingerprint, first-proposed order.
 */
function foldSuggestionReview(targetRoot) {
	return suggestionReview.foldSuggestionReview(targetRoot);
}

/**
 * The rejection-history hint (§8.3): informative, read-side only, never
 * blocking. Unknown on a missing/unreadable/corrupt ledger — never "no prior
 * rejection".
 * @param {string} targetRoot
 * @param {string} fingerprint
 * @returns {{ status: "none" } | { status: "unknown" } | { status: "rejected", reason: string, summary: string, at: string }}
 */
function suggestionReviewHistory(targetRoot, fingerprint) {
	return suggestionReview.suggestionReviewHistory(targetRoot, fingerprint);
}

/**
 * The §8.6 write-side precheck for Apply/Undo/Dismiss: chain walk, writer
 * guard, lock probe, and ceiling probe against the projected event — BEFORE
 * any target mutation, with nothing written on either outcome.
 * @param {string} targetRoot
 * @param {object} input - The same discriminated shape the record functions take.
 * @returns {{ ok: true } | { ok: false, code: string, errors: string[] }}
 */
function precheckSuggestionReviewAppend(targetRoot, input) {
	return suggestionReview.precheckSuggestionReviewAppend(targetRoot, input);
}

/**
 * Frozen projection of the suggestion-review event vocabulary (the runtime
 * authority is core/ledger-suggestion-review.js; the closed kind set of five).
 */
const SUGGESTION_REVIEW = Object.freeze({
	KINDS: suggestionReview.SUGGESTION_REVIEW_KINDS,
	VALIDATED_CHECKS: suggestionReview.VALIDATED_CHECKS,
	CEILING_ENV_NAME: suggestionReview.CEILING_ENV_NAME,
});

/**
 * Catalog read model seam. The web calls this DTO facade; persistence and
 * association rules stay in the shared Catalog application service.
 */
function getCatalogReadModel(targetRoot, options = {}) {
	const adapter = catalog.createLocalCatalogAdapter({ targetRoot });
	const service = catalog.createCatalogService(adapter);
	const { projectId, scanDirectory, scanOptions } = options;
	const scan =
		scanDirectory === undefined ? {} : { scan: service.scan(scanDirectory, scanOptions) };
	const model = {
		target: targetRoot,
		projects: service.list("project"),
		repositories: service.list("repository"),
		sources: service.list("source"),
		associations: service.list("association"),
		...scan,
	};
	if (projectId === undefined) return model;
	const associations = model.associations.filter((link) => link.projectId === projectId);
	const repositoryIds = new Set(associations.map((link) => link.repositoryId));
	const sourceIds = new Set(associations.map((link) => link.sourceId));
	return {
		...model,
		projects: model.projects.filter((project) => project.id === projectId),
		repositories: model.repositories.filter((repo) => repositoryIds.has(repo.id)),
		sources: model.sources.filter((source) => sourceIds.has(source.id)),
		associations,
	};
}

function getCatalogEntity(targetRoot, kind, id) {
	const service = catalog.createCatalogService(catalog.createLocalCatalogAdapter({ targetRoot }));
	return service.get(kind, id);
}

function catalogMutationSubmission(targetRoot, action, input) {
	const args = { _: [action], target: targetRoot };
	if (action === "associate") args.record = JSON.stringify(input);
	else args.id = input.id;
	return dispatchTypedInvocation("catalog", args, () =>
		require("./catalog-commands").catalogDispatch(action, args),
	);
}

function associateCatalog(targetRoot, input) {
	return catalogMutationSubmission(targetRoot, "associate", input);
}

function unassociateCatalog(targetRoot, id) {
	return catalogMutationSubmission(targetRoot, "unassociate", { id });
}

function refreshCatalog(targetRoot, id, requestedAt = null) {
	const service = catalog.createCatalogService(catalog.createLocalCatalogAdapter({ targetRoot }));
	return service.refresh(id, requestedAt);
}

function normalizeWorkEvidence(input) {
	return workEvidence.normalizeWorkEvidence(input);
}

function normalizeTargetWorkEvidence(targetRoot, input = {}) {
	return workEvidence.normalizeTargetWorkEvidence(targetRoot, input);
}

function normalizeClaudeObservation(input) {
	return workEvidence.normalizeClaudeObservation(input);
}

function normalizeAmberSessionObservation(input) {
	return workEvidence.normalizeAmberSessionObservation(input);
}

function redactWorkEvidenceInput(input) {
	return workEvidence.redactInputShape(input);
}

/**
 * Governance contract §9.4 — the session drift fold for the read-only web
 * badge: runs the R1 comparison (replayPolicyDecisions) over the session's
 * captured attempts and folds the per-attempt states to ONE badge state.
 * Fold order: DRIFTED (a confirmed drift exists) > COMPATIBLE (decision
 * stable, matched rule moved) > EXACT > NON_REPLAYABLE (nothing verifiable).
 * No attempts, or a missing/failed read, fold to null — the badge renders
 * nothing rather than a fabricated state. Read-only; degrades to null,
 * never estimated.
 */
function sessionDriftFold(targetRoot, sessionId) {
	try {
		const { replayPolicyDecisions } = require("./core/handoff-bundle");
		const outcome = replayPolicyDecisions(targetRoot, sessionId);
		if (!outcome.ok || !outcome.report || outcome.report.evaluated === 0) return null;
		const { drifted, compatible, exact } = outcome.report;
		let state = "NON_REPLAYABLE";
		if (drifted > 0) state = "DRIFTED";
		else if (compatible > 0) state = "COMPATIBLE";
		else if (exact > 0) state = "EXACT";
		return { state, report: outcome.report, rows: outcome.rows };
	} catch {
		return null;
	}
}

module.exports = {
	evaluateLifecycleNext,
	sessionDriftFold,
	getCompletionStatus,
	runEvidenceCommand,
	getHandoffStatus,
	getHandoffPreview,
	getGovernanceSummary,
	getFeatureBoard,
	getCompletionNextActions,
	evaluateVerifyPolicy,
	appendVerificationLedgerRecord,
	isLegalSessionTransition,
	SESSION_STATES,
	// F059 knowledge-surface re-exports (read-only, no extra depth).
	buildKnowledgeGraph,
	inspectMaintenance,
	sha256Hex,
	canonicalJson,
	attributionProblem,
	FINDING_ATTRIBUTION,
	// Trusted-control evolution contract §6/§8 (F064 Slice 3).
	validateEvolutionAdmission: validateEvolutionAdmissionForWeb,
	ensureSuggestionProposed,
	recordSuggestionValidated,
	recordSuggestionValidityRejection,
	recordSuggestionDismissal,
	recordSuggestionApplied,
	recordSuggestionUndone,
	foldSuggestionReview,
	suggestionReviewHistory,
	precheckSuggestionReviewAppend,
	SUGGESTION_REVIEW,
	// Trusted-control evolution contract §9/E8 (F064 Slice 4).
	deriveRecurrence: deriveRecurrenceForWeb,
	transcriptWindowLabel: transcriptWindowLabelForWeb,
	RECURRENCE,
	getCatalogReadModel,
	getCatalogEntity,
	associateCatalog,
	unassociateCatalog,
	refreshCatalog,
	normalizeWorkEvidence,
	normalizeTargetWorkEvidence,
	normalizeClaudeObservation,
	normalizeAmberSessionObservation,
	redactWorkEvidenceInput,
};
