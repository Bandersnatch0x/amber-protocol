// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { SettingsProvider } from '@/lib/settings-provider';
import { Route } from '@/routes/settings';

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('@/lib/trpc', () => ({
  trpc: {
    catalog: {
      unassociate: { useMutation: () => ({ mutateAsync: submit }) },
      associate: { useMutation: () => ({ mutateAsync: submit }) },
      refresh: { useMutation: () => ({ mutateAsync: submit }) },
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderSettings() {
  const Page = Route.options.component!;
  render(
    <I18nProvider initialLanguage="en">
      <SettingsProvider>
        <Page />
      </SettingsProvider>
    </I18nProvider>,
  );
}

it('shows candidates only after an explicit scan and never associates them', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ projects: [], repositories: [], sources: [], associations: [] }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        maxDepth: 2,
        candidates: [
          {
            directory: 'one',
            gitRoot: 'one',
            packageMetadata: { name: 'Demo', version: null },
            amberMarkers: [],
          },
        ],
        conflicts: [],
      }),
    });
  vi.stubGlobal('fetch', request);
  submit.mockClear();
  renderSettings();
  expect(await screen.findByText(/no registered projects/i)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Directory'), { target: { value: 'my projects' } });
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Scan directory' }));
  expect(await screen.findByText('Demo')).toBeTruthy();
  expect(decodeURIComponent(request.mock.calls[1][0])).toContain(
    '/api/catalog/scan-root?path=my projects',
  );
  expect(submit).not.toHaveBeenCalled();
});

it('exposes the catalog in settings and labels an approval request instead of claiming removal', async () => {
  const request = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      adapter: 'amber-local',
      status: 'ready',
      projects: [{ id: 'p', name: 'Alpha' }],
      repositories: [{ id: 'r', name: 'Repo' }],
      sources: [{ id: 's', repositoryId: 'r' }],
      associations: [{ id: 'assoc/one', projectId: 'p', repositoryId: 'r', sourceId: 's' }],
    }),
  });
  vi.stubGlobal('fetch', request);
  submit.mockResolvedValue({ result: { approvalRequired: true, executed: false } });
  renderSettings();
  expect(screen.getByRole('heading', { name: 'Project catalog' })).toBeTruthy();
  expect(await screen.findByText('Alpha')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).not.toContain('scan-root');
  fireEvent.click(screen.getByRole('button', { name: /unassociate/i }));
  expect(await screen.findByText(/approval required/i)).toBeTruthy();
  expect(submit).toHaveBeenCalledWith({ id: 'assoc/one' });
  expect(screen.getByText('assoc/one')).toBeTruthy();
  submit.mockResolvedValueOnce({ status: 'not-configured' });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByText(/no refresh provider/i)).toBeTruthy();
  fireEvent.click(screen.getByText('Request association', { selector: 'summary' }));
  fireEvent.change(screen.getByLabelText('Association ID'), { target: { value: 'assoc/two' } });
  fireEvent.click(screen.getByRole('button', { name: 'Request association' }));
  expect(await screen.findByText(/approval required/i)).toBeTruthy();
  expect(submit).toHaveBeenLastCalledWith({
    id: 'assoc/two',
    projectId: 'p',
    sourceId: 's',
    repositoryId: 'r',
  });
});

it('can retry a failed catalog read without saving settings', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 500 })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ projects: [], repositories: [], sources: [], associations: [] }),
    });
  vi.stubGlobal('fetch', request);
  renderSettings();
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/no registered projects/i)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});
