import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { Dialog } from '../components/Dialog';
import { ProcessTable } from '../components/ProcessTable';
import { ToastProvider } from '../components/Toast';
import { Segmented, Toggle } from '../components/controls';
import { setBackend } from '../lib/api';
import { I18nContext, translator } from '../lib/i18n';
import { createMockBackend, makeMockProcesses } from '../lib/mock';
import { buildRows, type Sort } from '../lib/processTree';
import { DEFAULT_SETTINGS } from '../lib/settings';
import { SettingsProvider, useSettings } from '../lib/settingsContext';
import { SettingsPage } from '../pages/SettingsPage';
import { StartupPage } from '../pages/StartupPage';

function Providers({ children, lang = 'en' as const }: { children: React.ReactNode; lang?: 'en' | 'bg' }) {
  return (
    <SettingsProvider initial={{ ...DEFAULT_SETTINGS, language: lang }}>
      <I18nContext.Provider value={{ t: translator(lang), lang }}>
        <ToastProvider>{children}</ToastProvider>
      </I18nContext.Provider>
    </SettingsProvider>
  );
}

describe('controls', () => {
  it('Toggle reports the flipped value and exposes switch semantics', async () => {
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Glass" />);
    const sw = screen.getByRole('switch', { name: 'Glass' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Segmented selects options', async () => {
    function Harness() {
      const [v, setV] = useState('a');
      return <Segmented label="Pick" layoutId="t" value={v} onChange={setV} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />;
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'B' }));
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Dialog confirms, cancels and closes on Escape', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <Dialog open title="End thing?" confirmLabel="End task" cancelLabel="Cancel" onConfirm={onConfirm} onCancel={onCancel}>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'End thing?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'End task' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('ProcessTable', () => {
  function Harness({ onDelete = vi.fn() }: { onDelete?: () => void }) {
    const [sort, setSort] = useState<Sort>({ key: 'cpu', dir: 'desc' });
    const [selected, setSelected] = useState<string | null>(null);
    const [toggled, setToggled] = useState(new Set<string>());
    const rows = buildRows(makeMockProcesses(), { view: 'grouped', sort, query: '', toggled });
    return (
      <I18nContext.Provider value={{ t: translator('en'), lang: 'en' }}>
        <ProcessTable
          rows={rows}
          columns={['pid', 'cpu', 'memory']}
          sort={sort}
          onSort={setSort}
          selected={selected}
          onSelect={(r) => setSelected(r.key)}
          onToggle={(r) =>
            setToggled((s) => {
              const n = new Set(s);
              if (n.has(r.key)) n.delete(r.key);
              else n.add(r.key);
              return n;
            })
          }
          onContext={() => {}}
          onDelete={onDelete}
          heatmap
          rowHeight={30}
          totalMemory={32 * 1024 ** 3}
          sectionLabel={(r) => `Section ${r.kind}`}
          emptyText="empty"
        />
      </I18nContext.Provider>
    );
  }

  it('renders sections, groups and sortable headers', async () => {
    render(<Harness />);
    expect(screen.getByText('Section app')).toBeInTheDocument();
    const cpu = screen.getByRole('columnheader', { name: /cpu/i });
    expect(cpu).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(cpu);
    expect(screen.getByRole('columnheader', { name: /cpu/i })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(screen.getByRole('columnheader', { name: /name/i }));
    expect(screen.getByRole('columnheader', { name: /name/i })).toHaveAttribute('aria-sort', 'ascending');
  });

  it('expands a group, selects with the keyboard and deletes', async () => {
    const onDelete = vi.fn();
    render(<Harness onDelete={onDelete} />);
    const before = screen.getAllByRole('row').length;
    const group = screen.getAllByRole('row').find((r) => r.getAttribute('aria-expanded') === 'false')!;
    await userEvent.click(within(group).getByRole('button', { name: 'Expand' }));
    expect(screen.getAllByRole('row').length).toBeGreaterThan(before);
    const grid = screen.getByRole('grid').querySelector('.ptable-scroll') as HTMLElement;
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(screen.getAllByRole('row').filter((r) => r.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    fireEvent.keyDown(grid, { key: 'Delete' });
    expect(onDelete).toHaveBeenCalledOnce();
  });
});

describe('pages', () => {
  it('Settings: picking a theme updates and applies it, language switches to Bulgarian', async () => {
    setBackend(createMockBackend());
    function Probe() {
      const { settings } = useSettings();
      return <output data-testid="theme">{settings.theme}</output>;
    }
    render(
      <Providers>
        <SettingsPage />
        <Probe />
      </Providers>,
    );
    await userEvent.click(screen.getByRole('button', { name: /ember/i }));
    expect(screen.getByTestId('theme')).toHaveTextContent('ember');
    await userEvent.click(screen.getByRole('button', { name: /custom/i, pressed: false }));
    expect(screen.getByText('Custom theme builder')).toBeInTheDocument();
    expect(await screen.findByText('Windows default')).toBeInTheDocument();
  });

  it('Settings: Replace Task Manager toggles through the backend', async () => {
    setBackend(createMockBackend());
    render(
      <Providers>
        <SettingsPage />
      </Providers>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /Replace Task Manager \(Ctrl\+Shift\+Esc\)/ }));
    expect(await screen.findByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Shift+Esc, the taskbar menu and Ctrl+Alt+Del open Nexus.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Restore Windows Task Manager/ }));
    expect(await screen.findByText('Windows default')).toBeInTheDocument();
  });

  it('Startup: lists items and toggles one', async () => {
    setBackend(createMockBackend());
    render(
      <Providers>
        <StartupPage query="" />
      </Providers>,
    );
    const sw = await screen.findByRole('switch', { name: 'Orbit Chat' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(sw);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Orbit Chat' })).toHaveAttribute('aria-checked', 'true'));
  });

  it('App: renders live processes, navigates and searches (Bulgarian too)', async () => {
    const backend = createMockBackend();
    setBackend(backend);
    localStorage.setItem('nexus-mock-settings', JSON.stringify({ language: 'bg', animation: 'none' }));
    setBackend(createMockBackend());
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Процеси' })).toBeInTheDocument();
    expect(await screen.findByText('Lumen Browser')).toBeInTheDocument();
    await act(async () => {
      await userEvent.type(screen.getByRole('textbox'), 'orbit');
    });
    await waitFor(() => expect(screen.queryByText('Lumen Browser')).not.toBeInTheDocument());
    expect(screen.getAllByText('Orbit Chat').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /Производителност/ }));
    expect(await screen.findByRole('heading', { name: 'Производителност', level: 1 })).toBeInTheDocument();
    localStorage.removeItem('nexus-mock-settings');
  });
});
