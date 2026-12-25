"use strict";

// Item 519: AI Work Evidence 的最小归一化入口。
// 该模块只保留可审计的身份和 lineage，不保存 prompt、源码全文、凭据或质量分。

const fs = require("node:fs");
const path = require("node:path");

const { gitOutput } = require("../core/git-exec");
const { resolveIdentity } = require("../core/identity");
const { removeSensitiveFields } = require("../core/sensitive-fields");

const WORK_EVIDENCE_SCHEMA_VERSION = "1.0.0";
const WORK_EVIDENCE_STATUSES = Object.freeze(["已证明", "观察到", "未知"]);
const WORK_EVIDENCE_PROVIDERS = Object.freeze([
	"amber-native",
	"claude",
	"codex",
	"cursor",
	"cloud",
]);
const WORK_EVIDENCE_SOURCES = Object.freeze([
	"amber-session",
	"claude-transcript",
	"codex-observation",
	"git",
	"evidence-receipt",
	"canonical-artifact",
	"workflow-assessment",
	"manual",
]);
const UNSUPPORTED_PROVIDERS = Object.freeze(["cursor", "cloud"]);
const SOURCE_PROVIDERS = Object.freeze({
	"amber-session": "amber-native",
	"claude-transcript": "claude",
	"codex-observation": "codex",
});
const IDENTIFIER_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const COMMIT_SHA_RE = /^[0-9a-f]{40,64}$/i;
class WorkEvidenceError extends Error {
	constructor(code, message) {
		super(message);
		this.name = "WorkEvidenceError";
		this.code = code;
	}
}

function fail(code, message) {
	throw new WorkEvidenceError(code, message);
}

function identifier(value, label, { nullable = false } = {}) {
	if (value === undefined || value === null || value === "") {
		if (nullable) return null;
		fail("WORK_EVIDENCE_INVALID", `${label} is required`);
	}
	if (typeof value !== "string" || !IDENTIFIER_RE.test(value) || value.includes("..")) {
		fail("WORK_EVIDENCE_INVALID", `${label} must be a bounded identifier`);
	}
	return value;
}

function repositoryId(value) {
	if (
		typeof value !== "string" ||
		!(path.posix.isAbsolute(value) || path.win32.isAbsolute(value))
	) {
		return identifier(value, "repository_id");
	}
	const parts = value.split(/[\\/]/);
	if (value.length > 4096 || /\p{Cc}/u.test(value) || parts.includes("..") || parts.includes(".")) {
		fail("WORK_EVIDENCE_INVALID", "repository_id must be a bounded absolute path");
	}
	return value;
}

function commitSha(value, label = "commit_sha") {
	if (value === undefined || value === null || value === "") return null;
	if (typeof value !== "string" || !COMMIT_SHA_RE.test(value)) {
		fail("WORK_EVIDENCE_INVALID", `${label} must be a 40-64 character hexadecimal commit SHA`);
	}
	return value.toLowerCase();
}

function closedValue(value, label, values) {
	if (typeof value !== "string" || !values.includes(value)) {
		fail("WORK_EVIDENCE_INVALID", `${label} must be one of ${values.join(", ")}`);
	}
	return value;
}

function providerBoundary(provider) {
	if (UNSUPPORTED_PROVIDERS.includes(provider)) return "unsupported";
	if (provider === "codex") return "declared-only";
	if (provider === "claude" || provider === "amber-native") return "supported-observation";
	return "unknown";
}

function safeLineage(input = {}, fallbackCommitSha = null, observation) {
	const observed = identifier(observation?.sessionId, "observation.sessionId", { nullable: true });
	const declared = identifier(input.session_id, "lineage.session_id", { nullable: true });
	if (observed && declared && observed !== declared) {
		fail(
			"WORK_EVIDENCE_SESSION_MISMATCH",
			"observation.sessionId does not match lineage.session_id",
		);
	}
	const lineageCommit = commitSha(input.commit_sha || fallbackCommitSha, "lineage.commit_sha");
	const evidenceCommit = commitSha(fallbackCommitSha, "commit_sha");
	if (
		(lineageCommit === null) !== (evidenceCommit === null) ||
		(lineageCommit && evidenceCommit && lineageCommit !== evidenceCommit)
	) {
		fail("WORK_EVIDENCE_COMMIT_MISMATCH", "lineage.commit_sha does not match commit_sha");
	}
	return Object.freeze({
		session_id: observed ?? declared,
		commit_sha: lineageCommit,
		artifact_id: identifier(input.artifact_id, "lineage.artifact_id", { nullable: true }),
		assessment_id: identifier(input.assessment_id, "lineage.assessment_id", { nullable: true }),
	});
}

