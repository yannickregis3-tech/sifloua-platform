"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isUuid, type QuizResult } from "@/lib/learning";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/apprendre");
}

export async function submitQuiz(lessonId: string, answers: Record<string, string[]>): Promise<{ result?: QuizResult; error?: string }> {
  if (!isUuid(lessonId)) return { error: "Leçon introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_lesson_quiz", { p_lesson_id: lessonId, p_answers: answers });
  if (error || !data) {
    if (error?.code === "42501") return { error: "Reconnecte-toi pour valider tes réponses." };
    if (error?.code === "22023") return { error: error.message };
    return { error: "La correction n’a pas abouti. Vérifie ta connexion et réessaie." };
  }
  revalidatePath("/apprendre", "layout");
  return { result: data as QuizResult };
}

export async function finishLesson(formData: FormData) {
  const lessonId = String(formData.get("lesson_id") ?? "");
  if (!isUuid(lessonId)) return;
  const supabase = await createClient();
  await supabase.rpc("track_lesson", { p_lesson_id: lessonId, p_done: true });
  revalidatePath("/apprendre", "layout");
}
