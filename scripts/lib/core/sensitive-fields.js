"use strict";

const SENSITIVE_KEYS = new Set(
	[
		"prompt",
		"prompts",
		"sourceText",
		"source_text",
		"content",
		"body",
		"token",
		"tokens",
		"credential",
		"credentials",
		"secret",
		"secrets",
		"apiKey",
		"api_key",
		"password",
		"authorization",
		"accessToken",
		"access_token",
	].map((key) => key.toLowerCase()),
);

function removeSensitiveFields(value) {
	if (Array.isArray(value)) return value.map(removeSensitiveFields);
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([key]) => !SENSITIVE_KEYS.has(key.toLowerCase()))
				.map(([key, child]) => [key, removeSensitiveFields(child)]),
		);
	}
	return value;
}

module.exports = { SENSITIVE_KEYS, removeSensitiveFields };
