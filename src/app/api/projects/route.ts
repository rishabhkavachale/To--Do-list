import { assertAdmin, requireUser } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { cleanString } from "@/lib/validation";

type ProjectBody = {
  name?: unknown;
  description?: unknown;
  memberIds?: unknown;
};

const projectInclude = {
  owner: { select: { id: true, name: true, email: true, role: true } },
  members: {
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
  tasks: {
    include: {
      assignee: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
};

function memberIdsFrom(value: unknown) {
  return Array.isArray(value)
    ? Array.from(new Set(value.filter((item): item is string => typeof item === "string")))
    : [];
}

export async function GET() {
  try {
    const user = await requireUser();
    const where =
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id } } },
              { tasks: { some: { assigneeId: user.id } } },
            ],
          };

    const projects = await prisma.project.findMany({
      where,
      include: projectInclude,
      orderBy: { updatedAt: "desc" },
    });

    return json({ projects });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to load projects", 500);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    assertAdmin(user);
    const body = await readJson<ProjectBody>(request);
    if (!body) return error("Invalid JSON payload");

    const name = cleanString(body.name, 120);
    const description = cleanString(body.description, 1000);
    const memberIds = memberIdsFrom(body.memberIds).filter((id) => id !== user.id);

    if (name.length < 3) return error("Project name must be at least 3 characters");

    const project = await prisma.project.create({
      data: {
        name,
        description,
        ownerId: user.id,
        members: {
          create: memberIds.map((memberId) => ({ userId: memberId })),
        },
      },
      include: projectInclude,
    });

    return json({ project }, 201);
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to create project", 500);
  }
}
