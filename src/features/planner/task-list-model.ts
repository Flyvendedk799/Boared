import { questionCounts } from "@/lib/plan-fields";
import { plainTitle } from "@/lib/board-view";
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

export type ListSort = "plan" | "priority" | "title" | "questions";
export type GroupBy = "status" | "section" | "priority" | "assignee";

export function taskOwner(task: TaskWithAgent) {
  return (
    [
      task.assigned_user_id &&
        (task.assigned_user?.full_name?.trim() || task.assigned_user?.email || "Team member"),
      task.assigned_agent_id && (task.assigned_agent?.name || "Agent"),
    ]
      .filter(Boolean)
      .join(" · ") || "Unassigned"
  );
}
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
  sort: ListSort = "plan",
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
  } else if (by !== "assignee") {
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
      // A person and agent can share a task. Keep that pairing together so
      // each task appears exactly once in drawer navigation.
      const key =
        by === "assignee"
          ? [task.assigned_user_id, task.assigned_agent_id].join(":")
          : by === "section"
            ? section.id
            : task[by];
      if (by === "assignee" && !groups.has(key)) {
        groups.set(key, {
          id: key,
          label: taskOwner(task),
          dot: key === ":" ? "bg-muted-foreground" : "bg-info",
          rows: [],
        });
      }
      groups.get(key)?.rows.push({ task, section: section.title });
    }
  }
  const result = [...groups.values()].filter((group) => group.rows.length);
  if (by === "assignee")
    result.sort((a, b) => (a.id === ":" ? -1 : b.id === ":" ? 1 : a.label.localeCompare(b.label)));
  if (sort !== "plan") {
    for (const group of result) {
      group.rows.sort(({ task: a }, { task: b }) => {
        if (sort === "title")
          return plainTitle(a.title).localeCompare(plainTitle(b.title), undefined, {
            numeric: true,
          });
        if (sort === "priority")
          return TASK_PRIORITIES.indexOf(a.priority) - TASK_PRIORITIES.indexOf(b.priority);
        const first = questionCounts(a.questions);
        const second = questionCounts(b.questions);
        return second.blocking - first.blocking || second.open - first.open;
      });
    }
  }
  return result;
}
