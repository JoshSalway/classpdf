import { beforeEach, expect, it, vi } from 'vitest';
import type { MergeMessage } from '@/types';

const { showAlert } = vi.hoisted(() => ({ showAlert: vi.fn() }));

vi.mock('../js/ui.js', () => ({
  showLoader: vi.fn(),
  hideLoader: vi.fn(),
  showAlert,
}));
vi.mock('../js/utils/helpers.js', async () => {
  const { getDocument } = await import('pdfjs-dist');
  return { downloadFile: vi.fn(), getPDFDocument: getDocument };
});
vi.mock('../js/utils/password-prompt.js', () => ({
  batchDecryptIfNeeded: async (files: File[]) => files,
}));
vi.mock('../js/utils/render-utils.js', () => ({}));
vi.mock('../js/utils/page-preview.js', () => ({}));
vi.mock('sortablejs', () => ({ default: { create: vi.fn() } }));
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: ({ data }: { data: ArrayBuffer }) => ({
    promise: (async () => {
      const text = new TextDecoder().decode(data);
      if (text.includes('DAMAGED')) throw new Error('bad pdf');
      return { numPages: 2 };
    })(),
  }),
}));

const received: MergeMessage[] = [];

class FakeWorker {
  onmessage?: (e: { data: unknown }) => void;
  postMessage(message: MergeMessage, transfer: Transferable[] = []) {
    received.push(structuredClone(message, { transfer }));
  }
}

beforeEach(() => {
  received.length = 0;
  showAlert.mockClear();
  vi.stubGlobal('Worker', FakeWorker);
  document.body.innerHTML = `
    <div id="merge-options"></div><button id="process-btn"></button>
    <button id="file-mode-btn"></button><button id="page-mode-btn"></button>
    <div id="file-mode-panel"><ul id="file-list"></ul></div>
    <div id="page-mode-panel"></div>`;
});

it('skips a damaged PDF and merges the readable files in order', async () => {
  const { state } = await import('../js/state.js');
  const { merge, refreshMergeUI } = await import('../js/logic/merge-pdf-page');
  const good = new File([new TextEncoder().encode('GOOD-PDF')], 'plain.pdf');
  const damaged = new File([new TextEncoder().encode('DAMAGED')], 'scan.pdf');
  state.files = [good, damaged];

  await refreshMergeUI();

  expect(showAlert).toHaveBeenCalledWith(
    'Some files were skipped',
    expect.stringContaining('scan.pdf')
  );
  expect(
    [...document.querySelectorAll('#file-list li')].map(
      (li) => (li as HTMLElement).dataset.fileName
    )
  ).toEqual(['0_plain.pdf']);

  await merge();
  expect(received).toHaveLength(1);
  expect(received[0].files.map((file) => file.name)).toEqual(['0_plain.pdf']);
  expect(new TextDecoder().decode(received[0].files[0].data)).toBe('GOOD-PDF');
});

it('clears the list and disables merge when every file is unreadable', async () => {
  const { state } = await import('../js/state.js');
  const { refreshMergeUI } = await import('../js/logic/merge-pdf-page');
  const list = document.getElementById('file-list')!;
  list.innerHTML = '<li data-file-name="0_old.pdf">old</li>';
  const button = document.getElementById('process-btn') as HTMLButtonElement;
  state.files = [new File([new TextEncoder().encode('DAMAGED')], 'scan.pdf')];

  await refreshMergeUI();

  expect(showAlert).toHaveBeenCalledWith(
    'Error',
    'Failed to load one or more PDF files'
  );
  expect(list.children).toHaveLength(0);
  expect(button.disabled).toBe(true);
});
