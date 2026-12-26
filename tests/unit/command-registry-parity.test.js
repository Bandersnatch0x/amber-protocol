"use strict";

// Command registration is one interface: callers should not have to reconcile
// separate command, help, policy, and handler maps.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { COMMANDS, DEFAULT_COMMANDS, run } = require("../../scripts/amber.js");
const {
	COMMAND_REGISTRY,
	DEPRECATED_COMMANDS,
	SESSION_ACTIONS,
	dispatch,
} = require("../../scripts/lib/command-dispatcher.js");
const {
	COMMAND_DEFINITIONS,
	COMMAND_TIERS,
	COMMAND_STABILITIES,
	TYPED_COMMANDS,
	KNOWN_UNTYPED_SUBCOMMANDS,
	bindCommandHandlers,
	capabilityFor,
	commandInvocationContract,
	commandUsageLine,
	knownSubcommands,
	validateCommandRegistry,
} = require("../../scripts/lib/command-registry.js");

const PUBLIC_COMMAND_ORDER = [
	"audit",
	"catalog",
	"init",
	"doctor",
	"next",
	"plan",
	"handoff",
	"session",
	"wiki",
	"gate",
	"policy",
	"adapter",
	"runner",
	"release",
	"maintain",
	"retention",
	"external",
	"breakglass",
	"review",
	"accept",
	"learnings",
	"break-loop",
	"pack",
	"profile",
	"task",
	"result",
	"maintenance",
	"loop",
	"ledger",
	"route",
	"status",
	"drift",
	"sync",
	"migrate",
	"governance",
	"execution",
	"security",
	"feature",
	"clean",
	"explain",
	"hooks",
	"workflow",
	"context",
	"memory",
	"projection",
	"knowledge",
	"phase",
	"artifact",
	"principal",
	"eval",
	"evidence",
	"approval",
	"contracts",
	"harness",
];

test("one Command registry drives help, policy, dispatch, and the public command list", () => {
	assert.ok(COMMAND_DEFINITIONS, "Command definitions must be exported from one module");
	assert.ok(COMMAND_REGISTRY, "Command handlers must bind to the definitions at startup");
	assert.deepEqual(COMMANDS, PUBLIC_COMMAND_ORDER);
	assert.deepEqual(Object.keys(COMMAND_DEFINITIONS), COMMANDS);
	assert.deepEqual(Object.keys(COMMAND_REGISTRY), COMMANDS);

	for (const name of COMMANDS) {
		const definition = COMMAND_DEFINITIONS[name];
		const registration = COMMAND_REGISTRY[name];
		assert.equal(definition.name, name);
		assert.ok(["core", "journey", "deprecated", "expert"].includes(definition.tier));
		assert.ok(definition.help, `${name} must own its help knowledge`);
		assert.ok(definition.output, `${name} must own its output policy`);
		assert.equal(typeof definition.typed, "boolean");
		assert.equal(registration.definition, definition);
		assert.equal(typeof registration.handler, "function");
	}
});

test("Command tiers are the single visibility source", () => {
	assert.deepEqual(Object.keys(COMMAND_TIERS), COMMANDS);
	// The default surface is the registry's real projection: stability `core` AND a
	// `journey`/`core` tier. A tier-only filter diverges the moment an experimental
	// command lands in a default tier, and reports that as a tier fault rather than
	// the stability exclusion it is.
	assert.deepEqual(
		DEFAULT_COMMANDS,
		COMMANDS.filter(
			(name) =>
				COMMAND_DEFINITIONS[name].stability === "core" &&
				["journey", "core"].includes(COMMAND_DEFINITIONS[name].tier),
		),
	);
	assert.deepEqual(
		new Set(COMMANDS.filter((name) => COMMAND_TIERS[name] === "deprecated")),
		DEPRECATED_COMMANDS,
	);
});

// F063: the default help surface is exactly the seven primary verbs, in the
// documented order. The set still derives from the tier registry (test above);
// this pins the projection contract. Rendered through the real CLI process so
// the assertions cover the projected text, not an internal structure.
const { spawnSync } = require("node:child_process");
const CLI_ENTRY = path.join(__dirname, "..", "..", "scripts", "amber.js");

function runCliProjection(args) {
	return spawnSync(process.execPath, [CLI_ENTRY, ...args], { encoding: "utf8" });
}

test("F063 default help projects the seven primary verbs in order", () => {
	assert.deepEqual(DEFAULT_COMMANDS, [
		"audit",
		"init",
		"doctor",
		"next",
		"plan",
		"handoff",
		"session",
	]);
	const help = runCliProjection(["--help"]);
	assert.equal(help.status, 0);
	assert.match(help.stdout, /^Commands: audit, init, doctor, next, plan, handoff, session$/m);
	// The product line and the --all pointer make the projection navigable.
	assert.match(help.stdout, /Amber puts governance files in your repo/);
	assert.match(help.stdout, /amber --all/);
	// One screen: the default help stays at or under 25 lines.
	const lineCount = help.stdout.replace(/\n$/, "").split("\n").length;
	assert.ok(lineCount <= 25, `help too long: ${lineCount} lines`);
});

