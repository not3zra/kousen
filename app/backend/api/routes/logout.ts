export async function handleLogout(req: Request): Promise<Response> {
  return new Response("Logged out", {
    status: 200,
    headers: {
      "Set-Cookie": "authToken=; HttpOnly; Path=/; Max-Age=0; SameSite=Strict",
    },
  });
}