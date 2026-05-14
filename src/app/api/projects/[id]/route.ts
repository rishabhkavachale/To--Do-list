import { canAccessProject, canManageProject } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { cleanString } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };
type ProjectBody = { name?: unknown; description?: unknown };

const projectInclude = {
  owner: { select: { id: true, name: true, email: true, role: true } },
  members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } },
  tasks: {
    include: { assignee: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: "desc" as const },
  },
};

export async function GET(_request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canAccessProject(user, id))) return error("Project not found", 404);

    const project = await prisma.project.findUnique({ where: { id }, include: projectInclude });
    return project ? json({ project }) : error("Project not found", 404);
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to load project", 500);
  }
}

export async function PATCH(request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canManageProject(user, id))) return error("Only admins and project owners can update projects", 403);

    const body = await readJson<ProjectBody>(request);
    if (!body) return error("Invalid JSON payload");

    const name = cleanString(body.name, 120);
    const description = cleanString(body.description, 1000);
    if (name.length < 3) return error("Project name must be at least 3 characters");

    const project = await prisma.project.update({
      where: { id },
      data: { name, description },
      include: projectInclude,
    });

    return json({ project });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to update project", 500);
  }
}

export async function DELETE(_request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canManageProject(user, id))) return error("Only admins and project owners can delete projects", 403);

    await prisma.project.delete({ where: { id } });
    return json({ ok: true });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to delete project", 500);
  }
}
