"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const {
	normalizeWorkEvidence,
	normalizeTargetWorkEvidence,
	normalizeClaudeObservation,
	normalizeAmberSessionObservation,
	redactInputShape,
} = require("../../scripts/lib/work-evidence");

function baseInput(overrides = {}) {
	return {
		project_id: "project/amber",
		repository_id: "repository/amber",
		run_id: "run/2026-12-24-1",
		commit_sha: "a".repeat(40),
		source: "workflow-assessment",
		provider: "amber-native",
		datapack_id: "datapack/2026-12-24",
		lineage: {
			session_id: "session/one",
			artifact_id: "artifact/plan-1",
			assessment_id: "assessment/one",
		},
		...overrides,
	};
}

test("normalizes bounded lineage without preserving prompt, source text, credentials, or score", () => {
	const evidence = normalizeWorkEvidence({
		...baseInput(),
		status: "观察到",
		prompt: "do not persist",
		sourceText: "private source",
		credentials: { token: "secret" },
		score: 99,
	});

	assert.equal(evidence.project_id, "project/amber");
	assert.equal(evidence.repository_id, "repository/amber");
	assert.equal(evidence.run_id, "run/2026-12-24-1");
	assert.equal(evidence.commit_sha, "a".repeat(40));
	assert.equal(evidence.status, "观察到");
	assert.equal(evidence.lineage.session_id, "session/one");
	assert.equal(evidence.lineage.commit_sha, "a".repeat(40));
	assert.equal(evidence.lineage.artifact_id, "artifact/plan-1");
	assert.equal(evidence.lineage.assessment_id, "assessment/one");
	assert.equal("prompt" in evidence, false);
	assert.equal("sourceText" in evidence, false);
	assert.equal("credentials" in evidence, false);
	assert.equal("score" in evidence, false);
	assert.deepEqual(redactInputShape({ prompt: "x", keep: "y", apiKey: "z" }), { keep: "y" });
	assert.deepEqual(
		redactInputShape({
			nested: {
				prompt: "x",
				Prompt: "x",
				PASSWORD: "x",
				password: "x",
				authorization: "x",
				Authorization: "x",
				accessToken: "x",
				access_token: "x",
				keep: "y",
			},
			items: [{ credentials: "z", keep: "y" }],
		}),
		{ nested: { keep: "y" }, items: [{ keep: "y" }] },
	);
});

test("rejects lineage commits that differ from the evidence commit", () => {
	assert.throws(
		() =>
			normalizeWorkEvidence(
				baseInput({ lineage: { ...baseInput().lineage, commit_sha: "b".repeat(40) } }),
			),
		(error) => error.code === "WORK_EVIDENCE_COMMIT_MISMATCH",
	);
});

