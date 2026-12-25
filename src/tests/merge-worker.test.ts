import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(
  resolve(__dirname, '../../public/workers/merge.worker.js'),
  'utf8'
);

// Stands in for the CDN engine. Like the real one, it throws values with no
// `message` when a page does not exist.
function fakeEngine() {
  return {
    fromMemory: vi.fn(() => ({ pages: 14 })),
    pages: (pdf: { pages: number }) => pdf.pages,
    all: vi.fn(() => 'all'),
    validatePagespec: (spec: string) => /^\d+(-\d+)?$/.test(spec),
    parsePagespec: (pdf: { pages: number }, spec: string) => {
      if (Number(spec.split('-').pop()) > pdf.pages) throw [0, 'PDFError'];
      return spec;
    },
    mergeSame: vi.fn(() => 'merged'),
    toMemory: () => new Uint8Array([1]),
    deletePdf: vi.fn(),
  };
}

function startWorker(engine?: ReturnType<typeof fakeEngine>) {
  const self = {
    postMessage: vi.fn(),
    importScripts: () => {
      throw new Error('offline');
    },
    onmessage: null as unknown as (e: unknown) => Promise<void>,
  };
  new Function('self', 'coherentpdf', source)(self, engine);
  return self;
}

function mergeMessage(rangeString: string) {
  return {
    data: {
      command: 'merge',
      cpdfUrl: 'https://cdn.example/cpdf.js',
      files: [{ name: '0_Unit plan.pdf', data: new ArrayBuffer(1) }],
      jobs: [
        { fileName: '0_Unit plan.pdf', rangeType: 'specific', rangeString },
      ],
    },
  };
}

describe('merge worker page ranges', () => {
  let engine: ReturnType<typeof fakeEngine>;
  let worker: ReturnType<typeof startWorker>;

  beforeEach(() => {
    engine = fakeEngine();
    worker = startWorker(engine);
  });

  const reply = () => worker.postMessage.mock.calls[0][0];

  it('merges only the pages asked for', async () => {
    await worker.onmessage(mergeMessage('1-3'));
    expect(reply().status).toBe('success');
    expect(engine.mergeSame.mock.calls[0]).toEqual([
      [{ pages: 14 }],
      false,
      false,
      ['1-3'],
    ]);
  });

  it.each(['1–3', 'abc'])(
    'rejects unreadable range %s instead of merging every page',
    async (range) => {
      await worker.onmessage(mergeMessage(range));
      expect(reply().status).toBe('error');
      expect(reply().message).toContain(`"${range}" is not a page range`);
      expect(reply().message).toContain('Unit plan.pdf');
      expect(engine.mergeSame).not.toHaveBeenCalled();
      expect(engine.deletePdf).toHaveBeenCalledTimes(1);
    }
  );

  it('names the file and its page count when a page does not exist', async () => {
    await worker.onmessage(mergeMessage('1-99'));
    expect(reply().message).toBe(
      '"1-99" asks for a page that is not in Unit plan.pdf, which has 14 page(s).'
    );
  });

  it('names a file the engine rejects after another file opened', async () => {
    engine.fromMemory
      .mockImplementationOnce(() => ({ pages: 2 }))
      .mockImplementationOnce(() => {
        throw [0, 'PDFError'];
      });
    await worker.onmessage({
      data: {
        command: 'merge',
        cpdfUrl: 'https://cdn.example/cpdf.js',
        files: [
          { name: '0_plain.pdf', data: new ArrayBuffer(1) },
          { name: '1_scan.pdf', data: new ArrayBuffer(1) },
        ],
        jobs: [
          { fileName: '0_plain.pdf', rangeType: 'all' },
          { fileName: '1_scan.pdf', rangeType: 'all' },
        ],
      },
    });
    expect(reply().status).toBe('error');
    expect(reply().message).toBe('Could not merge scan.pdf.');
    expect(engine.mergeSame).not.toHaveBeenCalled();
    expect(engine.deletePdf).toHaveBeenCalledTimes(1);
  });

  it('reports an engine load failure so the page can offer a retry', async () => {
    const offline = startWorker();
    await offline.onmessage(mergeMessage('1-3'));
    expect(offline.postMessage.mock.calls[0][0]).toEqual({
      status: 'error',
      message: 'Failed to load CoherentPDF: offline',
    });
  });
});
