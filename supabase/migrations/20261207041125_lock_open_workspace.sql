-- Serialize a abertura da conta com save_workspace ao preencher defaults.
CREATE OR REPLACE FUNCTION public.open_workspace(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  SELECT * INTO workspace FROM public.user_workspaces WHERE user_id = p_user_id FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.user_workspaces(user_id, data)
    VALUES (p_user_id, defaults)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO STRICT workspace FROM public.user_workspaces WHERE user_id = p_user_id FOR UPDATE;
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
END $function$
;
