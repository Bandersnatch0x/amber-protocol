"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { dispatchTypedInvocation } = require("../../scripts/lib/cli-typed-seam");
const { catalogDispatch } = require("../../scripts/lib/catalog-commands");
const { createLocalCatalogAdapter, catalogStatePath } = require("../../scripts/lib/catalog");

const registration = {
	project: { kind: "project", id: "p", name: "Sample project" },
	repository: { kind: "repository", id: "r", name: "Sample repo", location: "." },
	source: { kind: "source", id: "s", repositoryId: "r", adapterId: "amber-local", locator: "." },
};
const association = { id: "assoc/one", projectId: "p", repositoryId: "r", sourceId: "s" };

function fixture(t, seed = false) {
	const targetRoot = fs.mkdtempSync(path.join(os.tmpdir(), "amber-catalog-cli-"));
	t.after(() => fs.rmSync(targetRoot, { recursive: true, force: true }));
	if (seed) {
		createLocalCatalogAdapter({
			targetRoot,
			projects: [registration.project],
			repositories: [registration.repository],
			sources: [registration.source],
		});
	}
	function cli(...args) {
		return spawnSync(
			process.execPath,
			[
				path.resolve(__dirname, "../../scripts/amber.js"),
				"catalog",
				...args,
				"--target",
				targetRoot,
			],
			{ encoding: "utf8" },
		);
	}
	return { targetRoot, cli, file: catalogStatePath(targetRoot) };
}

function success(result) {
	assert.equal(result.status, 0, result.stderr || result.stdout);
	return result.stdout;
}

test("catalog CLI returns the committed item and does not rewrite it on retry", (t) => {
	const { cli, file } = fixture(t, true);
	const args = ["associate", "--record", JSON.stringify(association), "--json", "--yes"];
	const first = JSON.parse(success(cli(...args)));
	assert.equal(first.item.id, association.id);
	fs.utimesSync(file, 1, 1);
	const before = fs.statSync(file).mtimeMs;
	assert.deepEqual(JSON.parse(success(cli(...args))), first);
	assert.equal(fs.statSync(file).mtimeMs, before);
	assert.equal(JSON.parse(fs.readFileSync(file)).associations.length, 1);
	const conflict = cli(
		"associate",
		"--record",
		JSON.stringify({ ...association, metadata: { title: "changed" } }),
		"--yes",
	);
	assert.notEqual(conflict.status, 0);
	assert.equal(fs.statSync(file).mtimeMs, before);
});

test("typed metadata belongs to a response, not the immutable catalog item", (t) => {
	const { targetRoot } = fixture(t, true);
	const args = {
		_: ["associate"],
		target: targetRoot,
		record: JSON.stringify(association),
		yes: true,
	};
	const { result } = dispatchTypedInvocation("catalog", args, () =>
		catalogDispatch("associate", args),
	);
	assert.equal(result.item.id, association.id);
	assert.ok(Object.isFrozen(result.item));
	assert.equal(result.typedCapability.key, "catalog/associate");
	assert.equal(result.typedAction, "amber.catalog.associate");
	assert.equal(result.meta.typedCapability.key, "catalog/associate");
	assert.equal(result.meta.typedAction, "amber.catalog.associate");
	assert.ok(!Object.hasOwn(result.item, "typedCapability"));
	assert.ok(!Object.keys(result).includes("typedCapability"));
	const readonly = Object.freeze({ item: result.item, errors: [], warnings: [] });
	const annotated = dispatchTypedInvocation("catalog", { _: ["get"] }, () => ({
		result: readonly,
	}));
	assert.equal(annotated.result.typedCapability.key, "catalog/get");
	assert.equal(annotated.result.meta.typedCapability.key, "catalog/get");
	assert.equal(annotated.result.item, readonly.item);
});

test("typed approval preserves target and exposes the same response metadata contract", (t) => {
	const { targetRoot } = fixture(t, true);
	const args = {
		_: ["associate"],
		target: targetRoot,
		record: JSON.stringify(association),
	};
	const response = dispatchTypedInvocation("catalog", args, () => {
		throw new Error("approval gate must stop the handler");
	});
	assert.equal(response.exitCode, 1);
	assert.equal(response.result.target, targetRoot);
	assert.equal(response.result.approvalRequired, true);
	assert.equal(response.result.executed, false);
	assert.equal(response.result.meta.typedCapability.key, "catalog/associate");
	assert.equal(response.result.meta.typedAction, "amber.catalog.associate");
});

test("first registration is explicit, all-or-nothing, and subject to approval", (t) => {
	const { cli, file } = fixture(t);
	const input = JSON.stringify({ ...association, registration });
	const denied = cli("associate", "--record", input, "--json");
	assert.equal(denied.status, 1);
	assert.equal(JSON.parse(denied.stdout).approvalRequired, true);
	assert.equal(JSON.parse(denied.stdout).executed, false);
	assert.notEqual(cli("associate", "--record", JSON.stringify(association), "--yes").status, 0);
	const mismatch = JSON.stringify({ ...association, sourceId: "wrong", registration });
	assert.notEqual(cli("associate", "--record", mismatch, "--yes").status, 0);
	assert.equal(fs.existsSync(file), false);
	const result = JSON.parse(success(cli("associate", "--record", input, "--yes", "--json")));
	assert.equal(result.item.id, association.id);
	const stored = JSON.parse(fs.readFileSync(file));
	assert.deepEqual(
		stored.projects.map((p) => p.id),
		["p"],
	);
	assert.equal(stored.associations.length, 1);
	const remove = cli("unassociate", "--id", association.id, "--json");
	assert.equal(JSON.parse(remove.stdout).approvalRequired, true);
	assert.deepEqual(JSON.parse(fs.readFileSync(file)), stored);
});

test("catalog text mode shows records, refresh status and misses", (t) => {
	const { targetRoot, cli } = fixture(t, true);
	createLocalCatalogAdapter({ targetRoot }).associate(association);
	assert.match(success(cli("list", "--kind", "project")), /Sample project/);
	assert.match(success(cli("get", "--id", association.id)), /assoc\/one/);
	assert.match(success(cli("get", "--id", "missing")), /not found/i);
	assert.match(success(cli("refresh", "--id", association.id)), /not-configured/);
	assert.match(success(cli("unassociate", "--id", association.id, "--yes")), /assoc\/one/);
	assert.match(success(cli("list")), /no .*records|0 items/i);
});

test("scan-root requires an explicit in-target path and never registers candidates", (t) => {
	const { targetRoot, cli, file } = fixture(t);
	fs.writeFileSync(path.join(targetRoot, "package.json"), '{"name":"sample"}');
	assert.notEqual(cli("scan-root").status, 0);
	assert.notEqual(cli("scan-root", "--path", "..").status, 0);
	const scan = JSON.parse(success(cli("scan-root", "--path", ".", "--depth", "0", "--json")));
	assert.equal(scan.item.maxDepth, 0);
	assert.equal(scan.item.candidates[0].packageMetadata.name, "sample");
	assert.equal(fs.existsSync(file), false);
});
