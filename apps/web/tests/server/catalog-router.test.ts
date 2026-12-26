import { describe, it, expect, beforeEach, vi } from 'vitest';
import { catalogRouter } from '@server/routers/catalog';
import * as repoRoot from '@server/lib/repo-root';

const { mockAdapter } = vi.hoisted(() => ({
  mockAdapter: {
    getCatalogReadModel: vi.fn(),
    getCatalogEntity: vi.fn(),
    associateCatalog: vi.fn(),
    unassociateCatalog: vi.fn(),
    refreshCatalog: vi.fn(),
  },
}));

vi.mock('@server/lib/repo-root', () => ({ resolveRepoRoot: vi.fn() }));
vi.mock('module', async () => {
  const actual = await vi.importActual<typeof import('module')>('module');
  return { ...actual, createRequire: () => () => mockAdapter };
});

const caller = catalogRouter.createCaller({});
const resolveRepoRoot = repoRoot.resolveRepoRoot as ReturnType<typeof vi.fn>;

describe('catalogRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveRepoRoot.mockReturnValue('/tmp/catalog');
    mockAdapter.getCatalogReadModel.mockReturnValue({
      projects: [{ id: 'project/one' }],
      repositories: [{ id: 'repository/one' }],
      sources: [{ id: 'source/one' }],
      associations: [{ id: 'association/one' }],
    });
  });

  it('lists and gets through the web adapter seam', async () => {
    expect(await caller.list({ kind: 'project' })).toEqual([{ id: 'project/one' }]);
    mockAdapter.getCatalogEntity.mockReturnValue({ id: 'repository/one' });
    expect(await caller.get({ kind: 'repository', id: 'repository/one' })).toEqual({
      id: 'repository/one',
    });
    expect(mockAdapter.getCatalogEntity).toHaveBeenCalledWith(
      '/tmp/catalog',
      'repository',
      'repository/one',
    );
  });

  it('associates, unassociates, and refreshes through the same seam', async () => {
    const input = {
      id: 'association/one',
      projectId: 'project/one',
      repositoryId: 'repository/one',
      sourceId: 'source/one',
    };
    const approval = { result: { approvalRequired: true, executed: false }, exitCode: 1 };
    mockAdapter.associateCatalog.mockReturnValue(approval);
    mockAdapter.unassociateCatalog.mockReturnValue(approval);
    mockAdapter.refreshCatalog.mockReturnValue({ status: 'not-configured', association: input });

    expect(await caller.associate(input)).toEqual(approval);
    expect(await caller.unassociate({ id: input.id })).toEqual(approval);
    expect(await caller.refresh({ id: input.id })).toEqual({
      status: 'not-configured',
      association: input,
    });
    expect(mockAdapter.associateCatalog).toHaveBeenCalledWith('/tmp/catalog', input);
    expect(mockAdapter.unassociateCatalog).toHaveBeenCalledWith('/tmp/catalog', input.id);
    expect(mockAdapter.refreshCatalog).toHaveBeenCalledWith('/tmp/catalog', input.id, null);
  });
});
