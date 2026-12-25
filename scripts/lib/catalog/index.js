"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const { acquirePathLock, ownsPathLock, releasePathLock } = require("../session-lock");

const {
	statePathForCreate,
	CANONICAL_STATE_DIR,
	LEGACY_STATE_DIR,
} = require("../state-dir-resolver");
const { resolvePathWithin, assertExclusiveLeaf } = require("../core/fs-utils");
const { removeSensitiveFields } = require("../core/sensitive-fields");

const ENTITY_KINDS = Object.freeze(["project", "repository", "source", "association"]);
const CATALOG_SCHEMA_VERSION = "1.0.0";
const CATALOG_STATE_FILE = Object.freeze(["catalog", "catalog.json"]);
const MAX_SCAN_DEPTH = 4;
const DEFAULT_SCAN_DEPTH = 2;
const MAX_PACKAGE_BYTES = 256 * 1024;
const REGISTRATION_KINDS = Object.freeze(["project", "repository", "source"]);
const SCAN_SKIP_DIRECTORIES = new Set([
	".git",
	CANONICAL_STATE_DIR,
	LEGACY_STATE_DIR,
	"node_modules",
	"dist",
	"build",
	"coverage",
]);
const AMBER_MARKERS = Object.freeze([
	CANONICAL_STATE_DIR,
	LEGACY_STATE_DIR,
	"AGENTS.md",
	"CLAUDE.md",
	".claude-plugin",
]);
const CATALOG_ADAPTER_OPERATIONS = Object.freeze([
	"list",
	"get",
	"associate",
	"unassociate",
	"refresh",
]);
const REFRESH_STATUSES = Object.freeze(["updated", "unchanged", "not-configured"]);

class CatalogError extends Error {
	constructor(code, message) {
		super(message);
		this.name = "CatalogError";
		this.code = code;
	}
}

function fail(code, message) {
	throw new CatalogError(code, message);
}

function requiredString(value, label) {
	if (typeof value !== "string" || value.trim() === "") {
		fail("CATALOG_INVALID_ENTITY", `${label} must be a non-empty string`);
	}
	return value.trim();
}

function optionalString(value, label) {
	if (value === undefined || value === null) return null;
	return requiredString(value, label);
}

function metadataValue(value) {
	if (value === undefined || value === null) return Object.freeze({});
	if (typeof value !== "object" || Array.isArray(value)) {
		fail("CATALOG_INVALID_ENTITY", "metadata must be an object");
	}
	return Object.freeze(removeSensitiveFields(value));
}

function record(value) {
	return Object.freeze(value);
}

function createProject({ id, name, metadata } = {}) {
	return record({
		kind: "project",
		id: requiredString(id, "project.id"),
		name: requiredString(name, "project.name"),
		metadata: metadataValue(metadata),
	});
}

function createRepository({ id, name, location, metadata } = {}) {
	return record({
		kind: "repository",
		id: requiredString(id, "repository.id"),
		name: requiredString(name, "repository.name"),
		location: requiredString(location, "repository.location"),
		metadata: metadataValue(metadata),
	});
}

function createSource({ id, adapterId, repositoryId, locator, metadata } = {}) {
	return record({
		kind: "source",
		id: requiredString(id, "source.id"),
		adapterId: requiredString(adapterId, "source.adapterId"),
		repositoryId: requiredString(repositoryId, "source.repositoryId"),
		locator: requiredString(locator, "source.locator"),
		metadata: metadataValue(metadata),
	});
}

function createAssociation({
	id,
	projectId,
	repositoryId,
	sourceId,
	status = "active",
	createdAt = null,
	refreshedAt = null,
	metadata,
} = {}) {
	if (status !== "active") fail("CATALOG_INVALID_ENTITY", "association.status must be active");
	return record({
		kind: "association",
		id: requiredString(id, "association.id"),
		projectId: requiredString(projectId, "association.projectId"),
		repositoryId: requiredString(repositoryId, "association.repositoryId"),
		sourceId: requiredString(sourceId, "association.sourceId"),
		status,
		createdAt: optionalString(createdAt, "association.createdAt"),
		refreshedAt: optionalString(refreshedAt, "association.refreshedAt"),
		metadata: metadataValue(metadata),
	});
}

