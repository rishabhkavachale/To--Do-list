import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/types/api";

const cookieName = "ttm_session";
const maxAge = 60 * 60 * 24 * 7;

export type SessionUser = Pick<User, "id" | "name" | "email" | "role">;

function secret() {
  const value = process.env.SESSION_SECRET;
  const isProduction = process.env.NODE_ENV === "production";

  if (isProduction && (!value || value.length < 32 || value.includes("replace-with"))) {
    throw new Error("SESSION_SECRET must be set to a strong production value");
  }

  return value || "development-secret-change-me";
}

function base64Url(input: string) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function verifySignature(payload: string, signature: string) {
  const expected = sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createToken(user: SessionUser) {
  const payload = base64Url(
    JSON.stringify({
      id: user.id,
      exp: Date.now() + maxAge * 1000,
    }),
  );

  return `${payload}.${sign(payload)}`;
}

export async function setSession(user: SessionUser) {
  const cookieStore = await cookies();
  cookieStore.set(cookieName, createToken(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.set(cookieName, "", { path: "/", maxAge: 0 });
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(cookieName)?.value;
  if (!token) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature || !verifySignature(payload, signature)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      id?: string;
      exp?: number;
    };

    if (!parsed.id || !parsed.exp || parsed.exp < Date.now()) return null;

    return await prisma.user.findUnique({
      where: { id: parsed.id },
      select: { id: true, name: true, email: true, role: true },
    });
  } catch {
    return null;
  }
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) {
    throw new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  return user;
}

export function isAdmin(user: SessionUser) {
  return user.role === "ADMIN";
}

export function assertAdmin(user: SessionUser) {
  if (!isAdmin(user)) {
    throw new Response(JSON.stringify({ error: "Admin access required" }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });
  }
}

export function validRole(value: unknown): Role {
  return value === "ADMIN" ? "ADMIN" : "MEMBER";
}
