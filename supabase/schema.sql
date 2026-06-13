-- DestinoData / Blog profesional de inteligencia turística
-- Ejecutar completo en Supabase SQL Editor.
-- Luego completar assets/js/config.js con URL y anon key.

create extension if not exists pgcrypto;
create extension if not exists unaccent;

-- Enums
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'editor', 'author');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.article_status AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Perfiles de usuarios/autores
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Nuevo autor',
  slug text unique,
  title text default 'Especialista en turismo',
  bio text default '',
  avatar_url text,
  linkedin_url text,
  website_url text,
  role public.user_role not null default 'author',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Configuración general editable
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Categorías
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Etiquetas
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);

-- Artículos
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  excerpt text not null default '',
  content_markdown text not null default '',
  content_html text not null default '',
  cover_image_url text,
  category_id uuid references public.categories(id) on delete set null,
  author_id uuid references public.profiles(id) on delete set null,
  status public.article_status not null default 'draft',
  featured boolean not null default false,
  reading_time integer not null default 3,
  seo_title text,
  seo_description text,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.article_tags (
  article_id uuid not null references public.articles(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (article_id, tag_id)
);

-- Herramientas / Apps / visualizadores para portfolio
create table if not exists public.tools (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  type text not null default 'Visualizador',
  description text not null default '',
  url text,
  repository_url text,
  cover_image_url text,
  status text not null default 'published',
  featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Leads / contacto / newsletter simple
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text not null,
  message text,
  source text not null default 'website',
  created_at timestamptz not null default now()
);

-- Funciones auxiliares
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.make_slug(input text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(lower(unaccent(coalesce(input,''))), '[^a-z0-9]+', '-', 'g'))
$$;
-- Si unaccent no estuviera habilitado, se habilita abajo.


create or replace function public.current_user_role(uid uuid default auth.uid())
returns text
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((select role::text from public.profiles where id = uid and is_active = true), 'anonymous')
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.current_user_role(auth.uid()) = 'admin'
$$;

create or replace function public.can_edit_content(author uuid default null)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.current_user_role(auth.uid()) in ('admin','editor') or auth.uid() = author
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, slug, title, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), 'Nuevo autor'),
    lower(regexp_replace(coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), new.id::text), '[^a-zA-Z0-9]+', '-', 'g')),
    coalesce(new.raw_user_meta_data->>'title', 'Especialista en turismo'),
    coalesce((new.raw_user_meta_data->>'role')::public.user_role, 'author'::public.user_role)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Triggers updated_at
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

drop trigger if exists settings_updated_at on public.app_settings;
create trigger settings_updated_at before update on public.app_settings for each row execute function public.set_updated_at();

drop trigger if exists categories_updated_at on public.categories;
create trigger categories_updated_at before update on public.categories for each row execute function public.set_updated_at();

drop trigger if exists articles_updated_at on public.articles;
create trigger articles_updated_at before update on public.articles for each row execute function public.set_updated_at();

drop trigger if exists tools_updated_at on public.tools;
create trigger tools_updated_at before update on public.tools for each row execute function public.set_updated_at();

-- RLS
alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.categories enable row level security;
alter table public.tags enable row level security;
alter table public.articles enable row level security;
alter table public.article_tags enable row level security;
alter table public.tools enable row level security;
alter table public.leads enable row level security;

-- Borrar solo políticas de este proyecto si se re-ejecuta
DROP POLICY IF EXISTS "public read active profiles" ON public.profiles;
DROP POLICY IF EXISTS "admins update profiles" ON public.profiles;
DROP POLICY IF EXISTS "public read settings" ON public.app_settings;
DROP POLICY IF EXISTS "admins manage settings" ON public.app_settings;
DROP POLICY IF EXISTS "public read active categories" ON public.categories;
DROP POLICY IF EXISTS "editors manage categories" ON public.categories;
DROP POLICY IF EXISTS "public read tags" ON public.tags;
DROP POLICY IF EXISTS "editors manage tags" ON public.tags;
DROP POLICY IF EXISTS "public read published articles" ON public.articles;
DROP POLICY IF EXISTS "authors insert articles" ON public.articles;
DROP POLICY IF EXISTS "authors update own articles" ON public.articles;
DROP POLICY IF EXISTS "admins delete articles" ON public.articles;
DROP POLICY IF EXISTS "public read tags by published articles" ON public.article_tags;
DROP POLICY IF EXISTS "authors manage article tags" ON public.article_tags;
DROP POLICY IF EXISTS "public read published tools" ON public.tools;
DROP POLICY IF EXISTS "editors manage tools" ON public.tools;
DROP POLICY IF EXISTS "public insert leads" ON public.leads;
DROP POLICY IF EXISTS "admins read leads" ON public.leads;