test("F063 --all projects the complete registry in its canonical order", () => {
	const all = runCliProjection(["--all"]);
	assert.equal(all.status, 0);
	// F083: --all marks each experimental family inline; the expected line is
	// derived from the registry stability value, never hard-coded prose.
	const expected = COMMANDS.map((name) =>
		COMMAND_STABILITIES[name] === "experimental" ? `${name} (experimental)` : name,
	).join(", ");
	const line = all.stdout.split("\n").find((entry) => entry.startsWith("Commands: "));
	assert.equal(line, `Commands: ${expected}`);
});

test("F063 demoted platform commands stay callable and visible under --all", () => {
	const all = runCliProjection(["--all"]);
	assert.equal(all.status, 0);
	for (const name of [
		"wiki",
		"gate",
		"review",
		"accept",
		"governance",
		"memory",
		"breakglass",
		"break-loop",
	]) {
		assert.ok(COMMANDS.includes(name), `${name} still registered`);
		assert.match(all.stdout, new RegExp(`\\b${name}\\b`), `${name} listed under --all`);
		assert.ok(!DEFAULT_COMMANDS.includes(name), `${name} not in default projection`);
		const help = runCliProjection([name, "--help"]);
		assert.equal(help.status, 0, `${name} keeps its --help`);
	}
});

test("Command Definitions project option contracts without a skill-only allowlist", () => {
	const next = commandInvocationContract("next");
	assert.ok(next.allowedOptions.includes("--objective"));
	assert.ok(!next.allowedOptions.includes("--goal"));

	const loopRecommend = commandInvocationContract("loop", "recommend");
	assert.ok(loopRecommend.allowedOptions.includes("--goal"));
	assert.ok(!loopRecommend.allowedOptions.includes("--stale"));

	const contextLoad = commandInvocationContract("context", "load");
	assert.ok(contextLoad.allowedOptions.includes("--route"));
	assert.ok(contextLoad.requiredOptions.includes("--route"));

	const contextBenchmark = commandInvocationContract("context", "benchmark");
	assert.deepEqual(contextBenchmark.allowedValues["--mode"], ["full", "smoke"]);

	const workflowFindings = commandInvocationContract("workflow", "findings");
	assert.ok(workflowFindings.requiredOptions.includes("--report"));

	const breakLoopDefault = commandInvocationContract("break-loop");
	assert.ok(breakLoopDefault.requiredOptions.includes("--issue"));
	const breakLoopValidate = commandInvocationContract("break-loop", "validate");
	assert.ok(breakLoopValidate.requiredOptions.includes("--file"));
	assert.ok(!breakLoopValidate.requiredOptions.includes("--issue"));
	assert.ok(knownSubcommands("context").includes("show"));
	assert.ok(knownSubcommands("context").includes("delete"));
});

test("Command handler binding fails fast on missing or orphaned handlers", () => {
	assert.throws(() => bindCommandHandlers({}), /missing handlers/i);
	const handlers = Object.fromEntries(
		Object.keys(COMMAND_DEFINITIONS).map((name) => [name, () => ({ result: {} })]),
	);
	handlers.orphaned = () => ({ result: {} });
	assert.throws(() => bindCommandHandlers(handlers), /orphaned handlers/i);
});

test("Command registry rejects capabilities without a Command Definition", () => {
	assert.throws(
		() =>
			validateCommandRegistry({
				definitions: { session: { name: "session" } },
				capabilities: {
					"session/status": {},
					"unknown/read": {},
				},
			}),
		/undefined commands \[unknown\]/i,
	);
	assert.equal(validateCommandRegistry(), true);
});

test("Command Definitions own typed coverage and must stay capability-parity aligned", () => {
	const definitions = {
		session: { name: "session", typed: true },
		context: { name: "context", typed: false },
	};
	assert.throws(
		() =>
			validateCommandRegistry({
				definitions,
				capabilities: { "session/status": {}, "context/preview": {} },
			}),
		/typed parity mismatch.*untyped capabilities \[context\]/i,
	);
	assert.throws(
		() =>
			validateCommandRegistry({
				definitions: { session: { name: "session", typed: true } },
				capabilities: {},
			}),
		/typed parity mismatch.*missing capabilities \[session\]/i,
	);
});

