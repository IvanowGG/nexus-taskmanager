// UI tests for the 1.1 features: About page, shortcuts, run new task,
// the Ctrl+Shift+Esc card and its first-run tip.

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ToastProvider } from '../components/Toast';
import { setBackend } from '../lib/api';
import { I18nContext, translator } from '../lib/i18n';
import { createMockBackend } from '../lib/mock';
import { LINKS } from '../lib/project';
import { DEFAULT_SETTINGS } from '../lib/settings';
import { SettingsProvider } from '../lib/settingsContext';
import { AboutPage } from '../pages/AboutPage';
import { SettingsPage } from '../pages/SettingsPage';

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SettingsProvider initial={{ ...DEFAULT_SETTINGS }}>
      <I18nContext.Provider value={{ t: translator('en'), lang: 'en' }}>
        <ToastProvider>{children}</ToastProvider>
      </I18nContext.Provider>
    </SettingsProvider>
  );
}

function startApp(settings: Record<string, unknown> = {}) {
  localStorage.setItem('nexus-mock-settings', JSON.stringify({ animation: 'none', ...settings }));
  const backend = createMockBackend();
  setBackend(backend);
  render(<App />);
  return backend;
}

afterEach(() => {
  localStorage.removeItem('nexus-mock-settings');
  window.location.hash = '';
});

describe('About page', () => {
  it('shows the author, version and license and opens project links', async () => {
    const backend = createMockBackend();
    const openUrl = vi.spyOn(backend, 'openUrl').mockResolvedValue();
    setBackend(backend);
    const onShortcuts = vi.fn();
    render(
      <Providers>
        <AboutPage onShortcuts={onShortcuts} />
      </Providers>,
    );
    expect(screen.getByRole('heading', { name: 'Nexus Task Manager', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Ivailo Ivanov')).toBeInTheDocument();
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeInTheDocument();
    expect(screen.getByText(/© 2026 Ivailo Ivanov/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: /View releases/ })[0]);
    expect(openUrl).toHaveBeenCalledWith(LINKS.releases);
    await userEvent.click(screen.getByRole('button', { name: /@IvanowGG/ }));
    expect(openUrl).toHaveBeenCalledWith('https://github.com/IvanowGG');
    await userEvent.click(screen.getByRole('button', { name: /Keyboard shortcuts/ }));
    expect(onShortcuts).toHaveBeenCalledOnce();
    expect(await screen.findByText('Demo data')).toBeInTheDocument();
  });
});

describe('Ctrl+Shift+Esc card', () => {
  it('names the other tool that is registered and offers to replace it', async () => {
    const backend = createMockBackend();
    vi.spyOn(backend, 'taskmgrStatus').mockResolvedValue({ state: 'other', command: '"C:\\Tools\\procexp64.exe"', name: 'Process Explorer' });
    setBackend(backend);
    render(
      <Providers>
        <SettingsPage />
      </Providers>,
    );
    const status = (await screen.findByText('Another tool active')).closest('.replace-status') as HTMLElement;
    expect(within(status).getByText('Another tool active')).toBeInTheDocument();
    expect(within(status).getByText('Process Explorer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Replace Process Explorer with Nexus/ })).toBeEnabled();
    // Restoring would remove another tool's registration, so it is not offered.
    expect(screen.getByRole('button', { name: /Restore Windows Task Manager/ })).toBeDisabled();
  });

  it('offers to point a stale registration at this copy', async () => {
    const backend = createMockBackend();
    vi.spyOn(backend, 'taskmgrStatus').mockResolvedValue({ state: 'nexus', path: 'D:\\dev\\nexus-taskmanager.exe', thisCopy: false });
    setBackend(backend);
    render(
      <Providers>
        <SettingsPage />
      </Providers>,
    );
    expect(await screen.findByText('Another copy of Nexus')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Use this copy of Nexus/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Restore Windows Task Manager/ })).toBeEnabled();
  });
});

describe('App shortcuts and dialogs', () => {
  it('Ctrl+Tab and Ctrl+Shift+Tab move between pages, Ctrl+F focuses search', async () => {
    startApp({ replaceTipDismissed: true });
    expect(await screen.findByRole('heading', { name: 'Processes', level: 1 })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Tab', ctrlKey: true });
    expect(await screen.findByRole('heading', { name: 'Performance', level: 1 })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Tab', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: 'Tab', ctrlKey: true, shiftKey: true });
    expect(await screen.findByRole('heading', { name: 'Nexus Task Manager', level: 1 })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus());
    expect(screen.getByRole('heading', { name: 'Processes', level: 1 })).toBeInTheDocument();
  });

  it('F1 opens the shortcuts dialog and Esc closes it', async () => {
    startApp({ replaceTipDismissed: true });
    await screen.findByRole('heading', { name: 'Processes', level: 1 });
    fireEvent.keyDown(window, { key: 'F1' });
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Next page')).toBeInTheDocument();
    expect(within(dialog).getByText('End the selected task (asks first)')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Delete on a selected process asks before ending it', async () => {
    const backend = startApp({ replaceTipDismissed: true });
    const end = vi.spyOn(backend, 'endProcess');
    await screen.findByText('Pixel Studio');
    await userEvent.click(screen.getByText('Pixel Studio'));
    const grid = screen.getByRole('grid').querySelector('.ptable-scroll') as HTMLElement;
    fireEvent.keyDown(grid, { key: 'Delete' });
    const dialog = await screen.findByRole('dialog', { name: /Pixel Studio/ });
    expect(end).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'End task' }));
    await waitFor(() => expect(end).toHaveBeenCalledOnce());
  });

  it('Ctrl+N runs a new task through the backend', async () => {
    const backend = startApp({ replaceTipDismissed: true });
    const run = vi.spyOn(backend, 'runTask');
    await screen.findByRole('heading', { name: 'Processes', level: 1 });
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Run new task' });
    const input = within(dialog).getByRole('textbox');
    expect(within(dialog).getByRole('button', { name: /Run/ })).toBeDisabled();
    await act(async () => {
      await userEvent.type(input, 'notepad notes.txt');
    });
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(within(dialog).getByRole('button', { name: /Run/ }));
    await waitFor(() => expect(run).toHaveBeenCalledWith('notepad notes.txt', true));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('first-run tip leads to the Ctrl+Shift+Esc card and stays dismissed', async () => {
    startApp();
    const tip = await screen.findByRole('status', { name: 'Open Nexus with Ctrl+Shift+Esc' });
    await userEvent.click(within(tip).getByRole('button', { name: /Set it up/ }));
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Windows default')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: '1', ctrlKey: true });
    await screen.findByRole('heading', { name: 'Processes', level: 1 });
    expect(screen.queryByRole('status', { name: 'Open Nexus with Ctrl+Shift+Esc' })).not.toBeInTheDocument();
  });

  it('About is reachable from the sidebar', async () => {
    startApp({ replaceTipDismissed: true });
    await userEvent.click(await screen.findByRole('button', { name: 'About' }));
    expect(await screen.findByText('Ivailo Ivanov')).toBeInTheDocument();
  });
});
