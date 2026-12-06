import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithClient } from '@/test/render';
import { useAuthStore } from '@/stores/auth';
import type { User } from '@/api/models';
import { CatalogPage } from './CatalogPage';

const { apiMock } = vi.hoisted(() => ({
  apiMock: { GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() },
}));
vi.mock('@/api/client', () => ({ api: apiMock }));

// Every list endpoint the catalog reads answers with the same envelope,
// { data: [...] }, pipelines included. The page once returned the pipelines
// envelope itself and iterated it, which threw for every caller as soon as the
// request resolved.
const LISTS: Record<string, unknown[]> = {
  '/workspaces': [{ id: 'ws1', name: 'prod-network', environment: 'production' }],
  '/tenants': [{ id: 't1', name: 'acme-agents', phase: 'Ready', cluster_id: 'c1' }],
  '/pipelines': [{ id: 'p1', name: 'app-rollout', description: 'Rollout across envs' }],
  '/clusters': [{ id: 'c1', name: 'hub-eks', connection_status: 'connected', region: 'us-west-2' }],
  '/accounts': [
    { id: 'a1', name: 'sandbox', aws_account_id: '444444444444', default_region: 'eu-west-1' },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    token: 'test-token',
    user: { id: 'u1', role: 'admin' } as User,
    isAuthenticated: true,
  });
  apiMock.GET.mockImplementation((path: string) => {
    if (path === '/auth/me')
      return Promise.resolve({ data: useAuthStore.getState().user, error: undefined });
    return Promise.resolve({ data: { data: LISTS[path] ?? [] }, error: undefined });
  });
});

describe('CatalogPage', () => {
  it('lists an entry of every kind, pipelines included', async () => {
    renderWithClient(<CatalogPage />);

    expect(await screen.findByText('app-rollout')).toBeInTheDocument();
    expect(screen.getByText('prod-network')).toBeInTheDocument();
    expect(screen.getByText('acme-agents')).toBeInTheDocument();
    expect(screen.getByText('hub-eks')).toBeInTheDocument();
    expect(screen.getByText('sandbox')).toBeInTheDocument();
  });
});