test("deprecated warnings are added after asynchronous handlers resolve", async () => {
	const target = fs.mkdtempSync(path.join(os.tmpdir(), "amber-async-deprecated-"));
	DEPRECATED_COMMANDS.add("session");
	try {
		const response = await dispatch("session", { _: ["status"], target });
		assert.match(response.result.warnings.join("\n"), /deprecated/i);
	} finally {
		DEPRECATED_COMMANDS.delete("session");
		fs.rmSync(target, { recursive: true, force: true });
	}
});

test("bypass responses with errors produce a non-zero CLI exit", async () => {
	const target = fs.mkdtempSync(path.join(os.tmpdir(), "amber-bypass-error-"));
	const originalLog = console.log;
	console.log = () => {};
	try {
		assert.equal(
			await run(["ledger", "export", "--home", "all", "--format", "json", "--target", target]),
			1,
		);
	} finally {
		console.log = originalLog;
		fs.rmSync(target, { recursive: true, force: true });
	}
});

// F022: the hooks Command Definition must keep documenting the breadcrumb
// surface (subcommands, opt-in boundary, bypass env) — the workflow-state
// contract doc names this test as its registry-drift anchor.
test("hooks help and usage document the breadcrumb subcommand surface", () => {
	const definition = COMMAND_DEFINITIONS.hooks;
	const help = definition.help.join("\n");
	assert.match(help, /breadcrumb/);
	for (const sub of ["print", "install", "uninstall", "status"]) {
		assert.match(
			help,
			new RegExp(`breadcrumb.*${sub}|${sub}.*breadcrumb`),
			`help must mention breadcrumb ${sub}`,
		);
	}
	assert.match(help, /opt-in/i);
	assert.match(help, /AMBER_SKIP_HOOKS/);
	assert.match(definition.output.usage, /breadcrumb <print\|install\|uninstall\|status>/);
	assert.match(definition.output.usage, /--format/);
});

test("learnings help and usage render canonical owner choices", () => {
	const definition = COMMAND_DEFINITIONS.learnings;
	const help = definition.help.join("\n");
	for (const owner of [
		"skill",
		"hook",
		"command",
		"standard",
		"script",
		"workflow-pack",
		"loop-contract",
		"ci",
	]) {
		assert.match(help, new RegExp(`\\b${owner.replace("-", "\\-")}\\b`));
	}
	assert.match(help, /--owner <id>/);
	assert.match(definition.output.usage, /--owner <id>/);
});

// `ledger seal` was documented in its usage line and listed in the help, yet the typed
// seam refused it before dispatch: it had no COMMAND_CAPABILITIES entry and was absent
// from KNOWN_UNTYPED_SUBCOMMANDS, so the only remediation `amber ledger seal` ever
// pointed at could not be run at all. The usage line is the advertised surface, so
// every subcommand in it must be reachable one way or the other.
// The session verb set used to live in three unlinked places: the if/else chain
// that routed it, the hand-typed unknown-action sentence, and the usage line.
// They had already drifted — `session complete` was routable and listed in the
// hint, but never advertised. One table now feeds all three; this pins it.
test("session verbs: handler table, usage line, and unknown hint agree", () => {
	assert.deepEqual([...SESSION_ACTIONS].sort(), [
		"abort",
		"approve",
		"complete",
		"complete-check",
		"continue",
		"lease",
		"list",
		"run",
		"settle",
		"start",
		"status",
		"verify",
		"verify-ledger",
	]);

	const usage = commandUsageLine("session");
	const group = usage.match(/amber\s+session\s+<([^>]+)>/);
	assert.ok(group, `session usage line must advertise its verb group: ${usage}`);
	assert.deepEqual(
		group[1]
			.split("|")
			.map((verb) => verb.trim())
			.sort(),
		[...SESSION_ACTIONS].sort(),
	);

	const bare = runCliProjection(["session"]);
	assert.equal(bare.status, 1);
	for (const verb of SESSION_ACTIONS) {
		assert.match(bare.stdout, new RegExp(`\\b${verb}\\b`), `unknown hint must list ${verb}`);
	}
});

test("every usage-line subcommand of a typed command is reachable through the CLI seam", () => {
	const unreachable = [];
	for (const command of TYPED_COMMANDS) {
		const group = commandUsageLine(command).match(/amber\s+\S+\s+<([^>]+)>/);
		if (!group) continue;
		for (const subcommand of group[1].split("|").map((s) => s.trim())) {
			if (capabilityFor(command, subcommand)) continue;
			if (KNOWN_UNTYPED_SUBCOMMANDS.has(`${command}/${subcommand}`)) continue;
			unreachable.push(`${command}/${subcommand}`);
		}
	}
	assert.deepEqual(
		unreachable,
		[],
		`documented subcommands the typed seam refuses before dispatch: ${unreachable.join(", ")}`,
	);
});
