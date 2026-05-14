import { canManageProject } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string }> };
type MemberBody = { userId?: unknown };

export async function POST(request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canManageProject(user, id))) return error("Only admins and project owners can manage members", 403);

    const body = await readJson<MemberBody>(request);
    if (!body || typeof body.userId !== "string") return error("User is required");

    const project = await prisma.project.findUnique({ where: { id }, select: { ownerId: true } });
    if (!project) return error("Project not found", 404);
    if (project.ownerId === body.userId) return error("Owner is already part of the project");

    const member = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: id, userId: body.userId } },
      create: { projectId: id, userId: body.userId },
      update: {},
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
    });

    return json({ member }, 201);
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to add member", 500);
  }
}

export async function DELETE(request: Request, context: Params) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!(await canManageProject(user, id))) return error("Only admins and project owners can manage members", 403);

    const body = await readJson<MemberBody>(request);
    if (!body || typeof body.userId !== "string") return error("User is required");

    await prisma.projectMember.delete({
      where: { projectId_userId: { projectId: id, userId: body.userId } },
    });

    return json({ ok: true });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to remove member", 500);
  }
}
