"use strict";

// Item 519 的 Catalog 核心切片。本模块拥有领域边界、显式本地持久化和 bounded scan；
// REST、MCP、Web、证据血缘和 provider 专用 adapter 留在后续切片。

const fs = require("node:fs");
const path = require("node:path");

const {
	statePathForCreate,
	CANONICAL_STATE_DIR,
	LEGACY_STATE_DIR,
} = require("../state-dir-resolver");
const { resolvePathWithin, writeJson } = require("../core/fs-utils");
const { removeSensitiveFields } = require("../core/sensitive-fields");

const ENTITY_KINDS = Object.freeze(["project", "repository", "source", "association"]);
const CATALOG_SCHEMA_VERSION = "1.0.0";
const CATALOG_STATE_FILE = Object.freeze(["catalog", "catalog.json"]);
const MAX_SCAN_DEPTH = 4;
const DEFAULT_SCAN_DEPTH = 2;
const MAX_PACKAGE_BYTES = 256 * 1024;
const CATALOG_LOCK_STALE_MS = 30_000;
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

function emptyState() {
	return { projects: [], repositories: [], sources: [], associations: [] };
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

function readPersistedState(targetRoot) {
	const filePath = catalogStatePath(targetRoot);
	if (!fs.existsSync(filePath)) return emptyState();
	let data;
	try {
		data = JSON.parse(fs.readFileSync(filePath, "utf8"));
	} catch (error) {
		fail("CATALOG_STORAGE_INVALID", `failed to read Catalog state: ${error.message}`);
	}
	if (!data || data.schemaVersion !== CATALOG_SCHEMA_VERSION) {
		fail("CATALOG_STORAGE_INVALID", "Catalog state has an unsupported schema version");
	}
	for (const field of ["projects", "repositories", "sources", "associations"]) {
		if (!Array.isArray(data[field])) {
			fail("CATALOG_STORAGE_INVALID", `Catalog state field ${field} must be an array`);
		}
	}
	return {
		projects: data.projects,
		repositories: data.repositories,
		sources: data.sources,
		associations: data.associations,
	};
}

function persistState(targetRoot, state) {
	writeJson(catalogStatePath(targetRoot), stateFromEntities(state));
}

function withCatalogLock(targetRoot, operation) {
	const stateFile = catalogStatePath(targetRoot);
	const lockPath = `${stateFile}.lock`;
	fs.mkdirSync(path.dirname(stateFile), { recursive: true });
	let fd;
	try {
		fd = fs.openSync(lockPath, "wx");
	} catch (error) {
		if (error.code === "EEXIST") {
			try {
				if (Date.now() - fs.statSync(lockPath).mtimeMs > CATALOG_LOCK_STALE_MS) {
					fs.rmSync(lockPath, { force: true });
					return withCatalogLock(targetRoot, operation);
				}
			} catch {
				return withCatalogLock(targetRoot, operation);
			}
			fail("CATALOG_CONFLICT", "another Catalog write is in flight");
		}
		throw error;
	}
	try {
		fs.writeFileSync(fd, String(process.pid));
		return operation();
	} finally {
		fs.closeSync(fd);
		fs.rmSync(lockPath, { force: true });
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
		const stats = fs.statSync(packagePath);
		if (stats.size > MAX_PACKAGE_BYTES) return null;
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
 * @property {(kind: "project"|"repository"|"source"|"association") => object[]} list
 * @property {(kind: "project"|"repository"|"source"|"association", id: string) => object|null} get
 * @property {(input: object) => object} associate
 * @property {(id: string) => object|null} unassociate
 * @property {(id: string, requestedAt?: string|null) => {status: string, association: object}} refresh
 */

/**
 * 显式本地 Catalog adapter。它只保存调用方提供的记录，不扫描磁盘，也不推断候选关联。
 *
 * @param {{projects?: object[], repositories?: object[], sources?: object[], associations?: object[]}} initial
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
	const persistedPath = targetRoot === null ? null : catalogStatePath(targetRoot);
	const hasPersistedState = persistedPath !== null && fs.existsSync(persistedPath);
	const hasInlineState = Object.keys(initial).some((key) => key !== "targetRoot");
	if (hasPersistedState && hasInlineState) {
		fail(
			"CATALOG_STORAGE_INVALID",
			"targetRoot adapter cannot mix persisted state with inline records",
		);
	}
	const sourceState =
		targetRoot === null || !hasPersistedState ? initial : readPersistedState(targetRoot);
	let state = {
		project: mapOf(sourceState.projects, "project"),
		repository: mapOf(sourceState.repositories, "repository"),
		source: mapOf(sourceState.sources, "source"),
		association: mapOf(sourceState.associations, "association"),
	};
	for (const association of state.association.values()) validateAssociation(state, association);
	if (targetRoot !== null && hasInlineState) persistState(targetRoot, state);

	function list(kind) {
		assertKind(kind);
		return listSorted(state[kind]);
	}

	function get(kind, id) {
		assertKind(kind);
		return state[kind].get(requiredString(id, `${kind}.id`)) || null;
	}

	function stateFromPersisted() {
		const persisted = readPersistedState(targetRoot);
		return {
			project: mapOf(persisted.projects, "project"),
			repository: mapOf(persisted.repositories, "repository"),
			source: mapOf(persisted.sources, "source"),
			association: mapOf(persisted.associations, "association"),
		};
	}

	function writeMutation(mutator) {
		if (targetRoot === null) {
			const result = mutator(state);
			state = result.state;
			return result.value;
		}
		return withCatalogLock(targetRoot, () => {
			const fresh = stateFromPersisted();
			for (const association of fresh.association.values()) validateAssociation(fresh, association);
			const result = mutator(fresh);
			state = result.state;
			persistState(targetRoot, state);
			return result.value;
		});
	}

	function associate(input) {
		const association = createAssociation(input);
		return writeMutation((current) => {
			if (current.association.has(association.id)) {
				fail(
					"CATALOG_DUPLICATE_ID",
					`association ${JSON.stringify(association.id)} already exists`,
				);
			}
			validateAssociation(current, association);
			return {
				value: association,
				state: {
					...current,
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

	return Object.freeze({ list, get, associate, unassociate, refresh });
}

/**
 * Application service，使调用方与具体 Catalog adapter 解耦。
 * 所有操作都通过同一个五方法端口委派。
 *
 * @param {CatalogAdapter} adapter
 * @returns {CatalogAdapter}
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
		scan: (directory, scanOptions = {}) => scan(directory, scanOptions),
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
