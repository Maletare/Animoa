import { createClient } from "npm:@supabase/supabase-js@2";

const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
class GoogleError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}
function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { ...corsHeaders, "Cache-Control": "no-store" } });
}

async function googleJson(url: string, accessToken: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new GoogleError(`Google Agenda : ${response.status}`, response.status, String(payload?.error?.errors?.[0]?.reason || payload?.error?.status || "calendar_error"));
  return payload;
}

async function refreshAccessToken(refreshToken: string) {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Identifiants Google absents.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    const code = String(payload.error || "unknown");
    console.warn("Google OAuth refresh", { status: response.status, code });
    if (code === "invalid_grant" || code === "invalid_token") throw new GoogleError("Google Agenda doit être reconnecté.", 409, "GOOGLE_RECONNECT_REQUIRED");
    throw new GoogleError("Google Agenda est temporairement indisponible. Réessayez plus tard.", 503, "GOOGLE_REFRESH_UNAVAILABLE");
  }
  return String(payload.access_token);
}

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405);
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SB_PUBLISHABLE_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !publishableKey || !serviceRoleKey) return json({ ok:false, error:"Configuration serveur incomplète." }, 500);
    const token = (req.headers.get("Authorization") || "").match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json({ok:false,error:"Session Animoa absente."},401);
    const auth = createClient(supabaseUrl, publishableKey, {auth:{persistSession:false,autoRefreshToken:false}});
    const {data: userData, error: userError} = await auth.auth.getUser(token);
    const userId = userData?.user?.id;
    if (userError || !userId) return json({ok:false,error:"Session Animoa invalide."},401);
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {auth:{persistSession:false,autoRefreshToken:false}});

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    try {
      if (action === "connect") {
        const code = String(body.code || "");
        const redirectUri = String(body.redirectUri || "");
        if (!code || !redirectUri) return json({ ok: false, error: "Code Google manquant." }, 400);
        const clientId = Deno.env.get("GOOGLE_CLIENT_ID")!;
        const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.access_token) throw new Error(tokens.error_description || "Google a refusé la connexion.");
        if (!tokens.refresh_token) throw new Error("Google n’a pas fourni d’autorisation durable. Retirez l’accès Animoa de votre compte Google puis recommencez.");

        const accessToken = String(tokens.access_token);
        const info = await googleJson("https://openidconnect.googleapis.com/v1/userinfo", accessToken).catch(() => ({}));
        let calendarId = "";
        const { data: pref, error: lookupError } = await supabaseAdmin.from("calendar_preferences").select("google_calendar_id,auto_sync").eq("user_id", userId).maybeSingle();
        if (lookupError) throw lookupError;
        calendarId = pref?.google_calendar_id || "";
        if (calendarId) {
          try { await googleJson(`${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}`, accessToken); }
          catch (error) {
            if (error instanceof GoogleError && [403,404].includes(error.status)) return json({ok:false,error:"Le calendrier Animoa existant est inaccessible. Choisissez le compte Google initial."},409);
            throw error;
          }
        }
        if (!calendarId) {
          const cal = await googleJson(`${CALENDAR_API}/calendars`, accessToken, {
            method: "POST",
            body: JSON.stringify({ summary: "Animoa 🐾", description: "Rendez-vous et rappels enregistrés depuis Animoa.", timeZone: "Europe/Paris" }),
          });
          calendarId = String(cal.id);
        }

        const { error: saveError } = await supabaseAdmin.rpc("save_google_calendar_connection", {
          p_user_id: userId,
          p_refresh_token: String(tokens.refresh_token),
          p_google_account_email: typeof info?.email === "string" ? info.email : null,
          p_granted_scopes: [SCOPE],
        });
        if (saveError) throw saveError;
        const { error: prefError } = await supabaseAdmin.from("calendar_preferences").upsert({
          user_id: userId, provider: "google", is_connected: true, auto_sync: pref?.auto_sync ?? true,
          google_calendar_id: calendarId, google_calendar_name: "Animoa 🐾",
          permission_requested_at: new Date().toISOString(), connected_at: new Date().toISOString(), disconnected_at: null,
        }, { onConflict: "user_id" });
        if (prefError) throw prefError;
        return json({ ok: true, connected: true, calendarId, calendarName: "Animoa 🐾" });
      }

      if (action === "disconnect") {
        await supabaseAdmin.rpc("delete_google_calendar_connection", { p_user_id: userId });
        await supabaseAdmin.from("calendar_preferences").update({ is_connected: false, disconnected_at: new Date().toISOString() }).eq("user_id", userId);
        return json({ ok: true });
      }

      const { data: rows, error: connectionError } = await supabaseAdmin.rpc("get_google_calendar_connection", { p_user_id: userId });
      if (connectionError) throw connectionError;
      const connection = Array.isArray(rows) ? rows[0] : rows;
      if (!connection?.refresh_token) return json({ ok: false, code: "GOOGLE_RECONNECT_REQUIRED", error: "Google Agenda doit être reconnecté." }, 409);
      const accessToken = await refreshAccessToken(String(connection.refresh_token));
      const { data: pref, error: prefError } = await supabaseAdmin.from("calendar_preferences").select("google_calendar_id").eq("user_id", userId).single();
      if (prefError || !pref?.google_calendar_id) throw new Error("Calendrier Animoa introuvable.");
      const calendarId = encodeURIComponent(pref.google_calendar_id);
      if (action === "status") {
        try { await googleJson(`${CALENDAR_API}/calendars/${calendarId}`, accessToken); }
        catch (error) {
          if (error instanceof GoogleError && [401,403,404].includes(error.status) && !["rateLimitExceeded","userRateLimitExceeded","quotaExceeded","dailyLimitExceeded"].includes(error.code)) throw new GoogleError("Google Agenda doit être reconnecté.",409,"GOOGLE_RECONNECT_REQUIRED");
          throw error;
        }
        return json({ok:true,connected:true});
      }
      const sourceId = String(body.sourceId || "");
      if (!sourceId || sourceId.length > 200) return json({ok:false,error:"Référence de rendez-vous manquante."},400);
      const {data: link,error: linkError} = await supabaseAdmin.from("calendar_event_links").select("external_event_id,external_calendar_id").eq("user_id",userId).eq("source_id",sourceId).eq("source_type","appointment").eq("provider","google").maybeSingle();
      if (linkError) throw linkError;
      if (link && link.external_calendar_id !== pref.google_calendar_id) return json({ok:false,error:"Le rendez-vous est lié à un autre calendrier Animoa."},409);
      const linkedId = String(link?.external_event_id || body.eventId || "");

      if (action === "sync") {
        const eventId = linkedId;
        const eventPayload = body.event;
        if (!eventPayload) return json({ ok: false, error: "Rendez-vous manquant." }, 400);
        const url = eventId
          ? `${CALENDAR_API}/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`
          : `${CALENDAR_API}/calendars/${calendarId}/events`;
        let event;
        if (eventId) {
          event = await googleJson(url, accessToken, {method:"PATCH", body: JSON.stringify(eventPayload)});
        } else {
          // Google Calendar permits base32hex IDs; SHA-256 hex is a valid subset.
          const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`${userId}:${sourceId}`));
          const stableId = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
          try { event = await googleJson(url,accessToken,{method:"POST",body:JSON.stringify({...eventPayload,id:stableId})}); }
          catch(error) {
            if (!(error instanceof GoogleError) || error.status !== 409) throw error;
            event = await googleJson(`${url}/${stableId}`,accessToken,{method:"PATCH",body:JSON.stringify(eventPayload)});
          }
        }
        const {error: saveLinkError} = await supabaseAdmin.from("calendar_event_links").upsert({
          user_id: userId, source_id: String(body.sourceId || ""), source_type: "appointment", provider: "google",
          external_calendar_id: pref.google_calendar_id, external_event_id: event.id, sync_status: "synced", last_error: null, last_synced_at: new Date().toISOString(),
        }, { onConflict: "user_id,source_type,source_id,provider" });
        if (saveLinkError) throw saveLinkError;
        return json({ ok: true, eventId: event.id, htmlLink: event.htmlLink || "" });
      }

      if (action === "delete") {
        const eventId = linkedId;
        if (eventId) {
          await googleJson(`${CALENDAR_API}/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`, accessToken, { method: "DELETE" }).catch((error) => {
            if (!(error instanceof GoogleError) || ![404,410].includes(error.status)) throw error;
          });
        }
        await supabaseAdmin.from("calendar_event_links").delete().eq("user_id", userId).eq("source_id", sourceId).eq("source_type","appointment").eq("provider","google");
        return json({ ok: true });
      }

      return json({ ok: false, error: "Action inconnue." }, 400);
    } catch (error) {
      if (error instanceof GoogleError) {
        console.warn("google-calendar-connect", { action, status: error.status, code: error.code });
        return json({ok:false,code:error.code,error:error.message},error.status >= 400 && error.status < 600 ? error.status : 503);
      }
      console.error("google-calendar-connect", {action, message: error instanceof Error ? error.message : "Erreur de base de données"});
      return json({ ok: false, error: "Google Agenda n’a pas pu terminer cette opération." }, 500);
    }
});
