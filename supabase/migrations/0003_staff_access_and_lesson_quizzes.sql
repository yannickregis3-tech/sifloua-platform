-- Staff write access, learner quiz grading and server-controlled progress.

-- 1. Role helpers (security definer: they read profiles without depending on its policies).
create or replace function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid())
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() in ('SUPER_ADMIN','ADMIN'), false)
$$;
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() in ('SUPER_ADMIN','ADMIN','FORMATEUR'), false)
$$;
-- A lesson is public only when its chapter and programme are published too.
create or replace function private.lesson_is_public(p_lesson uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.programs p on p.id = m.program_id
    where l.id = p_lesson and l.status = 'PUBLISHED' and m.status = 'PUBLISHED' and p.status = 'PUBLISHED')
$$;
revoke all on all functions in schema private from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.my_role(), private.is_admin(), private.is_staff(), private.lesson_is_public(uuid) to anon, authenticated;

-- 2. School structure: managed by the teaching team.
--    The curriculum_* policies were created directly in the hosted database and never
--    committed; they are replaced here so that the repository describes the real rules.
do $$ declare r record; t text; begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' and policyname like 'curriculum\_%' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
  foreach t in array array['academic_levels','classes','tracks','subjects'] loop
    execute format('drop policy if exists %I on public.%I', t||'_staff_all', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()))', t||'_staff_all', t);
  end loop;
end $$;

-- 3. Content: staff read everything; administrators write everything;
--    trainers only create or edit work that has not been validated yet.
do $$ declare t text; begin
  foreach t in array array['programs','modules','lessons','questions','exams'] loop
    execute format('drop policy if exists %I on public.%I', t||'_staff_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_admin_all', t);
    execute format('drop policy if exists %I on public.%I', t||'_trainer_insert', t);
    execute format('drop policy if exists %I on public.%I', t||'_trainer_update', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_staff()))', t||'_staff_read', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t||'_admin_all', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_staff()) and status in (''DRAFT'',''SUBMITTED''))', t||'_trainer_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.is_staff()) and status in (''DRAFT'',''SUBMITTED'',''REJECTED'')) with check ((select private.is_staff()) and status in (''DRAFT'',''SUBMITTED''))', t||'_trainer_update', t);
  end loop;
end $$;

drop policy if exists "question_answers_staff_read" on public.question_answers;
create policy "question_answers_staff_read" on public.question_answers for select to authenticated using ((select private.is_staff()));
drop policy if exists "question_answers_admin_all" on public.question_answers;
create policy "question_answers_admin_all" on public.question_answers for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "question_answers_trainer_insert" on public.question_answers;
create policy "question_answers_trainer_insert" on public.question_answers for insert to authenticated
with check ((select private.is_staff()) and exists(select 1 from public.questions q where q.id = question_id and q.status in ('DRAFT','SUBMITTED')));

drop policy if exists "resources_staff_read" on public.resources;
create policy "resources_staff_read" on public.resources for select to authenticated using ((select private.is_staff()));
drop policy if exists "resources_admin_all" on public.resources;
create policy "resources_admin_all" on public.resources for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "exam_questions_staff_read" on public.exam_questions;
create policy "exam_questions_staff_read" on public.exam_questions for select to authenticated using ((select private.is_staff()));
drop policy if exists "exam_questions_admin_all" on public.exam_questions;
create policy "exam_questions_admin_all" on public.exam_questions for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- 4. Learners: a published lesson needs a published chapter and programme.
drop policy if exists "lessons_read_published" on public.lessons;
create policy "lessons_read_published" on public.lessons for select to anon, authenticated using (status = 'PUBLISHED' and private.lesson_is_public(id));
drop policy if exists "resources_read_published" on public.resources;
create policy "resources_read_published" on public.resources for select to anon, authenticated using (private.lesson_is_public(lesson_id));
-- Questions carry the explanation of the answer, so learners go through get_lesson_quiz instead.
drop policy if exists "questions_read_published" on public.questions;

