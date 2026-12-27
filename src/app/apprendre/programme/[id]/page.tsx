import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnHeader } from "@/components/LearnHeader";
import { isUuid, type ProgressRow } from "@/lib/learning";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type ProgramRow = { id: string; title: string; description: string | null; class_id: string; classes: { name: string } | null };
type ChapterRow = { id: string; title: string; description: string | null; lessons: { id: string; title: string; summary: string | null; sort_order: number; status: string }[] };

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data: { user } }, { data: program, error }, { data: chapterRows }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("programs").select("id,title,description,class_id,classes(name)").eq("id", id).maybeSingle<ProgramRow>(),
    supabase.from("modules").select("id,title,description,lessons(id,title,summary,sort_order,status)").eq("program_id", id).order("sort_order").returns<ChapterRow[]>(),
  ]);
  if (error) throw new Error("Programme indisponible");
  if (!program) notFound();

  const chapters = (chapterRows ?? []).map((chapter) => ({ ...chapter, lessons: [...chapter.lessons].sort((a, b) => a.sort_order - b.sort_order) })).filter((chapter) => chapter.lessons.length > 0);
  const lessons = chapters.flatMap((chapter) => chapter.lessons);
  const { data: progressRows } = user && lessons.length
    ? await supabase.from("progress").select("lesson_id,status,completion_percent").eq("learner_id", user.id).in("lesson_id", lessons.map((lesson) => lesson.id)).returns<ProgressRow[]>()
    : { data: [] as ProgressRow[] };
  const progress = new Map((progressRows ?? []).map((row) => [row.lesson_id, row.status]));
  const done = lessons.filter((lesson) => progress.get(lesson.id) === "COMPLETED").length;
  const resume = lessons.find((lesson) => progress.get(lesson.id) !== "COMPLETED");

  return (
    <>
      <LearnHeader signedIn={Boolean(user)} next={`/apprendre/programme/${id}`} />
      <main className="shell reading">
        <Link className="back" href={`/apprendre/classe/${program.class_id}`}>← {program.classes?.name ?? "Classe"}</Link>
        <h1>{program.title}</h1>
        {program.description && <p className="lead">{program.description}</p>}
        {user && lessons.length > 0 && (
          <div className="progress-summary">
            <p><strong>{done} leçon{done > 1 ? "s" : ""} terminée{done > 1 ? "s" : ""}</strong> sur {lessons.length}</p>
            <progress value={done} max={lessons.length} aria-label="Progression dans le programme" />
            {resume && <Link className="btn primary" href={`/apprendre/lecon/${resume.id}`}>{progress.size > 0 ? "Continuer" : "Commencer"}</Link>}
          </div>
        )}
        {chapters.length === 0 && <p className="lead">Les leçons de ce programme arrivent bientôt.</p>}
        {chapters.map((chapter) => (
          <section key={chapter.id} className="chapter">
            <h2>{chapter.title}</h2>
            {chapter.description && <p>{chapter.description}</p>}
            <ol className="lesson-list">
              {chapter.lessons.map((lesson) => {
                const status = progress.get(lesson.id);
                return (
                  <li key={lesson.id}>
                    <Link href={`/apprendre/lecon/${lesson.id}`}>
                      <span><strong>{lesson.title}</strong>{lesson.summary && <small>{lesson.summary}</small>}</span>
                      {lesson.status !== "PUBLISHED" ? <em>Brouillon</em> : status === "COMPLETED" ? <em className="done">Terminée</em> : status ? <em>En cours</em> : null}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </main>
    </>
  );
}