test("rejects caller commit when target has no verifiable Git HEAD", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "amber-work-evidence-no-head-"));
	try {
		assert.throws(
			() =>
				normalizeTargetWorkEvidence(root, {
					project_id: "project/amber",
					repository_id: "local-repository",
					run_id: "run/no-head",
					commit_sha: "a".repeat(40),
					source: "git",
					provider: "amber-native",
					status: "观察到",
				}),
			(error) => error.code === "WORK_EVIDENCE_COMMIT_UNVERIFIABLE",
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("does not trust caller repository identity when binding a target", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "amber-work-evidence-identity-"));
	try {
		execFileSync("git", ["init", "--quiet"], { cwd: root });
		execFileSync("git", ["config", "user.name", "Evidence Test"], { cwd: root });
		execFileSync("git", ["config", "user.email", "evidence@example.invalid"], { cwd: root });
		fs.writeFileSync(path.join(root, "README.md"), "fixture\n");
		execFileSync("git", ["add", "README.md"], { cwd: root });
		execFileSync("git", ["commit", "--quiet", "-m", "fixture"], { cwd: root });
		assert.throws(
			() =>
				normalizeTargetWorkEvidence(root, {
					...baseInput({ repository_id: "repository/wrong", commit_sha: undefined }),
					source: "git",
				}),
			(error) => error.code === "WORK_EVIDENCE_REPOSITORY_MISMATCH",
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("does not upgrade observations to proof and keeps unknown explicit", () => {
	const unknown = normalizeWorkEvidence(baseInput({ status: "未知" }));
	assert.equal(unknown.status, "未知");
	const observation = normalizeAmberSessionObservation({
		...baseInput({
			status: undefined,
			run_id: undefined,
			lineage: { session_id: "session/native" },
		}),
		observation: { sessionId: "session/native" },
	});
	assert.equal(observation.status, "观察到");
	assert.equal(observation.source, "amber-session");
	assert.equal(observation.run_id, "amber/session/native");
	assert.throws(
		() =>
			normalizeAmberSessionObservation({
				...baseInput({ status: "已证明", run_id: undefined }),
				observation: { sessionId: "session/native" },
			}),
		(error) => error.code === "WORK_EVIDENCE_PROVIDER_BOUNDARY",
	);
	const claude = normalizeClaudeObservation({
		...baseInput({ status: undefined, run_id: undefined, lineage: { session_id: null } }),
		observation: { sessionId: "session/claude" },
	});
	assert.equal(claude.run_id, "claude/session/claude");
	assert.equal(claude.lineage.session_id, "session/claude");
	assert.throws(
		() => normalizeWorkEvidence(baseInput({ status: "partial" })),
		(error) => error.code === "WORK_EVIDENCE_INVALID",
	);
});

test("enforces provider boundaries without pretending Cursor or Cloud coverage exists", () => {
	assert.throws(
		() => normalizeWorkEvidence(baseInput({ provider: "cursor" })),
		(error) => error.code === "WORK_EVIDENCE_PROVIDER_UNSUPPORTED",
	);
	assert.throws(
		() => normalizeWorkEvidence(baseInput({ provider: "cloud" })),
		(error) => error.code === "WORK_EVIDENCE_PROVIDER_UNSUPPORTED",
	);
	assert.throws(
		() =>
			normalizeWorkEvidence(
				baseInput({ provider: "codex", source: "codex-observation", status: "观察到" }),
			),
		(error) => error.code === "WORK_EVIDENCE_PROVIDER_BOUNDARY",
	);
	assert.throws(
		() => normalizeWorkEvidence(baseInput({ source: "claude-transcript" })),
		(error) => error.code === "WORK_EVIDENCE_PROVIDER_BOUNDARY",
	);
	const codex = normalizeWorkEvidence(
		baseInput({ provider: "codex", source: "codex-observation", status: "未知" }),
	);
	assert.equal(codex.provider_boundary, "declared-only");
	const claudeBoundary = normalizeClaudeObservation({
		...baseInput({ run_id: undefined }),
		source: "workflow-assessment",
		observation: {},
	});
	assert.equal(claudeBoundary.source, "claude-transcript");
});

test("accepts local absolute repository identities without relaxing other identifiers", (t) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "amber-evidence-local-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	execFileSync("git", ["init", "--quiet"], { cwd: root });
	for (const id of ["/srv/团队/repo name", "d:/local/repo", "//fileserver/repos/one"]) {
		execFileSync("git", ["config", "remote.origin.url", `${id}.git`], { cwd: root });
		const input = baseInput({ repository_id: id, commit_sha: undefined });
		assert.equal(normalizeTargetWorkEvidence(root, input).repository_id, id);
		assert.equal(normalizeWorkEvidence(input).repository_id, id);
		assert.throws(() => normalizeWorkEvidence({ ...input, project_id: id }), {
			code: "WORK_EVIDENCE_INVALID",
		});
	}
	for (const id of ["/repo/../outside", "D:/repo\nname", "https://user@host/repo"]) {
		assert.throws(() => normalizeWorkEvidence(baseInput({ repository_id: id })), {
			code: "WORK_EVIDENCE_INVALID",
		});
	}
});

test("the generic evidence entry rejects a conflicting observed session too", () => {
	const input = baseInput({
		source: "amber-session",
		observation: { sessionId: "session/two" },
	});
	assert.throws(() => normalizeWorkEvidence(input), { code: "WORK_EVIDENCE_SESSION_MISMATCH" });
});

test("rejects contradictory observation and lineage sessions for both providers", () => {
	for (const normalize of [normalizeClaudeObservation, normalizeAmberSessionObservation]) {
		const input = {
			...baseInput({ status: undefined }),
			observation: { sessionId: "session/two" },
		};
		assert.throws(() => normalize(input), { code: "WORK_EVIDENCE_SESSION_MISMATCH" });
		assert.equal(
			normalize({ ...input, lineage: { session_id: "session/two" } }).lineage.session_id,
			"session/two",
		);
	}
});

test("binds target repository and commit through the Git seam", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "amber-work-evidence-"));
	try {
		execFileSync("git", ["init", "--quiet"], { cwd: root });
		execFileSync("git", ["config", "user.name", "Evidence Test"], { cwd: root });
		execFileSync("git", ["config", "user.email", "evidence@example.invalid"], { cwd: root });
		fs.writeFileSync(path.join(root, "README.md"), "fixture\n");
		execFileSync("git", ["add", "README.md"], { cwd: root });
		execFileSync("git", ["commit", "--quiet", "-m", "fixture"], { cwd: root });
		const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
		const evidence = normalizeTargetWorkEvidence(root, {
			project_id: "project/amber",
			run_id: "run/target",
			source: "git",
			provider: "amber-native",
			status: "观察到",
			lineage: { session_id: "session/target" },
		});
		assert.equal(evidence.commit_sha, head);
		assert.equal(evidence.repository_id, "local-repository");
		assert.equal(evidence.lineage.session_id, "session/target");
		assert.throws(
			() => normalizeTargetWorkEvidence(root, { ...baseInput(), commit_sha: "b".repeat(40) }),
			(error) => error.code === "WORK_EVIDENCE_COMMIT_MISMATCH",
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
