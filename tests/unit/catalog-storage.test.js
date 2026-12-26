"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { catalogStatePath, createLocalCatalogAdapter } = require("../../scripts/lib/catalog");
const { acquirePathLock, releasePathLock } = require("../../scripts/lib/session-lock");

const record = { id: "a", projectId: "p", repositoryId: "r", sourceId: "s" };
function setup(t) {
	const targetRoot = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-store-"));
	t.after(() => fs.rmSync(targetRoot, { recursive: true, force: true }));
	const file = catalogStatePath(targetRoot);
	const initial = {
		targetRoot,
		projects: [{ kind: "project", id: "p", name: "Project" }],
		repositories: [{ kind: "repository", id: "r", name: "Repo", location: "." }],
		sources: [
			{ kind: "source", id: "s", repositoryId: "r", adapterId: "amber-local", locator: "." },
		],
	};
	return { file, initial, lock: `${file}.lock` };
}

for (const failure of ["ENOSPC", "rename"]) {
	test(`catalog ${failure} leaves the previous on-disk and in-memory snapshots intact`, (t) => {
		const { file, initial } = setup(t);
		const adapter = createLocalCatalogAdapter(initial);
		const before = fs.readFileSync(file);
		const write = fs.writeFileSync;
		if (failure === "ENOSPC") {
			t.mock.method(fs, "writeFileSync", (dest, data, options) => {
				if (!String(data).includes('"associations"')) return write(dest, data, options);
				write(dest, String(data).slice(0, 8), options);
				throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
			});
		} else {
			t.mock.method(fs, "renameSync", (source, dest) => {
				assert.equal(path.dirname(source), path.dirname(dest));
				assert.equal(dest, file);
				assert.deepEqual(fs.readFileSync(file), before);
				assert.equal(JSON.parse(fs.readFileSync(source)).associations[0].id, record.id);
				throw Object.assign(new Error("rename failed"), { code: "EIO" });
			});
		}
		assert.throws(() => adapter.associate(record), {
			code: failure === "ENOSPC" ? failure : "EIO",
		});
		assert.deepEqual(fs.readFileSync(file), before);
		assert.equal(adapter.get("association", record.id), null);
		assert.deepEqual(fs.readdirSync(path.dirname(file)), ["catalog.json"]);
	});
}

test("a partial lease write leaves no lock or claim and does not touch the catalog", (t) => {
	const { initial, file } = setup(t);
	const adapter = createLocalCatalogAdapter(initial);
	const before = fs.readFileSync(file);
	const write = fs.writeFileSync;
	t.mock.method(fs, "writeFileSync", (dest, data, options) => {
		write(dest, String(data).slice(0, 4), options);
		throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
	});
	assert.throws(() => adapter.associate(record), { code: "ENOSPC" });
	assert.deepEqual(fs.readFileSync(file), before);
	assert.deepEqual(fs.readdirSync(path.dirname(file)), ["catalog.json"]);
});

test("a slow writer keeps its lease, including during concurrent initialization", (t) => {
	const { initial, file, lock } = setup(t);
	const lease = acquirePathLock(lock);
	assert.ok(lease.success);
	fs.utimesSync(lock, 1, 1);
	assert.throws(() => createLocalCatalogAdapter(initial), { code: "CATALOG_CONFLICT" });
	assert.equal(fs.existsSync(file), false);
	releasePathLock(lock, lease.leaseId);
	const adapter = createLocalCatalogAdapter(initial);
	const slow = acquirePathLock(lock);
	fs.utimesSync(lock, 1, 1);
	assert.throws(() => adapter.associate(record), { code: "CATALOG_CONFLICT" });
	assert.equal(JSON.parse(fs.readFileSync(lock)).leaseId, slow.leaseId);
	releasePathLock(lock, slow.leaseId);
	assert.throws(() => createLocalCatalogAdapter({ ...initial, projects: [] }), {
		code: "CATALOG_STORAGE_INVALID",
	});
	assert.equal(JSON.parse(fs.readFileSync(file)).projects[0].id, "p");
});

test("a dead writer can be reclaimed but an unidentifiable owner cannot", (t) => {
	const { initial, lock } = setup(t);
	const adapter = createLocalCatalogAdapter(initial);
	const child = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], {
		encoding: "utf8",
	});
	assert.equal(child.status, 0);
	fs.writeFileSync(lock, JSON.stringify({ pid: Number(child.stdout), leaseId: "exited" }));
	assert.equal(adapter.associate(record).id, record.id);
	assert.equal(fs.existsSync(lock), false);
	fs.writeFileSync(lock, '{"timestamp":1}');
	fs.utimesSync(lock, 1, 1);
	assert.throws(() => adapter.unassociate(record.id), { code: "CATALOG_CONFLICT" });
	assert.equal(fs.readFileSync(lock, "utf8"), '{"timestamp":1}');
});

test("old PID locks cannot expire while their writer is alive", (t) => {
	const { initial, lock } = setup(t);
	const adapter = createLocalCatalogAdapter(initial);
	fs.writeFileSync(lock, String(process.pid));
	fs.utimesSync(lock, 1, 1);
	assert.throws(() => adapter.associate(record), { code: "CATALOG_CONFLICT" });
	assert.equal(fs.readFileSync(lock, "utf8"), String(process.pid));
});

test("losing the lease before publication aborts and preserves the successor lock", (t) => {
	const { initial, file, lock } = setup(t);
	const adapter = createLocalCatalogAdapter(initial);
	const before = fs.readFileSync(file);
	const write = fs.writeFileSync;
	const replacement = JSON.stringify({ pid: process.pid, leaseId: "successor" });
	t.mock.method(fs, "writeFileSync", (dest, data, options) => {
		write(dest, data, options);
		if (String(data).includes('"associations"')) write(lock, replacement);
	});
	assert.throws(() => adapter.associate(record), { code: "CATALOG_CONFLICT" });
	assert.deepEqual(fs.readFileSync(file), before);
	assert.equal(adapter.get("association", record.id), null);
	assert.equal(fs.readFileSync(lock, "utf8"), replacement);
});
