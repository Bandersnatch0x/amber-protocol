import { useEffect, useState, type FormEvent } from 'react';
import { z } from 'zod';
import {
  projectCatalog,
  scanResult,
  type ProjectCatalog,
  type ScanResult,
} from '@server/types/catalog';
import { useI18n } from '@/lib/i18n';
import { trpc } from '@/lib/trpc';

const inputStyle =
  'min-h-11 min-w-0 rounded-md border bg-[var(--color-surface)] px-3 py-2 focus:ring-2 focus:ring-blue-500';
const secondaryButton =
  'btn-secondary min-h-11 transition-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:opacity-80';

const REQUEST_TIMEOUT_MS = 10_000;
const approval = z.object({
  result: z.object({ approvalRequired: z.literal(true), executed: z.literal(false) }),
});
const noProvider = z.object({ status: z.literal('not-configured') });

async function readCatalog(path: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/catalog/${path}`, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
  return response.json();
}

function DirectoryScan() {
  const { t } = useI18n();
  const [result, setResult] = useState<ScanResult | 'scanning' | 'failed' | null>(null);
  async function scan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const directory = String(new FormData(event.currentTarget).get('directory') ?? '').trim();
    if (!directory) return;
    setResult('scanning');
    try {
      const data = await readCatalog(`scan-root?path=${encodeURIComponent(directory)}`);
      setResult(scanResult.parse(data));
    } catch {
      setResult('failed');
    }
  }
  return (
    <form onSubmit={scan} className="space-y-2 border-t pt-3">
      <label htmlFor="catalog-directory" className="font-medium">
        {t('catalog.directory')}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="catalog-directory"
          name="directory"
          required
          pattern=".*\S.*"
          maxLength={4096}
          placeholder="."
          disabled={result === 'scanning'}
          className={`${inputStyle} flex-1 font-mono`}
          onChange={() => setResult(null)}
        />
        <button
          type="submit"
          disabled={result === 'scanning'}
          className="btn-primary min-h-11 bg-[var(--color-accent)] text-white shadow-none transition-none hover:bg-[var(--color-accent-hover)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:opacity-80"
        >
          {result === 'scanning' ? t('catalog.scanning') : t('catalog.scan')}
        </button>
      </div>
      <p className="text-slate-600 dark:text-slate-300">{t('catalog.scanHint')}</p>
      {result === 'failed' && <p role="alert">{t('catalog.scanError')}</p>}
      {result && typeof result === 'object' && (
        <div role="status" className="space-y-1">
          {!result.candidates.length && <p>{t('catalog.noCandidates')}</p>}
          {result.candidates.map((entry) => (
            <div key={entry.directory} className="flex flex-wrap gap-x-3">
              <code>{entry.directory}</code>
              <span>{entry.packageMetadata?.name}</span>
              <span>{entry.amberMarkers.join(', ')}</span>
            </div>
          ))}
          {result.conflicts.map((conflict) => (
            <p key={conflict.value}>
              {t('catalog.conflict')}: {conflict.value} ({conflict.candidates.join(', ')})
            </p>
          ))}
        </div>
      )}
    </form>
  );
}

type Feedback = 'catalog.approval' | 'catalog.unconfigured' | 'catalog.failed';

function ProjectLinks({ catalog, projectId }: { catalog: ProjectCatalog; projectId: string }) {
  const { t } = useI18n();
  const associate = trpc.catalog.associate.useMutation();
  const unassociate = trpc.catalog.unassociate.useMutation();
  const refresh = trpc.catalog.refresh.useMutation();
  const [message, setMessage] = useState<Feedback | null>(null);
  const pending = associate.isPending || unassociate.isPending || refresh.isPending;
  const names = new Map(catalog.repositories.map((repo) => [repo.id, repo.name]));
  const links = catalog.associations.filter((link) => link.projectId === projectId);

  async function request(action: () => Promise<unknown>) {
    setMessage(null);
    try {
      const reply = await action();
      if (noProvider.safeParse(reply).success) setMessage('catalog.unconfigured');
      else setMessage(approval.safeParse(reply).success ? 'catalog.approval' : 'catalog.failed');
    } catch {
      setMessage('catalog.failed');
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const id = String(data.get('id') ?? '').trim();
    const source = catalog.sources.find((entry) => entry.id === data.get('source'));
    if (!id || !source) return;
    void request(() =>
      associate.mutateAsync({
        id,
        projectId,
        repositoryId: source.repositoryId,
        sourceId: source.id,
      }),
    );
  }

  return (
    <div className="space-y-2" aria-busy={pending}>
      {links.map((link) => (
        <div key={link.id} className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p>{names.get(link.repositoryId) ?? link.repositoryId}</p>
            <p className="font-mono text-xs">
              <code>{link.id}</code> · <code>{link.sourceId}</code>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              disabled={pending}
              onClick={() => request(() => refresh.mutateAsync({ id: link.id }))}
            >
              {t('catalog.refresh')}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={pending}
              onClick={() => request(() => unassociate.mutateAsync({ id: link.id }))}
            >
              {t('catalog.unassociate')}
            </button>
          </div>
        </div>
      ))}
      {catalog.sources.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 active:opacity-80">
            {t('catalog.associate')}
          </summary>
          <form onSubmit={add} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="grid min-w-0 flex-1 gap-1">
              {t('catalog.id')}
              <input name="id" className={`${inputStyle} font-mono`} required pattern=".*\S.*" />
            </label>
            <label className="grid min-w-0 flex-1 gap-1">
              {t('catalog.source')}
              <select name="source" className={inputStyle} required>
                {catalog.sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {names.get(source.repositoryId) ?? source.repositoryId} · {source.id}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={secondaryButton} disabled={pending}>
              {t('catalog.associate')}
            </button>
          </form>
        </details>
      )}
      {message && <p role="status">{t(message)}</p>}
    </div>
  );
}

export function CatalogSettings() {
  const { t } = useI18n();
  const [catalog, setCatalog] = useState<ProjectCatalog | 'failed' | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    readCatalog('projects', controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalog(projectCatalog.parse(data));
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog('failed');
      });
    return () => controller.abort();
  }, [revision]);
  return (
    <section
      aria-labelledby="catalog-title"
      className="card space-y-3 p-4 font-body text-sm wrap-anywhere shadow-none [&_button]:transition-none [&_button]:active:opacity-80 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-offset-2 [&_button]:focus-visible:outline-blue-600 [@media(pointer:coarse)]:[&_:is(button,input,select,summary)]:min-h-11"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="catalog-title" className="section-title font-body">
          {t('catalog.title')}
        </h2>
        <button
          type="button"
          className={secondaryButton}
          disabled={!catalog}
          onClick={() => {
            setCatalog(null);
            setRevision((n) => n + 1);
          }}
        >
          {catalog === 'failed' ? t('common.retry') : t('catalog.reload')}
        </button>
      </div>
      {catalog === null && <p role="status">{t('catalog.loading')}</p>}
      {catalog === 'failed' && <p role="alert">{t('catalog.unavailable')}</p>}
      {catalog &&
        catalog !== 'failed' &&
        (catalog.projects.length ? (
          catalog.projects.map((project) => (
            <article key={project.id} className="space-y-2 border-t pt-3">
              <h3 className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">{project.name}</span>
                <code className="font-mono text-xs">{project.id}</code>
              </h3>
              <ProjectLinks catalog={catalog} projectId={project.id} />
            </article>
          ))
        ) : (
          <p>{t('catalog.empty')}</p>
        ))}
      <DirectoryScan />
    </section>
  );
}
