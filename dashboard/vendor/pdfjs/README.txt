pdf.js 3.11.174 (legacy build) by Mozilla, Apache License 2.0 (LICENSE.txt).
From the pdfjs-dist package on npm: legacy/build/pdf.min.js and pdf.worker.min.js, unchanged.
Used only to read the text of a class calendar PDF (school.js), loaded when a PDF is picked.
Version 3 is used because it loads as plain scripts, so it also works when index.html is opened
straight from a folder. school.js always passes isEvalSupported: false, which closes
CVE-2024-4367 in this version; the page's security policy (no eval) blocks it as well.
