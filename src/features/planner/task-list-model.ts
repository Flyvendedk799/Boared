import type { PlanWithSections, TaskWithAgent } from "@/data";
import {
  matchesFilters,
  sortedTasks,
  STATUS_STYLE,
  PRIORITY_STYLE,
  TASK_PRIORITIES,
  sectionColor,
  type TaskFilters,
} from "./plan-model";

export type GroupBy = "status" | "section" | "priority";
export type TaskGroup = {
  id: string;
  label: string;
  color?: string;
  dot?: string;
  rows: { task: TaskWithAgent; section: string }[];
};

export function taskGroups(
  plan: PlanWithSections,
  filters: TaskFilters,
  meId: string | null,
  by: GroupBy,
) {
  const groups = new Map<string, TaskGroup>();
  if (by === "section") {
    plan.sections.forEach((section, index) =>
      groups.set(section.id, {
        id: section.id,
        label: section.title,
        color: sectionColor(section.color, index),
        rows: [],
      }),
    );
  } else {
    // Surface impediments and decisions first, and keep completed work at the end.
    const keys =
      by === "priority"
        ? TASK_PRIORITIES
        : ([
            "blocked",
            "in_review",
            "in_progress",
            "claimed",
            "available",
            "backlog",
            "done",
          ] as const);
    for (const id of keys) {
      const { label, dot } = { ...STATUS_STYLE, ...PRIORITY_STYLE }[id];
      groups.set(id, { id, label, dot, rows: [] });
    }
  }
  for (const section of plan.sections) {
    for (const task of sortedTasks(section.tasks ?? [])) {
      if (!matchesFilters(task, filters, meId, section.tags ?? [])) continue;
      const key = by === "section" ? section.id : task[by];
      groups.get(key)?.rows.push({ task, section: section.title });
    }
  }
  return [...groups.values()].filter((group) => group.rows.length);
}
