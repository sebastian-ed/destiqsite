(function () {
  const cfg = window.DD_CONFIG || {};
  const isConfigured = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_URL.includes('TU-PROYECTO') && !cfg.SUPABASE_ANON_KEY.includes('TU_ANON_KEY');
  const supabaseClient = isConfigured && window.supabase
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function escapeHtml(value = '') {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function stripHtml(value = '') {
    const div = document.createElement('div');
    div.innerHTML = value;
    return div.textContent || div.innerText || '';
  }

  function slugify(value = '') {
    return String(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  }

  function formatDate(dateValue, opts = {}) {
    if (!dateValue) return 'Sin fecha';
    const date = new Date(dateValue);
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit', month: 'short', year: 'numeric', ...opts
    }).format(date);
  }

  function readingTime(markdown = '') {
    const words = String(markdown).trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 220));
  }

  function markdownToHtml(markdown = '') {
    const safe = escapeHtml(markdown).replace(/\r\n/g, '\n');
    const lines = safe.split('\n');
    let html = '';
    let inList = false;
    let inOrdered = false;
    let inQuote = false;

    const inline = (text) => text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    function closeLists() {
      if (inList) { html += '</ul>'; inList = false; }
      if (inOrdered) { html += '</ol>'; inOrdered = false; }
    }
    function closeQuote() {
      if (inQuote) { html += '</blockquote>'; inQuote = false; }
    }

    lines.forEach(rawLine => {
      const line = rawLine.trim();
      if (!line) { closeLists(); closeQuote(); return; }
      const imageMatch = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/i);
      if (imageMatch) {
        closeLists(); closeQuote();
        html += `<figure class="article-media"><img src="${imageMatch[2]}" alt="${imageMatch[1] || 'Imagen del artículo'}" loading="lazy" decoding="async"></figure>`;
        return;
      }
      if (line.startsWith('### ')) { closeLists(); closeQuote(); html += `<h3>${inline(line.slice(4))}</h3>`; return; }
      if (line.startsWith('## ')) { closeLists(); closeQuote(); html += `<h2>${inline(line.slice(3))}</h2>`; return; }
      if (line.startsWith('# ')) { closeLists(); closeQuote(); html += `<h1>${inline(line.slice(2))}</h1>`; return; }
      if (/^[-*]\s+/.test(line)) {
        closeQuote();
        if (!inList) { closeLists(); html += '<ul>'; inList = true; }
        html += `<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`;
        return;
      }
      if (/^\d+\.\s+/.test(line)) {
        closeQuote();
        if (!inOrdered) { closeLists(); html += '<ol>'; inOrdered = true; }
        html += `<li>${inline(line.replace(/^\d+\.\s+/, ''))}</li>`;
        return;
      }
      if (line.startsWith('&gt; ')) {
        closeLists();
        if (!inQuote) { html += '<blockquote>'; inQuote = true; }
        html += `<p>${inline(line.slice(5))}</p>`;
        return;
      }
      closeLists(); closeQuote(); html += `<p>${inline(line)}</p>`;
    });
    closeLists(); closeQuote();
    return html;
  }

  function truncate(value = '', max = 160) {
    const clean = stripHtml(value);
    return clean.length > max ? `${clean.slice(0, max).trim()}…` : clean;
  }

  function notify(message, type = 'info') {
    const container = document.getElementById('toastContainer') || document.body;
    const toast = document.createElement('div');
    toast.className = `dd-toast dd-toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 20);
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 250);
    }, 3500);
  }

  function requireClient() {
    if (!supabaseClient) {
      throw new Error('Falta configurar Supabase en assets/js/config.js');
    }
    return supabaseClient;
  }

  async function getSetting(key = 'site') {
    if (!supabaseClient) return null;
    const { data, error } = await supabaseClient.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (error) throw error;
    return data?.value || null;
  }

  async function uploadImage(file, folder = 'uploads') {
    const client = requireClient();
    if (!file) return '';
    if (!file.type.startsWith('image/')) throw new Error('El archivo debe ser una imagen.');
    if (file.size > 5 * 1024 * 1024) throw new Error('La imagen supera el límite de 5MB.');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `${folder}/${Date.now()}-${Math.random().toString(16).slice(2)}.${ext}`;
    const { error } = await client.storage.from(cfg.STORAGE_BUCKET || 'media').upload(path, file, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    const { data } = client.storage.from(cfg.STORAGE_BUCKET || 'media').getPublicUrl(path);
    return data.publicUrl;
  }

  async function getCurrentProfile() {
    const client = requireClient();
    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;
    if (!user) return null;
    const { data, error } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return data;
  }

  function articleUrl(slug) {
    return `article.html?slug=${encodeURIComponent(slug)}`;
  }

  window.DD = {
    cfg, isConfigured, client: supabaseClient, $, $$,
    escapeHtml, stripHtml, slugify, formatDate, readingTime,
    markdownToHtml, truncate, notify, requireClient, getSetting,
    uploadImage, getCurrentProfile, articleUrl
  };
})();
