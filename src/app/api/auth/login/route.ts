import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { error, json, readJson } from "@/lib/http";
import { cleanEmail, cleanString } from "@/lib/validation";
import { setSession } from "@/lib/auth";

type LoginBody = {
  email?: unknown;
  password?: unknown;
};

export async function POST(request: Request) {
  const body = await readJson<LoginBody>(request);
  if (!body) return error("Invalid JSON payload");

  const email = cleanEmail(body.email);
  const password = cleanString(body.password, 128);

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return error("Invalid email or password", 401);

  const validPassword = await bcrypt.compare(password, user.passwordHash);
  if (!validPassword) return error("Invalid email or password", 401);

  const sessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  await setSession(sessionUser);
  return json({ user: sessionUser });
}
