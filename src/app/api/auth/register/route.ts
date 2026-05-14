import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { error, json, readJson } from "@/lib/http";
import { cleanEmail, cleanString, isEmail } from "@/lib/validation";
import { setSession, validRole } from "@/lib/auth";

type RegisterBody = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  role?: unknown;
};

export async function POST(request: Request) {
  const body = await readJson<RegisterBody>(request);
  if (!body) return error("Invalid JSON payload");

  const name = cleanString(body.name, 80);
  const email = cleanEmail(body.email);
  const password = cleanString(body.password, 128);

  if (name.length < 2) return error("Name must be at least 2 characters");
  if (!isEmail(email)) return error("Enter a valid email address");
  if (password.length < 8) return error("Password must be at least 8 characters");

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return error("Email is already registered", 409);

  const usersCount = await prisma.user.count();
  const role = usersCount === 0 ? "ADMIN" : validRole(body.role);
  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: { name, email, passwordHash, role },
    select: { id: true, name: true, email: true, role: true },
  });

  await setSession(user);
  return json({ user }, 201);
}
