import type { SessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function canAccessProject(user: SessionUser, projectId: string) {
  if (isAdmin(user)) return true;

  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    select: { id: true },
  });

  return Boolean(project);
}

export async function canManageProject(user: SessionUser, projectId: string) {
  if (isAdmin(user)) return true;

  const project = await prisma.project.findFirst({
    where: { id: projectId, ownerId: user.id },
    select: { id: true },
  });

  return Boolean(project);
}
