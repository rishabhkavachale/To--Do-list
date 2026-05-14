import { requireUser } from "@/lib/auth";
import { error, json } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    await requireUser();

    const users = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, role: true },
    });

    return json({ users });
  } catch (exception) {
    if (exception instanceof Response) return exception;
    return error("Unable to load users", 500);
  }
}
