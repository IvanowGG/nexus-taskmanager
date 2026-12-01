import type { ProcessRow, SessionInfo } from './types';

export interface UserUsage {
  key: string;
  user: string;
  session: SessionInfo | null;
  processes: ProcessRow[];
  cpu: number;
  memory: number;
}

/** Aggregates processes per signed-in session, plus one "system" bucket. */
export function usageBySession(sessions: SessionInfo[], processes: ProcessRow[]): UserUsage[] {
  const out: UserUsage[] = sessions.map((s) => ({ key: `s${s.id}`, user: s.user, session: s, processes: [], cpu: 0, memory: 0 }));
  const system: UserUsage = { key: 'system', user: '', session: null, processes: [], cpu: 0, memory: 0 };
  for (const p of processes) {
    const target = out.find((u) => u.session && p.session === u.session.id && p.user?.toLowerCase() === u.user.toLowerCase()) ?? system;
    target.processes.push(p);
    target.cpu += p.cpu;
    target.memory += p.memory;
  }
  for (const u of [...out, system]) u.processes.sort((a, b) => b.cpu - a.cpu || b.memory - a.memory);
  return system.processes.length ? [...out, system] : out;
}
