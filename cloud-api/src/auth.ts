import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";

const COOKIE = "wa_cloud_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function sign(value: string): string {
  return crypto
    .createHmac("sha256", config.sessionSecret)
    .update(value)
    .digest("base64url");
}

function encodeSession(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + MAX_AGE_MS }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      u?: string;
      exp?: number;
    };
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return data.u;
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function getSessionUser(req: Request): string | null {
  return decodeSession(readCookie(req, COOKIE));
}

export function setSession(res: Response, username: string): void {
  const value = encodeURIComponent(encodeSession(username));
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(MAX_AGE_MS / 1000)}`,
  );
}

export function clearSession(res: Response): void {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

export function verifyCredentials(username: string, password: string): boolean {
  const u = Buffer.from(username);
  const eu = Buffer.from(config.authUser);
  const p = Buffer.from(password);
  const ep = Buffer.from(config.authPassword);
  if (u.length !== eu.length || p.length !== ep.length) return false;
  return crypto.timingSafeEqual(u, eu) && crypto.timingSafeEqual(p, ep);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (getSessionUser(req)) {
    next();
    return;
  }
  if (req.path.startsWith("/api/") && !req.path.startsWith("/api/health")) {
    res.status(401).json({ error: "Login required" });
    return;
  }
  res.redirect("/login");
}