function assertKind(kind) {
	if (!ENTITY_KINDS.includes(kind)) {
		fail("CATALOG_INVALID_KIND", `unsupported Catalog entity kind: ${String(kind)}`);
	}
}

function assertEntity(map, kind, id) {
	const entityId = requiredString(id, `${kind}.id`);
	if (!map.has(entityId)) {
		fail("CATALOG_ENTITY_NOT_FOUND", `${kind} ${JSON.stringify(entityId)} was not found`);
	}
	return map.get(entityId);
}

function normalizeEntity(item, kind) {
	if (!item || typeof item !== "object" || Array.isArray(item)) {
		fail("CATALOG_INVALID_ENTITY", `${kind} record must be an object`);
	}
	if (item.kind !== kind) fail("CATALOG_INVALID_ENTITY", `${kind} record has the wrong kind`);
	if (kind === "project") return createProject(item);
	if (kind === "repository") return createRepository(item);
	if (kind === "source") return createSource(item);
	return createAssociation(item);
}

function mapOf(items, kind) {
	if (items === undefined) return new Map();
	if (!Array.isArray(items)) fail("CATALOG_INVALID_ENTITY", `${kind}s must be an array`);
	const values = new Map();
	for (const item of items) {
		const normalized = normalizeEntity(item, kind);
		if (values.has(normalized.id))
			fail("CATALOG_DUPLICATE_ID", `${kind} ${JSON.stringify(normalized.id)} is duplicated`);
		values.set(normalized.id, normalized);
	}
	return values;
}

function validateAssociation(state, association) {
	const project = assertEntity(state.project, "project", association.projectId);
	const repository = assertEntity(state.repository, "repository", association.repositoryId);
	const source = assertEntity(state.source, "source", association.sourceId);
	if (source.repositoryId !== repository.id) {
		fail(
			"CATALOG_ASSOCIATION_INVALID",
			`source ${JSON.stringify(source.id)} belongs to repository ${JSON.stringify(source.repositoryId)}`,
		);
	}
	return { project, repository, source };
}

function listSorted(map) {
	return [...map.values()].sort((left, right) => left.id.localeCompare(right.id));
}

function catalogStatePath(targetRoot) {
	const statePath = statePathForCreate(targetRoot, ...CATALOG_STATE_FILE);
	return resolvePathWithin(targetRoot, statePath, {
		label: "Catalog state file",
	});
}

function entityMaps(data) {
	const state = {
		project: mapOf(data.projects, "project"),
		repository: mapOf(data.repositories, "repository"),
		source: mapOf(data.sources, "source"),
		association: mapOf(data.associations, "association"),
	};
	for (const association of state.association.values()) validateAssociation(state, association);
	return state;
}

function registerEntities(current, association, registration) {
	if (registration === undefined) return current;
	if (!registration || typeof registration !== "object" || Array.isArray(registration)) {
		fail("CATALOG_INVALID_ENTITY", "registration requires a project, repository and source");
	}
	const state = { ...current };
	for (const kind of REGISTRATION_KINDS) {
		const entity = normalizeEntity(registration[kind], kind);
		if (entity.id !== association[`${kind}Id`]) {
			fail("CATALOG_ASSOCIATION_INVALID", `registration.${kind}.id does not match ${kind}Id`);
		}
		const existing = current[kind].get(entity.id);
		if (existing && !isDeepStrictEqual(existing, entity)) {
			fail("CATALOG_DUPLICATE_ID", `registration conflicts with an existing ${kind}`);
		}
		if (!existing) state[kind] = new Map(current[kind]).set(entity.id, entity);
	}
	return state;
}

