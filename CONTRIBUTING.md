# Contributing to Amber Protocol

Thank you for your interest in contributing to Amber Protocol!

## Getting Started

Use the Node version pinned in `package.json` under `volta` for development. The pre-commit hook runs lint-staged, which requires Node 22.22.1 or later; Volta selects the pinned version automatically.

1. Fork the repository
2. Clone your fork: `git clone https://github.com/your-username/amber-protocol.git`
3. Install dependencies: `npm install`
4. Run tests: `npm test`
5. Make your changes
6. Submit a pull request

## Development Workflow

### Running Tests

```bash
# Run all tests
npm test

# Run specific test suites
npm run test:load
npm run test:e2e

# Run web viewer tests
cd apps/web
npm test
npm run test:e2e

# Run validation
npm run manifests
npm run doctor
node scripts/validate-wiki.js --target .
```

Test files live flat and under `tests/unit/`, `tests/integration/`-style groups; there is no
`test:unit` or `test:integration` script — select a subset with `node --test <path>` and let CI run the
full `npm test`.

### Code Style

- Use CommonJS modules (`require`/`module.exports`) for CLI scripts
- Use ES modules for web viewer code
- Follow existing naming conventions (kebab-case for files, camelCase for functions)
- Keep functions under 50 lines where possible
- Write tests for new features
- Document command-line interfaces
- Compile every JSON Schema through `scripts/lib/core/schema-contract.js`; never instantiate Ajv elsewhere (`tests/unit/schema-contract-guard.test.js` enforces it)

### Git Commit Identity

This repository requires a single author/committer identity on new commits:

- name: `Bandersnatch0x`
- email: `xihalele@gmail.com` (or the GitHub noreply form `13325067+bandersnatch0x@users.noreply.github.com`)

Local setup:

```bash
git config --local user.name "Bandersnatch0x"
git config --local user.email "xihalele@gmail.com"
npm run dev:hooks:install   # points core.hooksPath at .githooks (pre-commit identity check)
npm run identity:check      # validate the effective author/committer now
```

`npm install` runs `scripts/ensure-dev-hooks.js` through `prepare`. It points `core.hooksPath` at
`.githooks` only when no effective value exists at any scope. If another hook manager owns the
effective value, the script reports its scope, including local, worktree, global, system, or command,
and leaves it in place. Run `npm run dev:hooks:install` to set `core.hooksPath` in the repository's
local config. Worktree or command-scope values may still take precedence. The script exits 0 outside
a git checkout, so installing the published package is unaffected.

The pre-commit identity check is local feedback and can be bypassed. `npm run dev:hooks:check`
reports the current checkout's effective hook configuration; it is not a required status check.
CI runs `Commit identity` as an informational check; it is not required for merge.

