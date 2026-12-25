import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  docsSidebar: [
    {
      type: 'category',
      label: 'Start here',
      collapsible: false,
      items: [
        'start-here/index',
        'start-here/installation',
        'start-here/first-governed-workflow',
      ],
    },
    {
      type: 'category',
      label: 'Concepts',
      collapsible: true,
      items: [
        'concepts/index',
        'concepts/target-repository',
        'concepts/amber-setup',
        'concepts/session',
        'concepts/route',
        'concepts/wiki',
        'concepts/evidence',
        'concepts/glossary',
      ],
    },
    {
      type: 'category',
      label: 'Guides',
      collapsible: true,
      items: [
        'guides/index',
        'guides/adopting-existing-project',
        'guides/session-handoff-and-continuity',
        'guides/governance-gates-and-audit',
      ],
    },
    {
      type: 'category',
      label: 'Reference',
      collapsible: true,
      items: [
        'reference/index',
        {
          // Tiers mirror the generated CLI overview (issues/0063 R6).
          type: 'category',
          label: 'CLI Commands',
          items: [
        'reference/cli/index',
        {
          type: 'category',
          label: '🚀 Journey Entry',
          collapsible: true,
          items: ['reference/cli/next'],
        },
        {
          type: 'category',
          label: '🛡️ Core Governance',
          collapsible: true,
          items: ['reference/cli/audit', 'reference/cli/init', 'reference/cli/doctor', 'reference/cli/plan', 'reference/cli/handoff', 'reference/cli/session'],
        },
        {
          type: 'category',
          label: '⚙️ Expert & Inspection',
          collapsible: true,
          items: [{ type: 'doc', id: 'reference/cli/catalog', label: 'catalog (EXPERIMENTAL)' }, 'reference/cli/wiki', 'reference/cli/gate', 'reference/cli/policy', 'reference/cli/adapter', { type: 'doc', id: 'reference/cli/runner', label: 'runner (EXPERIMENTAL)' }, 'reference/cli/release', 'reference/cli/maintain', { type: 'doc', id: 'reference/cli/retention', label: 'retention (EXPERIMENTAL)' }, { type: 'doc', id: 'reference/cli/external', label: 'external (EXPERIMENTAL)' }, { type: 'doc', id: 'reference/cli/breakglass', label: 'breakglass (EXPERIMENTAL)' }, 'reference/cli/review', 'reference/cli/accept', 'reference/cli/learnings', 'reference/cli/break-loop', 'reference/cli/pack', 'reference/cli/maintenance', 'reference/cli/loop', 'reference/cli/ledger', 'reference/cli/route', 'reference/cli/status', 'reference/cli/drift', { type: 'doc', id: 'reference/cli/sync', label: 'sync (EXPERIMENTAL)' }, 'reference/cli/migrate', 'reference/cli/governance', 'reference/cli/execution', 'reference/cli/security', 'reference/cli/feature', 'reference/cli/clean', 'reference/cli/explain', 'reference/cli/hooks', 'reference/cli/workflow', 'reference/cli/context', 'reference/cli/memory', 'reference/cli/projection', 'reference/cli/knowledge', 'reference/cli/phase', 'reference/cli/artifact', 'reference/cli/principal', 'reference/cli/eval', 'reference/cli/evidence', 'reference/cli/approval', 'reference/cli/contracts', { type: 'doc', id: 'reference/cli/harness', label: 'harness (EXPERIMENTAL)' }],
        },
        {
          type: 'category',
          label: '⚠️ Deprecated (v1 compatibility)',
          collapsible: true,
          items: [{ type: 'doc', id: 'reference/cli/profile', label: 'profile (deprecated)' }, { type: 'doc', id: 'reference/cli/task', label: 'task (deprecated)' }, { type: 'doc', id: 'reference/cli/result', label: 'result (deprecated)' }],
        },
          ],
        },
        'reference/schemas',
        'reference/action-types',
      ],
    },
    {
      type: 'category',
      label: 'Troubleshooting',
      collapsible: false,
      items: [
        'troubleshooting/index',
      ],
    },
    {
      type: 'category',
      label: 'About',
      collapsible: true,
      items: [
        'about/index',
        'about/version-history',
        'about/boundaries',
        'about/contributing',
      ],
    },
  ],
};

export default sidebars;
