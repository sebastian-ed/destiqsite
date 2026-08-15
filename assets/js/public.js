(async function () {
  const { $, $$, client, isConfigured, escapeHtml, formatDate, articleUrl, getSetting, truncate, notify } = window.DD;
  let allArticles = [];
  let categories = [];

  const fallbackCover = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675">
      <rect width="1200" height="675" fill="#e8f0f8"/>
      <path d="M160 505 C340 390 450 425 600 310 C745 200 845 235 1040 130" fill="none" stroke="#2b66a5" stroke-width="16" stroke-linecap="round"/>
      <circle cx="330" cy="330" r="84" fill="#2b66a5" opacity=".16"/>
      <text x="92" y="112" font-family="Georgia" font-size="54" fill="#0c1f45">DestinoData</text>
      <text x="92" y="170" font-family="Arial" font-size="26" fill="#5f6f85">Inteligencia turística aplicada</text>
    </svg>`);

  function applySettings(settings) {
    if (!settings) return;
    document.title = `${settings.siteName || 'DestinoData'} | ${settings.tagline || 'Inteligencia turística aplicada'}`;
    $$('[data-site-name]').forEach(el => el.textContent = settings.siteName || 'DestinoData');
    $('[data-site-tagline]').textContent = settings.tagline || 'Inteligencia turística aplicada';
    $('[data-hero-title]').textContent = settings.heroTitle || '';
    $('[data-hero-subtitle]').textContent = settings.heroSubtitle || '';
    $('[data-primary-cta]').textContent = settings.primaryCta || 'Leer artículos';
    $('[data-secondary-cta]').textContent = settings.secondaryCta || 'Ver herramientas';
    $('[data-about-title]').textContent = settings.aboutTitle || 'Sobre este espacio';
    $('[data-about-text]').textContent = settings.aboutText || '';
    $$('[data-footer-text]').forEach(el => el.textContent = settings.footerText || '');
    const email = settings.contactEmail || 'tu-email@dominio.com';
    const emailEl = $('[data-contact-email]');
    emailEl.textContent = email;
    emailEl.href = `mailto:${email}`;
    const linkedin = $('[data-linkedin]');
    if (settings.linkedinUrl) {
      linkedin.href = settings.linkedinUrl;
      linkedin.classList.remove('d-none');
    }
  }

  function renderCategoryOptions() {
    const select = $('#categoryFilter');
    select.innerHTML = '<option value="">Todas las categorías</option>' + categories.map(cat => `<option value="${cat.slug}">${escapeHtml(cat.name)}</option>`).join('');
  }

  function articleCard(article) {
    const cat = article.categories;
    const author = article.profiles;
    return `
      <div class="col-md-6 col-xl-4">
        <article class="card-dd">
          <a href="${articleUrl(article.slug)}"><img class="card-img-cover" src="${escapeHtml(article.cover_image_url || fallbackCover)}" alt="${escapeHtml(article.title)}"></a>
          <div class="card-body">
            <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
              ${cat ? `<span class="kicker">${escapeHtml(cat.name)}</span>` : ''}
              <span class="meta">${formatDate(article.published_at || article.created_at)} · ${article.reading_time || 3} min</span>
            </div>
            <h3 class="h4 mb-2"><a class="article-title" href="${articleUrl(article.slug)}">${escapeHtml(article.title)}</a></h3>
            <p class="meta mb-3">${escapeHtml(article.excerpt || truncate(article.content_html, 130))}</p>
            <div class="meta">Por ${escapeHtml(author?.display_name || 'Equipo editorial')}</div>
          </div>
        </article>
      </div>`;
  }

  function renderFeatured() {
    const root = $('#featuredArticle');
    const article = allArticles.find(a => a.featured) || allArticles[0];
    if (!article) {
      root.innerHTML = '<div class="dd-empty">Todavía no hay artículos publicados. Cuando publiques el primero, aparecerá acá.</div>';
      return;
    }
    root.innerHTML = `
      <article class="card-dd feature-card">
        <div class="feature-content">
          ${article.categories ? `<span class="kicker mb-3">${escapeHtml(article.categories.name)}</span>` : ''}
          <h3 class="display-6 mb-3"><a class="article-title" href="${articleUrl(article.slug)}">${escapeHtml(article.title)}</a></h3>
          <p class="section-lead mb-4">${escapeHtml(article.excerpt || truncate(article.content_html, 220))}</p>
          <div class="meta mb-4">${formatDate(article.published_at || article.created_at)} · ${article.reading_time || 3} min · Por ${escapeHtml(article.profiles?.display_name || 'Equipo editorial')}</div>
          <a class="btn btn-dd" href="${articleUrl(article.slug)}">Leer análisis</a>
        </div>
        <a href="${articleUrl(article.slug)}"><img class="card-img-cover" src="${escapeHtml(article.cover_image_url || fallbackCover)}" alt="${escapeHtml(article.title)}"></a>
      </article>`;
  }

  function renderArticles() {
    const search = ($('#searchArticles').value || '').toLowerCase().trim();
    const cat = $('#categoryFilter').value;
    const filtered = allArticles.filter(article => {
      const haystack = [article.title, article.excerpt, article.content_markdown, article.categories?.name].join(' ').toLowerCase();
      const matchesSearch = !search || haystack.includes(search);
      const matchesCat = !cat || article.categories?.slug === cat;
      return matchesSearch && matchesCat;
    });
    $('#articlesGrid').innerHTML = filtered.length
      ? filtered.map(articleCard).join('')
      : '<div class="col-12"><div class="dd-empty">No hay artículos que coincidan con ese filtro.</div></div>';
  }

  function renderTools(tools) {
    const root = $('#toolsGrid');
    if (!tools.length) {
      root.innerHTML = '<div class="col-12"><div class="dd-empty">Todavía no hay herramientas publicadas.</div></div>';
      return;
    }
    root.innerHTML = tools.map(tool => `
      <div class="col-md-6 col-xl-4">
        <article class="card-dd tool-card">
          ${tool.cover_image_url ? `<img class="card-img-cover" src="${escapeHtml(tool.cover_image_url)}" alt="${escapeHtml(tool.title)}">` : ''}
          <div class="card-body">
            <div class="tool-type mb-2">${escapeHtml(tool.type || 'Herramienta')}</div>
            <h3 class="h4 mb-2">${escapeHtml(tool.title)}</h3>
            <p class="meta mb-3">${escapeHtml(tool.description || '')}</p>
            <div class="d-flex gap-2 flex-wrap">
              ${tool.url ? `<a class="btn btn-dd btn-dd-sm" href="${escapeHtml(tool.url)}" target="_blank" rel="noopener">Abrir</a>` : ''}
              ${tool.repository_url ? `<a class="btn btn-dd-outline btn-dd-sm" href="${escapeHtml(tool.repository_url)}" target="_blank" rel="noopener">Repositorio</a>` : ''}
            </div>
          </div>
        </article>
      </div>`).join('');
  }

  async function loadData() {
    if (!isConfigured) {
      $('#featuredArticle').innerHTML = '<div class="dd-empty">Sitio listo. Configurá Supabase en <code>assets/js/config.js</code> y ejecutá <code>supabase/schema.sql</code>.</div>';
      $('#articlesGrid').innerHTML = '<div class="col-12"><div class="dd-empty">Base editorial preparada para GitHub Pages + Supabase.</div></div>';
      $('#toolsGrid').innerHTML = '<div class="col-12"><div class="dd-empty">El portfolio de herramientas se carga desde Supabase.</div></div>';
      return;
    }

    const [settings, catsRes, articlesRes, toolsRes] = await Promise.all([
      getSetting('site'),
      client.from('categories').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      client.from('articles').select('*, categories(name,slug), profiles(display_name,slug,title)').eq('status', 'published').order('published_at', { ascending: false }),
      client.from('tools').select('*').eq('status', 'published').order('sort_order', { ascending: true })
    ]);

    if (catsRes.error) throw catsRes.error;
    if (articlesRes.error) throw articlesRes.error;
    if (toolsRes.error) throw toolsRes.error;

    applySettings(settings);
    categories = catsRes.data || [];
    allArticles = articlesRes.data || [];
    $('[data-stat-articles]').textContent = allArticles.length;
    $('[data-stat-tools]').textContent = (toolsRes.data || []).length;
    renderCategoryOptions();
    renderFeatured();
    renderArticles();
    renderTools(toolsRes.data || []);
  }

  $('#searchArticles').addEventListener('input', renderArticles);
  $('#categoryFilter').addEventListener('change', renderArticles);

  $('#leadForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    if (!isConfigured) return notify('Primero configurá Supabase.', 'warning');
    const { error } = await client.from('leads').insert(payload);
    if (error) return notify(error.message, 'danger');
    form.reset();
    notify('Consulta enviada. Quedó registrada en la base.', 'success');
  });

  try { await loadData(); }
  catch (error) {
    console.error(error);
    notify(error.message || 'No se pudo cargar el sitio.', 'danger');
  }
})();