function stateFromEntities(state) {
	return {
		schemaVersion: CATALOG_SCHEMA_VERSION,
		projects: listSorted(state.project),
		repositories: listSorted(state.repository),
		sources: listSorted(state.source),
		associations: listSorted(state.association),
	};
}

function readPersistedState(filePath) {
	let data;
	try {
		data = JSON.parse(fs.readFileSync(filePath, "utf8"));
	} catch (error) {
		if (error.code === "ENOENT") return null;
		fail("CATALOG_STORAGE_INVALID", "failed to read Catalog state");
	}
	if (!data || data.schemaVersion !== CATALOG_SCHEMA_VERSION) {
		fail("CATALOG_STORAGE_INVALID", "Catalog state has an unsupported schema version");
	}
	for (const field of ["projects", "repositories", "sources", "associations"]) {
		if (!Array.isArray(data[field])) {
			fail("CATALOG_STORAGE_INVALID", `Catalog state field ${field} must be an array`);
		}
	}
	return entityMaps(data);
}

function initialState(targetRoot, initial) {
	if (targetRoot === null) return entityMaps(initial);
	if (!Object.keys(initial).some((key) => key !== "targetRoot")) {
		return readPersistedState(catalogStatePath(targetRoot)) ?? entityMaps({});
	}
	return withCatalogLock(targetRoot, (file, leaseId) => {
		if (readPersistedState(file) !== null) {
			fail(
				"CATALOG_STORAGE_INVALID",
				"targetRoot adapter cannot mix persisted state with inline records",
			);
		}
		const state = entityMaps(initial);
		persistState(file, leaseId, state);
		return state;
	});
}

function persistState(file, leaseId, state) {
	const bytes = `${JSON.stringify(stateFromEntities(state), null, 2)}\n`;
	const temp = `${file}.${leaseId}.tmp`;
	const fd = fs.openSync(temp, "wx", 0o600);
	try {
		try {
			fs.writeFileSync(fd, bytes, { flush: true });
		} finally {
			fs.closeSync(fd);
		}
		assertExclusiveLeaf("Catalog state file", file);
		if (!ownsPathLock(`${file}.lock`, leaseId)) {
			fail("CATALOG_CONFLICT", "Catalog write lease was lost");
		}
		fs.renameSync(temp, file);
	} catch (error) {
		fs.rmSync(temp, { force: true });
		throw error;
	}
}

function withCatalogLock(targetRoot, operation) {
	const file = catalogStatePath(targetRoot);
	const lockPath = resolvePathWithin(targetRoot, `${file}.lock`, { label: "Catalog lock" });
	const lease = acquirePathLock(lockPath, { requirePid: true });
	if (!lease.success) fail("CATALOG_CONFLICT", "cannot obtain an exclusive Catalog write lease");
	try {
		return operation(file, lease.leaseId);
	} finally {
		releasePathLock(lockPath, lease.leaseId);
	}
}

function fileExists(root, relativePath) {
	return fs.existsSync(path.join(root, relativePath));
}