-- 5. A learner can open an exam attempt but never write a score.
drop policy if exists "attempts_insert_own" on public.exam_attempts;
create policy "attempts_insert_own" on public.exam_attempts for insert to authenticated with check (
  (select auth.uid()) = learner_id and score is null and submitted_at is null and status = 'IN_PROGRESS'
  and exists(select 1 from public.exams e where e.id = exam_id and e.status = 'PUBLISHED'));

-- 6. Progress is written by the functions below only.
drop policy if exists "progress_insert_own" on public.progress;
drop policy if exists "progress_update_own" on public.progress;

create table if not exists public.lesson_quiz_attempts(
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  correct_count integer not null check(correct_count >= 0),
  question_count integer not null check(question_count > 0 and correct_count <= question_count),
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now());
create index if not exists lesson_quiz_attempts_learner_idx on public.lesson_quiz_attempts(learner_id, lesson_id, created_at desc);
create index if not exists lesson_quiz_attempts_lesson_idx on public.lesson_quiz_attempts(lesson_id);
alter table public.lesson_quiz_attempts enable row level security;
drop policy if exists "quiz_attempts_read_own" on public.lesson_quiz_attempts;
create policy "quiz_attempts_read_own" on public.lesson_quiz_attempts for select to authenticated using ((select auth.uid()) = learner_id);
revoke all on public.lesson_quiz_attempts from anon, authenticated;
grant select on public.lesson_quiz_attempts to authenticated;

-- Questions and choices, without the correct answers.
create or replace function public.get_lesson_quiz(p_lesson_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_staff boolean := private.is_staff();
begin
  if (select auth.uid()) is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not (v_staff or private.lesson_is_public(p_lesson_id)) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'prompt', q.prompt, 'type', q.type, 'difficulty', q.difficulty,
      'choices', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'text', a.answer_text) order by a.sort_order, a.id), '[]'::jsonb)
                  from public.question_answers a where a.question_id = q.id))
      order by array_position(array['EASY','MEDIUM','HARD'], q.difficulty), q.created_at, q.id)
    from public.questions q
    where q.lesson_id = p_lesson_id and q.type <> 'SHORT_ANSWER' and (v_staff or q.status = 'PUBLISHED')), '[]'::jsonb);
end $$;

