import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, ProgressBar, StatusPill } from "@/components/app-shell";
import { QueryState } from "@/components/query-state";
import { useAuth } from "@/components/auth-provider";
import { useServerAction } from "@/lib/use-server-action";
import { Search } from "lucide-react";
import { usePortalText } from "@/hooks/use-portal-language";
import { planStatusDa } from "@/lib/plan-client-view";
import { CardActionsMenu } from "@/components/card-actions-menu";
import { ClientVisibilityBadge } from "@/features/planner/client-visibility";
import { CopyIdButton } from "@/features/planner/copy-id-button";
import { PlanDeleteDialog } from "@/features/planner/plan-delete-dialog";
import { qk } from "@/data/keys";
import { PLAN_STATUS_LABEL } from "@/data/enums";
import { planListQuery } from "@/data/planner";
import { projectListQuery } from "@/data/projects";
import { createPlan, updatePlan } from "@/lib/planner.functions";
import { pluralize } from "@/features/planner/plan-model";
import { cn } from "@/lib/utils";
import type { PlanListItem, PlanStatus } from "@/data";

const plannerSearchSchema = z.object({
  project: z.string().uuid().optional(),
  create: z.coerce.boolean().optional(),
});

type PlannerSearch = z.infer<typeof plannerSearchSchema>;

export const Route = createFileRoute("/app/planner/")({
  validateSearch: plannerSearchSchema,
  component: PlannerIndexPage,
});

/** Same tones the status pill uses everywhere: active is the live one. */
const PLAN_TONE = {
  draft: "default",
  active: "info",
  paused: "warning",
  completed: "success",
  archived: "default",
} as const satisfies Record<PlanStatus, "default" | "info" | "warning" | "success">;

function completion(plan: PlanListItem) {
  return plan.task_count ? ((plan.done_task_count ?? 0) / plan.task_count) * 100 : 0;
}

