"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const {
	createCatalogService,
	createLocalCatalogAdapter,
	createProject,
	createRepository,
	createSource,
	catalogStatePath,
} = require("../../scripts/lib/catalog");

function makeTempRoot() {
	return fs.mkdtempSync(path.join(os.tmpdir(), "amber-catalog-"));
}

function fixture() {
	const project = createProject({ id: "project/amber", name: "Amber Protocol" });
	const repository = createRepository({
		id: "repository/amber",
		name: "amber-protocol",
		location: ".",
	});
	const source = createSource({
		id: "source/amber-local",
		adapterId: "catalog/local-explicit",
		repositoryId: repository.id,
		locator: ".",
	});
	const adapter = createLocalCatalogAdapter({
		projects: [project],
		repositories: [repository],
		sources: [source],
	});
	return { project, repository, source, service: createCatalogService(adapter) };
}

test("lists and gets explicitly registered catalog entities", () => {
	const { service, project, repository, source } = fixture();

	assert.deepEqual(service.list("project"), [project]);
	assert.deepEqual(service.list("repository"), [repository]);
	assert.deepEqual(service.list("source"), [source]);
	assert.deepEqual(service.get("repository", repository.id), repository);
	assert.equal(service.get("repository", "repository/missing"), null);
});

test("associates and unassociates a project, repository, and source", () => {
	const { service, project, repository, source } = fixture();

	const association = service.associate({
		id: "association/amber",
		projectId: project.id,
		repositoryId: repository.id,
		sourceId: source.id,
		createdAt: "2026-12-24T00:00:00.000Z",
	});
	assert.equal(association.status, "active");
	assert.equal(service.list("association").length, 1);
	assert.deepEqual(service.unassociate(association.id), association);
	assert.equal(service.list("association").length, 0);
	assert.equal(service.unassociate(association.id), null);
});

test("refreshes an association through the adapter without discovering records", () => {
	const { service, project, repository, source } = fixture();
	const association = service.associate({
		id: "association/amber",
		projectId: project.id,
		repositoryId: repository.id,
		sourceId: source.id,
		createdAt: "2026-12-24T00:00:00.000Z",
	});

	const refreshed = service.refresh(association.id, "2026-12-24T01:00:00.000Z");
	assert.equal(refreshed.status, "not-configured");
	assert.equal(refreshed.association.id, association.id);
	assert.deepEqual(service.list("project"), [project]);
	assert.deepEqual(service.list("repository"), [repository]);
});

test("rejects associations whose source belongs to another repository", () => {
	const { project, repository, source } = fixture();
	const otherRepository = createRepository({
		id: "repository/other",
		name: "other",
		location: "other",
	});
	const otherSource = createSource({
		id: "source/other",
		adapterId: "catalog/local-explicit",
		repositoryId: otherRepository.id,
		locator: "other",
	});
	const localAdapter = createLocalCatalogAdapter({
		projects: [project],
		repositories: [repository, otherRepository],
		sources: [source, otherSource],
	});
	const localService = createCatalogService(localAdapter);
	assert.throws(
		() =>
			localService.associate({
				id: "association/invalid",
				projectId: project.id,
				repositoryId: repository.id,
				sourceId: otherSource.id,
			}),
		(error) => error.code === "CATALOG_ASSOCIATION_INVALID",
	);
});

test("requires the complete adapter port", () => {
	assert.throws(
		() => createCatalogService({ list() {} }),
		(error) => error.code === "CATALOG_INVALID_ADAPTER",
	);
});