function normalizeWorkEvidence(input = {}) {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		fail("WORK_EVIDENCE_INVALID", "work evidence input must be an object");
	}
	const provider = closedValue(input.provider, "provider", WORK_EVIDENCE_PROVIDERS);
	if (UNSUPPORTED_PROVIDERS.includes(input.provider)) {
		fail(
			"WORK_EVIDENCE_PROVIDER_UNSUPPORTED",
			`provider ${input.provider} has no supported data source`,
		);
	}
	const status =
		input.status === undefined
			? "未知"
			: closedValue(input.status, "status", WORK_EVIDENCE_STATUSES);
	if (
		status === "已证明" &&
		["amber-session", "claude-transcript", "codex-observation"].includes(input.source)
	) {
		fail("WORK_EVIDENCE_PROVIDER_BOUNDARY", "observation sources cannot report 已证明");
	}
	if (provider === "codex" && status !== "未知") {
		fail(
			"WORK_EVIDENCE_PROVIDER_BOUNDARY",
			"codex is declaration-only; it cannot report observed or proven evidence",
		);
	}
	const source = closedValue(input.source, "source", WORK_EVIDENCE_SOURCES);
	if (SOURCE_PROVIDERS[source] && provider !== SOURCE_PROVIDERS[source]) {
		fail(
			"WORK_EVIDENCE_PROVIDER_BOUNDARY",
			`${source} evidence must use ${SOURCE_PROVIDERS[source]} as its provider`,
		);
	}
	if (provider === "claude" && source !== "claude-transcript") {
		fail(
			"WORK_EVIDENCE_PROVIDER_BOUNDARY",
			"claude evidence must enter through claude-transcript normalization",
		);
	}
	if (provider === "codex" && source !== "codex-observation") {
		fail(
			"WORK_EVIDENCE_PROVIDER_BOUNDARY",
			"codex evidence must use codex-observation as its source",
		);
	}
	return Object.freeze({
		schema_version: WORK_EVIDENCE_SCHEMA_VERSION,
		project_id: identifier(input.project_id, "project_id"),
		repository_id: repositoryId(input.repository_id),
		run_id: identifier(input.run_id, "run_id"),
		commit_sha: commitSha(input.commit_sha),
		source,
		provider,
		datapack_id: identifier(input.datapack_id, "datapack_id", { nullable: true }),
		status,
		provider_boundary: providerBoundary(provider),
		lineage: safeLineage(input.lineage, input.commit_sha, input.observation),
	});
}

function normalizeTargetWorkEvidence(targetRoot, input = {}) {
	if (typeof targetRoot !== "string" || targetRoot.trim() === "") {
		fail("WORK_EVIDENCE_INVALID_TARGET", "targetRoot is required");
	}
	const resolvedRoot = path.resolve(targetRoot);
	if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
		fail("WORK_EVIDENCE_INVALID_TARGET", `targetRoot does not exist: ${targetRoot}`);
	}
	const identity = resolveIdentity(resolvedRoot);
	const observedCommit = gitOutput(resolvedRoot, ["rev-parse", "HEAD"]);
	if ((input.commit_sha || input.lineage?.commit_sha) && !observedCommit) {
		fail(
			"WORK_EVIDENCE_COMMIT_UNVERIFIABLE",
			"a caller-provided commit requires a verifiable target repository HEAD",
		);
	}
	if (
		input.commit_sha &&
		observedCommit &&
		commitSha(input.commit_sha) !== commitSha(observedCommit)
	) {
		fail("WORK_EVIDENCE_COMMIT_MISMATCH", "commit_sha does not match the target repository HEAD");
	}
	if (
		input.lineage?.commit_sha &&
		observedCommit &&
		commitSha(input.lineage.commit_sha) !== commitSha(observedCommit)
	) {
		fail(
			"WORK_EVIDENCE_COMMIT_MISMATCH",
			"lineage.commit_sha does not match the target repository HEAD",
		);
	}
	if (input.repository_id && input.repository_id !== identity.repositoryId) {
		fail(
			"WORK_EVIDENCE_REPOSITORY_MISMATCH",
			"repository_id does not match the target repository identity",
		);
	}
	return normalizeWorkEvidence({
		...input,
		repository_id: identity.repositoryId,
		commit_sha: observedCommit || input.commit_sha || null,
		lineage: { ...(input.lineage || {}), commit_sha: observedCommit || input.commit_sha || null },
	});
}

function observationStatus(input) {
	if (input.status !== undefined && input.status !== "观察到") {
		fail("WORK_EVIDENCE_PROVIDER_BOUNDARY", "observations may only report 观察到");
	}
	return "观察到";
}

function normalizeObservation(input, source, prefix) {
	const sessionId = input.observation?.sessionId || input.lineage?.session_id || "unknown";
	return normalizeWorkEvidence({
		...input,
		run_id: input.run_id || `${prefix}/${sessionId}`,
		source,
		provider: SOURCE_PROVIDERS[source],
		status: observationStatus(input),
	});
}

function normalizeClaudeObservation(input = {}) {
	if (
		!input.observation ||
		typeof input.observation !== "object" ||
		Array.isArray(input.observation)
	) {
		fail("WORK_EVIDENCE_INVALID", "claude observation summary is required");
	}
	return normalizeObservation(input, "claude-transcript", "claude");
}

function normalizeAmberSessionObservation(input = {}) {
	return normalizeObservation(input, "amber-session", "amber");
}

function redactInputShape(input) {
	return removeSensitiveFields(input);
}

module.exports = {
	WORK_EVIDENCE_SCHEMA_VERSION,
	WORK_EVIDENCE_STATUSES,
	WORK_EVIDENCE_PROVIDERS,
	WORK_EVIDENCE_SOURCES,
	UNSUPPORTED_PROVIDERS,
	WorkEvidenceError,
	providerBoundary,
	normalizeWorkEvidence,
	normalizeTargetWorkEvidence,
	normalizeClaudeObservation,
	normalizeAmberSessionObservation,
	redactInputShape,
};
