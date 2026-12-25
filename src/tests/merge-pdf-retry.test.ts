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
  getDocument: () => ({ promise: Promise.resolve({ numPages: 1 }) }),
}));

const received: MergeMessage[] = [];
let worker: FakeWorker;

class FakeWorker {
  onmessage?: (e: { data: unknown }) => void;
  constructor() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    worker = this;
  }
  // Clone like a browser does, so transferred buffers are really detached.
  postMessage(message: MergeMessage, transfer: Transferable[] = []) {
    received.push(structuredClone(message, { transfer }));
  }
}

beforeEach(() => {
  vi.stubGlobal('Worker', FakeWorker);
  document.body.innerHTML = `
    <div id="merge-options"></div><button id="process-btn"></button>
    <button id="file-mode-btn"></button><button id="page-mode-btn"></button>
    <div id="file-mode-panel"><ul id="file-list"></ul></div>
    <div id="page-mode-panel"></div>`;
});

it('sends the same files again when a merge is retried after the engine fails to load', async () => {
  const { state } = await import('../js/state.js');
  const { merge, refreshMergeUI } = await import('../js/logic/merge-pdf-page');
  const file = new File(['%PDF-'], 'plan.pdf');
  file.arrayBuffer = async () => new TextEncoder().encode('%PDF-').buffer;
  state.files = [file];
  await refreshMergeUI();

  await merge();
  worker.onmessage?.({
    data: { status: 'error', message: 'Failed to load CoherentPDF: offline' },
  });
  expect(showAlert).toHaveBeenCalledWith(
    'Merge tool unavailable',
    expect.stringContaining('Your files are still selected')
  );

  await merge();
  expect(received.map((m) => m.files[0].data.byteLength)).toEqual([5, 5]);
});
