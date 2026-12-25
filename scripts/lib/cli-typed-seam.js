"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
	COMMAND_CAPABILITIES,
	capabilityKey,
	validateWhitelist,
} = require("./mcp-action-contracts");
const {
	TYPED_COMMANDS,
	KNOWN_UNTYPED_SUBCOMMANDS,
	knownSubcommands,
} = require("./command-registry");
const { resolveContextAction, toCapability } = require("./context/action-registry");
const { typedError } = require("./core/error-catalog");

const ACTION_TYPES_DIR = path.resolve(__dirname, "../../action-types");

function validateTypedSeam(actionTypesDir = ACTION_TYPES_DIR) {
	const actions = fs
		.readdirSync(actionTypesDir)
		.filter((file) => file.endsWith(".json"))
		.sort()
		.map((file) => {
			try {
				return JSON.parse(fs.readFileSync(path.join(actionTypesDir, file), "utf8"));
			} catch (cause) {
				throw typedError(
					"AMBER_E_TYPED_SEAM_CORRUPT",
					`CLI typed seam is invalid: ${file}: ${cause.message}`,
				);
			}
		});
	const result = validateWhitelist(actions);
	if (!result.valid) {
		throw typedError(
			"AMBER_E_TYPED_SEAM_CORRUPT",
			`CLI typed seam is invalid:\n${result.findings.join("\n")}`,
		);
	}
	return actions;
}

// The seam is read on first use, not at import. Validating every Action Type while
// the module loads makes one corrupt file break every dispatched command, and it
// charges the whole surface for a check only the typed commands need.
let registeredActions = null;
let actionsByCapability = null;
function loadTypedSeam() {
	if (registeredActions) return;
	const actions = validateTypedSeam();
	const byCapability = new Map();
	for (const action of actions) {
		const execution = action.execution;
		const mappings = execution.variants ? Object.values(execution.variants) : [execution];
		for (const mapping of mappings) {
			byCapability.set(capabilityKey(mapping.command, mapping.subcommand), action);
		}
	}
	registeredActions = actions;
	actionsByCapability = byCapability;
}

function classifyCliInvocation(command, args = {}) {
	if (!TYPED_COMMANDS.has(command)) return null;
	const subcommand = args._?.[0];
	if (!subcommand) return null;
	let capability;
	if (command === "context") {
		const contextAction = resolveContextAction(subcommand, args);
		if (!contextAction) return null;
		capability = toCapability(contextAction);
	} else {
		capability = COMMAND_CAPABILITIES[capabilityKey(command, subcommand)];
		if (!capability) return null;
	}
	const writeFlags = new Set(capability.writeFlags || []);
	const bindsWrite = [...writeFlags].some((flag) => {
		const key = flag.replace(/^--/, "").replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
		return args[key] !== undefined && args[key] !== null && args[key] !== false;
	});
	return Object.freeze({
		key: capability.key || capabilityKey(command, subcommand),
		effect: bindsWrite ? "write" : capability.effect,
		approver: capability.approver,
		directReadOnlyExec: !bindsWrite && capability.directReadOnlyExec,
	});
}

function validateCliInvocation(command, args = {}) {
	if (!TYPED_COMMANDS.has(command)) {
		return { valid: true, disposition: "untyped", capability: null, action: null };
	}
	const subcommand = args._?.[0];
	if (!subcommand) {
		return { valid: true, disposition: "unmapped", capability: null, action: null };
	}
	const key = capabilityKey(command, subcommand);
	const capability = classifyCliInvocation(command, args);
	loadTypedSeam();
	const action = actionsByCapability.get(key) || null;
	if (!capability && KNOWN_UNTYPED_SUBCOMMANDS.has(key)) {
		return { valid: true, disposition: "untyped", capability: null, action: null };
	}
	if (!capability) {
		const expected = knownSubcommands(command);
		return {
			valid: false,
			disposition: "unmapped",
			capability: null,
			action: null,
			error: `Governed command has no Action Type mapping: ${key}. Expected one of: ${expected.join(", ")}`,
		};
	}
	if (!action && command === "context") {
		const contextAction = resolveContextAction(subcommand, args);
		if (!contextAction) {
			return {
				valid: false,
				disposition: "unmapped",
				capability: null,
				action: null,
				error: `Governed command has no Context Action contract: ${key}`,
			};
		}
		return {
			valid: true,
			disposition: "typed",
			capability,
			action: { actionTypeId: `amber.context.${contextAction.name}` },
		};
	}
	if (!action) {
		return {
			valid: false,
			disposition: "unmapped",
			capability: null,
			action: null,
			error: `Governed command has no Action Type mapping: ${key}`,
		};
	}
	return { valid: true, disposition: "typed", capability, action };
}

function responseMeta(check) {
	return Object.freeze({
		typedCapability: check.capability,
		typedAction: check.action.actionTypeId,
	});
}

function withResponseMeta(result, meta, enumerable = false) {
	if (!result || typeof result !== "object") return result;
	const annotated = Array.isArray(result) ? [...result] : { ...result };
	Object.defineProperties(annotated, {
		meta: { value: Object.freeze({ ...(result.meta || {}), ...meta }), enumerable },
		typedCapability: { value: meta.typedCapability },
		typedAction: { value: meta.typedAction },
	});
	return annotated;
}

function dispatchTypedInvocation(command, args, invokeHandler) {
	const check = validateCliInvocation(command, args);
	if (!check.valid) {
		return { result: { errors: [check.error], warnings: [] }, exitCode: 1 };
	}
	const meta = check.disposition === "typed" ? responseMeta(check) : undefined;
	if (
		check.disposition === "typed" &&
		check.capability.effect === "write" &&
		!args.yes &&
		!args.confirm
	) {
		return {
			result: {
				target: args.target,
				errors: [],
				warnings: [],
				executed: false,
				approvalRequired: true,
				actionTypeId: check.action.actionTypeId,
				capability: check.capability.key,
				hint: "This typed mutation requires explicit approval (--yes or --confirm).",
				...(meta && command === "catalog" ? { meta } : {}),
			},
			exitCode: 1,
		};
	}
	const annotate = (response) => {
		if (!meta || !response?.result || typeof response.result !== "object") return response;
		return { ...response, result: withResponseMeta(response.result, meta, command === "catalog") };
	};
	const response = invokeHandler();
	return response && typeof response.then === "function"
		? response.then(annotate)
		: annotate(response);
}

module.exports = {
	TYPED_COMMANDS,
	get REGISTERED_ACTIONS() {
		loadTypedSeam();
		return registeredActions;
	},
	validateTypedSeam,
	classifyCliInvocation,
	validateCliInvocation,
	dispatchTypedInvocation,
};
