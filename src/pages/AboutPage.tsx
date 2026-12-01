import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { useToast } from '../components/Toast';
import { errorMessage, getBackend } from '../lib/api';
import { useT, type MessageKey } from '../lib/i18n';
import { APP_VERSION, AUTHOR, COPYRIGHT_YEAR, LICENSE, LINKS } from '../lib/project';
import type { SystemInfo } from '../lib/types';

const STACK = ['Tauri 2', 'Rust', 'React 19', 'TypeScript', 'sysinfo', 'windows-rs', 'Framer Motion'];

export function AboutPage({ onShortcuts }: { onShortcuts: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [kind, setKind] = useState<'tauri' | 'mock' | null>(null);
  useEffect(() => {
    void getBackend().then((b) => {
      setKind(b.kind);
      return b
        .systemInfo()
        .then(setInfo)
        .catch(() => {});
    });
  }, []);

  const open = (url: string) =>
    void getBackend()
      .then((b) => b.openUrl(url))
      .catch((e) => toast(errorMessage(e), 'error'));

  const version = info?.appVersion ?? APP_VERSION;
  const links: [IconName, MessageKey, string][] = [
    ['github', 'about.repo', LINKS.repo],
    ['tag', 'about.releases', LINKS.releases],
    ['history', 'about.changelog', LINKS.changelog],
    ['bug', 'about.issue', LINKS.issues],
  ];

  return (
    <div className="page page-about">
      <motion.section className="about-hero card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <div className="about-logo">
          <span className="about-logo-glow" aria-hidden="true" />
          <img src="/logo.svg" alt="Nexus Task Manager logo" width={96} height={96} />
        </div>
        <div className="about-title">
          <h1>{t('appName')}</h1>
          <p className="muted">{t('about.tagline')}</p>
          <div className="about-chips">
            <span className="pill pill-accent">
              <Icon name="tag" size={12} /> v{version}
            </span>
            <span className="pill">
              <Icon name="scale" size={12} /> {LICENSE}
            </span>
            <span className="pill">Windows 10 · 11</span>
          </div>
        </div>
        <div className="about-hero-actions">
          <button className="btn btn-primary" onClick={() => open(LINKS.releases)}>
            <Icon name="tag" size={15} /> {t('about.releases')}
          </button>
          <button className="btn" onClick={() => open(LINKS.repo)}>
            <Icon name="github" size={15} /> GitHub
          </button>
        </div>
      </motion.section>

      <div className="about-grid">
        <section className="card about-card about-author">
          <h2>{t('about.author')}</h2>
          <div className="author">
            <span className="author-avatar" aria-hidden="true">
              Iv
            </span>
            <div>
              <p className="muted small">{t('about.madeBy')}</p>
              <b className="author-name">{AUTHOR.name}</b>
              <button className="link-btn" onClick={() => open(AUTHOR.profileUrl)}>
                <Icon name="github" size={14} /> @{AUTHOR.github}
              </button>
            </div>
          </div>
        </section>

        <section className="card about-card">
          <h2>{t('about.license')}</h2>
          <p>{t('about.licenseBody')}</p>
          <p className="muted small">{t('about.copyright', { year: COPYRIGHT_YEAR, name: AUTHOR.name })}</p>
          <button className="link-btn" onClick={() => open(LINKS.license)}>
            <Icon name="scale" size={14} /> {LICENSE} License
          </button>
        </section>

        <section className="card about-card">
          <h2>{t('about.links')}</h2>
          <ul className="about-links">
            {links.map(([icon, label, url]) => (
              <li key={label}>
                <button className="about-link" onClick={() => open(url)}>
                  <Icon name={icon} size={16} />
                  <span>{t(label)}</span>
                  <Icon name="external" size={13} className="about-link-ext" />
                </button>
              </li>
            ))}
            <li>
              <button className="about-link" onClick={onShortcuts}>
                <Icon name="keyboard" size={16} />
                <span>{t('about.shortcuts')}</span>
                <kbd>F1</kbd>
              </button>
            </li>
          </ul>
        </section>

        <section className="card about-card">
          <h2>{t('about.thisInstall')}</h2>
          <dl className="about-facts">
            <div>
              <dt>{t('about.dataSource')}</dt>
              <dd>{kind === 'mock' ? t('about.demo') : kind === 'tauri' ? t('about.live') : '…'}</dd>
            </div>
            <div>
              <dt>{t('about.version')}</dt>
              <dd>{version}</dd>
            </div>
            <div>
              <dt>{t('about.privileges')}</dt>
              <dd>{info ? (info.elevated ? t('set.elevated') : t('set.notElevated')) : '…'}</dd>
            </div>
            {info?.exePath && (
              <div className="about-path">
                <dt>{t('about.location')}</dt>
                <dd className="mono">{info.exePath}</dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section className="about-footer">
        <span className="muted small">{t('about.builtWith')}</span>
        <div className="about-stack">
          {STACK.map((s) => (
            <span key={s} className="stack-chip">
              {s}
            </span>
          ))}
        </div>
        <p className="muted small">{t('about.disclaimer')}</p>
      </section>
    </div>
  );
}
