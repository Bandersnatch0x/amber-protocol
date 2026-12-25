import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '@server/app';
import { catalogRouter } from '@server/routers/catalog';

const target = fs.mkdtempSync(path.join(os.tmpdir(), 'amber-catalog-http-'));
const server = createApp().listen(0, '127.0.0.1');
let base: string;
const file = path.join(target, '.amber', 'catalog', 'catalog.json');
const association = {
  kind: 'association',
  id: 'a',
  projectId: 'p/1',
  repositoryId: 'r',
  sourceId: 's',
};

beforeAll(async () => {
  vi.stubEnv('AMBER_REPO_ROOT', target);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      schemaVersion: '1.0.0',
      projects: [
        { kind: 'project', id: 'p/1', name: 'Alpha' },
        { kind: 'project', id: 'p/2', name: 'Beta' },
      ],
      repositories: [
        { kind: 'repository', id: 'r', name: 'Repo', location: '.' },
        { kind: 'repository', id: 'other', name: 'Other', location: 'other' },
      ],
      sources: [
        { kind: 'source', id: 's', adapterId: 'amber-local', repositoryId: 'r', locator: '.' },
      ],
      associations: [association],
    }),
  );
  fs.writeFileSync(path.join(target, 'package.json'), '{"name":"demo"}');
  if (!server.listening) await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no test server');
  base = `http://127.0.0.1:${address.port}/api/catalog`;
});

afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
  fs.rmSync(target, { recursive: true, force: true });
});

describe('project catalog HTTP reads', () => {
  it('lists projects, scopes links to one project and returns 404 for a miss', async () => {
    const list = await fetch(`${base}/projects`);
    expect(list.status).toBe(200);
    const catalog = await list.json();
    expect(catalog.projects).toHaveLength(2);
    expect(catalog).not.toHaveProperty('target');
    expect(catalog).not.toHaveProperty('scan');
    expect(catalog.repositories[0]).not.toHaveProperty('location');
    expect(catalog.sources[0]).not.toHaveProperty('locator');
    const detail = await fetch(`${base}/projects/p%2F1`);
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      projects: [{ id: 'p/1' }],
      repositories: [{ id: 'r' }],
      sources: [{ id: 's' }],
      associations: [{ id: 'a' }],
    });
    const other = await fetch(`${base}/projects/p%2F2`);
    expect(await other.json()).toMatchObject({
      projects: [{ id: 'p/2' }],
      repositories: [],
      sources: [],
      associations: [],
    });
    expect((await fetch(`${base}/projects/none`)).status).toBe(404);
    expect((await fetch(`${base}/projects`, { method: 'POST' })).status).toBe(404);
  });

  it('keeps the configured local target and reports an unavailable refresh', async () => {
    expect((await fetch(`${base}/projects?target=other`)).status).toBe(400);
    const caller = catalogRouter.createCaller({});
    expect(await caller.refresh({ id: 'a' })).toMatchObject({ status: 'not-configured' });
  });

  it('does not expose the target path or broken data on read errors', async () => {
    const original = fs.readFileSync(file, 'utf8');
    try {
      fs.writeFileSync(file, 'invalid catalog data');
      const response = await fetch(`${base}/projects`);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Catalog unavailable' });
    } finally {
      fs.writeFileSync(file, original);
    }
  });

  it('only scans when requested, honours the target and does not write on approval requests', async () => {
    const original = fs.readFileSync(file, 'utf8');
    for (const query of ['', '?path=..', '?path=.&depth=5', '?path=.&target=/elsewhere']) {
      expect((await fetch(`${base}/scan-root${query}`)).status).toBe(400);
    }
    const res = await fetch(`${base}/scan-root?path=.&depth=0`);
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result).not.toHaveProperty('root');
    expect(result).toMatchObject({
      maxDepth: 0,
      candidates: [{ packageMetadata: { name: 'demo' } }],
    });
    const caller = catalogRouter.createCaller({});
    expect(await caller.unassociate({ id: 'a' })).toMatchObject({
      result: { approvalRequired: true, executed: false },
    });
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });
});
