(async function () {
  const DD = window.DD;
  const { $, $$, client, isConfigured, escapeHtml, slugify, formatDate, markdownToHtml, readingTime, uploadImage, notify } = DD;

  const state = {
    profile: null,
    categories: [],
    tags: [],
    profiles: [],
    articles: [],
    tools: [],
    leads: [],
    editingArticle: null,
    settings: {}
  };

  const roleLabels = { admin: 'Administrador', editor: 'Editor', author: 'Autor' };

  function ensureConfigured() {
    if (!isConfigured) {
      $('#configWarning')?.classList.remove('hidden');
      return false;
    }
    return true;
  }

  function setBusy(button, busy, label = 'Guardando…') {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label;
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalText || button.textContent;
      button.disabled = false;
    }
  }

  function showView(view) {
    $$('.admin-view').forEach(el => el.classList.add('hidden'));
    $(`#view-${view}`).classList.remove('hidden');
    $$('#adminNav button').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));
    if (view === 'dashboard') renderDashboard();
    if (view === 'articles') renderArticlesView();
    if (view === 'editor') renderEditor();
    if (view === 'taxonomy') renderTaxonomy();
    if (view === 'tools') renderToolsView();
    if (view === 'people') renderPeopleView();
    if (view === 'settings') renderSettingsView();
    if (view === 'media') renderMediaView();
  }

  async function loadCoreData() {
    const [profile, cats, tags, profiles, articles, tools, settings] = await Promise.all([
      DD.getCurrentProfile(),
      client.from('categories').select('*').order('sort_order', { ascending: true }),
      client.from('tags').select('*').order('name', { ascending: true }),
      client.from('profiles').select('*').order('display_name', { ascending: true }),
      client.from('articles').select('*, categories(name,slug), profiles(display_name,slug)').order('updated_at', { ascending: false }),
      client.from('tools').select('*').order('sort_order', { ascending: true }),
      DD.getSetting('site')
    ]);
    if (cats.error) throw cats.error;
    if (tags.error) throw tags.error;
    if (profiles.error) throw profiles.error;
    if (articles.error) throw articles.error;
    if (tools.error) throw tools.error;
    state.profile = profile;
    state.categories = cats.data || [];
    state.tags = tags.data || [];
    state.profiles = profiles.data || [];
    state.articles = articles.data || [];
    state.tools = tools.data || [];
    state.settings = settings || {};
    $('#adminProfileLabel').textContent = `${profile?.display_name || 'Usuario'} · ${roleLabels[profile?.role] || profile?.role || 'sin rol'}`;
  }

  async function refreshArticles() {
    const { data, error } = await client.from('articles').select('*, categories(name,slug), profiles(display_name,slug)').order('updated_at', { ascending: false });
    if (error) throw error;
    state.articles = data || [];
  }

  async function refreshTaxonomy() {
    const [cats, tags] = await Promise.all([
      client.from('categories').select('*').order('sort_order', { ascending: true }),
      client.from('tags').select('*').order('name', { ascending: true })
    ]);
    if (cats.error) throw cats.error;
    if (tags.error) throw tags.error;
    state.categories = cats.data || [];
    state.tags = tags.data || [];
  }

  async function refreshTools() {
    const { data, error } = await client.from('tools').select('*').order('sort_order', { ascending: true });
    if (error) throw error;
    state.tools = data || [];
  }

  async function refreshProfiles() {
    const { data, error } = await client.from('profiles').select('*').order('display_name', { ascending: true });
    if (error) throw error;
    state.profiles = data || [];
  }

  function renderDashboard() {
    const published = state.articles.filter(a => a.status === 'published').length;
    const drafts = state.articles.filter(a => a.status === 'draft').length;
    const recent = state.articles.slice(0, 6);
    $('#view-dashboard').innerHTML = `
      <div class="d-flex flex-column flex-md-row justify-content-between gap-3 align-items-md-center mb-4">
        <div>
          <div class="eyebrow">Resumen operativo</div>
          <h1 class="h2 mb-0">Panel editorial</h1>
        </div>
        <button class="btn btn-dd" data-action="new-article">Nuevo artículo</button>
      </div>
      <div class="row g-3 mb-4">
        <div class="col-md-3"><div class="admin-card"><div class="stat-value">${published}</div><div class="stat-label">Publicados</div></div></div>
        <div class="col-md-3"><div class="admin-card"><div class="stat-value">${drafts}</div><div class="stat-label">Borradores</div></div></div>
        <div class="col-md-3"><div class="admin-card"><div class="stat-value">${state.tools.length}</div><div class="stat-label">Herramientas</div></div></div>
        <div class="col-md-3"><div class="admin-card"><div class="stat-value">${state.profiles.length}</div><div class="stat-label">Autores</div></div></div>
      </div>
      <div class="admin-card">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h2 class="h4 mb-0">Últimos movimientos</h2>
          <button class="btn btn-dd-outline btn-dd-sm" data-view-target="articles">Ver todo</button>
        </div>
        ${recent.length ? `<div class="table-responsive"><table class="table admin-table mb-0"><thead><tr><th>Artículo</th><th>Estado</th><th>Autor</th><th>Actualizado</th></tr></thead><tbody>${recent.map(a => `
          <tr><td><button class="btn btn-link p-0 text-start" data-edit-article="${a.id}">${escapeHtml(a.title)}</button></td><td>${statusPill(a.status)}</td><td>${escapeHtml(a.profiles?.display_name || '—')}</td><td>${formatDate(a.updated_at)}</td></tr>
        `).join('')}</tbody></table></div>` : '<div class="dd-empty">Todavía no hay artículos.</div>'}
      </div>`;
    bindCommonActions($('#view-dashboard'));
  }

  function statusPill(status) {
    const label = status === 'published' ? 'Publicado' : status === 'archived' ? 'Archivado' : 'Borrador';
    return `<span class="status-pill status-${status}">${label}</span>`;
  }

  function renderArticlesView() {
    $('#view-articles').innerHTML = `
      <div class="d-flex flex-column flex-md-row justify-content-between gap-3 align-items-md-center mb-4">
        <div><div class="eyebrow">CMS</div><h1 class="h2 mb-0">Artículos</h1></div>
        <button class="btn btn-dd" data-action="new-article">Nuevo artículo</button>
      </div>
      <div class="admin-card">
        <div class="table-responsive">
          <table class="table admin-table align-middle mb-0">
            <thead><tr><th>Título</th><th>Categoría</th><th>Estado</th><th>Autor</th><th>Publicado</th><th class="text-end">Acciones</th></tr></thead>
            <tbody>
              ${state.articles.map(a => `
                <tr>
                  <td><div class="fw-bold">${escapeHtml(a.title)}</div><div class="mini-muted">/${escapeHtml(a.slug)}</div></td>
                  <td>${escapeHtml(a.categories?.name || '—')}</td>
                  <td>${statusPill(a.status)}</td>
                  <td>${escapeHtml(a.profiles?.display_name || '—')}</td>
                  <td>${a.published_at ? formatDate(a.published_at) : '—'}</td>
                  <td class="text-end">
                    <div class="btn-group btn-group-sm">
                      <button class="btn btn-outline-secondary" data-edit-article="${a.id}">Editar</button>
                      ${a.status !== 'published' ? `<button class="btn btn-outline-success" data-publish-article="${a.id}">Publicar</button>` : ''}
                      <a class="btn btn-outline-secondary" href="article.html?slug=${encodeURIComponent(a.slug)}" target="_blank">Ver</a>
                      <button class="btn btn-outline-danger" data-delete-article="${a.id}">Eliminar</button>
                    </div>
                  </td>
                </tr>`).join('') || '<tr><td colspan="6"><div class="dd-empty">Sin artículos todavía.</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
    bindCommonActions($('#view-articles'));
  }

  function categoryOptions(selected) {
    return '<option value="">Sin categoría</option>' + state.categories.map(c => `<option value="${c.id}" ${selected === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
  }

  function authorOptions(selected) {
    const selectedId = selected || state.profile?.id;
    return state.profiles.map(p => `<option value="${p.id}" ${selectedId === p.id ? 'selected' : ''}>${escapeHtml(p.display_name)} · ${roleLabels[p.role] || p.role}</option>`).join('');
  }

  function renderEditor() {
    const a = state.editingArticle || {};
    const isEditing = Boolean(a.id);
    const selectedTagIds = new Set((a.article_tags || []).map(row => row.tag_id || row.tags?.id).filter(Boolean));
    $('#view-editor').innerHTML = `
      <form id="articleForm">
        <input type="hidden" name="id" value="${escapeHtml(a.id || '')}">
        <div class="d-flex flex-column flex-lg-row justify-content-between gap-3 align-items-lg-center mb-4">
          <div><div class="eyebrow">${isEditing ? 'Edición' : 'Nuevo contenido'}</div><h1 class="h2 mb-0">${isEditing ? 'Editar artículo' : 'Crear artículo'}</h1></div>
          <div class="d-flex gap-2 flex-wrap">
            <button class="btn btn-dd-outline" type="button" id="previewBtn">Actualizar preview</button>
            <button class="btn btn-dd" type="submit">Guardar artículo</button>
          </div>
        </div>
        <div class="row g-4">
          <div class="col-xl-8">
            <div class="admin-card mb-4">
              <div class="row g-3">
                <div class="col-12"><label class="form-label">Título</label><input class="form-control" name="title" id="articleTitle" value="${escapeHtml(a.title || '')}" required></div>
                <div class="col-md-8"><label class="form-label">Slug</label><input class="form-control" name="slug" id="articleSlug" value="${escapeHtml(a.slug || '')}" required></div>
                <div class="col-md-4 d-flex align-items-end"><button class="btn btn-dd-outline w-100" type="button" id="slugBtn">Generar slug</button></div>
                <div class="col-12"><label class="form-label">Bajada / excerpt</label><textarea class="form-control" name="excerpt" rows="3">${escapeHtml(a.excerpt || '')}</textarea></div>
                <div class="col-12">
                  <div class="article-import-box">
                    <div class="d-flex flex-column flex-md-row justify-content-between gap-2 align-items-md-center mb-2">
                      <div><strong>Importar artículo desde documento</strong><div class="mini-muted">Carga un DOC, DOCX o PDF y reconstruye párrafos, títulos, listas e imágenes dentro del editor actual.</div></div>
                      <button class="btn btn-dd-outline btn-dd-sm flex-shrink-0" type="button" id="articleImportBtn">Importar documento</button>
                    </div>
                    <input class="form-control" type="file" id="articleImportFile" accept=".doc,.docx,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf">
                    <div class="mini-muted mt-2" id="articleImportStatus">El contenido importado mantiene el diseño de DestinoData; no copia estilos visuales propios del archivo.</div>
                  </div>
                </div>
                <div class="col-12"><label class="form-label">Contenido en Markdown</label><textarea class="form-control editor-textarea" name="content_markdown" id="articleMarkdown" required>${escapeHtml(a.content_markdown || '')}</textarea></div>
              </div>
            </div>
            <div class="admin-card">
              <div class="d-flex justify-content-between align-items-center mb-2"><h2 class="h5 mb-0">Preview</h2><span class="mini-muted">Render aproximado del artículo</span></div>
              <div class="preview-box article-body" id="articlePreview"></div>
            </div>
          </div>
          <div class="col-xl-4">
            <div class="admin-card mb-4">
              <h2 class="h5 mb-3">Publicación</h2>
              <div class="mb-3"><label class="form-label">Estado</label><select class="form-select" name="status"><option value="draft" ${a.status === 'draft' || !a.status ? 'selected' : ''}>Borrador</option><option value="published" ${a.status === 'published' ? 'selected' : ''}>Publicado</option><option value="archived" ${a.status === 'archived' ? 'selected' : ''}>Archivado</option></select></div>
              <div class="form-check mb-3"><input class="form-check-input" type="checkbox" name="featured" id="featuredCheck" ${a.featured ? 'checked' : ''}><label class="form-check-label" for="featuredCheck">Artículo destacado</label></div>
              <div class="mb-3"><label class="form-label">Categoría</label><select class="form-select" name="category_id">${categoryOptions(a.category_id)}</select></div>
              <div class="mb-3"><label class="form-label">Autor</label><select class="form-select" name="author_id">${authorOptions(a.author_id)}</select></div>
              <div class="mb-3"><label class="form-label">Fecha de publicación</label><input class="form-control" type="datetime-local" name="published_at" value="${a.published_at ? new Date(a.published_at).toISOString().slice(0,16) : ''}"></div>
            </div>
            <div class="admin-card mb-4">
              <h2 class="h5 mb-3">Imagen principal</h2>
              ${a.cover_image_url ? `<img class="card-img-cover rounded mb-3" src="${escapeHtml(a.cover_image_url)}" alt="cover">` : ''}
              <input class="form-control mb-2" type="file" name="cover_file" accept="image/*">
              <input class="form-control" type="url" name="cover_image_url" placeholder="O pegar URL de imagen" value="${escapeHtml(a.cover_image_url || '')}">
              <div class="mini-muted mt-2">Límite recomendado: 5MB. Formato: JPG, PNG o WebP.</div>
            </div>
            <div class="admin-card mb-4">
              <h2 class="h5 mb-3">Etiquetas</h2>
              <div class="d-flex flex-column gap-2">
                ${state.tags.map(tag => `<label class="form-check"><input class="form-check-input" type="checkbox" name="tag_ids" value="${tag.id}" ${selectedTagIds.has(tag.id) ? 'checked' : ''}> <span class="form-check-label">${escapeHtml(tag.name)}</span></label>`).join('') || '<div class="mini-muted">Primero creá etiquetas.</div>'}
              </div>
            </div>
            <div class="admin-card">
              <h2 class="h5 mb-3">SEO</h2>
              <div class="mb-3"><label class="form-label">Título SEO</label><input class="form-control" name="seo_title" value="${escapeHtml(a.seo_title || '')}"></div>
              <div><label class="form-label">Descripción SEO</label><textarea class="form-control" name="seo_description" rows="3">${escapeHtml(a.seo_description || '')}</textarea></div>
            </div>
          </div>
        </div>
      </form>`;

    const updatePreview = () => {
      $('#articlePreview').innerHTML = markdownToHtml($('#articleMarkdown').value);
    };
    updatePreview();
    $('#previewBtn').addEventListener('click', updatePreview);
    $('#articleImportBtn').addEventListener('click', async () => {
      const input = $('#articleImportFile');
      const status = $('#articleImportStatus');
      const file = input.files?.[0];
      if (!file) return notify('Seleccioná un archivo DOC, DOCX o PDF.', 'danger');
      const currentContent = $('#articleMarkdown').value.trim();
      if (currentContent && !confirm('La importación reemplazará el contenido actual del editor. ¿Continuar?')) return;
      const button = $('#articleImportBtn');
      setBusy(button, true, 'Importando…');
      status.classList.remove('text-danger', 'text-success');
      try {
        if (!window.DDArticleImport) throw new Error('No se pudo inicializar el importador de documentos.');
        const result = await window.DDArticleImport.importArticleFile(file, {
          onProgress: message => { status.textContent = message; }
        });
        $('#articleMarkdown').value = result.markdown || '';
        const titleInput = $('#articleTitle');
        const excerptInput = document.querySelector('#articleForm [name="excerpt"]');
        if (!titleInput.value.trim() && result.title) titleInput.value = result.title;
        if (!excerptInput.value.trim() && result.excerpt) excerptInput.value = result.excerpt;
        if (!$('#articleSlug').value.trim() && titleInput.value.trim()) $('#articleSlug').value = slugify(titleInput.value);
        updatePreview();
        const details = [];
        if (result.pageCount) details.push(`${result.pageCount} pág.`);
        details.push(`${result.imageCount || 0} imágenes`);
        status.textContent = `Importación completa · ${details.join(' · ')}`;
        status.classList.add('text-success');
        if (result.warnings?.length) console.warn('Advertencias de importación:', result.warnings);
        notify('Documento importado al artículo.', 'success');
      } catch (error) {
        console.error(error);
        status.textContent = error.message || 'No se pudo importar el documento.';
        status.classList.add('text-danger');
        notify(error.message || 'No se pudo importar el documento.', 'danger');
      } finally {
        setBusy(button, false);
      }
    });
    $('#articleMarkdown').addEventListener('input', () => {
      clearTimeout(window.__ddPreviewTimeout);
      window.__ddPreviewTimeout = setTimeout(updatePreview, 350);
    });
    $('#slugBtn').addEventListener('click', () => $('#articleSlug').value = slugify($('#articleTitle').value));
    $('#articleTitle').addEventListener('blur', () => { if (!$('#articleSlug').value) $('#articleSlug').value = slugify($('#articleTitle').value); });
    $('#articleForm').addEventListener('submit', saveArticle);
  }

  async function loadArticleForEdit(id) {
    const { data, error } = await client
      .from('articles')
      .select('*, article_tags(tag_id, tags(id,name,slug))')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    state.editingArticle = data;
    showView('editor');
  }

  async function saveArticle(event) {
    event.preventDefault();
    const btn = event.submitter;
    setBusy(btn, true);
    try {
      const form = event.currentTarget;
      const fd = new FormData(form);
      const id = fd.get('id') || null;
      let coverUrl = fd.get('cover_image_url') || '';
      const coverFile = fd.get('cover_file');
      if (coverFile && coverFile.size) coverUrl = await uploadImage(coverFile, 'articles');
      const markdown = fd.get('content_markdown') || '';
      const html = markdownToHtml(markdown);
      const status = fd.get('status');
      const publishedInput = fd.get('published_at');
      const payload = {
        title: fd.get('title'),
        slug: fd.get('slug') || slugify(fd.get('title')),
        excerpt: fd.get('excerpt') || '',
        content_markdown: markdown,
        content_html: html,
        cover_image_url: coverUrl || null,
        category_id: fd.get('category_id') || null,
        author_id: fd.get('author_id') || state.profile.id,
        status,
        featured: fd.get('featured') === 'on',
        reading_time: readingTime(markdown),
        seo_title: fd.get('seo_title') || null,
        seo_description: fd.get('seo_description') || null,
        published_at: status === 'published' ? (publishedInput ? new Date(publishedInput).toISOString() : (state.editingArticle?.published_at || new Date().toISOString())) : (publishedInput ? new Date(publishedInput).toISOString() : null),
        updated_by: state.profile.id
      };
      if (!id) payload.created_by = state.profile.id;
      let saved;
      if (id) {
        const { data, error } = await client.from('articles').update(payload).eq('id', id).select().single();
        if (error) throw error;
        saved = data;
      } else {
        const { data, error } = await client.from('articles').insert(payload).select().single();
        if (error) throw error;
        saved = data;
      }
      const selectedTags = fd.getAll('tag_ids');
      await client.from('article_tags').delete().eq('article_id', saved.id);
      if (selectedTags.length) {
        const rows = selectedTags.map(tag_id => ({ article_id: saved.id, tag_id }));
        const { error } = await client.from('article_tags').insert(rows);
        if (error) throw error;
      }
      notify('Artículo guardado.', 'success');
      await refreshArticles();
      state.editingArticle = null;
      showView('articles');
    } catch (error) {
      console.error(error);
      notify(error.message || 'No se pudo guardar.', 'danger');
    } finally {
      setBusy(btn, false);
    }
  }

  async function publishArticle(id) {
    const { error } = await client.from('articles').update({ status: 'published', published_at: new Date().toISOString(), updated_by: state.profile.id }).eq('id', id);
    if (error) throw error;
    await refreshArticles();
    notify('Artículo publicado.', 'success');
    renderArticlesView();
  }

  async function deleteArticle(id) {
    if (!confirm('¿Eliminar este artículo? Esta acción no se puede deshacer.')) return;
    const { error } = await client.from('articles').delete().eq('id', id);
    if (error) throw error;
    await refreshArticles();
    notify('Artículo eliminado.', 'success');
    renderArticlesView();
  }

  function renderTaxonomy() {
    $('#view-taxonomy').innerHTML = `
      <div class="mb-4"><div class="eyebrow">Arquitectura editorial</div><h1 class="h2 mb-0">Categorías y etiquetas</h1></div>
      <div class="row g-4">
        <div class="col-lg-6">
          <div class="admin-card">
            <h2 class="h4 mb-3">Categorías</h2>
            <form id="categoryForm" class="row g-2 mb-3">
              <input type="hidden" name="id">
              <div class="col-md-5"><input class="form-control" name="name" placeholder="Nombre" required></div>
              <div class="col-md-4"><input class="form-control" name="slug" placeholder="slug"></div>
              <div class="col-md-3"><button class="btn btn-dd w-100" type="submit">Guardar</button></div>
              <div class="col-12"><input class="form-control" name="description" placeholder="Descripción breve"></div>
            </form>
            <div class="list-group">${state.categories.map(c => `
              <div class="list-group-item d-flex justify-content-between gap-2 align-items-start">
                <div><strong>${escapeHtml(c.name)}</strong><div class="mini-muted">/${escapeHtml(c.slug)} · ${escapeHtml(c.description || '')}</div></div>
                <div class="btn-group btn-group-sm"><button class="btn btn-outline-secondary" data-edit-category="${c.id}">Editar</button><button class="btn btn-outline-danger" data-delete-category="${c.id}">Eliminar</button></div>
              </div>`).join('') || '<div class="dd-empty">Sin categorías.</div>'}</div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="admin-card">
            <h2 class="h4 mb-3">Etiquetas</h2>
            <form id="tagForm" class="row g-2 mb-3">
              <input type="hidden" name="id">
              <div class="col-md-5"><input class="form-control" name="name" placeholder="Nombre" required></div>
              <div class="col-md-4"><input class="form-control" name="slug" placeholder="slug"></div>
              <div class="col-md-3"><button class="btn btn-dd w-100" type="submit">Guardar</button></div>
            </form>
            <div class="d-flex flex-wrap gap-2">${state.tags.map(t => `<span class="kicker">${escapeHtml(t.name)} <button class="btn btn-sm p-0 ms-1" data-delete-tag="${t.id}" title="Eliminar">×</button></span>`).join('') || '<div class="dd-empty w-100">Sin etiquetas.</div>'}</div>
          </div>
        </div>
      </div>`;
    $('#categoryForm').addEventListener('submit', saveCategory);
    $('#tagForm').addEventListener('submit', saveTag);
    $$('[data-edit-category]').forEach(btn => btn.addEventListener('click', () => fillCategoryForm(btn.dataset.editCategory)));
    $$('[data-delete-category]').forEach(btn => btn.addEventListener('click', () => deleteCategory(btn.dataset.deleteCategory)));
    $$('[data-delete-tag]').forEach(btn => btn.addEventListener('click', () => deleteTag(btn.dataset.deleteTag)));
  }

  function fillCategoryForm(id) {
    const cat = state.categories.find(c => c.id === id);
    const form = $('#categoryForm');
    form.elements.id.value = cat.id;
    form.name.value = cat.name;
    form.slug.value = cat.slug;
    form.description.value = cat.description || '';
  }

  async function saveCategory(event) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const payload = { name: fd.get('name'), slug: fd.get('slug') || slugify(fd.get('name')), description: fd.get('description') || '' };
    const id = fd.get('id');
    const res = id ? await client.from('categories').update(payload).eq('id', id) : await client.from('categories').insert(payload);
    if (res.error) return notify(res.error.message, 'danger');
    event.currentTarget.reset();
    await refreshTaxonomy();
    notify('Categoría guardada.', 'success');
    renderTaxonomy();
  }

  async function deleteCategory(id) {
    if (!confirm('¿Eliminar categoría? Los artículos quedarán sin categoría.')) return;
    const { error } = await client.from('categories').delete().eq('id', id);
    if (error) return notify(error.message, 'danger');
    await refreshTaxonomy();
    renderTaxonomy();
  }

  async function saveTag(event) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const payload = { name: fd.get('name'), slug: fd.get('slug') || slugify(fd.get('name')) };
    const { error } = await client.from('tags').insert(payload);
    if (error) return notify(error.message, 'danger');
    event.currentTarget.reset();
    await refreshTaxonomy();
    notify('Etiqueta creada.', 'success');
    renderTaxonomy();
  }

  async function deleteTag(id) {
    if (!confirm('¿Eliminar etiqueta?')) return;
    const { error } = await client.from('tags').delete().eq('id', id);
    if (error) return notify(error.message, 'danger');
    await refreshTaxonomy();
    renderTaxonomy();
  }

  function renderToolsView() {
    $('#view-tools').innerHTML = `
      <div class="mb-4"><div class="eyebrow">Portfolio técnico</div><h1 class="h2 mb-0">Herramientas y aplicaciones</h1></div>
      <div class="row g-4">
        <div class="col-xl-4">
          <form class="admin-card" id="toolForm">
            <input type="hidden" name="id">
            <h2 class="h4 mb-3">Alta / edición</h2>
            <div class="mb-3"><label class="form-label">Título</label><input class="form-control" name="title" required></div>
            <div class="mb-3"><label class="form-label">Slug</label><input class="form-control" name="slug"></div>
            <div class="mb-3"><label class="form-label">Tipo</label><input class="form-control" name="type" placeholder="Dashboard, Encuesta web, Visualizador"></div>
            <div class="mb-3"><label class="form-label">Descripción</label><textarea class="form-control" name="description" rows="4"></textarea></div>
            <div class="mb-3"><label class="form-label">URL pública</label><input class="form-control" name="url" type="url"></div>
            <div class="mb-3"><label class="form-label">Repositorio</label><input class="form-control" name="repository_url" type="url"></div>
            <div class="mb-3"><label class="form-label">Imagen</label><input class="form-control mb-2" name="cover_file" type="file" accept="image/*"><input class="form-control" name="cover_image_url" type="url" placeholder="URL de imagen"></div>
            <div class="row g-2 mb-3"><div class="col-6"><label class="form-label">Estado</label><select class="form-select" name="status"><option value="published">Publicado</option><option value="draft">Borrador</option></select></div><div class="col-6"><label class="form-label">Orden</label><input class="form-control" name="sort_order" type="number" value="0"></div></div>
            <div class="form-check mb-3"><input class="form-check-input" type="checkbox" name="featured" id="toolFeatured"><label class="form-check-label" for="toolFeatured">Destacado</label></div>
            <button class="btn btn-dd w-100" type="submit">Guardar herramienta</button>
          </form>
        </div>
        <div class="col-xl-8">
          <div class="admin-card">
            <h2 class="h4 mb-3">Listado</h2>
            <div class="table-responsive"><table class="table admin-table align-middle"><thead><tr><th>Herramienta</th><th>Tipo</th><th>Estado</th><th class="text-end">Acciones</th></tr></thead><tbody>${state.tools.map(tool => `
              <tr><td><strong>${escapeHtml(tool.title)}</strong><div class="mini-muted">${escapeHtml(tool.url || '')}</div></td><td>${escapeHtml(tool.type || '—')}</td><td>${statusPill(tool.status === 'published' ? 'published' : 'draft')}</td><td class="text-end"><div class="btn-group btn-group-sm"><button class="btn btn-outline-secondary" data-edit-tool="${tool.id}">Editar</button><button class="btn btn-outline-danger" data-delete-tool="${tool.id}">Eliminar</button></div></td></tr>
            `).join('') || '<tr><td colspan="4"><div class="dd-empty">Sin herramientas.</div></td></tr>'}</tbody></table></div>
          </div>
        </div>
      </div>`;
    $('#toolForm').addEventListener('submit', saveTool);
    $$('[data-edit-tool]').forEach(btn => btn.addEventListener('click', () => fillToolForm(btn.dataset.editTool)));
    $$('[data-delete-tool]').forEach(btn => btn.addEventListener('click', () => deleteTool(btn.dataset.deleteTool)));
  }

  function fillToolForm(id) {
    const tool = state.tools.find(t => t.id === id);
    const f = $('#toolForm');
    f.elements.id.value = tool.id;
    f.title.value = tool.title;
    f.slug.value = tool.slug;
    f.type.value = tool.type || '';
    f.description.value = tool.description || '';
    f.url.value = tool.url || '';
    f.repository_url.value = tool.repository_url || '';
    f.cover_image_url.value = tool.cover_image_url || '';
    f.status.value = tool.status || 'published';
    f.sort_order.value = tool.sort_order || 0;
    f.featured.checked = Boolean(tool.featured);
  }

  async function saveTool(event) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    let cover = fd.get('cover_image_url') || '';
    const file = fd.get('cover_file');
    if (file && file.size) cover = await uploadImage(file, 'tools');
    const payload = {
      title: fd.get('title'),
      slug: fd.get('slug') || slugify(fd.get('title')),
      type: fd.get('type') || 'Herramienta',
      description: fd.get('description') || '',
      url: fd.get('url') || null,
      repository_url: fd.get('repository_url') || null,
      cover_image_url: cover || null,
      status: fd.get('status') || 'published',
      sort_order: Number(fd.get('sort_order') || 0),
      featured: fd.get('featured') === 'on'
    };
    const id = fd.get('id');
    const res = id ? await client.from('tools').update(payload).eq('id', id) : await client.from('tools').insert(payload);
    if (res.error) return notify(res.error.message, 'danger');
    event.currentTarget.reset();
    await refreshTools();
    notify('Herramienta guardada.', 'success');
    renderToolsView();
  }

  async function deleteTool(id) {
    if (!confirm('¿Eliminar herramienta?')) return;
    const { error } = await client.from('tools').delete().eq('id', id);
    if (error) return notify(error.message, 'danger');
    await refreshTools();
    renderToolsView();
  }

  function renderPeopleView() {
    const isAdmin = state.profile?.role === 'admin';
    $('#view-people').innerHTML = `
      <div class="mb-4"><div class="eyebrow">Equipo editorial</div><h1 class="h2 mb-0">Autores y usuarios</h1></div>
      <div class="row g-4">
        <div class="col-xl-4">
          <form class="admin-card" id="createUserForm">
            <h2 class="h4 mb-3">Crear usuario</h2>
            ${!isAdmin ? '<div class="alert alert-warning">Solo administradores pueden crear usuarios.</div>' : ''}
            <div class="mb-3"><label class="form-label">Nombre visible</label><input class="form-control" name="display_name" required ${!isAdmin ? 'disabled' : ''}></div>
            <div class="mb-3"><label class="form-label">Email</label><input class="form-control" name="email" type="email" required ${!isAdmin ? 'disabled' : ''}></div>
            <div class="mb-3"><label class="form-label">Contraseña inicial</label><input class="form-control" name="password" type="password" minlength="8" required ${!isAdmin ? 'disabled' : ''}></div>
            <div class="mb-3"><label class="form-label">Rol</label><select class="form-select" name="role" ${!isAdmin ? 'disabled' : ''}><option value="author">Autor</option><option value="editor">Editor</option><option value="admin">Administrador</option></select></div>
            <div class="mb-3"><label class="form-label">Título profesional</label><input class="form-control" name="title" placeholder="Lic. en Turismo, Analista de datos…" ${!isAdmin ? 'disabled' : ''}></div>
            <div class="mb-3"><label class="form-label">Bio</label><textarea class="form-control" name="bio" rows="3" ${!isAdmin ? 'disabled' : ''}></textarea></div>
            <button class="btn btn-dd w-100" type="submit" ${!isAdmin ? 'disabled' : ''}>Crear usuario</button>
            <div class="mini-muted mt-2">Requiere desplegar la Edge Function <code>create-user</code>. No pongas service role key en el frontend.</div>
          </form>
        </div>
        <div class="col-xl-8">
          <div class="admin-card">
            <h2 class="h4 mb-3">Perfiles</h2>
            <div class="table-responsive"><table class="table admin-table align-middle"><thead><tr><th>Persona</th><th>Rol</th><th>Estado</th><th class="text-end">Acciones</th></tr></thead><tbody>${state.profiles.map(p => `
              <tr>
                <td><strong>${escapeHtml(p.display_name)}</strong><div class="mini-muted">${escapeHtml(p.title || '')}</div></td>
                <td>${roleLabels[p.role] || p.role}</td><td>${p.is_active ? 'Activo' : 'Inactivo'}</td>
                <td class="text-end"><button class="btn btn-sm btn-outline-secondary" data-edit-profile="${p.id}">Editar perfil</button></td>
              </tr>
            `).join('')}</tbody></table></div>
          </div>
          <div class="admin-card mt-4 hidden" id="profileEditBox"></div>
        </div>
      </div>`;
    $('#createUserForm').addEventListener('submit', createUser);
    $$('[data-edit-profile]').forEach(btn => btn.addEventListener('click', () => renderProfileEditor(btn.dataset.editProfile)));
  }

  async function createUser(event) {
    event.preventDefault();
    const btn = event.submitter;
    setBusy(btn, true, 'Creando…');
    try {
      const fd = new FormData(event.currentTarget);
      const payload = Object.fromEntries(fd.entries());
      payload.slug = slugify(payload.display_name);
      const { data, error } = await client.functions.invoke('create-user', { body: payload });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      event.currentTarget.reset();
      await refreshProfiles();
      notify('Usuario creado.', 'success');
      renderPeopleView();
    } catch (error) {
      console.error(error);
      notify(`${error.message}. Revisá que la Edge Function create-user esté desplegada.`, 'danger');
    } finally {
      setBusy(btn, false);
    }
  }

  function renderProfileEditor(id) {
    const p = state.profiles.find(profile => profile.id === id);
    const box = $('#profileEditBox');
    box.classList.remove('hidden');
    box.innerHTML = `
      <h2 class="h4 mb-3">Editar perfil</h2>
      <form id="profileForm" class="row g-3">
        <input type="hidden" name="id" value="${p.id}">
        <div class="col-md-6"><label class="form-label">Nombre</label><input class="form-control" name="display_name" value="${escapeHtml(p.display_name || '')}" required></div>
        <div class="col-md-6"><label class="form-label">Slug</label><input class="form-control" name="slug" value="${escapeHtml(p.slug || '')}"></div>
        <div class="col-md-6"><label class="form-label">Título</label><input class="form-control" name="title" value="${escapeHtml(p.title || '')}"></div>
        <div class="col-md-6"><label class="form-label">Rol</label><select class="form-select" name="role"><option value="author" ${p.role === 'author' ? 'selected' : ''}>Autor</option><option value="editor" ${p.role === 'editor' ? 'selected' : ''}>Editor</option><option value="admin" ${p.role === 'admin' ? 'selected' : ''}>Administrador</option></select></div>
        <div class="col-md-6"><label class="form-label">LinkedIn</label><input class="form-control" name="linkedin_url" value="${escapeHtml(p.linkedin_url || '')}"></div>
        <div class="col-md-6"><label class="form-label">Web</label><input class="form-control" name="website_url" value="${escapeHtml(p.website_url || '')}"></div>
        <div class="col-12"><label class="form-label">Bio</label><textarea class="form-control" name="bio" rows="4">${escapeHtml(p.bio || '')}</textarea></div>
        <div class="col-md-6"><label class="form-label">Avatar URL</label><input class="form-control" name="avatar_url" value="${escapeHtml(p.avatar_url || '')}"></div>
        <div class="col-md-6 d-flex align-items-end"><label class="form-check"><input class="form-check-input" type="checkbox" name="is_active" ${p.is_active ? 'checked' : ''}> <span class="form-check-label">Activo</span></label></div>
        <div class="col-12"><button class="btn btn-dd" type="submit">Guardar perfil</button></div>
      </form>`;
    $('#profileForm').addEventListener('submit', saveProfile);
  }

  async function saveProfile(event) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const id = fd.get('id');
    const payload = {
      display_name: fd.get('display_name'),
      slug: fd.get('slug') || slugify(fd.get('display_name')),
      title: fd.get('title') || '',
      role: fd.get('role'),
      linkedin_url: fd.get('linkedin_url') || null,
      website_url: fd.get('website_url') || null,
      bio: fd.get('bio') || '',
      avatar_url: fd.get('avatar_url') || null,
      is_active: fd.get('is_active') === 'on'
    };
    const { error } = await client.from('profiles').update(payload).eq('id', id);
    if (error) return notify(error.message, 'danger');
    await refreshProfiles();
    notify('Perfil actualizado.', 'success');
    renderPeopleView();
  }

  function renderSettingsView() {
    const s = state.settings || {};
    $('#view-settings').innerHTML = `
      <div class="mb-4"><div class="eyebrow">Identidad y copy</div><h1 class="h2 mb-0">Configuración del sitio</h1></div>
      <form class="admin-card" id="settingsForm">
        <div class="row g-3">
          <div class="col-md-6"><label class="form-label">Nombre del sitio</label><input class="form-control" name="siteName" value="${escapeHtml(s.siteName || 'DestinoData')}"></div>
          <div class="col-md-6"><label class="form-label">Tagline</label><input class="form-control" name="tagline" value="${escapeHtml(s.tagline || '')}"></div>
          <div class="col-12"><label class="form-label">Título hero</label><input class="form-control" name="heroTitle" value="${escapeHtml(s.heroTitle || '')}"></div>
          <div class="col-12"><label class="form-label">Subtítulo hero</label><textarea class="form-control" name="heroSubtitle" rows="3">${escapeHtml(s.heroSubtitle || '')}</textarea></div>
          <div class="col-md-6"><label class="form-label">CTA principal</label><input class="form-control" name="primaryCta" value="${escapeHtml(s.primaryCta || '')}"></div>
          <div class="col-md-6"><label class="form-label">CTA secundario</label><input class="form-control" name="secondaryCta" value="${escapeHtml(s.secondaryCta || '')}"></div>
          <div class="col-12"><label class="form-label">Título sobre mí</label><input class="form-control" name="aboutTitle" value="${escapeHtml(s.aboutTitle || '')}"></div>
          <div class="col-12"><label class="form-label">Texto sobre mí</label><textarea class="form-control" name="aboutText" rows="5">${escapeHtml(s.aboutText || '')}</textarea></div>
          <div class="col-md-6"><label class="form-label">Email de contacto</label><input class="form-control" name="contactEmail" type="email" value="${escapeHtml(s.contactEmail || '')}"></div>
          <div class="col-md-6"><label class="form-label">LinkedIn</label><input class="form-control" name="linkedinUrl" type="url" value="${escapeHtml(s.linkedinUrl || '')}"></div>
          <div class="col-12"><label class="form-label">Texto footer</label><input class="form-control" name="footerText" value="${escapeHtml(s.footerText || '')}"></div>
          <div class="col-12"><button class="btn btn-dd" type="submit">Guardar configuración</button></div>
        </div>
      </form>`;
    $('#settingsForm').addEventListener('submit', saveSettings);
  }

  async function saveSettings(event) {
    event.preventDefault();
    const value = Object.fromEntries(new FormData(event.currentTarget).entries());
    const { error } = await client.from('app_settings').upsert({ key: 'site', value });
    if (error) return notify(error.message, 'danger');
    state.settings = value;
    notify('Configuración guardada.', 'success');
  }

  function renderMediaView() {
    $('#view-media').innerHTML = `
      <div class="mb-4"><div class="eyebrow">Biblioteca visual</div><h1 class="h2 mb-0">Media</h1></div>
      <div class="row g-4">
        <div class="col-lg-4">
          <form class="admin-card" id="mediaUploadForm">
            <h2 class="h4 mb-3">Subir imagen</h2>
            <input class="form-control mb-3" name="file" type="file" accept="image/*" required>
            <button class="btn btn-dd w-100" type="submit">Subir</button>
            <div class="mini-muted mt-2">La URL pública se puede pegar en artículos o herramientas.</div>
          </form>
        </div>
        <div class="col-lg-8">
          <div class="admin-card">
            <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="h4 mb-0">Archivos recientes</h2><button class="btn btn-dd-outline btn-dd-sm" id="reloadMediaBtn">Actualizar</button></div>
            <div id="mediaList"><div class="dd-empty">Tocá actualizar para listar imágenes.</div></div>
          </div>
        </div>
      </div>`;
    $('#mediaUploadForm').addEventListener('submit', uploadMedia);
    $('#reloadMediaBtn').addEventListener('click', listMedia);
  }

  async function uploadMedia(event) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('file');
    try {
      const url = await uploadImage(file, 'library');
      notify('Imagen subida. URL copiada al portapapeles si el navegador lo permite.', 'success');
      try { await navigator.clipboard.writeText(url); } catch {}
      await listMedia();
    } catch (error) {
      notify(error.message, 'danger');
    }
  }

  async function listMedia() {
    const root = $('#mediaList');
    root.innerHTML = '<div class="dd-empty">Cargando…</div>';
    const { data, error } = await client.storage.from(DD.cfg.STORAGE_BUCKET || 'media').list('library', { limit: 50, sortBy: { column: 'created_at', order: 'desc' } });
    if (error) return root.innerHTML = `<div class="alert alert-danger">${escapeHtml(error.message)}</div>`;
    if (!data?.length) return root.innerHTML = '<div class="dd-empty">No hay imágenes en /library.</div>';
    root.innerHTML = `<div class="list-group">${data.map(file => {
      const path = `library/${file.name}`;
      const { data: urlData } = client.storage.from(DD.cfg.STORAGE_BUCKET || 'media').getPublicUrl(path);
      return `<div class="list-group-item d-flex gap-3 align-items-center"><img class="media-thumb" src="${urlData.publicUrl}" alt=""><div class="flex-grow-1"><strong>${escapeHtml(file.name)}</strong><div class="mini-muted">${escapeHtml(urlData.publicUrl)}</div></div><button class="btn btn-sm btn-outline-secondary" data-copy-url="${escapeHtml(urlData.publicUrl)}">Copiar URL</button></div>`;
    }).join('')}</div>`;
    $$('[data-copy-url]').forEach(btn => btn.addEventListener('click', async () => { await navigator.clipboard.writeText(btn.dataset.copyUrl); notify('URL copiada.', 'success'); }));
  }

  function bindCommonActions(root = document) {
    root.querySelectorAll('[data-action="new-article"]').forEach(btn => btn.addEventListener('click', () => { state.editingArticle = null; showView('editor'); }));
    root.querySelectorAll('[data-view-target]').forEach(btn => btn.addEventListener('click', () => showView(btn.dataset.viewTarget)));
    root.querySelectorAll('[data-edit-article]').forEach(btn => btn.addEventListener('click', () => loadArticleForEdit(btn.dataset.editArticle).catch(err => notify(err.message, 'danger'))));
    root.querySelectorAll('[data-publish-article]').forEach(btn => btn.addEventListener('click', () => publishArticle(btn.dataset.publishArticle).catch(err => notify(err.message, 'danger'))));
    root.querySelectorAll('[data-delete-article]').forEach(btn => btn.addEventListener('click', () => deleteArticle(btn.dataset.deleteArticle).catch(err => notify(err.message, 'danger'))));
  }

  async function boot() {
    if (!ensureConfigured()) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      $('#adminLogin').classList.remove('hidden');
      $('#adminApp').classList.add('hidden');
      return;
    }
    $('#adminLogin').classList.add('hidden');
    $('#adminApp').classList.remove('hidden');
    await loadCoreData();
    showView('dashboard');
  }

  $('#loginForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const btn = event.submitter;
    setBusy(btn, true, 'Ingresando…');
    try {
      const fd = new FormData(event.currentTarget);
      const { error } = await client.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
      if (error) throw error;
      await boot();
    } catch (error) {
      notify(error.message || 'No se pudo ingresar.', 'danger');
    } finally {
      setBusy(btn, false);
    }
  });

  $('#logoutBtn')?.addEventListener('click', async () => {
    await client.auth.signOut();
    location.reload();
  });

  $('#adminNav')?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-view]');
    if (!btn) return;
    showView(btn.dataset.view);
  });

  try { await boot(); }
  catch (error) {
    console.error(error);
    notify(error.message || 'Error inicializando admin.', 'danger');
  }
})();
