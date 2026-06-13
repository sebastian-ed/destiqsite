(async function () {
  const { $, $$, client, isConfigured, escapeHtml, formatDate, getSetting, notify, articleUrl } = window.DD;
  const fallbackCover = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><rect width="1200" height="675" fill="#e8e2d6"/><text x="92" y="112" font-family="Georgia" font-size="54" fill="#1e2524">DestinoData</text><text x="92" y="170" font-family="Arial" font-size="26" fill="#68716f">Artículo</text></svg>`);

  function applySettings(settings) {
    if (!settings) return;
    $$('[data-site-name]').forEach(el => el.textContent = settings.siteName || 'DestinoData');
    $$('[data-footer-text]').forEach(el => el.textContent = settings.footerText || 'Análisis turístico independiente.');
  }

  function setSeo(article, siteName) {
    document.title = `${article.seo_title || article.title} | ${siteName || 'DestinoData'}`;
    const desc = article.seo_description || article.excerpt || '';
    document.querySelector('meta[name="description"]')?.setAttribute('content', desc);
    const existing = document.querySelectorAll('meta[property^="og:"]');
    existing.forEach(el => el.remove());
    const metas = [
      ['og:title', article.seo_title || article.title],
      ['og:description', desc],
      ['og:type', 'article'],
      ['og:image', article.cover_image_url || '']
    ];
    metas.forEach(([property, content]) => {
      if (!content) return;
      const meta = document.createElement('meta');
      meta.setAttribute('property', property);
      meta.setAttribute('content', content);
      document.head.appendChild(meta);
    });
  }

  function renderArticle(article) {
    const category = article.categories;
    const author = article.profiles;
    const tags = (article.article_tags || []).map(row => row.tags).filter(Boolean);
    $('#articleRoot').innerHTML = `
      <header class="container-wide container px-3 article-header">
        <div class="container-narrow">
          <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
            ${category ? `<span class="kicker">${escapeHtml(category.name)}</span>` : ''}
            <span class="meta">${formatDate(article.published_at || article.created_at)} · ${article.reading_time || 3} min</span>
          </div>
          <h1>${escapeHtml(article.title)}</h1>
          <p class="section-lead mt-3">${escapeHtml(article.excerpt || '')}</p>
          <div class="meta mt-4">Por <strong>${escapeHtml(author?.display_name || 'Equipo editorial')}</strong>${author?.title ? ` · ${escapeHtml(author.title)}` : ''}</div>
        </div>
      </header>
      <section class="container-wide container px-3 mb-5">
        <img class="article-cover" src="${escapeHtml(article.cover_image_url || fallbackCover)}" alt="${escapeHtml(article.title)}">
      </section>
      <article class="container-narrow px-3 article-body pb-5">
        ${article.content_html || '<p>Artículo sin contenido.</p>'}
        ${tags.length ? `<hr><div class="d-flex flex-wrap gap-2 mt-4">${tags.map(tag => `<span class="kicker">#${escapeHtml(tag.name)}</span>`).join('')}</div>` : ''}
      </article>
      <section class="container-wide container px-3 pb-5">
        <div class="about-box d-flex flex-column flex-md-row justify-content-between gap-3 align-items-md-center">
          <div>
            <div class="eyebrow">Siguiente paso</div>
            <h2 class="h3 mb-1">Seguir leyendo análisis turísticos</h2>
            <p class="meta mb-0">Volvé al archivo editorial para explorar otros informes y herramientas.</p>
          </div>
          <a class="btn btn-dd" href="index.html#articulos">Ver artículos</a>
        </div>
      </section>`;
  }

  async function loadArticle() {
    const slug = new URLSearchParams(location.search).get('slug');
    if (!slug) {
      $('#articleRoot').innerHTML = '<div class="container py-5"><div class="dd-empty">Falta el slug del artículo.</div></div>';
      return;
    }
    if (!isConfigured) {
      $('#articleRoot').innerHTML = '<div class="container py-5"><div class="dd-empty">Configurá Supabase en <code>assets/js/config.js</code> para cargar artículos.</div></div>';
      return;
    }
    const settings = await getSetting('site');
    applySettings(settings);
    const { data, error } = await client
      .from('articles')
      .select('*, categories(name,slug), profiles(display_name,slug,title,bio,avatar_url), article_tags(tags(name,slug))')
      .eq('slug', slug)
      .maybeSingle();
    if (error) throw error;
    if (!data || data.status !== 'published') {
      $('#articleRoot').innerHTML = '<div class="container py-5"><div class="dd-empty">Artículo no encontrado o no publicado.</div></div>';
      return;
    }
    setSeo(data, settings?.siteName);
    renderArticle(data);
  }

  try { await loadArticle(); }
  catch (error) {
    console.error(error);
    notify(error.message || 'No se pudo cargar el artículo.', 'danger');
  }
})();
