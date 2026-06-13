import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido' }), { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) throw new Error('Falta token de autorización.');

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerData, error: callerError } = await userClient.auth.getUser();
    if (callerError || !callerData.user) throw new Error('Sesión inválida.');

    const { data: callerProfile, error: profileError } = await adminClient
      .from('profiles')
      .select('role,is_active')
      .eq('id', callerData.user.id)
      .single();
    if (profileError) throw profileError;
    if (callerProfile.role !== 'admin' || !callerProfile.is_active) throw new Error('Solo administradores pueden crear usuarios.');

    const body = await req.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.display_name || '').trim();
    const role = ['admin', 'editor', 'author'].includes(body.role) ? body.role : 'author';
    const title = String(body.title || 'Especialista en turismo').trim();
    const bio = String(body.bio || '').trim();
    const slug = slugify(body.slug || displayName || email.split('@')[0]);

    if (!email || !email.includes('@')) throw new Error('Email inválido.');
    if (!displayName) throw new Error('El nombre visible es obligatorio.');
    if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName, title, role }
    });
    if (createError) throw createError;

    const { error: upsertError } = await adminClient.from('profiles').upsert({
      id: created.user.id,
      display_name: displayName,
      slug,
      title,
      bio,
      role,
      is_active: true
    });
    if (upsertError) throw upsertError;

    return new Response(JSON.stringify({ ok: true, user_id: created.user.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message || 'Error creando usuario' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
