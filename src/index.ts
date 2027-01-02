// Entry of the Lumaris team on a client account. It never reads lessons, notes
// or messages: it checks the workers, updates them, changes Lumaris Pro and
// closes the account in an emergency. Every action is written in
// `admin_access`, which the client can read in their account page.
import { isLinked, openLink } from "./link.js";
import { errMsg, logError } from "./log.js";

const NAME = "admin-client-worker";
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

// What the admin may ask, and where it goes in update-client-account.
const ROUTES: Record<string, { path: string; note: string }> = {
  "GET /workers": { path: "/workers", note: "" },
  "GET /storage": { path: "/storage", note: "Vérification de la structure des données" },
  "GET /resources": { path: "/resources", note: "" },
  "GET /account": { path: "/account", note: "" },
  "GET /progress": { path: "/progress", note: "" },
  "POST /storage": { path: "/storage", note: "Mise à jour de la structure des données" },
  "POST /gateway": { path: "/gateway", note: "Mise à jour des connexions IA" },
  "PUT /account": { path: "/account", note: "Modification de Lumaris Pro ou du message affiché" },
  "POST /access": { path: "/access", note: "Fermeture ou réouverture du compte" },
  "POST /update": { path: "/all", note: "Mise à jour globale du compte" },
};

async function remember(env: any, action: string) {
  await env.settings.prepare("CREATE TABLE IF NOT EXISTS admin_access (at TEXT NOT NULL, action TEXT NOT NULL)").bind().run();
  await env.settings.prepare("INSERT INTO admin_access (at, action) VALUES (?, ?)").bind(new Date().toISOString(), action).run();
}

async function handle(request: Request, env: any): Promise<Response> {
  const url = new URL(request.url);
  const account = String(await env.MAIN_USERNAME.get()).trim().toLowerCase();
  const text = request.method === "GET" ? "" : await request.text();
  if (text.length > 4096) return json({ error: "too_large" }, 413);

  if (request.method === "POST" && url.pathname === "/link") {
    let code: unknown;
    try { code = JSON.parse(text).code; } catch { /* refused below */ }
    const token = await openLink(env, NAME, account, code);
    return token ? json({ token }) : json({ error: "forbidden" }, 403);
  }
  if (!await isLinked(request, env, NAME, account)) return json({ error: "forbidden" }, 403);

  const worker = request.method === "POST" && url.pathname.match(/^\/workers\/([a-z][a-z0-9-]{2,60})$/)?.[1];
  const route = worker ? { path: `/workers/${worker}`, note: `Mise à jour de ${worker}` } : ROUTES[`${request.method} ${url.pathname}`];
  if (!route) return json({ error: "not_found" }, 404);
  if (route.note) await remember(env, route.note);
  const response = await env.UPDATER.fetch(`https://update-client-account${route.path}`, {
    method: request.method,
    ...(text ? { body: text, headers: { "Content-Type": "application/json" } } : {}),
  });
  return json(await response.json().catch(() => ({ error: "updater_unavailable" })), response.status);
}

export default {
  async fetch(request: Request, env: any) {
    try { return await handle(request, env); }
    catch (error) {
      logError("admin.request.failed", { path: new URL(request.url).pathname, error: errMsg(error) });
      return json({ error: "service_unavailable" }, 500);
    }
  },
};
