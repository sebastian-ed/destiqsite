-- DestIQ · keep-alive para Supabase Free
-- ------------------------------------------------------------
-- Objetivo: generar actividad real y liviana en la Data API sin
-- insertar filas basura ni modificar datos de negocio.
--
-- Qué hace:
--   - cada 6 horas realiza un GET de lectura a app_settings
--   - usa la publishable/anon key (NO usar service_role)
--   - 4 lecturas diarias = tráfico mínimo y despreciable
--
-- Ejecutar UNA VEZ en Supabase > SQL Editor.
-- Si se vuelve a ejecutar, reemplaza el job anterior.

create extension if not exists pg_cron;
create extension if not exists pg_net;

DO $$
DECLARE
  existing_job_id bigint;
BEGIN
  SELECT jobid
    INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'destiq-keepalive'
  LIMIT 1;

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;
END $$;

SELECT cron.schedule(
  'destiq-keepalive',
  '23 */6 * * *',
  $job$
    SELECT net.http_get(
      url := 'https://aqtaybolgyqymtbxddsd.supabase.co/rest/v1/app_settings?select=key&key=eq.site&limit=1',
      headers := jsonb_build_object(
        'apikey', 'sb_publishable_kQhZK2gZOiz4oGSgfcXOSA_srt2PI9I',
        'Authorization', 'Bearer sb_publishable_kQhZK2gZOiz4oGSgfcXOSA_srt2PI9I'
      )
    ) AS request_id;
  $job$
);

-- Verificación rápida:
-- 1) comprobar que existe el job
select jobid, jobname, schedule, active
from cron.job
where jobname = 'destiq-keepalive';

-- 2) luego de que corra al menos una vez, ver ejecuciones del cron
-- select *
-- from cron.job_run_details
-- where jobid = (select jobid from cron.job where jobname = 'destiq-keepalive')
-- order by start_time desc
-- limit 20;

-- 3) ver requests HTTP recientes de pg_net (si la versión instalada expone esta vista/tabla)
-- select * from net._http_response order by created desc limit 20;
