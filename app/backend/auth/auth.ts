import { db, users } from "../db";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

export type JWTUserPayload = {
  userId?: string;
};

const JWT_SECRET = Bun.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

export async function registerUser(username: string, password: string): Promise<{ success?: boolean, error?: string }> {
  const existing = await db.select().from(users).where(eq(users.username, username)).get();
  if (existing) {
    return { error: "Username already exists" };
  }

  const hashed = await bcrypt.hash(password, 10);
  await db.insert(users).values({
    id: crypto.randomUUID(),
    username,
    password: hashed 
  });

  return { success: true };
}


export async function loginUser(username: string, password: string): Promise<string> {
    
    const uMatch = await db.select().from(users).where(eq(users.username,username)).get();
    if(!uMatch){
        throw new Error("User not found");
    }

    const valid = await bcrypt.compare(password,uMatch.password)
    if(!valid){
        throw new Error("Invalid password");
    }

    return jwt.sign({userId:uMatch.id, username:uMatch.username}, JWT_SECRET, {expiresIn: "4h"});
    
}

export function verifyJWT(req: Request): { userId: string, username: string } | null {
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;

  const token = cookie.split(";").find(c => c.trim().startsWith("authToken="))?.split("=")[1];
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    if (typeof decoded === 'object' && 'userId' in decoded) {
      return { userId: decoded.userId as string,
        username: decoded.username as string
       };
    }
    return null;
  } catch {
    return null;
  }
}