test("persists associations under .amber and restores them in a new adapter", () => {
	const root = makeTempRoot();
	try {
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
		assert.equal(fs.existsSync(catalogStatePath(root)), true);
		const restored = createCatalogService(createLocalCatalogAdapter({ targetRoot: root }));
		assert.equal(restored.get("association", "association/amber").status, "active");
		restored.unassociate("association/amber");
		const afterRemoval = createCatalogService(createLocalCatalogAdapter({ targetRoot: root }));
		assert.equal(afterRemoval.get("association", "association/amber"), null);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("rejects catalog state redirected outside the target by an .amber junction", () => {
	const root = makeTempRoot();
	const outside = makeTempRoot();
	try {
		fs.symlinkSync(outside, path.join(root, ".amber"), "junction");
		assert.throws(
			() =>
				createLocalCatalogAdapter({
					targetRoot: root,
					projects: [createProject({ id: "project/amber", name: "Amber Protocol" })],
				}),
			(error) => /outside the target root/.test(error.message),
		);
		assert.equal(fs.existsSync(path.join(outside, "catalog", "catalog.json")), false);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(outside, { recursive: true, force: true });
	}
});

test("separate adapters preserve both catalog writes instead of losing the first", () => {
	const root = makeTempRoot();
	try {
		const project = createProject({ id: "project/amber", name: "Amber Protocol" });
		const repository = createRepository({ id: "repository/amber", name: "amber", location: "." });
		const source = createSource({
			id: "source/local",
			adapterId: "catalog/local-explicit",
			repositoryId: repository.id,
			locator: ".",
		});
		const initial = {
			targetRoot: root,
			projects: [project],
			repositories: [repository],
			sources: [source],
		};
		const first = createCatalogService(createLocalCatalogAdapter(initial));
		const second = createCatalogService(createLocalCatalogAdapter({ targetRoot: root }));
		first.associate({
			id: "association/first",
			projectId: project.id,
			repositoryId: repository.id,
			sourceId: source.id,
		});
		second.associate({
			id: "association/second",
			projectId: project.id,
			repositoryId: repository.id,
			sourceId: source.id,
		});
		const restored = createCatalogService(createLocalCatalogAdapter({ targetRoot: root }));
		assert.deepEqual(
			restored.list("association").map((association) => association.id),
			["association/first", "association/second"],
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("refuses a concurrent Catalog writer with an explicit conflict", () => {
	const root = makeTempRoot();
	try {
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
		const lockPath = `${catalogStatePath(root)}.lock`;
		fs.writeFileSync(lockPath, "another-writer");
		assert.throws(
			() =>
				service.associate({
					id: "association/conflict",
					projectId: project.id,
					repositoryId: repository.id,
					sourceId: source.id,
				}),
			(error) => error.code === "CATALOG_CONFLICT",
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("recursively removes sensitive Catalog metadata before persistence", () => {
	const { service, project, repository, source } = fixture();
	const association = service.associate({
		id: "association/redacted",
		projectId: project.id,
		repositoryId: repository.id,
		sourceId: source.id,
		metadata: {
			keep: "visible",
			prompt: "private",
			nested: { sourceText: "private", keep: "visible" },
			items: [{ credentials: { token: "private" }, keep: "visible" }],
		},
	});
	assert.deepEqual(association.metadata, {
		keep: "visible",
		nested: { keep: "visible" },
		items: [{ keep: "visible" }],
	});
});

test("bounded scan is explicit, depth-limited, and reports conflicts without associating", () => {
	const root = makeTempRoot();
	try {
		fs.mkdirSync(path.join(root, "repo-a", "nested"), { recursive: true });
		fs.mkdirSync(path.join(root, "repo-b"), { recursive: true });
		fs.mkdirSync(path.join(root, "node_modules", "ignored"), { recursive: true });
		execFileSync("git", ["init", "--quiet"], { cwd: path.join(root, "repo-a") });
		fs.writeFileSync(
			path.join(root, "repo-a", "package.json"),
			JSON.stringify({ name: "same-project", version: "1.0.0" }),
		);
		fs.writeFileSync(
			path.join(root, "repo-b", "package.json"),
			JSON.stringify({ name: "same-project", version: "2.0.0" }),
		);
		fs.writeFileSync(
			path.join(root, "node_modules", "ignored", "package.json"),
			'{"name":"ignored"}',
		);
		fs.writeFileSync(path.join(root, "repo-a", "nested", "package.json"), '{"name":"too-deep"}');

		const service = createCatalogService(
			createLocalCatalogAdapter({
				projects: [],
				repositories: [],
				sources: [],
			}),
		);
		const result = service.scan(root, { maxDepth: 1 });
		assert.deepEqual(
			result.candidates.map((candidate) => candidate.directory),
			["repo-a", "repo-b"],
		);
		assert.equal(result.candidates[0].gitRoot, "repo-a");
		assert.deepEqual(result.conflicts, [
			{ kind: "package-name", value: "same-project", candidates: ["repo-a", "repo-b"] },
		]);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
