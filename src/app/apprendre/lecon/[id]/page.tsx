import Link from "next/link";
import { notFound } from "next/navigation";
import { finishLesson } from "@/app/apprendre/actions";
import { LearnHeader } from "@/components/LearnHeader";
import { LessonContent } from "@/components/LessonContent";
import { isUuid, lessonBody, type QuizQuestion } from "@/lib/learning";
import { createClient } from "@/lib/supabase/server";
import { Quiz } from "./Quiz";

export const dynamic = "force-dynamic";
type LessonRow = { id: string; title: string; summary: string | null; content: unknown; status: string; module_id: string };
type ModuleRow = { id: string; title: string; program_id: string; status: string; programs: { title: string; status: string } | null };

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data: { user } }, { data: lesson, error }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("lessons").select("id,title,summary,content,status,module_id").eq("id", id).maybeSingle<LessonRow>(),
  ]);
  if (error) throw new Error("Leçon indisponible");
  if (!lesson) notFound();

  const [{ data: chapter }, { data: siblings }, quiz, { data: progress }] = await Promise.all([
    supabase.from("modules").select("id,title,program_id,status,programs(title,status)").eq("id", lesson.module_id).maybeSingle<ModuleRow>(),
    supabase.from("lessons").select("id,title").eq("module_id", lesson.module_id).order("sort_order"),
    user ? supabase.rpc("get_lesson_quiz", { p_lesson_id: id }) : Promise.resolve({ data: [], error: null }),
    user ? supabase.from("progress").select("status").eq("lesson_id", id).eq("learner_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const isPublic = lesson.status === "PUBLISHED" && chapter?.status === "PUBLISHED" && chapter.programs?.status === "PUBLISHED";
  if (user && isPublic) await supabase.rpc("track_lesson", { p_lesson_id: id });

  const questions = (quiz.data ?? []) as QuizQuestion[];
  const list = siblings ?? [];
  const position = list.findIndex((item) => item.id === id);
  const next = position >= 0 ? list[position + 1] : undefined;
  const done = progress?.status === "COMPLETED";

  return (
    <>
      <LearnHeader signedIn={Boolean(user)} next={`/apprendre/lecon/${id}`} />
      <main className="shell reading">
        {chapter && <Link className="back" href={`/apprendre/programme/${chapter.program_id}`}>← {chapter.programs?.title ?? "Programme"}</Link>}
        {!isPublic && <p className="draft-note">Aperçu réservé à l’équipe : cette leçon n’est pas encore visible par les élèves.</p>}
        <h1>{lesson.title}</h1>
        <p className="lead">{chapter?.title}{list.length > 1 && position >= 0 ? ` · leçon ${position + 1} sur ${list.length}` : ""}{done ? " · terminée" : ""}</p>
        <LessonContent body={lessonBody(lesson.content)} />

        {!user && (
          <aside className="card gate">
            <h2>Entraîne-toi sur cette leçon</h2>
            <p>Connecte-toi pour répondre au QCM, voir ta correction et garder ta progression.</p>
            <div className="actions"><Link className="btn primary" href={`/connexion?next=${encodeURIComponent(`/apprendre/lecon/${id}`)}`}>Se connecter</Link><Link className="btn secondary" href="/inscription">Créer un compte</Link></div>
          </aside>
        )}
        {user && quiz.error && <p role="alert" className="form-error">Le QCM n’a pas pu être chargé. Recharge la page.</p>}
        {user && questions.length > 0 && <Quiz key={id} lessonId={id} questions={questions} preview={!isPublic} />}
        {user && !quiz.error && questions.length === 0 && isPublic && !done && (
          <form action={finishLesson} className="actions"><input type="hidden" name="lesson_id" value={id} /><button className="btn primary">J’ai terminé cette leçon</button></form>
        )}
        {next && <Link className="next-lesson" href={`/apprendre/lecon/${next.id}`}><small>Leçon suivante</small><strong>{next.title}</strong></Link>}
      </main>
    </>
  );
}
