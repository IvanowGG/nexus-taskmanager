import type { IconName } from '../components/Icon';
import type { MessageKey } from './i18n';

export type PageId = 'processes' | 'performance' | 'startup' | 'services' | 'users' | 'details' | 'settings' | 'about';

export const PAGES: { id: PageId; icon: IconName; label: MessageKey }[] = [
  { id: 'processes', icon: 'processes', label: 'nav.processes' },
  { id: 'performance', icon: 'performance', label: 'nav.performance' },
  { id: 'startup', icon: 'startup', label: 'nav.startup' },
  { id: 'services', icon: 'services', label: 'nav.services' },
  { id: 'users', icon: 'users', label: 'nav.users' },
  { id: 'details', icon: 'details', label: 'nav.details' },
];
