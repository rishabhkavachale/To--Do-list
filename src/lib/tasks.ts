import { prisma } from "@/lib/prisma";

export async function memberHasActiveTask(userId: string, excludeTaskId?: string) {
  const task = await prisma.task.findFirst({
    where: {
      assigneeId: userId,
      status: { not: "DONE" },
      ...(excludeTaskId ? { id: { not: excludeTaskId } } : {}),
    },
    select: { id: true, title: true },
  });

  return task;
}