function relativeWithin(root, target) {
	const canonicalRoot = fs.realpathSync(root);
	const canonicalTarget = fs.realpathSync(target);
	const relative = path.relative(canonicalRoot, canonicalTarget);
	if (relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`))) {
		return relative.split(path.sep).join("/") || ".";
	}
	return null;
}

function findGitRoot(scanRoot, current) {
	let cursor = current;
	while (true) {
		if (fileExists(cursor, ".git")) return relativeWithin(scanRoot, cursor);
		const parent = path.dirname(cursor);
		if (parent === cursor || cursor === scanRoot) return null;
		cursor = parent;
	}
}

function readPackageMetadata(root) {
	const packagePath = path.join(root, "package.json");
	try {
		const stats = fs.lstatSync(packagePath);
		if (!stats.isFile() || stats.size > MAX_PACKAGE_BYTES) return null;
		const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
		return {
			name: typeof packageJson.name === "string" ? packageJson.name : null,
			version: typeof packageJson.version === "string" ? packageJson.version : null,
		};
	} catch {
		return null;
	}
}

function boundedScan(directory, options = {}) {
	const root = path.resolve(requiredString(directory, "scan.directory"));
	const depth = options.maxDepth === undefined ? DEFAULT_SCAN_DEPTH : options.maxDepth;
	if (!Number.isInteger(depth) || depth < 0 || depth > MAX_SCAN_DEPTH) {
		fail("CATALOG_SCAN_INVALID", `scan.maxDepth must be an integer from 0 to ${MAX_SCAN_DEPTH}`);
	}
	if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
		fail("CATALOG_SCAN_INVALID", `scan directory does not exist: ${root}`);
	}
	const rootReal = fs.realpathSync(root);
	const candidates = [];
	const visited = new Set();
	function visit(current, currentDepth) {
		const real = fs.realpathSync(current);
		if (visited.has(real)) return;
		visited.add(real);
		const relative = path.relative(root, current).split(path.sep).join("/") || ".";
		const gitRoot = findGitRoot(rootReal, current);
		const isGitRoot = gitRoot !== null && gitRoot === relative;
		const packageMetadata = readPackageMetadata(current);
		const markers = AMBER_MARKERS.filter((marker) => fileExists(current, marker));
		if (isGitRoot || packageMetadata !== null || markers.length > 0) {
			candidates.push({
				directory: relative,
				gitRoot,
				packageMetadata,
				amberMarkers: markers,
			});
		}
		if (currentDepth >= depth) return;
		for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
			if (!entry.isDirectory() || SCAN_SKIP_DIRECTORIES.has(entry.name)) continue;
			visit(path.join(current, entry.name), currentDepth + 1);
		}
	}
	visit(root, 0);
	candidates.sort((left, right) => left.directory.localeCompare(right.directory));
	const namedCandidates = new Map();
	for (const candidate of candidates) {
		const name = candidate.packageMetadata?.name;
		if (!name) continue;
		const matches = namedCandidates.get(name) || [];
		matches.push(candidate.directory);
		namedCandidates.set(name, matches);
	}
	const conflicts = [...namedCandidates.entries()]
		.filter(([, directories]) => directories.length > 1)
		.map(([packageName, directories]) => ({
			kind: "package-name",
			value: packageName,
			candidates: directories,
		}));
	return { root, maxDepth: depth, candidates, conflicts };
}

/**
 * Catalog adapter 的统一操作端口。
 *
 * @typedef {object} CatalogAdapter
 * @property {string|null} [targetRoot] 本地适配器指定的扫描边界
 * @property {(kind: "project"|"repository"|"source"|"association") => object[]} list
 * @property {(kind: "project"|"repository"|"source"|"association", id: string) => object|null} get
 * @property {(input: object) => object} associate
 * @property {(id: string) => object|null} unassociate
 * @property {(id: string, requestedAt?: string|null) => {status: string, association: object}} refresh
 */

/**
 * 显式本地 Catalog adapter。它只保存调用方提供的记录，不扫描磁盘，也不推断候选关联。
 *
 * @param {{targetRoot?: string, projects?: object[], repositories?: object[], sources?: object[], associations?: object[]}} initial
 * @returns {CatalogAdapter}
 */
function createLocalCatalogAdapter(initial = {}) {
	const targetRoot = initial.targetRoot
		? path.resolve(requiredString(initial.targetRoot, "targetRoot"))
		: null;
	if (
		targetRoot !== null &&
		(!fs.existsSync(targetRoot) || !fs.statSync(targetRoot).isDirectory())
	) {
		fail("CATALOG_STORAGE_INVALID", `targetRoot directory does not exist: ${targetRoot}`);
	}
	let state = initialState(targetRoot, initial);

	function list(kind) {
		assertKind(kind);
		return listSorted(state[kind]);
	}

	function get(kind, id) {
		assertKind(kind);
		return state[kind].get(requiredString(id, `${kind}.id`)) || null;
	}

	function writeMutation(mutator) {
		const apply = (file, leaseId) => {
			const current = file ? (readPersistedState(file) ?? entityMaps({})) : state;
			const result = mutator(current);
			if (file && result.state !== current) persistState(file, leaseId, result.state);
			state = result.state;
			return result.value;
		};
		return targetRoot ? withCatalogLock(targetRoot, apply) : apply();
	}

	function associate(input) {
		const association = createAssociation(input);
		return writeMutation((current) => {
			const registered = registerEntities(current, association, input.registration);
			const existing = current.association.get(association.id);
			if (existing) {
				if (isDeepStrictEqual(existing, association)) return { value: existing, state: current };
				fail(
					"CATALOG_DUPLICATE_ID",
					`association ${JSON.stringify(association.id)} already exists`,
				);
			}
			validateAssociation(registered, association);
			return {
				value: association,
				state: {
					...registered,
					association: new Map(current.association).set(association.id, association),
				},
			};
		});
	}

	function unassociate(id) {
		const associationId = requiredString(id, "association.id");
		return writeMutation((current) => {
			const existing = current.association.get(associationId) || null;
			if (existing === null) return { value: null, state: current };
			const associations = new Map(current.association);
			associations.delete(associationId);
			return { value: existing, state: { ...current, association: associations } };
		});
	}

	function refresh(id, requestedAt = null) {
		const associationId = requiredString(id, "association.id");
		const association = state.association.get(associationId) || null;
		if (association === null) return null;
		if (requestedAt !== null && requestedAt !== undefined) {
			requiredString(requestedAt, "refresh.requestedAt");
		}
		return { status: "not-configured", association };
	}

	return Object.freeze({ targetRoot, list, get, associate, unassociate, refresh });
}

/**
 * Application service，使调用方与具体 Catalog adapter 解耦。
 * 扫描由服务负责，本地适配器提供根目录。
 *
 * @param {CatalogAdapter} adapter
 * @param {{scan?: typeof boundedScan}} [options]
 * @returns {CatalogAdapter & {scan: typeof boundedScan}}
 */
function createCatalogService(adapter, options = {}) {
	if (!adapter || typeof adapter !== "object") {
		fail("CATALOG_INVALID_ADAPTER", "Catalog adapter is required");
	}
	for (const operation of CATALOG_ADAPTER_OPERATIONS) {
		if (typeof adapter[operation] !== "function") {
			fail("CATALOG_INVALID_ADAPTER", `Catalog adapter must implement ${operation}()`);
		}
	}
	const scan = options.scan || boundedScan;
	return Object.freeze({
		list: (kind) => adapter.list(kind),
		get: (kind, id) => adapter.get(kind, id),
		associate: (input) => adapter.associate(input),
		unassociate: (id) => adapter.unassociate(id),
		refresh: (id, requestedAt = null) => adapter.refresh(id, requestedAt),
		scan(directory, scanOptions = {}) {
			const candidate = requiredString(directory, "scan.directory");
			if (!adapter.targetRoot) return scan(candidate, scanOptions);
			let root;
			try {
				root = resolvePathWithin(adapter.targetRoot, candidate, {
					label: "Catalog scan directory",
					allowRoot: true,
					canonicalExisting: true,
				});
			} catch (error) {
				if (error.code) throw error;
				fail("CATALOG_SCAN_INVALID", error.message);
			}
			return scan(root, scanOptions);
		},
	});
}

module.exports = {
	ENTITY_KINDS,
	CATALOG_SCHEMA_VERSION,
	CATALOG_STATE_FILE,
	MAX_SCAN_DEPTH,
	DEFAULT_SCAN_DEPTH,
	CATALOG_ADAPTER_OPERATIONS,
	REFRESH_STATUSES,
	CatalogError,
	createProject,
	createRepository,
	createSource,
	createAssociation,
	createLocalCatalogAdapter,
	createCatalogService,
	boundedScan,
	catalogStatePath,
};
