import type { ServiceInfo } from './types';

export type ServiceFilter = 'all' | 'running' | 'stopped';

export function filterServices(list: ServiceInfo[], filter: ServiceFilter, query: string): ServiceInfo[] {
  const q = query.trim().toLowerCase();
  return list.filter((s) => {
    if (filter === 'running' && s.status !== 'running') return false;
    if (filter === 'stopped' && s.status !== 'stopped') return false;
    return !q || `${s.name} ${s.displayName} ${s.description} ${s.pid || ''}`.toLowerCase().includes(q);
  });
}
