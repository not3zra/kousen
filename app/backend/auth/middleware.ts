import { verifyJWT } from "./auth";
import { db, activeStreams } from "../db";
import { eq } from "drizzle-orm";

export async function withAuth(request: Request): Promise<{ userId: string } | Response> {
    console.log("Authorization Header:", request.headers.get("Authorization"));
    const user = verifyJWT(request);
  

    if (!user) {
        return new Response("Unauthorized", { status: 401 });
    }

    return { userId: user.userId! };
}


