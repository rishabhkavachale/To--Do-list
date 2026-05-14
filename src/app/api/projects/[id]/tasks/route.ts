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

export async function POST(request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canManageProject(user, id))) return error("Only admins and project owners can create tasks", 403);

    const body = await readJson<TaskBody>(request);
    if (!body) return error("Invalid JSON payload");

    const title = cleanString(body.title, 160);
    const description = cleanString(body.description, 1200);
    const status = statuses.includes(body.status as TaskStatus) ? (body.status as TaskStatus) : "TODO";
    const assigneeId = typeof body.assigneeId === "string" && body.assigneeId ? body.assigneeId : null;
    const dueDate = parseDate(body.dueDate);

    if (title.length < 3) return error("Task title must be at least 3 characters");
    if (assigneeId && status !== "DONE") {
      const activeTask = await memberHasActiveTask(assigneeId);
      if (activeTask) {
        return error(`This member already has an active task: ${activeTask.title}`, 409);
      }
    }

    const task = await prisma.task.create({
      data: {
        title,
        description,
        status,
        dueDate,
        projectId: id,
        assigneeId,
        creatorId: user.id,
      },
      include: { assignee: { select: { id: true, name: true, email: true, role: true } } },
    });

    return json({ task }, 201);
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to create task", 500);
  }
}
