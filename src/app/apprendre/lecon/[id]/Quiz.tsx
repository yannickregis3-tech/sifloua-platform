"use client";

import { useRef, useState, useTransition } from "react";
import { submitQuiz } from "@/app/apprendre/actions";
import { difficultyLabels, type QuizQuestion, type QuizResult } from "@/lib/learning";

export function Quiz({ lessonId, questions, preview }: { lessonId: string; questions: QuizQuestion[]; preview: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const answered = questions.filter((question) => (answers[question.id] ?? []).length > 0).length;

  function choose(question: QuizQuestion, choiceId: string) {
    setAnswers((current) => {
      const picked = current[question.id] ?? [];
      const next = question.type !== "MULTIPLE_CHOICE" ? [choiceId]
        : picked.includes(choiceId) ? picked.filter((id) => id !== choiceId) : [...picked, choiceId];
      return { ...current, [question.id]: next };
    });
  }
  function submit() {
    setError("");
    startTransition(async () => {
      try {
        const response = await submitQuiz(lessonId, answers);
        if (response.result) {
          setResult(response.result);
          top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        } else setError(response.error ?? "La correction n’a pas abouti. Réessaie.");
      } catch {
        setError("Connexion interrompue. Tes réponses sont conservées, réessaie.");
      }
    });
  }
  function restart() {
    setAnswers({});
    setResult(null);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <div ref={top} className="quiz-top">
        <h2 id="quiz-title">Entraîne-toi</h2>
        {!result && <p>{questions.length} questions. Il faut 60 % de bonnes réponses pour terminer la leçon.</p>}
        {result && (
          <div role="status" className={result.passed ? "score good" : "score retry"}>
            <strong>{result.correct} / {result.total}</strong>
            <span>{preview ? "Aperçu : ce résultat n’est pas enregistré." : result.passed ? "Leçon terminée, bravo !" : "Relis le cours et les corrections, puis réessaie."}</span>
          </div>
        )}
      </div>
      {questions.map((question, number) => {
        const correction = result?.results[question.id];
        return (
          <fieldset key={question.id} className="question" disabled={Boolean(result) || pending}>
            <legend><small>Question {number + 1} · {difficultyLabels[question.difficulty] ?? question.difficulty}{question.type === "MULTIPLE_CHOICE" ? " · plusieurs réponses" : ""}</small>{question.prompt}</legend>
            {question.choices.map((choice) => {
              const picked = (answers[question.id] ?? []).includes(choice.id);
              const good = correction?.correctIds.includes(choice.id) ?? false;
              const state = correction ? (good ? " good" : picked ? " bad" : "") : picked ? " picked" : "";
              return (
                <label key={choice.id} className={`choice${state}`}>
                  <input type={question.type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"} name={question.id} checked={picked} onChange={() => choose(question, choice.id)} />
                  <span>{choice.text}</span>
                  {correction && good && <b>Bonne réponse</b>}
                  {correction && !good && picked && <b>Ta réponse</b>}
                </label>
              );
            })}
            {correction?.explanation && <p className="explanation">{correction.explanation}</p>}
          </fieldset>
        );
      })}
      {error && <p role="alert" className="form-error">{error}</p>}
      {result
        ? <button type="button" className="btn secondary" onClick={restart}>Recommencer le QCM</button>
        : <button type="button" className="btn primary" disabled={pending || answered < questions.length} onClick={submit}>
            {pending ? "Correction…" : answered < questions.length ? `${answered} / ${questions.length} réponses` : "Voir ma correction"}
          </button>}
    </section>
  );
}
