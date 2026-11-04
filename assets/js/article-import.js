(function () {
  const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
  const SUPPORTED_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  function extFromMime(mime = '') {
    const clean = String(mime).toLowerCase();
    if (clean.includes('png')) return 'png';
    if (clean.includes('webp')) return 'webp';
    if (clean.includes('gif')) return 'gif';
    if (clean.includes('svg')) return 'svg';
    return 'jpg';
  }

  function base64ToFile(base64, mime, filename) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename, { type: mime || 'image/png' });
  }

  function canvasToBlob(canvas, type = 'image/png', quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo procesar una imagen del documento.')), type, quality);
    });
  }

  async function optimizeIfNeeded(file) {
    if (!file || file.size <= 4.6 * 1024 * 1024) return file;
    if (!window.createImageBitmap) throw new Error(`Una imagen del documento supera 5MB (${file.name}). Reducila antes de importar.`);
    const bitmap = await createImageBitmap(file);
    const maxSide = 2000;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await canvasToBlob(canvas, 'image/webp', 0.88);
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  }

  async function uploadImportedImage(file, folder) {
    const normalized = await optimizeIfNeeded(file);
    return window.DD.uploadImage(normalized, folder);
  }

  function normalizeMarkdown(value = '') {
    return String(value)
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function inlineText(node) {
    if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue || '').replace(/\s+/g, ' ');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();
    const inner = Array.from(node.childNodes).map(inlineText).join('');
    if (tag === 'strong' || tag === 'b') return inner.trim() ? `**${inner.trim()}**` : '';
    if (tag === 'em' || tag === 'i') return inner.trim() ? `*${inner.trim()}*` : '';
    if (tag === 'code') return inner.trim() ? `\`${inner.trim()}\`` : '';
    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      return href && /^https?:\/\//i.test(href) ? `[${inner.trim() || href}](${href})` : inner;
    }
    if (tag === 'br') return '\n';
    return inner;
  }

  function elementToMarkdown(el) {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number(tag.slice(1)));
      return `${'#'.repeat(level)} ${inlineText(el).trim()}`;
    }
    if (tag === 'p') {
      const pieces = [];
      let text = '';
      Array.from(el.childNodes).forEach(child => {
        if (child.nodeType === Node.ELEMENT_NODE && child.tagName.toLowerCase() === 'img') {
          if (text.trim()) pieces.push(text.trim());
          text = '';
          const src = child.getAttribute('src') || '';
          const alt = (child.getAttribute('alt') || 'Imagen').replace(/[\[\]]/g, '');
          if (src) pieces.push(`![${alt}](${src})`);
        } else {
          text += inlineText(child);
        }
      });
      if (text.trim()) pieces.push(text.trim());
      return pieces.join('\n\n');
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      const alt = (el.getAttribute('alt') || 'Imagen').replace(/[\[\]]/g, '');
      return src ? `![${alt}](${src})` : '';
    }
    if (tag === 'blockquote') {
      return inlineText(el).trim().split('\n').filter(Boolean).map(line => `> ${line.trim()}`).join('\n');
    }
    if (tag === 'ul' || tag === 'ol') {
      const ordered = tag === 'ol';
      return Array.from(el.children).filter(child => child.tagName.toLowerCase() === 'li').map((li, index) => {
        const prefix = ordered ? `${index + 1}. ` : '- ';
        return prefix + inlineText(li).trim();
      }).join('\n');
    }
    if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(cell => inlineText(cell).trim()));
      if (!rows.length) return '';
      return rows.map(row => row.join(' · ')).join('\n');
    }
    return inlineText(el).trim();
  }

  function htmlToMarkdown(html) {
    const doc = new DOMParser().parseFromString(`<div id="dd-import-root">${html}</div>`, 'text/html');
    const root = doc.getElementById('dd-import-root');
    const blocks = Array.from(root.children).map(elementToMarkdown).filter(Boolean);
    return normalizeMarkdown(blocks.join('\n\n'));
  }

  function excerptFromMarkdown(markdown = '') {
    const paragraphs = String(markdown).split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    const paragraph = paragraphs.find(p => !/^#{1,3}\s/.test(p) && !/^!\[/.test(p) && !/^[-*]\s/.test(p) && !/^\d+\.\s/.test(p));
    if (!paragraph) return '';
    return paragraph.replace(/\*\*|\*|`/g, '').replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1').slice(0, 280).trim();
  }

  function titleFromHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const heading = doc.querySelector('h1, h2');
    if (heading?.textContent?.trim()) return heading.textContent.trim().slice(0, 180);
    const first = doc.querySelector('p');
    const text = first?.textContent?.trim() || '';
    return text.length && text.length <= 140 ? text : '';
  }

  function removeFirstTitleHeading(html, title) {
    if (!title) return html;
    const doc = new DOMParser().parseFromString(`<div id="dd-import-root">${html}</div>`, 'text/html');
    const root = doc.getElementById('dd-import-root');
    const heading = root.querySelector('h1, h2');
    if (heading && heading.textContent.trim() === title) heading.remove();
    return root.innerHTML;
  }

  async function replaceDataUriImages(markdown, folder, onProgress) {
    const pattern = /!\[([^\]]*)\]\((data:image\/([a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+))\)/g;
    const matches = Array.from(String(markdown).matchAll(pattern));
    if (!matches.length) return { markdown, imageCount: 0 };
    let output = '';
    let cursor = 0;
    let imageCount = 0;
    for (const match of matches) {
      output += markdown.slice(cursor, match.index);
      imageCount += 1;
      onProgress?.(`Subiendo imagen ${imageCount} del documento…`);
      const mime = `image/${match[3]}`;
      const ext = extFromMime(mime);
      const imageFile = base64ToFile(match[4].replace(/\s+/g, ''), mime, `doc-${imageCount}.${ext}`);
      const url = await uploadImportedImage(imageFile, folder);
      output += `![${match[1] || `Imagen ${imageCount}`}](${url})`;
      cursor = match.index + match[0].length;
    }
    output += markdown.slice(cursor);
    return { markdown: output, imageCount };
  }

  function titleFromMarkdown(markdown = '') {
    const firstHeading = String(markdown).match(/^#{1,2}\s+(.+)$/m);
    return firstHeading ? firstHeading[1].trim().slice(0, 180) : '';
  }

  function removeFirstMarkdownTitle(markdown, title) {
    if (!title) return normalizeMarkdown(markdown);
    const lines = String(markdown).split('\n');
    const index = lines.findIndex(line => /^#{1,2}\s+/.test(line) && line.replace(/^#{1,2}\s+/, '').trim() === title);
    if (index >= 0 && lines.slice(0, index).every(line => !line.trim())) lines.splice(index, 1);
    return normalizeMarkdown(lines.join('\n'));
  }

  async function importLegacyDoc(file, onProgress) {
    onProgress?.('Cargando lector de Word clásico…');
    let Ream;
    try {
      ({ Ream } = await import('https://esm.sh/reamkit@1.34.0?bundle'));
    } catch (_) {
      throw new Error('No se pudo cargar el lector de archivos DOC. Revisá la conexión e intentá nuevamente.');
    }
    onProgress?.('Leyendo estructura del documento DOC…');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = Ream.parse(bytes);
    const result = await doc.convertWithReport('md');
    let markdown = new TextDecoder().decode(result.bytes);
    const folder = `articles/imported/${Date.now()}`;
    const imageResult = await replaceDataUriImages(markdown, folder, onProgress);
    markdown = normalizeMarkdown(imageResult.markdown);
    const title = titleFromMarkdown(markdown);
    markdown = removeFirstMarkdownTitle(markdown, title);
    return {
      title,
      excerpt: excerptFromMarkdown(markdown),
      markdown,
      imageCount: imageResult.imageCount,
      warnings: (result.losses || []).map(loss => loss.detail || loss.feature || String(loss))
    };
  }

  async function importDocx(file, onProgress) {
    if (!window.mammoth) throw new Error('No se pudo cargar el lector de DOCX. Revisá la conexión e intentá nuevamente.');
    onProgress?.('Leyendo estructura del documento…');
    const arrayBuffer = await file.arrayBuffer();
    const folder = `articles/imported/${Date.now()}`;
    let imageCount = 0;
    const result = await window.mammoth.convertToHtml(
      { arrayBuffer },
      {
        convertImage: window.mammoth.images.imgElement(async image => {
          imageCount += 1;
          onProgress?.(`Subiendo imagen ${imageCount} del documento…`);
          const mime = image.contentType || 'image/png';
          const base64 = await image.read('base64');
          const ext = extFromMime(mime);
          const imageFile = base64ToFile(base64, mime, `doc-${imageCount}.${ext}`);
          const url = await uploadImportedImage(imageFile, folder);
          return { src: url, alt: `Imagen ${imageCount}` };
        })
      }
    );
    const rawTitle = titleFromHtml(result.value);
    const bodyHtml = removeFirstTitleHeading(result.value, rawTitle);
    const markdown = htmlToMarkdown(bodyHtml);
    return {
      title: rawTitle,
      excerpt: excerptFromMarkdown(markdown),
      markdown,
      imageCount,
      warnings: (result.messages || []).filter(msg => msg.type === 'warning').map(msg => msg.message)
    };
  }

  function median(values) {
    const list = values.filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
    if (!list.length) return 12;
    const mid = Math.floor(list.length / 2);
    return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  }

  function groupPdfLines(items) {
    const fragments = items
      .filter(item => item.str && item.str.trim())
      .map(item => ({
        text: item.str.trim(),
        x: item.transform?.[4] || 0,
        y: item.transform?.[5] || 0,
        size: Math.max(1, Math.hypot(item.transform?.[0] || 0, item.transform?.[1] || 0) || item.height || 12),
        width: item.width || 0
      }))
      .sort((a, b) => b.y - a.y || a.x - b.x);

    const lines = [];
    fragments.forEach(fragment => {
      const tolerance = Math.max(2.5, fragment.size * 0.32);
      let line = lines.find(candidate => Math.abs(candidate.y - fragment.y) <= tolerance);
      if (!line) {
        line = { y: fragment.y, fragments: [], size: fragment.size };
        lines.push(line);
      }
      line.fragments.push(fragment);
      line.size = Math.max(line.size, fragment.size);
    });

    lines.forEach(line => {
      line.fragments.sort((a, b) => a.x - b.x);
      let text = '';
      let previous = null;
      line.fragments.forEach(fragment => {
        if (previous) {
          const previousEnd = previous.x + previous.width;
          const gap = fragment.x - previousEnd;
          if (gap > Math.max(1.5, fragment.size * 0.18) && !/\s$/.test(text)) text += ' ';
        }
        text += fragment.text;
        previous = fragment;
      });
      line.text = text.replace(/\s+/g, ' ').trim();
      line.x = line.fragments[0]?.x || 0;
    });

    return lines.filter(line => line.text).sort((a, b) => b.y - a.y || a.x - b.x);
  }

  function pdfLinesToBlocks(lines) {
    if (!lines.length) return [];
    const baseSize = median(lines.map(line => line.size));
    const maxSize = Math.max(...lines.map(line => line.size));
    const blocks = [];
    let paragraph = null;

    const flush = () => {
      if (!paragraph) return;
      paragraph.text = paragraph.text.replace(/\s+/g, ' ').trim();
      if (paragraph.text) blocks.push(paragraph);
      paragraph = null;
    };

    lines.forEach((line, index) => {
      const next = lines[index + 1];
      const headingCandidate = line.size >= baseSize * 1.23 && line.text.length <= 180;
      const bullet = /^[•●▪◦‣-]\s*/.test(line.text);
      if (headingCandidate) {
        flush();
        const level = line.size >= maxSize * 0.92 ? 1 : (line.size >= baseSize * 1.55 ? 2 : 3);
        blocks.push({ type: 'heading', level, text: line.text, y: line.y, size: line.size });
        return;
      }
      if (bullet) {
        flush();
        blocks.push({ type: 'list', text: line.text.replace(/^[•●▪◦‣-]\s*/, '').trim(), y: line.y, size: line.size });
        return;
      }

      const gapToNext = next ? line.y - next.y : Infinity;
      if (!paragraph) paragraph = { type: 'paragraph', text: line.text, y: line.y, size: line.size };
      else paragraph.text += ` ${line.text}`;

      if (!next || gapToNext > Math.max(baseSize * 1.55, line.size * 1.45)) flush();
    });
    flush();
    return blocks;
  }

  function multiplyMatrix(a, b) {
    return [
      a[0] * b[0] + a[2] * b[1],
      a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3],
      a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4],
      a[1] * b[4] + a[3] * b[5] + a[5]
    ];
  }

  function applyMatrix(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  function imageCenterFromMatrix(m) {
    const points = [applyMatrix(m, 0, 0), applyMatrix(m, 1, 0), applyMatrix(m, 0, 1), applyMatrix(m, 1, 1)];
    return {
      x: points.reduce((sum, p) => sum + p[0], 0) / points.length,
      y: points.reduce((sum, p) => sum + p[1], 0) / points.length,
      width: Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0])),
      height: Math.max(...points.map(p => p[1])) - Math.min(...points.map(p => p[1]))
    };
  }

  function getPageObject(page, name) {
    return new Promise(resolve => {
      try {
        page.objs.get(name, obj => resolve(obj || null));
      } catch (_) {
        resolve(null);
      }
    });
  }

  function imageFingerprint(img) {
    if (!img) return '';
    const data = img.data;
    if (!data || !data.length) return `${img.width || 0}x${img.height || 0}:${img.src || ''}`;
    const step = Math.max(1, Math.floor(data.length / 24));
    let hash = 2166136261;
    for (let i = 0; i < data.length; i += step) {
      hash ^= data[i];
      hash = Math.imul(hash, 16777619);
    }
    return `${img.width || 0}x${img.height || 0}:${hash >>> 0}`;
  }

  async function pdfImageToFile(img, filename) {
    if (!img) return null;
    const width = img.width || img.bitmap?.width || img.naturalWidth || 0;
    const height = img.height || img.bitmap?.height || img.naturalHeight || 0;
    if (!width || !height) return null;
    const maxSide = 2200;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');

    const drawable = img.bitmap || ((typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) ? img : null);
    if (drawable) {
      ctx.drawImage(drawable, 0, 0, canvas.width, canvas.height);
    } else if (img.data) {
      const source = document.createElement('canvas');
      source.width = width;
      source.height = height;
      const sctx = source.getContext('2d');
      const raw = img.data;
      let rgba;
      if (raw.length === width * height * 4) {
        rgba = new Uint8ClampedArray(raw);
      } else if (raw.length === width * height * 3) {
        rgba = new Uint8ClampedArray(width * height * 4);
        for (let i = 0, j = 0; i < raw.length; i += 3, j += 4) {
          rgba[j] = raw[i]; rgba[j + 1] = raw[i + 1]; rgba[j + 2] = raw[i + 2]; rgba[j + 3] = 255;
        }
      } else if (raw.length === width * height) {
        rgba = new Uint8ClampedArray(width * height * 4);
        for (let i = 0, j = 0; i < raw.length; i += 1, j += 4) {
          rgba[j] = raw[i]; rgba[j + 1] = raw[i]; rgba[j + 2] = raw[i]; rgba[j + 3] = 255;
        }
      } else {
        return null;
      }
      sctx.putImageData(new ImageData(rgba, width, height), 0, 0);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    } else {
      return null;
    }

    let blob = await canvasToBlob(canvas, 'image/png');
    if (blob.size > 4.6 * 1024 * 1024) blob = await canvasToBlob(canvas, 'image/webp', 0.88);
    return new File([blob], filename.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png'), { type: blob.type });
  }

  async function extractPdfImages(page, pageNumber, folder, seenImages, onProgress) {
    const pdfjs = window.pdfjsLib;
    const OPS = pdfjs.OPS;
    const operatorList = await page.getOperatorList();
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const candidates = [];

    for (let i = 0; i < operatorList.fnArray.length; i += 1) {
      const fn = operatorList.fnArray[i];
      const args = operatorList.argsArray[i] || [];
      if (fn === OPS.save) {
        stack.push(ctm.slice());
      } else if (fn === OPS.restore) {
        ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform) {
        ctm = multiplyMatrix(ctm, args);
      } else if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
        const name = args[0];
        candidates.push({ source: 'object', name, position: imageCenterFromMatrix(ctm) });
      } else if (fn === OPS.paintInlineImageXObject) {
        candidates.push({ source: 'inline', image: args[0], position: imageCenterFromMatrix(ctm) });
      }
    }

    const images = [];
    let pageImageIndex = 0;
    for (const candidate of candidates) {
      const img = candidate.source === 'object' ? await getPageObject(page, candidate.name) : candidate.image;
      if (!img) continue;
      const fingerprint = imageFingerprint(img);
      if (fingerprint && seenImages.has(fingerprint)) continue;
      if (fingerprint) seenImages.add(fingerprint);
      const pixelArea = (img.width || 0) * (img.height || 0);
      if (pixelArea && pixelArea < 2500) continue;
      pageImageIndex += 1;
      onProgress?.(`Procesando página ${pageNumber}: imagen ${pageImageIndex}…`);
      const file = await pdfImageToFile(img, `pdf-p${pageNumber}-${pageImageIndex}.png`);
      if (!file) continue;
      const url = await uploadImportedImage(file, folder);
      images.push({ type: 'image', y: candidate.position.y, text: `![Imagen del PDF, página ${pageNumber}](${url})`, url });
    }
    return images;
  }

  async function renderPdfPageAsImage(page, pageNumber, folder) {
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    let blob = await canvasToBlob(canvas, 'image/webp', 0.86);
    const file = new File([blob], `pdf-p${pageNumber}.webp`, { type: 'image/webp' });
    return uploadImportedImage(file, folder);
  }

  function pdfBlocksToMarkdown(blocks) {
    return blocks.map(block => {
      if (block.type === 'heading') return `${'#'.repeat(Math.min(3, Math.max(1, block.level || 2)))} ${block.text}`;
      if (block.type === 'list') return `- ${block.text}`;
      return block.text;
    }).filter(Boolean).join('\n\n');
  }

  async function importPdf(file, onProgress) {
    if (!window.pdfjsLib) throw new Error('No se pudo cargar el lector de PDF. Revisá la conexión e intentá nuevamente.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    const folder = `articles/imported/${Date.now()}`;
    const seenImages = new Set();
    const allPageMarkdown = [];
    const firstPageBlocks = [];
    let imageCount = 0;

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      onProgress?.(`Analizando página ${pageNumber} de ${pdf.numPages}…`);
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const lines = groupPdfLines(textContent.items || []);
      const textBlocks = pdfLinesToBlocks(lines);
      if (pageNumber === 1) firstPageBlocks.push(...textBlocks);

      let imageBlocks = [];
      try {
        imageBlocks = await extractPdfImages(page, pageNumber, folder, seenImages, onProgress);
      } catch (error) {
        console.warn('No se pudieron extraer imágenes embebidas de la página', pageNumber, error);
      }
      imageCount += imageBlocks.length;

      if (!textBlocks.length && !imageBlocks.length) {
        onProgress?.(`La página ${pageNumber} es escaneada; generando imagen…`);
        const url = await renderPdfPageAsImage(page, pageNumber, folder);
        imageBlocks.push({ type: 'image', y: 0, text: `![Página ${pageNumber} del PDF](${url})`, url });
        imageCount += 1;
      }

      const ordered = [...textBlocks, ...imageBlocks].sort((a, b) => (b.y || 0) - (a.y || 0));
      allPageMarkdown.push(pdfBlocksToMarkdown(ordered));
      page.cleanup?.();
    }

    let markdown = normalizeMarkdown(allPageMarkdown.filter(Boolean).join('\n\n'));
    let title = '';
    const firstHeading = firstPageBlocks.find(block => block.type === 'heading' && block.text?.trim());
    if (firstHeading) {
      title = firstHeading.text.trim().slice(0, 180);
      const titleLine = `${'#'.repeat(Math.min(3, firstHeading.level || 1))} ${firstHeading.text}`;
      if (markdown.startsWith(titleLine)) markdown = normalizeMarkdown(markdown.slice(titleLine.length));
    }
    if (!title) {
      const firstText = firstPageBlocks.find(block => block.text?.trim());
      if (firstText && firstText.text.length <= 160) title = firstText.text.trim();
    }

    return {
      title,
      excerpt: excerptFromMarkdown(markdown),
      markdown,
      imageCount,
      pageCount: pdf.numPages,
      warnings: []
    };
  }

  async function importArticleFile(file, options = {}) {
    if (!file) throw new Error('Seleccioná un archivo para importar.');
    if (file.size > MAX_IMPORT_BYTES) throw new Error('El archivo supera el límite de 25MB para importación.');
    const name = file.name.toLowerCase();
    const type = (file.type || '').toLowerCase();
    if (name.endsWith('.doc')) return importLegacyDoc(file, options.onProgress);
    if (name.endsWith('.docx') || type === SUPPORTED_DOCX) return importDocx(file, options.onProgress);
    if (name.endsWith('.pdf') || type === 'application/pdf') return importPdf(file, options.onProgress);
    throw new Error('Formato no compatible. Usá un archivo DOC, DOCX o PDF.');
  }

  window.DDArticleImport = { importArticleFile };
})();
