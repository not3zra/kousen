import { registerUser, loginUser } from "../../auth/auth";

type AuthPayload = {
  username: string;
  password: string;
};


import { verifyJWT } from "../../auth/auth";

export async function handleMeRequest(req: Request): Promise<Response> {
  const user = verifyJWT(req);

  if (!user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }

  return new Response(JSON.stringify({ userId: user.userId , username: user.username}), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}


export async function handleAuthRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  

  if (req.method === "POST" && url.pathname.endsWith("/register")) {
    
    const { username, password } = await req.json() as AuthPayload;
    if (!username || typeof username !== "string" || !password || typeof password !== "string") {
        return new Response(JSON.stringify({ error: "Invalid request body" }), { status: 400 });
    }
    const result = await registerUser(username, password);

    if (result?.error) {
      return new Response(JSON.stringify({ error: result.error }), { status: 400 });
    }

    return new Response(JSON.stringify({ message: "User registered successfully" }), { status: 201 });
  }

  if (req.method === "POST" && url.pathname.endsWith("/login")) {
    const { username, password } = await req.json() as AuthPayload;

    try {
        const token = await loginUser(username, password);

        return new Response(JSON.stringify({ message: "Login successful" }), {
        status: 200,
        headers: {
            "Set-Cookie": `authToken=${token}; HttpOnly; Path=/; Max-Age=14400; SameSite=Lax`,
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "http://localhost:3000",
            "Access-Control-Allow-Credentials": "true", 
        },
        });
    } catch (err) {
        return new Response(JSON.stringify({ error: (err as Error).message }), { status: 401 });
    }
    }

 if (req.method === "GET" && url.pathname.endsWith("/me")) {
    return await handleMeRequest(req);}

  return new Response("Not Found", { status: 404 });
}
