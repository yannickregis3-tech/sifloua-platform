import Link from "next/link";
import { LearnHeader } from "@/components/LearnHeader";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type LevelRow = { id: string; name: string; classes: { id: string; name: string; sort_order: number; programs: { id: string }[] }[] };

export default async function Learn() {
  let levels: LevelRow[] = [];
  let signedIn = false;
  let failed = false;
  try {
    const supabase = await createClient();
    const [{ data: { user } }, { data, error }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("academic_levels").select("id,name,classes(id,name,sort_order,programs(id))").eq("is_active", true).order("sort_order").returns<LevelRow[]>(),
    ]);
    signedIn = Boolean(user);
    failed = Boolean(error);
    levels = (data ?? []).filter((level) => level.classes.length > 0);
  } catch {
    failed = true;
  }
  return (
    <>
      <LearnHeader signedIn={signedIn} next="/apprendre" />
      <main className="shell reading">
        <h1>Choisis ta classe</h1>
        {failed && <p role="alert" className="form-error">Les classes n’ont pas pu être chargées. Recharge la page dans un instant.</p>}
        {!failed && levels.length === 0 && <p className="lead">Les premiers parcours arrivent bientôt.</p>}
        {levels.map((level) => (
          <section key={level.id} className="chapter">
            <h2>{level.name}</h2>
            <ul className="class-grid">
              {[...level.classes].sort((a, b) => a.sort_order - b.sort_order).map((item) => (
                <li key={item.id}>{item.programs.length > 0
                  ? <Link href={`/apprendre/classe/${item.id}`}><strong>{item.name}</strong><small>Cours disponibles</small></Link>
                  : <span><strong>{item.name}</strong><small>Bientôt</small></span>}</li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