-- Perfiles
create policy "public read active profiles" on public.profiles
for select using (is_active = true or id = auth.uid() or public.current_user_role() in ('admin','editor'));

create policy "admins update profiles" on public.profiles
for update using (public.is_admin()) with check (public.is_admin());

-- Settings
create policy "public read settings" on public.app_settings
for select using (true);

create policy "admins manage settings" on public.app_settings
for all using (public.is_admin()) with check (public.is_admin());

-- Categorías y etiquetas
create policy "public read active categories" on public.categories
for select using (is_active = true or public.current_user_role() in ('admin','editor','author'));

create policy "editors manage categories" on public.categories
for all using (public.current_user_role() in ('admin','editor')) with check (public.current_user_role() in ('admin','editor'));

create policy "public read tags" on public.tags
for select using (true);

create policy "editors manage tags" on public.tags
for all using (public.current_user_role() in ('admin','editor','author')) with check (public.current_user_role() in ('admin','editor','author'));

-- Artículos
create policy "public read published articles" on public.articles
for select using (status = 'published' or public.can_edit_content(author_id));

create policy "authors insert articles" on public.articles
for insert with check (public.current_user_role() in ('admin','editor') or author_id = auth.uid());

create policy "authors update own articles" on public.articles
for update using (public.can_edit_content(author_id)) with check (public.can_edit_content(author_id));

create policy "admins delete articles" on public.articles
for delete using (public.current_user_role() in ('admin','editor'));

create policy "public read tags by published articles" on public.article_tags
for select using (
  exists (select 1 from public.articles a where a.id = article_id and (a.status = 'published' or public.can_edit_content(a.author_id)))
);

create policy "authors manage article tags" on public.article_tags
for all using (
  exists (select 1 from public.articles a where a.id = article_id and public.can_edit_content(a.author_id))
) with check (
  exists (select 1 from public.articles a where a.id = article_id and public.can_edit_content(a.author_id))
);

-- Herramientas
create policy "public read published tools" on public.tools
for select using (status = 'published' or public.current_user_role() in ('admin','editor','author'));

create policy "editors manage tools" on public.tools
for all using (public.current_user_role() in ('admin','editor')) with check (public.current_user_role() in ('admin','editor'));

-- Leads: cualquiera inserta, solo admin lee
create policy "public insert leads" on public.leads
for insert with check (true);

create policy "admins read leads" on public.leads
for select using (public.is_admin());

-- Storage público para imágenes
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880;

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT policyname FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname like 'DestinoData%' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;

create policy "DestinoData public read media" on storage.objects
for select using (bucket_id = 'media');

create policy "DestinoData authenticated upload media" on storage.objects
for insert with check (bucket_id = 'media' and auth.role() = 'authenticated');

create policy "DestinoData authenticated update media" on storage.objects
for update using (bucket_id = 'media' and auth.role() = 'authenticated');

create policy "DestinoData editors delete media" on storage.objects
for delete using (bucket_id = 'media' and public.current_user_role() in ('admin','editor'));

-- Índices
create index if not exists idx_articles_status_published_at on public.articles(status, published_at desc);
create index if not exists idx_articles_category on public.articles(category_id);
create index if not exists idx_articles_author on public.articles(author_id);
create index if not exists idx_tools_status_sort on public.tools(status, sort_order);