function PlannerIndexPage() {
  const t = usePortalText();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const navigate = useNavigate({ from: Route.fullPath });
  const { project: filterProjectId, create: openCreate } = Route.useSearch();
  const { workspaceId, isAdmin } = useAuth();
  const plans = useQuery(planListQuery(workspaceId, filterProjectId));
  const projects = useQuery(projectListQuery(workspaceId));
  const [isCreating, setIsCreating] = useState(Boolean(openCreate));
  const [planView, setPlanView] = useState<"open" | "all">("open");
  const [deleting, setDeleting] = useState<PlanListItem | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState(filterProjectId ?? "");

  useEffect(() => {
    if (openCreate && isAdmin) {
      setIsCreating(true);
      setProjectId(filterProjectId ?? "");
    }
  }, [openCreate, filterProjectId, isAdmin]);

  useEffect(() => {
    if (filterProjectId) setProjectId(filterProjectId);
  }, [filterProjectId]);

  const projectById = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects.data ?? []) {
      map.set(project.id, project.title);
    }
    return map;
  }, [projects.data]);

  const filterProjectName = filterProjectId
    ? (projectById.get(filterProjectId) ?? "project")
    : null;

  const create = useServerAction(useServerFn(createPlan), {
    label: "plans.create",
    success: "Plan created",
    invalidate: [qk.plans()],
    onSuccess: (result) => {
      setIsCreating(false);
      setTitle("");
      setDescription("");
      setProjectId("");
      void navigate({
        to: "/app/planner/$planId",
        params: { planId: result.id },
        search: {},
      });
    },
  });

  const setStatus = useServerAction(useServerFn(updatePlan), {
    label: "plans.update",
    invalidate: [qk.plans()],
  });
  const changeStatus = (planId: string, status: "archived" | "paused") =>
    setStatus
      .run({ planId, status })
      .then(() =>
        toast.success(status === "archived" ? "Plan archived" : "Plan restored as paused"),
      )
      .catch(() => {
        // The action already told the user why.
      });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !workspaceId) return;
    create.fire({
      title: title.trim(),
      description,
      projectId: projectId || undefined,
      workspaceId,
    });
  };

  const closeCreate = (open: boolean) => {
    setIsCreating(open);
    if (!open && openCreate) {
      void navigate({
        search: (prev: PlannerSearch) => ({ ...prev, create: undefined }),
        replace: true,
      });
    }
  };

  const allRows = plans.data?.plans ?? [];
  const scoped =
    planView === "all"
      ? allRows
      : allRows.filter((plan) => plan.status !== "completed" && plan.status !== "archived");
  const projectName = (plan: PlanListItem) =>
    plan.project?.title ?? (plan.project_id ? projectById.get(plan.project_id) : null);
  const query = search.trim().toLocaleLowerCase();
  const rows = scoped.filter((plan) =>
    [plan.title, projectName(plan)].some((value) => value?.toLocaleLowerCase().includes(query)),
  );
  // Filtering copies the server's most recently updated order without altering the query cache.
  if (sort === "name") rows.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "progress") rows.sort((a, b) => completion(b) - completion(a));
  const resultCount = t(
    pluralize(rows.length, "plan"),
    rows.length + (rows.length === 1 ? " plan" : " planer"),
  );
  const setProjectFilter = (project: string | undefined) =>
    void navigate({ search: (prev: PlannerSearch) => ({ ...prev, project }) });

  return (
    <>
      <PageHeader
        title={isAdmin ? "AI Planner" : t("Plans", "Planer")}
        description={
          <span role="status">
            {filterProjectName ? resultCount + " · " + filterProjectName : resultCount}
          </span>
        }
        action={
          <>
            <div
              role="group"
              aria-label={t("Plan status view", "Planstatus")}
              className="flex gap-1"
            >
              <Button
                aria-pressed={planView === "open"}
                variant={planView === "open" ? "default" : "outline"}
                onClick={() => setPlanView("open")}
              >
                {t("Open", "Åbne")}
              </Button>
              <Button
                aria-pressed={planView === "all"}
                variant={planView === "all" ? "default" : "outline"}
                onClick={() => setPlanView("all")}
              >
                {t("All", "Alle")}
              </Button>
            </div>
            {isAdmin ? <Button onClick={() => setIsCreating(true)}>New plan</Button> : null}
          </>
        }
      />

      <div className="mx-auto max-w-6xl px-4 py-6 max-md:pb-8 max-md:pt-3 md:px-8 md:py-8">
        {(projects.data?.length ?? 0) > 0 ? (
          <div
            role="group"
            aria-label={t("Filter by project", "Filtrér efter projekt")}
            className="no-scrollbar -mt-1 mb-5 flex flex-wrap gap-1.5 max-md:sticky max-md:top-[var(--mobile-topbar-h)] max-md:z-10 max-md:-mx-4 max-md:-mt-3 max-md:mb-3 max-md:flex-nowrap max-md:overflow-x-auto max-md:overscroll-x-contain max-md:border-b max-md:bg-background/95 max-md:px-4 max-md:py-2 max-md:backdrop-blur"
          >
            <FilterChip active={!filterProjectId} onClick={() => setProjectFilter(undefined)}>
              {t("All projects", "Alle projekter")}
            </FilterChip>
            {(projects.data ?? [])
              .filter((project) => project.status !== "archived" || project.id === filterProjectId)
              .map((project) => (
                <FilterChip
                  key={project.id}
                  active={filterProjectId === project.id}
                  onClick={() => setProjectFilter(project.id)}
                >
                  {project.title}
                </FilterChip>
              ))}
          </div>
        ) : null}

        <div className="mb-3 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label={t("Search plans and projects", "Søg i planer og projekter")}
              placeholder={t("Search plans and projects", "Søg i planer og projekter")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger
              aria-label={t("Sort plans by", "Sortér planer efter")}
              className="w-auto gap-2"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">{t("Last updated", "Senest opdateret")}</SelectItem>
              <SelectItem value="name">{t("Name", "Navn")}</SelectItem>
              <SelectItem value="progress">{t("Most complete", "Mest færdig")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <QueryState
          query={plans}
          errorTitle={t("Couldn't load plans", "Kunne ikke hente planer")}
          empty={
            <div className="rounded-xl border bg-card">
              <EmptyState
                title={
                  filterProjectName
                    ? t("No plans for ", "Ingen planer for ") + filterProjectName
                    : t("No plans yet", "Ingen planer endnu")
                }
                description={
                  isAdmin
                    ? "Create a plan to organize your team's tasks."
                    : t(
                        "Plans will appear here when shared with you.",
                        "Du kan se planer her, når de deles med dig.",
                      )
                }
                action={
                  isAdmin && <Button onClick={() => setIsCreating(true)}>Create a plan</Button>
                }
              />
            </div>
          }
        >
          {() =>
            rows.length === 0 ? (
              <div className="rounded-xl border bg-card">
                <EmptyState
                  title={
                    query
                      ? t("No matching plans", "Ingen matchende planer")
                      : t("No open plans", "Ingen åbne planer")
                  }
                  description={
                    planView === "open" &&
                    t(
                      "Completed and archived plans are in All.",
                      "Afsluttede og arkiverede planer findes under Alle.",
                    )
                  }
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {query && (
                        <Button variant="outline" onClick={() => setSearch("")}>
                          {t("Clear search", "Ryd søgning")}
                        </Button>
                      )}
                      {planView === "open" && (
                        <Button variant="outline" onClick={() => setPlanView("all")}>
                          {t("Show all", "Vis alle")}
                        </Button>
                      )}
                    </div>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {rows.map((plan: PlanListItem) => {
                  const total = plan.task_count ?? 0;
                  const done = plan.done_task_count ?? 0;
                  const percent = completion(plan);
                  const projectTitle = projectName(plan) ?? t("No project", "Intet projekt");
                  const status = (plan.status ?? "draft") as PlanStatus;

                  return (
                    <li
                      key={plan.id}
                      className="flex items-center transition-colors hover:bg-muted/50"
                    >
                      <Link
                        to="/app/planner/$planId"
                        params={{ planId: plan.id }}
                        search={{}}
                        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:grid-cols-[minmax(0,1fr)_9rem_8rem_9rem] lg:gap-5"
                      >
                        <div className="min-w-0 max-lg:col-span-2">
                          <h2
                            className="line-clamp-2 break-words text-sm font-medium leading-5 lg:block lg:truncate"
                            title={plan.title}
                          >
                            {plan.title}
                          </h2>
                          {isAdmin && plan.description && (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {plan.description}
                            </p>
                          )}
                        </div>
                        <div className="min-w-0 text-xs text-muted-foreground max-lg:col-span-2">
                          <p className="truncate" title={projectTitle}>
                            {projectTitle}
                          </p>
                          <p className="mt-1 hidden lg:block">
                            {t(
                              pluralize(plan.section_count ?? 0, "section"),
                              (plan.section_count ?? 0) + " afsnit",
                            )}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-start gap-1 lg:flex-col">
                          <StatusPill tone={PLAN_TONE[status]}>
                            {t(PLAN_STATUS_LABEL[status], planStatusDa(status))}
                          </StatusPill>
                          {isAdmin && <ClientVisibilityBadge plan={plan} />}
                        </div>
                        <div className="min-w-24 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                            <span className="text-muted-foreground">
                              {done}/{total}{" "}
                              <span className="max-lg:sr-only">{t("tasks", "opgaver")}</span>
                            </span>
                            <span>{Math.round(percent)}%</span>
                          </div>
                          <ProgressBar
                            value={percent}
                            label={plan.title + t(" progress", " – fremdrift")}
                          />
                        </div>
                      </Link>
                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-1 pr-1 md:pr-3">
                          <CopyIdButton id={plan.id} label="plan" className="max-md:hidden" />
                          <CardActionsMenu
                            inline
                            label={plan.title}
                            archived={status === "archived"}
                            busy={setStatus.busy}
                            onArchive={() => void changeStatus(plan.id, "archived")}
                            onRestore={() => void changeStatus(plan.id, "paused")}
                            onDelete={() => setDeleting(plan)}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          }
        </QueryState>
      </div>

      {isAdmin && deleting ? (
        <PlanDeleteDialog
          plan={{
            id: deleting.id,
            title: deleting.title,
            status: deleting.status ?? "draft",
            sections: deleting.section_count ?? 0,
            tasks: deleting.task_count ?? 0,
          }}
          open
          onOpenChange={(open) => !open && setDeleting(null)}
        />
      ) : null}

      <Dialog open={isAdmin && isCreating} onOpenChange={closeCreate}>
        <DialogContent className="md:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-[26px] font-normal leading-tight tracking-normal">
              Create new plan
            </DialogTitle>
            <DialogDescription>
              Link a project so the plan shows up on that project&rsquo;s AI Plans tab.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project" className="text-xs text-muted-foreground">
                Project
              </Label>
              <Select
                value={projectId || "none"}
                onValueChange={(value) => setProjectId(value === "none" ? "" : value)}
              >
                <SelectTrigger id="project">
                  <SelectValue placeholder="Choose a project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No project</SelectItem>
                  {(projects.data ?? []).map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title" className="text-xs text-muted-foreground">
                Title
              </Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Implement authentication"
                required
                autoFocus
                maxLength={200}
                enterKeyHint="next"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="description" className="text-xs text-muted-foreground">
                Description
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this plan about?"
                rows={3}
              />
            </div>

            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => closeCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={create.busy || !title.trim()}>
                {create.busy ? "Creating…" : "Create plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-[30px] rounded-full border px-3.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-10 max-md:shrink-0 max-md:whitespace-nowrap",
        active ? "border-primary bg-accent" : "bg-card hover:bg-muted/60",
      )}
    >
      {children}
    </button>
  );
}
