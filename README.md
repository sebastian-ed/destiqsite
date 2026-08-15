# DestinoData — Web editorial de inteligencia turística

Web profesional tipo blog + portfolio para publicar artículos, informes y herramientas sobre turismo, datos, inteligencia turística, observatorios, tableros y análisis de destinos.

Pensada para deploy estático en **GitHub Pages** y backend en **Supabase**.

## Qué incluye

- Sitio público responsive.
- Home editorial con hero, artículo destacado, archivo de artículos, buscador, filtros por categoría y portfolio de herramientas.
- Página individual de artículo con SEO básico dinámico.
- Panel admin con login Supabase.
- Gestión de artículos: crear, editar, publicar, archivar, destacar, eliminar.
- Editor Markdown con preview.
- Subida de imágenes a Supabase Storage.
- Gestión de categorías y etiquetas.
- Gestión de herramientas / apps / visualizadores.
- Gestión de autores y perfiles.
- Creación de usuarios desde el admin mediante Edge Function segura.
- Configuración general editable: nombre, tagline, hero, sobre mí, contacto y footer.
- Tabla de leads/contactos.
- Diseño sobrio, durable y sin estética de moda pasajera.

## Estructura

```txt
/
├── index.html
├── article.html
├── admin.html
├── robots.txt
├── sitemap.xml
├── assets/
│   ├── css/styles.css
│   └── js/
│       ├── config.js
│       ├── db.js
│       ├── public.js
│       ├── article.js
│       └── admin.js
└── supabase/
    ├── schema.sql
    └── functions/create-user/index.ts
```

## Instalación rápida

### 1. Crear proyecto en Supabase

Crear un proyecto nuevo en Supabase.

### 2. Ejecutar el esquema SQL

Ir a:

**Supabase → SQL Editor → New query**

Pegar y ejecutar completo el archivo:

```txt
supabase/schema.sql
```

Esto crea tablas, roles, políticas RLS, storage bucket `media`, categorías iniciales, etiquetas iniciales, herramientas iniciales y un artículo de ejemplo.

### 3. Crear el primer usuario administrador

Como todavía no existe un admin, crealo manualmente en:

**Supabase → Authentication → Users → Add user**

Después, en SQL Editor, ejecutá:

```sql
update public.profiles
set role = 'admin', display_name = 'Tu Nombre', title = 'Lic. en Turismo'
where id = (
  select id from auth.users where email = 'TU_EMAIL@DOMINIO.COM'
);
```

Reemplazá el email por el que creaste.

### 4. Completar configuración del frontend

Editar:

```txt
assets/js/config.js
```

Reemplazar:

```js
window.DD_CONFIG = {
  SUPABASE_URL: 'https://TU-PROYECTO.supabase.co',
  SUPABASE_ANON_KEY: 'TU_ANON_KEY',
  STORAGE_BUCKET: 'media',
  SITE_BASE_URL: '',
};
```

Los datos salen de:

**Supabase → Project Settings → API**

Usar:

- Project URL
- anon public key

No usar nunca la service role key en el frontend.

### 5. Desplegar Edge Function para crear usuarios desde el admin

Desde una terminal con Supabase CLI instalado:

```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase functions deploy create-user
```

La función usa variables internas de Supabase:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Supabase las provee automáticamente en Edge Functions del proyecto.

### 6. Subir a GitHub Pages

Subir todos los archivos del proyecto al repositorio.

En GitHub:

**Settings → Pages → Deploy from branch → main → /root**

La web queda disponible en la URL de GitHub Pages.

## Uso del panel admin

Entrar en:

```txt
/admin.html
```

Funciones principales:

- **Dashboard:** resumen editorial.
- **Artículos:** listado, edición, publicación y eliminación.
- **Nuevo artículo:** editor Markdown + preview + imagen + SEO.
- **Categorías y etiquetas:** arquitectura editorial.
- **Herramientas:** portfolio de dashboards, encuestas, visualizadores y apps.
- **Autores y usuarios:** perfiles públicos y creación de usuarios.
- **Configuración:** identidad, copy principal y contacto.
- **Media:** carga y copia de URLs de imágenes.

## Roles

- `admin`: controla todo, usuarios incluidos.
- `editor`: gestiona contenido, categorías, etiquetas y herramientas.
- `author`: escribe y edita sus propios artículos.

## Nota estratégica sobre SEO

GitHub Pages + Supabase es una arquitectura barata, flexible y suficiente para una primera etapa. El límite: los artículos se cargan del lado del cliente con JavaScript. Google suele renderizar JS, pero no es tan sólido como una web generada estáticamente.

Cuando el proyecto tenga tracción real, el siguiente upgrade natural sería migrar a Astro, Next.js o un generador estático que publique cada artículo como HTML real. No hace falta ahora; sería sobrediseñar antes de validar la línea editorial.

## Recomendación editorial inicial

Publicar una vez por semana con líneas fijas:

1. Indicador turístico explicado.
2. Análisis de destino.
3. Herramienta o prototipo propio.
4. Opinión técnica sobre gestión turística basada en datos.

La clave comercial no es publicar mucho. Es publicar con consistencia, criterio y evidencia.

---

## Actualización visual 2026

Se incorporó una nueva capa visual en `assets/css/styles.css` sin cambiar la lógica de datos ni los flujos existentes. La interfaz mantiene Bootstrap 5.3 y conserva los mismos IDs, formularios, filtros, panel administrativo y scripts JavaScript.

Cambios principales:

- identidad azul marino / azul institucional;
- hero oscuro con mayor jerarquía editorial;
- franja de métricas inspirada en un observatorio de datos;
- tipografía sans-serif más limpia;
- cards, filtros y formularios con menor ruido visual;
- footer institucional oscuro;
- mejoras responsive específicas para tablet y celular;
- actualización visual también aplicada al admin sin modificar sus funciones.

## Keep-alive de Supabase Free

Se agregó `supabase/keepalive.sql`.

La solución elegida **no crea registros diarios ni ensucia las tablas**. En cambio, programa con Supabase Cron una lectura HTTP muy pequeña contra la Data API cuatro veces al día. Es una alternativa más limpia porque genera una solicitud real a la base y no mezcla datos técnicos con información editorial.

### Activación

1. Abrir el proyecto en Supabase.
2. Ir a **SQL Editor**.
3. Ejecutar completo `supabase/keepalive.sql` una sola vez.
4. Verificar que aparezca el job `destiq-keepalive`.

El script utiliza solamente la `publishable/anon key`, que ya es pública en el frontend. **Nunca reemplazarla por la `service_role` key.**

> Importante: en el plan Free, Supabase conserva el criterio de pausado por baja actividad. Este keep-alive está diseñado para generar actividad periódica, pero la única garantía contractual de que un proyecto no se pause es utilizar un plan pago.