-- Grades the quiz. p_answers: {"question id": ["choice id", ...]}. Every question must be answered.
create or replace function public.submit_lesson_quiz(p_lesson_id uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_staff boolean := private.is_staff();
  v_results jsonb; v_total integer; v_correct integer; v_missing integer; v_passed boolean;
begin
  if v_user is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if not (v_staff or private.lesson_is_public(p_lesson_id)) then raise exception 'Leçon indisponible' using errcode = '42501'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'Réponses invalides' using errcode = '22023'; end if;

  with qs as (
    select q.id, q.explanation,
      case when jsonb_typeof(p_answers -> q.id::text) = 'array' then p_answers -> q.id::text else '[]'::jsonb end as picked,
      (select coalesce(array_agg(a.id::text order by a.id::text), '{}') from public.question_answers a where a.question_id = q.id and a.is_correct) as good
    from public.questions q
    where q.lesson_id = p_lesson_id and q.type <> 'SHORT_ANSWER' and (v_staff or q.status = 'PUBLISHED')
  ), graded as (
    select qs.*, (select coalesce(array_agg(distinct x order by x), '{}') from jsonb_array_elements_text(qs.picked) x) as sel from qs
  )
  select count(*), count(*) filter (where sel = good and good <> '{}'), count(*) filter (where sel = '{}'),
    jsonb_object_agg(id, jsonb_build_object('correct', sel = good and good <> '{}', 'correctIds', to_jsonb(good), 'explanation', explanation))
  into v_total, v_correct, v_missing, v_results from graded;

  if v_total = 0 then raise exception 'Aucune question' using errcode = '22023'; end if;
  if v_missing > 0 then raise exception 'Réponds à toutes les questions' using errcode = '22023'; end if;
  v_passed := v_correct * 100 >= v_total * 60;

  -- A staff preview of a draft must not leave a learner record.
  if private.lesson_is_public(p_lesson_id) then
    insert into public.lesson_quiz_attempts(learner_id, lesson_id, correct_count, question_count, answers)
    values (v_user, p_lesson_id, v_correct, v_total,
      (select coalesce(jsonb_object_agg(k, p_answers -> k), '{}'::jsonb) from jsonb_object_keys(v_results) k));
    insert into public.progress as pr (learner_id, lesson_id, status, completion_percent, last_opened_at, completed_at)
    values (v_user, p_lesson_id, case when v_passed then 'COMPLETED' else 'IN_PROGRESS' end, case when v_passed then 100 else 50 end, now(), case when v_passed then now() end)
    on conflict (learner_id, lesson_id) do update set
      status = case when pr.status = 'COMPLETED' then pr.status else excluded.status end,
      completion_percent = greatest(pr.completion_percent, excluded.completion_percent),
      last_opened_at = now(), completed_at = coalesce(pr.completed_at, excluded.completed_at);
  end if;
  return jsonb_build_object('correct', v_correct, 'total', v_total, 'passed', v_passed, 'results', v_results);
end $$;

-- Marks a published lesson as opened, or as finished when it has no quiz.
create or replace function public.track_lesson(p_lesson_id uuid, p_done boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_done boolean;
begin
  if v_user is null or not private.lesson_is_public(p_lesson_id) then return; end if;
  v_done := coalesce(p_done, false) and not exists(select 1 from public.questions q where q.lesson_id = p_lesson_id and q.status = 'PUBLISHED' and q.type <> 'SHORT_ANSWER');
  insert into public.progress as pr (learner_id, lesson_id, status, completion_percent, last_opened_at, completed_at)
  values (v_user, p_lesson_id, case when v_done then 'COMPLETED' else 'IN_PROGRESS' end, case when v_done then 100 else 10 end, now(), case when v_done then now() end)
  on conflict (learner_id, lesson_id) do update set
    status = case when pr.status = 'COMPLETED' then pr.status else excluded.status end,
    completion_percent = greatest(pr.completion_percent, excluded.completion_percent),
    last_opened_at = now(), completed_at = coalesce(pr.completed_at, excluded.completed_at);
end $$;

-- Changes a chapter with its lessons and questions atomically. Runs with the caller's own rights.
create or replace function public.set_module_status(p_module_id uuid, p_status public.content_status) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_expected integer; v_done integer;
begin
  if not private.is_admin() and p_status not in ('DRAFT','SUBMITTED') then raise exception 'Droits insuffisants' using errcode = '42501'; end if;
  update public.modules set status = p_status where id = p_module_id;
  if not found then raise exception 'Chapitre introuvable ou non modifiable' using errcode = '42501'; end if;
  select count(*) into v_expected from public.lessons where module_id = p_module_id;
  update public.lessons set status = p_status, updated_at = now(),
    published_at = case when p_status = 'PUBLISHED' then coalesce(published_at, now()) else published_at end
  where module_id = p_module_id;
  get diagnostics v_done = row_count;
  if v_done <> v_expected then raise exception 'Certaines leçons ne sont pas modifiables' using errcode = '42501'; end if;
  select count(*) into v_expected from public.questions q join public.lessons l on l.id = q.lesson_id where l.module_id = p_module_id;
  update public.questions q set status = p_status from public.lessons l where l.id = q.lesson_id and l.module_id = p_module_id;
  get diagnostics v_done = row_count;
  if v_done <> v_expected then raise exception 'Certaines questions ne sont pas modifiables' using errcode = '42501'; end if;
end $$;
revoke all on function public.set_module_status(uuid, public.content_status) from public, anon;
grant execute on function public.set_module_status(uuid, public.content_status) to authenticated;

revoke all on function public.get_lesson_quiz(uuid), public.submit_lesson_quiz(uuid, jsonb), public.track_lesson(uuid, boolean) from public, anon;
grant execute on function public.get_lesson_quiz(uuid), public.submit_lesson_quiz(uuid, jsonb), public.track_lesson(uuid, boolean) to authenticated;
