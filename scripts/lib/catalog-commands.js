"use strict";

const { resolveTarget } = require("./core/fs-utils");
const { createCatalogService, createLocalCatalogAdapter, CatalogError } = require("./catalog");

const ACTIONS = Object.freeze(["list", "get", "associate", "unassociate", "refresh", "scan-root"]);

function readAssociation(record) {
	try {
		const input = JSON.parse(record);
		if (input && typeof input === "object" && !Array.isArray(input)) return input;
	} catch (error) {
		if (!(error instanceof SyntaxError)) throw error;
	}
	throw new CatalogError("CATALOG_INVALID_ENTITY", "catalog associate requires --record JSON");
}

function query(service, action, args) {
	const kind = args.kind || "association";
	switch (action) {
		case "list":
			return { items: service.list(kind) };
		case "get":
			return { item: service.get(kind, args.id) };
		case "associate":
			return { item: service.associate(readAssociation(args.record)) };
		case "unassociate":
			return { item: service.unassociate(args.id) };
		case "refresh":
			return { item: service.refresh(args.id, args.at) };
		case "scan-root": {
			if (!args.path) throw new CatalogError("CATALOG_SCAN_INVALID", "scan-root requires --path");
			const maxDepth = args.depth === undefined ? undefined : Number(args.depth);
			return { item: service.scan(args.path, { maxDepth }) };
		}
		case "initialize":
			return { item: service.initialize() };
		default:
			throw new CatalogError(
				"CATALOG_INVALID_ACTION",
				`unknown catalog action: ${action}. Expected one of: ${ACTIONS.join(", ")}`,
			);
	}
}

function catalogText({ items, item }) {
	if (items)
		return items.length
			? items.map((entry) => JSON.stringify(entry)).join("\n")
			: "No catalog records";
	return item === null ? "Catalog item not found" : JSON.stringify(item, null, 2);
}

function catalogDispatch(action, args = {}) {
	const target = resolveTarget(args.target || ".");
	try {
		const service = createCatalogService(createLocalCatalogAdapter({ targetRoot: target }));
		const payload = query(service, action, args);
		const result = { target, ...payload, errors: [], warnings: [] };
		if (!args.json) result.text = catalogText(payload);
		return { result };
	} catch (error) {
		if (!(error instanceof CatalogError)) throw error;
		return {
			result: { target, code: error.code, errors: [error.message], warnings: [] },
			exitCode: 1,
		};
	}
}

module.exports = { catalogDispatch, ACTIONS };
