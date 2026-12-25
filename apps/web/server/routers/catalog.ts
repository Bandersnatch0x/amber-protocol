import { createRequire } from 'module';
import { z } from 'zod';
import { router, publicProcedure } from '../trpc';
import { resolveRepoRoot } from '../lib/repo-root';
import type { CatalogKind } from '../../../../scripts/lib/web-adapter';

const requireCli = createRequire(import.meta.url);
const adapter = requireCli('../../../../scripts/lib/web-adapter.js') as {
  getCatalogReadModel: (targetRoot: string) => {
    projects: Record<string, unknown>[];
    repositories: Record<string, unknown>[];
    sources: Record<string, unknown>[];
    associations: Record<string, unknown>[];
  };
  getCatalogEntity: (
    targetRoot: string,
    kind: CatalogKind,
    id: string,
  ) => Record<string, unknown> | null;
  associateCatalog: (
    targetRoot: string,
    input: Record<string, unknown>,
  ) => {
    result: Record<string, unknown>;
    exitCode?: number;
  };
  unassociateCatalog: (
    targetRoot: string,
    id: string,
  ) => {
    result: Record<string, unknown>;
    exitCode?: number;
  };
  refreshCatalog: (
    targetRoot: string,
    id: string,
    requestedAt?: string | null,
  ) => Record<string, unknown> | null;
};

const kindSchema = z.enum(['project', 'repository', 'source', 'association']);
const targetRoot = () => resolveRepoRoot();
const associationInput = z.object({
  id: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  repositoryId: z.string().trim().min(1),
  sourceId: z.string().trim().min(1),
  createdAt: z.string().optional(),
  refreshedAt: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const catalogRouter = router({
  list: publicProcedure.input(z.object({ kind: kindSchema })).query(({ input }) => {
    const model = adapter.getCatalogReadModel(targetRoot());
    const byKind: Record<CatalogKind, Record<string, unknown>[]> = {
      project: model.projects,
      repository: model.repositories,
      source: model.sources,
      association: model.associations,
    };
    return byKind[input.kind];
  }),

  get: publicProcedure
    .input(z.object({ kind: kindSchema, id: z.string().trim().min(1) }))
    .query(({ input }) => adapter.getCatalogEntity(targetRoot(), input.kind, input.id)),

  associate: publicProcedure.input(associationInput).mutation(({ input }) => {
    return adapter.associateCatalog(targetRoot(), input);
  }),

  unassociate: publicProcedure
    .input(z.object({ id: z.string().trim().min(1) }))
    .mutation(({ input }) => adapter.unassociateCatalog(targetRoot(), input.id)),

  refresh: publicProcedure
    .input(z.object({ id: z.string().trim().min(1), requestedAt: z.string().optional() }))
    .mutation(({ input }) =>
      adapter.refreshCatalog(targetRoot(), input.id, input.requestedAt ?? null),
    ),
});
