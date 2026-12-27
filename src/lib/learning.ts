export type QuizChoice = { id: string; text: string };
export type QuizQuestion = { id: string; prompt: string; type: string; difficulty: string; choices: QuizChoice[] };
export type QuizResult = {
  correct: number;
  total: number;
  passed: boolean;
  results: Record<string, { correct: boolean; correctIds: string[]; explanation: string | null }>;
};
export type ProgressRow = { lesson_id: string; status: string; completion_percent: number };

export const difficultyLabels: Record<string, string> = { EASY: "Facile", MEDIUM: "Moyen", HARD: "Difficile" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => uuid.test(value);

export function lessonBody(content: unknown): string {
  if (typeof content === "object" && content !== null && "body" in content) return String(content.body ?? "");
  return "";
}
