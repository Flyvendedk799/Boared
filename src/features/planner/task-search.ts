/** Search only the fields supplied by the current view, including client-safe projections. */
export function taskTextMatch(
  task: {
    questions?: readonly { body: string; answer?: string | null }[];
    features?: readonly { text: string }[];
    steps?: readonly { text: string }[];
  },
  summary: string | null | undefined,
  term: string,
) {
  if (!term) return;
  const matches = (text?: string | null) => text?.toLowerCase().includes(term);
  if (matches(summary)) return summary;
  for (const question of task.questions ?? []) {
    if (matches(question.body)) return question.body;
    if (matches(question.answer)) return question.answer;
  }
  return (
    task.features?.find((feature) => matches(feature.text))?.text ??
    task.steps?.find((step) => matches(step.text))?.text
  );
}