-- Seed editable
insert into public.app_settings (key, value) values
('site', jsonb_build_object(
  'siteName','DestinoData',
  'tagline','Inteligencia turística aplicada',
  'heroTitle','Datos, análisis e inteligencia para pensar mejor el turismo',
  'heroSubtitle','Artículos, informes y herramientas para transformar información turística en decisiones concretas.',
  'primaryCta','Leer artículos',
  'secondaryCta','Ver herramientas',
  'aboutTitle','Sobre este espacio',
  'aboutText','Un laboratorio editorial y profesional sobre turismo, datos, observatorios, tableros, encuestas e inteligencia aplicada a destinos.',
  'contactEmail','tu-email@dominio.com',
  'linkedinUrl','',
  'footerText','Análisis turístico independiente, con foco en datos, gestión e innovación pública-privada.'
))
on conflict (key) do nothing;

insert into public.categories (name, slug, description, sort_order) values
('Inteligencia turística','inteligencia-turistica','Datos, observatorios y toma de decisiones para destinos.',1),
('Datos y tableros','datos-y-tableros','Visualización, indicadores y análisis de información turística.',2),
('Gestión de destinos','gestion-de-destinos','Estrategia, gobernanza y competitividad turística.',3),
('Herramientas','herramientas','Aplicaciones, encuestas y prototipos digitales aplicados al turismo.',4)
on conflict (slug) do nothing;

insert into public.tags (name, slug) values
('Turismo','turismo'),
('Datos','datos'),
('Observatorios','observatorios'),
('Indicadores','indicadores'),
('Destinos','destinos'),
('Supabase','supabase')
on conflict (slug) do nothing;

insert into public.tools (title, slug, type, description, url, featured, sort_order) values
('DestinoData Dashboard','destinodata-dashboard','Dashboard','Visualizador de indicadores turísticos por destino para comparar evolución, desempeño y tendencias.', 'https://sebastian-ed.github.io/tourism-dashboard/', true, 1),
('Encuestas para observatorios turísticos','encuestas-observatorios','Encuesta web','Sistema base para relevar información de actores turísticos y visualizar resultados.', '', false, 2)
on conflict (slug) do nothing;

insert into public.articles (title, slug, excerpt, content_markdown, content_html, status, featured, reading_time, published_at)
values (
  'Por qué la inteligencia turística necesita menos dashboards decorativos y más decisiones',
  'inteligencia-turistica-menos-dashboards-mas-decisiones',
  'Una introducción al enfoque editorial de este espacio: datos útiles, análisis riguroso y herramientas que ayuden a gestionar destinos.',
  '# Por qué la inteligencia turística necesita menos dashboards decorativos y más decisiones

La inteligencia turística no consiste en acumular gráficos. Consiste en convertir datos dispersos en criterios de acción.

Un buen sistema de análisis turístico debería responder tres preguntas concretas:

- Qué está pasando.
- Por qué puede estar pasando.
- Qué decisión conviene tomar ahora.

Este espacio nace para trabajar sobre esa intersección: turismo, datos, observatorios, visualización e innovación aplicada a destinos.

## Línea editorial

Se publicarán artículos, informes breves y prototipos sobre indicadores turísticos, gestión de destinos, demanda, oferta, encuestas, tableros y herramientas digitales.

La premisa es simple: menos humo, más evidencia.',
  '<h1>Por qué la inteligencia turística necesita menos dashboards decorativos y más decisiones</h1><p>La inteligencia turística no consiste en acumular gráficos. Consiste en convertir datos dispersos en criterios de acción.</p><p>Un buen sistema de análisis turístico debería responder tres preguntas concretas:</p><ul><li>Qué está pasando.</li><li>Por qué puede estar pasando.</li><li>Qué decisión conviene tomar ahora.</li></ul><p>Este espacio nace para trabajar sobre esa intersección: turismo, datos, observatorios, visualización e innovación aplicada a destinos.</p><h2>Línea editorial</h2><p>Se publicarán artículos, informes breves y prototipos sobre indicadores turísticos, gestión de destinos, demanda, oferta, encuestas, tableros y herramientas digitales.</p><p>La premisa es simple: menos humo, más evidencia.</p>',
  'published',
  true,
  4,
  now()
)
on conflict (slug) do nothing;
