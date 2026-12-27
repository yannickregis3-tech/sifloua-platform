import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnHeader } from "@/components/LearnHeader";
import { isUuid } from "@/lib/learning";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type ProgramRow = { id: string; title: string; status: string; subjects: { name: string } | null; tracks: { name: string } | null };

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data: { user } }, { data: schoolClass, error }, { data: programs }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("classes").select("id,name").eq("id", id).maybeSingle(),
    supabase.from("programs").select("id,title,status,subjects(name),tracks(name)").eq("class_id", id).order("title").returns<ProgramRow[]>(),
  ]);
  if (error) throw new Error("Classe indisponible");
  if (!schoolClass) notFound();
  return (
    <>
      <LearnHeader signedIn={Boolean(user)} next={`/apprendre/classe/${id}`} />
      <main className="shell reading">
        <Link className="back" href="/apprendre">← Toutes les classes</Link>
        <h1>{schoolClass.name}</h1>
        {(programs ?? []).length === 0
          ? <p className="lead">Les cours de cette classe arrivent bientôt.</p>
          : <><p className="lead">Choisis une matière.</p>
            <ul className="lesson-list">
              {(programs ?? []).map((program) => (
                <li key={program.id}><Link href={`/apprendre/programme/${program.id}`}>
                  <span><strong>{program.subjects?.name ?? program.title}</strong>{program.tracks && <small>{program.tracks.name}</small>}</span>
                  {program.status !== "PUBLISHED" && <em>Brouillon</em>}
                </Link></li>
              ))}
            </ul></>}
      </main>
    </>
  );
}
