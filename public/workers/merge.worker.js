let cpdfLoaded = false;

function loadCpdf(cpdfUrl) {
  if (cpdfLoaded) return Promise.resolve();

  return new Promise((resolve, reject) => {
    if (typeof coherentpdf !== 'undefined') {
      cpdfLoaded = true;
      resolve();
      return;
    }

    try {
      self.importScripts(cpdfUrl);
      cpdfLoaded = true;
      resolve();
    } catch (error) {
      reject(new Error('Failed to load CoherentPDF: ' + error.message));
    }
  });
}

self.onmessage = async function (e) {
  const {
    command,
    files,
    jobs,
    cpdfUrl,
    retainPageLabels,
    removeDuplicateFonts,
  } = e.data;

  if (!cpdfUrl) {
    self.postMessage({
      status: 'error',
      message:
        'CoherentPDF URL not provided. Please configure it in WASM Settings.',
    });
    return;
  }

  try {
    await loadCpdf(cpdfUrl);
  } catch (error) {
    self.postMessage({
      status: 'error',
      message: error.message,
    });
    return;
  }

  if (command === 'merge') {
    mergePDFs(
      files,
      jobs,
      retainPageLabels === true,
      removeDuplicateFonts === true
    );
  }
};

function mergePDFs(files, jobs, retainPageLabels, removeDuplicateFonts) {
  const loadedPdfs = {};
  try {
    const pdfsToMerge = [];
    const rangesToMerge = [];

    for (const file of files) {
      const uint8Array = new Uint8Array(file.data);
      try {
        loadedPdfs[file.name] = coherentpdf.fromMemory(uint8Array, '');
      } catch (error) {
        const detail =
          error && typeof error.message === 'string'
            ? error.message.trim()
            : '';
        const name = String(file.name || '').replace(/^\d+_/, '') || 'this PDF';
        throw new Error(
          detail
            ? `Could not merge ${name}. ${detail}`
            : `Could not merge ${name}.`
        );
      }
    }

    for (const job of jobs) {
      const sourcePdf = loadedPdfs[job.fileName];
      if (!sourcePdf) continue;

      let range;
      if (job.rangeType === 'all') {
        range = coherentpdf.all(sourcePdf);
      } else if (job.rangeType === 'specific') {
        range = parseRange(sourcePdf, job);
      } else if (job.rangeType === 'single') {
        const pageNum = job.pageIndex + 1;
        range = coherentpdf.range(pageNum, pageNum);
      } else if (job.rangeType === 'range') {
        range = coherentpdf.range(job.startPage, job.endPage);
      }

      pdfsToMerge.push(sourcePdf);
      rangesToMerge.push(range);
    }

    if (pdfsToMerge.length === 0) {
      throw new Error('No valid files or pages to merge.');
    }

    const mergedPdf = coherentpdf.mergeSame(
      pdfsToMerge,
      retainPageLabels,
      removeDuplicateFonts,
      rangesToMerge
    );

    const mergedPdfBytes = coherentpdf.toMemory(mergedPdf, false, true);
    const buffer = mergedPdfBytes.buffer;

    coherentpdf.deletePdf(mergedPdf);

    self.postMessage(
      {
        status: 'success',
        pdfBytes: buffer,
      },
      [buffer]
    );
  } catch (error) {
    const named =
      error && typeof error.message === 'string' ? error.message.trim() : '';
    const opened = Object.keys(loadedPdfs).map(
      (fileName) => String(fileName).replace(/^\d+_/, '') || fileName
    );
    self.postMessage({
      status: 'error',
      message: named
        ? error.message
        : opened.length
          ? `Could not merge ${opened.join(', ')}.`
          : 'Unknown error during merge',
    });
  } finally {
    Object.values(loadedPdfs).forEach((pdf) => coherentpdf.deletePdf(pdf));
  }
}

function parseRange(sourcePdf, job) {
  // Page file keys are "<index>_<original name>".
  const name = job.fileName.replace(/^\d+_/, '');
  if (!coherentpdf.validatePagespec(job.rangeString)) {
    throw new Error(
      `"${job.rangeString}" is not a page range we can read for ${name}. Use page numbers like 1-3, 5.`
    );
  }
  try {
    return coherentpdf.parsePagespec(sourcePdf, job.rangeString);
  } catch {
    throw new Error(
      `"${job.rangeString}" asks for a page that is not in ${name}, which has ${coherentpdf.pages(sourcePdf)} page(s).`
    );
  }
}
