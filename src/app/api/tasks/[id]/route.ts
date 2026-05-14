import { canManageProject } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { memberHasActiveTask } from "@/lib/tasks";
import { cleanString, parseDate } from "@/lib/validation";
import type { TaskStatus } from "@/types/api";

type Params = { params: Promise<{ id: string }> };
type TaskBody = {
  title?: unknown;
  description?: unknown;
  status?: unknown;
  dueDate?: unknown;
  assigneeId?: unknown;
};

const statuses: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"];

export async function PATCH(request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const existing = await prisma.task.findUnique({
      where: { id },
      select: { projectId: true, assigneeId: true, status: true },
    });
    if (!existing) return error("Task not found", 404);

    const body = await readJson<TaskBody>(request);
    if (!body) return error("Invalid JSON payload");
    const canManage = await canManageProject(user, existing.projectId);

    if (!canManage) {
      const requestedKeys = Object.entries(body)
        .filter(([, value]) => typeof value !== "undefined")
        .map(([key]) => key);

      if (existing.assigneeId !== user.id || requestedKeys.some((key) => key !== "status")) {
        return error("Members can only update the status of tasks assigned to them", 403);
      }
    }

    const data: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      dueDate?: Date | null;
      assigneeId?: string | null;
    } = {};

    if (typeof body.title !== "undefined") {
      const title = cleanString(body.title, 160);
      if (title.length < 3) return error("Task title must be at least 3 characters");
      data.title = title;
    }
    if (typeof body.description !== "undefined") data.description = cleanString(body.description, 1200);
    if (statuses.includes(body.status as TaskStatus)) data.status = body.status as TaskStatus;
    if (typeof body.dueDate !== "undefined") data.dueDate = parseDate(body.dueDate);
    if (typeof body.assigneeId !== "undefined") {
      data.assigneeId = typeof body.assigneeId === "string" && body.assigneeId ? body.assigneeId : null;
    }
    const nextAssigneeId = typeof data.assigneeId !== "undefined" ? data.assigneeId : existing.assigneeId;
    const nextStatus = data.status ?? existing.status;
    if (nextAssigneeId && nextStatus !== "DONE") {
      const activeTask = await memberHasActiveTask(nextAssigneeId, id);
      if (activeTask) {
        return error(`This member already has an active task: ${activeTask.title}`, 409);
      }
    }

    const task = await prisma.task.update({
      where: { id },
      data,
      include: { assignee: { select: { id: true, name: true, email: true, role: true } } },
    });

    return json({ task });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to update task", 500);
  }
}

export async function DELETE(_request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const existing = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
    if (!existing) return error("Task not found", 404);
    if (!(await canManageProject(user, existing.projectId))) {
      return error("Only admins and project owners can delete tasks", 403);
    }

    await prisma.task.delete({ where: { id } });
    return json({ ok: true });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to delete task", 500);
  }
}