CI runs the same checker on introduced commits. In `ci.yml` the `identity` job reports on master/main/codex/**
pushes and every pull request; test, docs, and release jobs no longer depend on it. Release jobs still
wait on their other validation jobs. `commit-identity.yml`
runs the same checker on pushes to other branches as an early report. Neither identity job is a
merge gate. Deleted-branch push events skip range validation because they carry a zero after SHA.

**Platform exceptions (CI only):** when validating already-made commits (`--range` / `--commit`), the checker accepts exact name+email pairs for Dependabot, GitHub's bot committer, and `github-actions[bot]`. It also accepts any author name with this repository's exact noreply email when the committer is exactly `GitHub <noreply@github.com>`. GitHub's merge and squash buttons produce this pair. The fields are commit metadata; the checker does not verify a cryptographic signature. Existing commits with this pair pass through the same rule and have no separate grandfather list. Local pre-commit (`npm run identity:check` with no args) stays human-only so platform or bot identities cannot land from a workstation.

CLI:

```bash
npm run identity:check
node scripts/validate-git-identity.js --range <base>..<head>
node scripts/validate-git-identity.js --commit <sha>   # exactly one revision (git log -1)
```

### Commit Messages

Use conventional commit format:

```
<type>: <description>

<optional body>
```

Types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`

Example:

```
feat: add session pause command

Allow users to pause a running session for later continuation.
Updates session state machine and adds pause event to timeline.
```

## Architecture Documentation

Before making significant changes, review the architecture documentation:

- [Route Engine](./docs/architecture/route-engine.md)
- [Session Lifecycle](./docs/architecture/session-lifecycle.md)
- [Web Viewer](./docs/architecture/web-viewer.md)
- [Governance Model](./docs/architecture/governance-model.md)

These documents provide design context and help maintain architectural consistency.

## Tracing Git History

The repository underwent a major rename from "Coding Harness" to "Amber Protocol" in June 2026. Historical context and design decisions are preserved in Git history.

### Finding Historical Documentation

Historical planning documents and phase notes (formerly tracked under `docs/legacy/plans/`) now live in the internal archive and remain retrievable from Git history:

```bash
# List historical plan files and the commits that touched them
git log --all --oneline -- "docs/legacy/plans/"

# Read a specific historical plan from history
git show <commit>:docs/legacy/plans/2026-06-10-phase-c-web-viewer.md
```

Current implementation plans are tracked under `docs/plans/`.

### Tracing File History

Use `git log --follow` to trace files through renames:

```bash
# Trace main CLI through rename
git log --follow scripts/amber.js

# Trace core facade through rename
git log --follow scripts/lib/amber-core.js

# Trace wiki template through rename
git log --follow templates/docs/wiki/agent/amber.md
```

### Finding Design Decisions

Architecture decisions and rationale are recorded in:

1. **Git commit messages** - Use `git log --grep="<keyword>"` to find relevant commits
2. **Planning documents** - See `docs/plans/` for implementation plans (older phase notes live in Git history under `docs/legacy/plans/`)
3. **Architecture docs** - See `docs/architecture/` for extracted design documentation
4. **CLAUDE.md** - Project overview and current architecture

Example searches:

```bash
# Find commits related to session lifecycle
git log --grep="session" --oneline

# Find route engine implementation
git log --grep="route" --since="2026-06-01" --until="2026-06-15"

# Find governance implementation
git log --grep="governance" --oneline
```

## Testing Requirements

All changes must:

1. Pass existing tests: `npm test`
2. Include new tests for new features
3. Pass manifest validation: `npm run manifests`
4. Pass doctor check: `npm run doctor`
5. Not break web viewer: `cd apps/web && npm test`

## Documentation Requirements

Repository-level rules — which content is canonical where, who owns it, what is gated — live in
[docs/agents/documentation-governance.md](./docs/agents/documentation-governance.md). Read it before
adding a new documentation surface; this section is only the contributor checklist.

When adding new commands or features:

1. Update `README.md` with command examples
2. Add help text to CLI (see existing `usage()` functions)
3. Register the command in `scripts/lib/command-registry.js`; the platform surfaces
   (`.claude/commands/`, `.agents/skills/`, `.gemini/commands/amber/`) and the public CLI reference are
   generated from it and `skills/<name>/SKILL.md` — never edit generated files
4. Add architecture documentation for significant new components

## Public Documentation Site & Corpus Governance

Public documentation (`apps/docs/`) is an independent, statically built Docusaurus site published with zero third-party telemetry.

### Corpus Layering (A/B/C)

- **Layer A (Public Allowlist)**: Curated documents in `apps/docs/docs/` registered in `apps/docs/docs-manifest.json`.
- **Layer B (Rewrite Input Only)**: Internal ADRs, specs, and wiki drafts. Must be distilled and reviewed before entering Layer A.
- **Layer C (Strictly Denied)**: Internal agent files (`AGENTS.md`, `CLAUDE.md`, `MEMORY.md`, `LOOP.md`), `.amber/` state ledgers, draft reviews, and private credentials. Must never be linked or published.

### Generated CLI Reference

CLI reference pages under `apps/docs/docs/reference/cli/` are generated from `scripts/lib/command-registry.js`.

- Do not edit generated reference files manually.
- Run `npm run docs:gen` to update generated pages when modifying command definitions.
- Run `npm run docs:gen:check` and `npm run docs:verify` to verify publication gates.

## Pull Request Process

1. Create a feature branch: `git checkout -b feat/my-feature`
2. Make your changes with clear commit messages
3. Run all tests and validation
4. Push to your fork
5. Create a pull request with:
   - Clear description of changes
   - Rationale for the change
   - Test coverage summary
   - Any breaking changes noted

### Ownership, review routing, and merge gating

- **Owner:** review routing is declared in [`.github/CODEOWNERS`](./.github/CODEOWNERS). This repository
  currently has a single maintainer, so every route — including specs, ADRs, plans, the wiki,
  `CONTEXT.md`, the bilingual entrypoints, and `apps/docs/` — names that owner, and the global fallback
  covers anything else. Same-person routing is deliberate here, not a missing assignment.
- **Publishing and rollback:** the same owner carries both (content ownership, release authorization, and
  rollback responsibility are not separated while there is one maintainer). The mechanical release gates
  are listed in the Release Process section; rollback steps are in
  [docs/quality/rollback-procedures.md](./docs/quality/rollback-procedures.md).
- **Merge gating (confirmed 2026-09-27; required checks updated 2026-10-15):** the `master` branch is
  protected on GitHub. Pull requests are
  required to merge; at least **1 approving review** and **CODEOWNERS review** are required (stale
  approvals are dismissed on new pushes); the required status checks that must pass before merge are
  **Node 20.x**, **Node 22.x**, and **Coverage** (strict / branch-up-to-date). `Commit identity` still
  runs as an informational CI check but is not required for merge;
  conversation resolution is required; force-pushes and branch deletion are blocked. `enforce_admins` is
  **off**, so the single maintainer retains an admin bypass (necessary while there is one reviewer). A
  green workflow on `master` is therefore now **evidence of a merge-blocking gate**, not merely a passing
  run. Adjudication 17 of `issues/0141` is closed by this confirmation; see also `issues/0154`.

## Design Principles

When contributing, keep these principles in mind:

1. **Governance-first**: Strengthen verification, observability, and control surfaces
2. **Read-only by default**: Commands should read state unless explicitly modifying
3. **Idempotent operations**: Commands should be safe to run multiple times
4. **No hidden state**: All state should be in `.amber/` directory
5. **Repository-local**: Avoid dependencies on external services
6. **Conservative execution**: Don't run Dynamic Workflows or auto-rewrite project files

## Getting Help

- Open an issue for bugs or feature requests
- Check existing issues before opening new ones
- Tag issues appropriately (bug, enhancement, question, documentation)
- Be respectful and constructive in discussions

## Release Process

### Quality Documentation

Before releasing, review the quality assurance documentation:

- [Core Use Cases](./docs/quality/core-use-cases.md) - Essential functionality validation
- [Coverage Baseline](./docs/quality/coverage-baseline.md) - Test coverage requirements
- [Release Checklist](./docs/quality/release-checklist.md) - Pre-release verification steps
- [Rollback Procedures](./docs/quality/rollback-procedures.md) - Emergency rollback guide

### Automated Release (Default)

Amber Protocol uses automated releases via GitHub Actions. When a stable version tag (`vX.Y.Z`) is pushed, CI runs the full test matrix and publishes **both** `amber-protocol` and `dsh-amber-protocol` to npmjs.org from `.github/workflows/ci.yml`. The GitHub Packages workflow remains a scoped mirror of the main package only.

**Core invariants (never bypass):**

- `npm run version:sync` MUST be executed during prep (it keeps plugin manifests, `dsh/package.json`, and the root lockfile in lockstep with `package.json`).
- `npm run release:verify` MUST be run after the tag is pushed and the publish workflow has completed (terminal guard against the v1.3.1 ghost-version class from #46).
- Prefer the smallest increment (patch) unless the changes warrant minor/major.

**Zero-dependency changelog automation:**
CHANGELOG.md is now generated from conventional commits by `node scripts/changelog.js` (pure Node + git, modeled on `sync-version.js` / `verify-release.js`). No external release-please or additional dependencies. This fulfills #47: the next release cut requires no hand-written CHANGELOG.

**Release cut workflow:**

1. Ensure working tree clean and on `master`. All changes landed as conventional commits (`feat:`, `fix:`, `chore:`, etc.).
2. Choose minimal bump and update `package.json`:
   ```bash
   npm version --no-git-tag-version patch   # or minor / major
   ```
3. Sync plugin manifests, DSH bundle version, and lockfile (mandatory):
   ```bash
   npm run version:sync
   ```
4. Generate the release section in CHANGELOG.md from commits since the prior tag:
   ```bash
   npm run changelog
   ```
   Review the inserted `## [X.Y.Z] - YYYY-MM-DD` section. Light narrative polish is acceptable; the commit list is authoritative.
5. Stage and commit (version files + changelog):
   ```bash
   git add package.json package-lock.json dsh/package.json .claude-plugin/plugin.json .codex-plugin/plugin.json CHANGELOG.md
   git commit -m "chore(release): vX.Y.Z"
   ```
6. Create annotated tag:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   ```
7. Push:
   ```bash
   git push origin master
   git push origin vX.Y.Z
   ```
8. CI runs tests, then publishes `amber-protocol` and `dsh-amber-protocol` to npmjs (idempotent; re-runs are safe).
9. After the publish workflow succeeds, run the terminal verifier:
   ```bash
   npm run release:verify
   ```
   This asserts every stable tag is on the remote and both lockstep packages exist on npmjs.

**Version Tag Format:**

- Stable releases: `v1.0.0`, `v1.1.0`, `v2.0.0` (triggers npmjs lockstep publish)
- Release candidates: `v1.0.0-rc.1`, `v1.0.0-rc.2` (skips npmjs publish)
- Beta releases: `v1.0.0-beta`, `v1.0.0-beta.1` (skips npmjs publish)

**Publish workflow notes:**

- Authoritative npmjs flow: the `release` job in `.github/workflows/ci.yml`. It validates the lockstep version contract, publishes `amber-protocol`, then `dsh-amber-protocol`, then creates the GitHub Release. Both publish steps skip if that exact version already exists.
- Mirror: `.github/workflows/publish-github-packages.yml` (on tag push `v*`, scopes temporarily for `@bandersnatch0x/amber-protocol`, publishes idempotently to `https://npm.pkg.github.com`). It does not publish the DSH bundle.

### Manual Release (Emergency Fallback)

If automated release fails or is unavailable, use manual publish. Follow the invariants above (version:sync + changelog generator + release:verify).

```bash
# 1. Ensure all checks pass
npm test
npm run manifests
npm run doctor

# 2. Validate package contents
npm pack --dry-run

# 3. (If needed) Publish to GitHub Packages manually (rare)
# npm pkg set name="@bandersnatch0x/amber-protocol"
# echo "@bandersnatch0x:registry=https://npm.pkg.github.com" >> .npmrc
# echo "//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}" >> .npmrc
# npm publish --registry=https://npm.pkg.github.com
# npm pkg set name="amber-protocol"

# 4. Create GitHub Release manually (body should reference the generated CHANGELOG)
gh release create vX.Y.Z \
  --title "Release vX.Y.Z" \
  --notes "See [CHANGELOG.md](https://github.com/Bandersnatch0x/amber-protocol/blob/master/CHANGELOG.md)" \
  --latest
```

### Version Numbering Rules

Amber Protocol follows [Semantic Versioning](https://semver.org/):

- **MAJOR** (v2.0.0): Breaking changes to CLI interface or route schema
- **MINOR** (v1.1.0): New features, new commands, backward-compatible changes
- **PATCH** (v1.0.1): Bug fixes, documentation updates, no new features

### Pre-release Tags

For testing releases before stable publish (these do not trigger the GitHub Packages publish):

```bash
# Prepare RC (use generator for changelog even for RCs)
npm version 1.1.0-rc.1 --no-git-tag-version
npm run version:sync
npm run changelog
git add package.json .claude-plugin/plugin.json .codex-plugin/plugin.json CHANGELOG.md
git commit -m "chore(release): v1.1.0-rc.1"
git tag -a v1.1.0-rc.1 -m "Release Candidate 1"
git push origin master v1.1.0-rc.1

# Beta example follows identical pattern (no publish triggered)
```

Install pre-releases with: `npm install -g amber-protocol@rc` or `npm install -g amber-protocol@beta` (from GitHub Packages).

### GitHub Secrets / Permissions

The authoritative npmjs release job in `.github/workflows/ci.yml` uses `secrets.NPM_TOKEN` to publish `amber-protocol` and `dsh-amber-protocol`.

The GitHub Packages publish workflow (`.github/workflows/publish-github-packages.yml`) uses the built-in `GITHUB_TOKEN` (with `packages: write` permission). It is a scoped mirror of the main package only, does not publish the DSH bundle, and skips `-rc`/`-beta` tags while still allowing `workflow_dispatch`.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
