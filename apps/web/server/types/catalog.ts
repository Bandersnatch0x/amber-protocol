import { z } from 'zod';

const namedEntity = z.object({ id: z.string(), name: z.string() });

// 对外只投影页面需要的字段，不发送本机目录、来源地址或自由格式的元数据。
export const projectCatalog = z.object({
  projects: z.array(namedEntity),
  repositories: z.array(namedEntity),
  sources: z.array(z.object({ id: z.string(), repositoryId: z.string() })),
  associations: z.array(
    z.object({
      id: z.string(),
      projectId: z.string(),
      repositoryId: z.string(),
      sourceId: z.string(),
    }),
  ),
});

export const scanResult = z.object({
  maxDepth: z.number().int(),
  candidates: z.array(
    z.object({
      directory: z.string(),
      gitRoot: z.string().nullable(),
      packageMetadata: z
        .object({ name: z.string().nullable(), version: z.string().nullable() })
        .nullable(),
      amberMarkers: z.array(z.string()),
    }),
  ),
  conflicts: z.array(
    z.object({
      kind: z.literal('package-name'),
      value: z.string(),
      candidates: z.array(z.string()),
    }),
  ),
});

export type ProjectCatalog = z.infer<typeof projectCatalog>;
export type ScanResult = z.infer<typeof scanResult>;
