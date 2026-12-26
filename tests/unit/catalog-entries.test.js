"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createFunctionRuntime } = require("../../scripts/lib/mcp-functions");
const webAdapter = require("../../scripts/lib/web-adapter");
const {
	createLocalCatalogAdapter,
	createCatalogService,
	createProject,
	createRepository,
	createSource,
} = require("../../scripts/lib/catalog");

function fixture() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "amber-catalog-entry-"));
	const project = createProject({ id: "project/amber", name: "Amber Protocol" });
	const repository = createRepository({ id: "repository/amber", name: "amber", location: "." });
	const source = createSource({
		id: "source/local",
		adapterId: "catalog/local-explicit",
		repositoryId: repository.id,
		locator: ".",
	});
	const service = createCatalogService(
		createLocalCatalogAdapter({
			targetRoot: root,
			projects: [project],
			repositories: [repository],
			sources: [source],
		}),
	);
	service.associate({
		id: "association/amber",
		projectId: project.id,
		repositoryId: repository.id,
		sourceId: source.id,
	});
	return { root, project, service };
}

test("Web adapter read model and MCP Functions share Catalog persistence", () => {
	const { root, project } = fixture();
	try {
		const web = webAdapter.getCatalogReadModel(root);
		assert.deepEqual(web.projects, [project]);
		assert.equal(web.associations[0].id, "association/amber");

		const runtime = createFunctionRuntime({
			configured: { primary: root, targets: [root], index: new Set([root]) },
			definitions: [
				{ name: "amber.fn.repoOverview" },
				{ name: "amber.fn.sessionEvidence" },
				{ name: "amber.fn.catalogList" },
				{ name: "amber.fn.catalogGet" },
				{ name: "amber.fn.catalogRefresh" },
			],
		});
		assert.deepEqual(runtime.invoke("amber.fn.catalogList", { kind: "project" }, null).items, [
			project,
		]);
		assert.equal(
			runtime.invoke("amber.fn.catalogGet", { kind: "association", id: "association/amber" }, null)
				.item.id,
			"association/amber",
		);
		assert.equal(
			runtime.invoke("amber.fn.catalogRefresh", { id: "association/amber" }, null).result.status,
			"not-configured",
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("Web adapter mutations use the governed approval seam and do not write directly", () => {
	const { root, project, service } = fixture();
	try {
		const created = webAdapter.associateCatalog(root, {
			id: "association/second",
			projectId: project.id,
			repositoryId: "repository/amber",
			sourceId: "source/local",
		});
		assert.equal(created.result.approvalRequired, true);
		assert.equal(created.result.executed, false);
		assert.equal(service.get("association", "association/second"), null);
		const removed = webAdapter.unassociateCatalog(root, "association/amber");
		assert.equal(removed.result.approvalRequired, true);
		assert.equal(removed.result.executed, false);
		assert.equal(service.get("association", "association/amber").id, "association/amber");
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("the service bounds scan roots even without the Web adapter", (t) => {
	const { root, service } = fixture();
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.throws(() => service.scan(path.dirname(root), { maxDepth: 0 }), /outside the target root/);
});

test("scan does not read package metadata from a linked file outside the target", (t) => {
	const { root, service } = fixture();
	const other = fs.mkdtempSync(path.join(os.tmpdir(), "amber-catalog-linked-"));
	t.after(() => {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(other, { recursive: true, force: true });
	});
	const file = path.join(other, "package.json");
	fs.writeFileSync(file, '{"name":"outside"}');
	try {
		fs.symlinkSync(file, path.join(root, "package.json"), "file");
	} catch (error) {
		if (error.code === "EPERM" && process.platform === "win32")
			return t.skip("file symlinks unavailable");
		throw error;
	}
	assert.equal(service.scan(root, { maxDepth: 0 }).candidates[0].packageMetadata, null);
});

test("Web adapter refuses a Catalog scan directory outside targetRoot", () => {
	const { root } = fixture();
	const outside = fs.mkdtempSync(path.join(os.tmpdir(), "amber-catalog-scan-outside-"));
	try {
		fs.mkdirSync(path.join(outside, "external-repository"), { recursive: true });
		fs.writeFileSync(
			path.join(outside, "external-repository", "package.json"),
			JSON.stringify({ name: "external-only" }),
		);
		const scanDirectories = [outside, path.relative(root, outside)];
		fs.symlinkSync(outside, path.join(root, "linked-outside"), "junction");
		scanDirectories.push(path.join(root, "linked-outside"));
		for (const scanDirectory of scanDirectories) {
			assert.throws(
				() => webAdapter.getCatalogReadModel(root, { scanDirectory }),
				(error) => /outside the target root/.test(error.message),
			);
		}
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(outside, { recursive: true, force: true });
	}
});
