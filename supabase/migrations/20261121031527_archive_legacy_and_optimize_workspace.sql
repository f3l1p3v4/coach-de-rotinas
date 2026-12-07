-- 1. Schema privado para arquivar tabelas legadas sem apagar dados históricos
CREATE SCHEMA IF NOT EXISTS legacy_archive;
REVOKE ALL ON SCHEMA legacy_archive FROM PUBLIC, anon, authenticated;

-- 2. Move tabelas legadas do schema público exposto para legacy_archive e revoga acesso público
DO $$
DECLARE
  legacy_table text;
BEGIN
  FOREACH legacy_table IN ARRAY ARRAY['tasks', 'task_templates', 'notes', 'task_history', 'focus_score'] LOOP
    IF to_regclass('public.' || legacy_table) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I SET SCHEMA legacy_archive', legacy_table);
    END IF;

    IF to_regclass('legacy_archive.' || legacy_table) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE legacy_archive.%I ENABLE ROW LEVEL SECURITY', legacy_table);
      EXECUTE format('REVOKE ALL ON TABLE legacy_archive.%I FROM PUBLIC, anon, authenticated', legacy_table);
    END IF;
  END LOOP;
END $$;

-- 3. Integridade extra em public.user_workspaces
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_workspaces'::regclass
      AND conname = 'user_workspaces_version_non_negative'
  ) THEN
    ALTER TABLE public.user_workspaces
      ADD CONSTRAINT user_workspaces_version_non_negative CHECK (version >= 0);
  END IF;
END $$;

-- 4. Otimiza open_workspace para evitar UPDATE / write amplification quando todos os defaults já existem
CREATE OR REPLACE FUNCTION public.open_workspace(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  workspace public.user_workspaces;
  defaults CONSTANT jsonb := '{
    "daily_tasks":[],"custom_task_templates":[],"coach_anotacoes":[],"daily_tasks_order":[],
    "coach_categories":[{"id":"musica","name":"Música","color":"#8b5cf6","icon":"music","appliesTo":"both"},{"id":"casa","name":"Casa","color":"#10b981","icon":"house","appliesTo":"both"}],
    "coach_profiles":[{"id":"pessoal","name":"Pessoal","icon":"user","color":"#10b981"},{"id":"trabalho","name":"Trabalho","icon":"briefcase","color":"#3b82f6"}],
    "google_calendar_events":[],"daily_task_history":{},"calendar_completed_map":{},"calendar_status_map":{},
    "calendar_hidden_ids":{},"calendar_priority_map":{},"focus_scores":{},"theme":"light","selected_planner_profile":"Trabalho"
  }'::jsonb;
  merged jsonb;
BEGIN
  IF p_user_id IS NULL OR auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Conta não autorizada' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO workspace FROM public.user_workspaces WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.user_workspaces(user_id, data)
    VALUES (p_user_id, defaults)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO STRICT workspace FROM public.user_workspaces WHERE user_id = p_user_id;
  END IF;

  merged := defaults || workspace.data;
  IF merged IS DISTINCT FROM workspace.data THEN
    UPDATE public.user_workspaces
    SET data = merged
    WHERE user_id = p_user_id
    RETURNING * INTO workspace;
  END IF;

  RETURN jsonb_build_object(
    'user_id', workspace.user_id,
    'data', workspace.data,
    'version', workspace.version
  );
END $$;

REVOKE ALL ON FUNCTION public.open_workspace(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_workspace(uuid, jsonb, bigint, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_workspace(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_workspace(uuid, jsonb, bigint, uuid) TO authenticated;

ANALYZE public.user_workspaces;