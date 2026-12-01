// Who made Nexus and where it lives. Shown on the About page.

export const APP_VERSION: string = __APP_VERSION__;

export const AUTHOR = {
  name: 'Ivailo Ivanov',
  github: 'IvanowGG',
  profileUrl: 'https://github.com/IvanowGG',
} as const;

export const REPO_URL = 'https://github.com/IvanowGG/nexus-taskmanager';

export const LINKS = {
  repo: REPO_URL,
  releases: `${REPO_URL}/releases`,
  latest: `${REPO_URL}/releases/latest`,
  changelog: `${REPO_URL}/blob/main/CHANGELOG.md`,
  issues: `${REPO_URL}/issues/new`,
  license: `${REPO_URL}/blob/main/LICENSE`,
} as const;

export const LICENSE = 'MIT';
export const COPYRIGHT_YEAR = 2026;
