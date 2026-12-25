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
  const Page = Route.options.component!;
  render(
    <I18nProvider initialLanguage="en">
      <SettingsProvider>
        <Page />
      </SettingsProvider>
    </I18nProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Project catalog' })).toBeTruthy();
  expect(await screen.findByText('Alpha')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).not.toContain('scan-root');
  fireEvent.click(screen.getByRole('button', { name: /unassociate/i }));
  expect(await screen.findByText(/approval required/i)).toBeTruthy();
  expect(submit).toHaveBeenCalledWith({ id: 'assoc/one' });
  expect(screen.getByText('assoc/one')).toBeTruthy();
});
