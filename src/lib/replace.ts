// How the "Replace Task Manager" (Ctrl+Shift+Esc) state is presented.

import type { MessageKey } from './i18n';
import type { ReplacementStatus } from './types';

export type ReplaceTone = 'active' | 'stale' | 'other' | 'windows' | 'checking';

export interface ReplaceView {
  tone: ReplaceTone;
  /** Short badge text: Active / Another tool active / Windows default. */
  badge: MessageKey;
  /** One sentence explaining what Ctrl+Shift+Esc does right now. */
  detail: MessageKey;
  vars: Record<string, string>;
  /** Label for the primary button. */
  replaceLabel: MessageKey;
  canReplace: boolean;
  canRestore: boolean;
}

export function describeReplacement(status: ReplacementStatus | null): ReplaceView {
  const base = { vars: {}, replaceLabel: 'set.replaceBtn' as MessageKey };
  if (!status) {
    return { ...base, tone: 'checking', badge: 'set.replace.badge.checking', detail: 'set.replace.detail.checking', canReplace: false, canRestore: false };
  }
  switch (status.state) {
    case 'nexus':
      return status.thisCopy
        ? { ...base, tone: 'active', badge: 'set.replace.badge.active', detail: 'set.replace.detail.active', canReplace: false, canRestore: true }
        : {
            ...base,
            tone: 'stale',
            badge: 'set.replace.badge.stale',
            detail: 'set.replace.detail.stale',
            vars: { path: status.path },
            replaceLabel: 'set.replace.useThis',
            canReplace: true,
            canRestore: true,
          };
    case 'other':
      return {
        tone: 'other',
        badge: 'set.replace.badge.other',
        detail: 'set.replace.detail.other',
        vars: { name: status.name || status.command },
        replaceLabel: 'set.replace.replaceOther',
        canReplace: true,
        canRestore: false,
      };
    default:
      return { ...base, tone: 'windows', badge: 'set.replace.badge.windows', detail: 'set.replace.detail.windows', canReplace: true, canRestore: false };
  }
}

/**
 * The first-run tip ("make Ctrl+Shift+Esc open Nexus") is shown once the
 * real status is known, only while Nexus is not already active, and until
 * the user dismisses it or opens the settings card.
 */
export function shouldShowReplaceTip(status: ReplacementStatus | null, dismissed: boolean): boolean {
  if (dismissed || !status) return false;
  return !(status.state === 'nexus' && status.thisCopy);
}
