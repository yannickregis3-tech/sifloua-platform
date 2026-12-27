import Link from "next/link";
import { signOut } from "@/app/apprendre/actions";

export function LearnHeader({ signedIn, next }: { signedIn: boolean; next: string }) {
  return (
    <header className="shell nav">
      <Link className="brand" href="/"><span className="mark">S</span><span>SIFLOUA<span className="orange">.</span></span></Link>
      {signedIn
        ? <form action={signOut}><button className="btn secondary">Se déconnecter</button></form>
        : <Link className="btn secondary" href={`/connexion?next=${encodeURIComponent(next)}`}>Se connecter</Link>}
    </header>
  );
}
