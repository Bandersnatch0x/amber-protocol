"use strict";

const { resolveTarget } = require("./core/fs-utils");
const { createCatalogService, createLocalCatalogAdapter } = require("./catalog");

const ACTIONS = Object.freeze(["list", "get", "associate", "unassociate", "refresh"]);

function catalogDispatch(action, args = {}) {
	const targetRoot = resolveTarget(args.target || ".");
	const service = createCatalogService(createLocalCatalogAdapter({ targetRoot }));
	if (action === "list") {
		return {
			result: {
				target: targetRoot,
				items: service.list(args.kind || "association"),
				errors: [],
				warnings: [],
			},
		};
	}
	if (action === "get") {
		return {
			result: {
				target: targetRoot,
				item: service.get(args.kind || "association", args.id),
				errors: [],
				warnings: [],
			},
		};
	}
	if (action === "associate") {
		if (!args.record)
			return {
				result: { errors: ["catalog associate requires --record JSON"], warnings: [] },
				exitCode: 1,
			};
		return { result: service.associate(JSON.parse(args.record)) };
	}
	if (action === "unassociate")
		return {
			result: { target: targetRoot, item: service.unassociate(args.id), errors: [], warnings: [] },
		};
	if (action === "refresh")
		return {
			result: {
				target: targetRoot,
				item: service.refresh(args.id, args.at),
				errors: [],
				warnings: [],
			},
		};
	return {
		result: {
			errors: [`unknown catalog action: ${action}. Expected one of: ${ACTIONS.join(", ")}`],
			warnings: [],
		},
		exitCode: 1,
	};
}

module.exports = { catalogDispatch, ACTIONS };
