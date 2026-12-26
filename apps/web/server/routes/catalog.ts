import { Router } from 'express';
import { createRequire } from 'module';
import { z } from 'zod';
import { resolveRepoRoot } from '../lib/repo-root';
import { projectCatalog, scanResult } from '../types/catalog';

const requireCli = createRequire(import.meta.url);
const { getCatalogReadModel }: typeof import('../../../../scripts/lib/web-adapter') = requireCli(
  '../../../../scripts/lib/web-adapter.js',
);
const scanQuery = z.strictObject({
  path: z
    .string()
    .trim()
    .min(1)
    .max(4096)
    .refine((value) => !value.includes('\0')),
  depth: z
    .string()
    .regex(/^[0-4]$/)
    .transform(Number)
    .optional(),
});

export const catalogReads = Router();

catalogReads.get('/projects{/:projectId}', (req, res) => {
  if (Object.keys(req.query).length) {
    res.status(400).json({ error: 'Unexpected query parameters' });
    return;
  }
  const { projectId } = req.params;
  try {
    const model = projectCatalog.parse(getCatalogReadModel(resolveRepoRoot(), { projectId }));
    if (projectId !== undefined && model.projects.length === 0) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json(model);
  } catch {
    res.status(500).json({ error: 'Catalog unavailable' });
  }
});

catalogReads.get('/scan-root', (req, res) => {
  const query = scanQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: 'Specify a directory and optional depth of 0 to 4' });
    return;
  }
  try {
    const { scan } = getCatalogReadModel(resolveRepoRoot(), {
      scanDirectory: query.data.path,
      scanOptions: { maxDepth: query.data.depth },
    });
    res.json(scanResult.parse(scan));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'CATALOG_SCAN_INVALID') {
      res.status(400).json({ error: 'Select a directory within the repository' });
      return;
    }
    res.status(500).json({ error: 'Catalog unavailable' });
  }
});
