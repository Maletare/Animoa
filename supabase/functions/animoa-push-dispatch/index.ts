import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type Row = {
  user_id: string;
  data: any;
  settings: any;
};

type Candidate = {
  key: string;
  category:
    | "appointment"
    | "vaccine"
    | "treatment"
    | "analysis"
    | "birthday";
  title: string;
  body: string;
  url: string;
  recordId?: string;
  due: Date;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function env(name: string, fallback = "") {
  return (Deno.env.get(name) || fallback).trim();
}

function getEnv(...names: string[]) {
  for (const name of names) {
    const value = env(name);
    if (value) return value;
  }

  return "";
}

function safe(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function validTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function json(
  body: Record<string, unknown>,
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;

  let result = 0;

  for (let index = 0; index < a.length; index++) {
    result |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }

  return result === 0;
}

function parts(date: Date, timeZone: string) {
  const values: Record<string, string> = {};

  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(date)
    .forEach((part) => {
      if (part.type !== "literal") {
        values[part.type] = part.value;
      }
    });

  return {
    date:
      `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function zoned(
  dateValue: string,
  timeValue: string,
  timeZone: string,
) {
  const [year, month, day] =
    dateValue.split("-").map(Number);

  const [hour, minute] =
    timeValue.split(":").map(Number);

  const target = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
  );

  let guess = target;

  for (let index = 0; index < 4; index++) {
    const local = parts(new Date(guess), timeZone);

    const [localYear, localMonth, localDay] =
      local.date.split("-").map(Number);

    const [localHour, localMinute] =
      local.time.split(":").map(Number);

    const correction =
      target -
      Date.UTC(
        localYear,
        localMonth - 1,
        localDay,
        localHour,
        localMinute,
      );

    guess += correction;

    if (!correction) break;
  }

  return new Date(guess);
}

function petName(pets: any[], petId: string) {
  return (
    safe(
      pets.find(
        (pet) => safe(pet.id) === petId,
      )?.name,
    ) || "Votre animal"
  );
}

function inWindow(due: Date, now: Date) {
  const delta = now.getTime() - due.getTime();

  return delta >= 0 && delta < 70 * MINUTE;
}

function birthdayDateThisYear(
  birthDate: string,
  localYear: string,
) {
  return /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
    ? `${localYear}-${birthDate.slice(5)}`
    : "";
}

type EmailDelivery = {event_id:string; event_date:string; reminder_kind:string; status:string; sent_at:string|null};
function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function candidatesFor(
  row: Row,
  now: Date,
  emailDeliveries: EmailDelivery[] = [],
): Candidate[] {
  const settings = row.settings || {};
  const data = row.data || {};

  const pets = Array.isArray(data.pets)
    ? data.pets
    : [];

  const health = Array.isArray(data.health)
    ? data.health
    : [];

  const timeZone =
    safe(settings.timezone) || "Europe/Paris";

  const local = parts(now, timeZone);
  const output: Candidate[] = [];

  const quietStart =
    safe(settings.quietHoursStart) || "22:00";

  const quietEnd =
    safe(settings.quietHoursEnd) || "08:00";

  const localMinutes =
    local.hour * 60 + local.minute;

  const [quietStartHour, quietStartMinute] =
    quietStart.split(":").map(Number);

  const [quietEndHour, quietEndMinute] =
    quietEnd.split(":").map(Number);

  const start =
    quietStartHour * 60 + quietStartMinute;

  const end =
    quietEndHour * 60 + quietEndMinute;

  const quiet =
    start > end
      ? localMinutes >= start || localMinutes < end
      : localMinutes >= start && localMinutes < end;

  for (const event of health) {
    if (
      safe(event.status) !== "planned" ||
      event.reminder !== true ||
      !/^\d{4}-\d{2}-\d{2}$/.test(
        safe(event.date),
      )
    ) {
      continue;
    }

    const type = safe(event.type);
    const id = safe(event.id);

    const name = petName(
      pets,
      safe(event.petId),
    );

    const title =
      safe(event.title) || type;

    const eventTime = validTime(
      safe(event.time),
    )
      ? safe(event.time)
      : "12:00";

    const eventDate = zoned(
      safe(event.date),
      eventTime,
      timeZone,
    );

    if (!id || !Number.isFinite(eventDate.getTime())) continue;
    const hasTime = validTime(safe(event.time));
    const en = settings.language === "en";
    const tomorrow = shiftDate(local.date,1) === safe(event.date);
    const dateLabel = tomorrow ? (en ? "tomorrow" : "demain") : new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR", {day:"numeric",month:"long",timeZone}).format(eventDate);
    const when = `${dateLabel}${hasTime ? (en ? " at " : " à ") + eventTime.replace(":", en ? ":" : " h ") : ""}`;
    // Defer quiet reminders to the next permitted time, without sending after the event.
    const allowedDue = (due: Date) => {
      const d = parts(due,timeZone);
      const m = d.hour*60+d.minute;
      const isQuiet = start > end ? m >= start || m < end : start < end && m >= start && m < end;
      return isQuiet ? zoned(start > end && m >= start ? shiftDate(d.date,1) : d.date,quietEnd,timeZone) : due;
    };
    const addAt = (rawDue: Date, key: string, category: Candidate["category"], body: string, allowDayOf = false) => {
      const due = allowedDue(rawDue);
      if (!inWindow(due, now) || quiet || (!allowDayOf && now >= eventDate)) return;
      if (allowDayOf && parts(now,timeZone).date !== safe(event.date)) return;
      output.push({key:`${key}:${id}:${safe(event.date)}:${eventTime}`,category,title:`${title} • ${name}`,body,
        url:`/?page=health&record=${encodeURIComponent(id)}`,recordId:id,due});
    };
    const category = type === "Rendez-vous" && settings.notifyAppointments !== false ? "appointment" :
      type === "Vaccin" && settings.notifyVaccines !== false ? "vaccine" :
      ["Traitement","Médicament"].includes(type) && settings.notifyTreatments !== false ? "treatment" :
      type === "Analyse" ? "analysis" : null;
    if (category) {
      const kind = category === "vaccine" ? "vaccine-7d" : "24h";
      const emailDue = category === "vaccine" ? zoned(shiftDate(safe(event.date),-7),"09:00",timeZone) :
        hasTime ? new Date(eventDate.getTime()-DAY) : zoned(shiftDate(safe(event.date),-1),"12:00",timeZone);
      const email = emailDeliveries.find(d=>d.event_id === id && d.event_date === safe(event.date) && d.reminder_kind === kind);
      const accepted = email?.status === "sent" && email.sent_at ? Date.parse(email.sent_at) : NaN;
      // A sent e-mail establishes the delay; a failed/disabled e-mail must not block Push.
      // Give a processing or absent e-mail one extra cron cycle before independent fallback.
      const fallback = emailDue.getTime() + (email?.status === "failed" ? 15 : 20)*MINUTE;
      const due = new Date(Number.isFinite(accepted) ? Math.max(emailDue.getTime()+15*MINUTE, accepted+15*MINUTE) : fallback);
      const label = category === "appointment" ? (en ? "appointment" : "rendez-vous") : category === "vaccine" ? (en ? "vaccination" : "vaccin") : category === "analysis" ? (en ? "test" : "analyse") : type === "Médicament" ? (en ? "medication" : "médicament") : (en ? "treatment" : "traitement");
      const phrase = category === "appointment" ? "le rendez-vous" : category === "vaccine" ? "le vaccin" : category === "analysis" ? "l’analyse" : type === "Médicament" ? "le médicament" : "le traitement";
      const message = en ? `Reminder: ${name}'s ${label} is scheduled for ${when}.` : `N’oubliez pas ${phrase} de ${name}, ${tomorrow ? "" : "le "}${when}.`;
      // Preserve the established vaccine key, to avoid a second J-7 notification after upgrade.
      addAt(due, category === "vaccine" ? "vaccine-7d" : `${category}-24h-plus15`,category,message);
      if (category === "vaccine") addAt(eventDate,"vaccine-today",category,en ? `${name}'s vaccination is scheduled today.` : `Le vaccin de ${name} est prévu aujourd’hui${hasTime ? ` à ${eventTime.replace(":"," h ")}` : ""}.`,true);
    }

  }

  if (
    settings.notifyBirthdays !== false &&
    !quiet && (local.hour === 9 || (end > 9*60 && localMinutes >= end && localMinutes < end + 60))
  ) {
    for (const pet of pets) {
      const birthDate = safe(pet.birthDate);
      const id = safe(pet.id);

      const thisYear = birthdayDateThisYear(
        birthDate,
        local.date.slice(0, 4),
      );

      if (thisYear === local.date) {
        const years =
          Number(local.date.slice(0, 4)) -
          Number(birthDate.slice(0, 4));

        const name =
          safe(pet.name) || "Votre animal";

        output.push({
          key: `birthday:${id}:${local.date}`,
          category: "birthday",
          title:
            `Joyeux anniversaire ${name} 🎉`,
          body:
            `Aujourd’hui, ${name} fête ses ${years} an${
              years > 1 ? "s" : ""
            } !`,
          url:
            `/?page=profile&pet=${encodeURIComponent(id)}`,
          recordId: id,
          due: now,
        });
      }
    }
  }

  return output;
}

Deno.serve(async (request: Request) => {
  try {
    if (request.method !== "POST") {
      return json(
        {
          ok: false,
          error: "Méthode non autorisée.",
        },
        405,
      );
    }

    const expectedSecret =
      getEnv(
        "ANIMOA_CRON_SECRET",
        "animoa_cron_secret",
      );

    const providedSecret =
      request.headers.get(
        "x-animoa-cron-secret",
      ) || "";

    if (
      !expectedSecret ||
      !constantTimeEqual(
        expectedSecret,
        providedSecret,
      )
    ) {
      return json(
        {
          ok: false,
          error: "Accès refusé.",
        },
        401,
      );
    }

    const supabaseUrl =
      getEnv("SUPABASE_URL");

    const serviceRoleKey =
      getEnv("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Configuration Supabase incomplète.",
      );
    }

    const publicKey =
      getEnv(
        "VAPID_PUBLIC_KEY",
        "ANIMOA_VAPID_PUBLIC_KEY",
      );

    const privateKey =
      getEnv(
        "VAPID_PRIVATE_KEY",
        "ANIMOA_VAPID_PRIVATE_KEY",
      );

    const subject =
      getEnv(
        "VAPID_SUBJECT",
        "ANIMOA_VAPID_SUBJECT",
      ) || "mailto:contact@animoa.fr";

    if (!publicKey || !privateKey) {
      throw new Error(
        "Clés VAPID absentes.",
      );
    }

    webpush.setVapidDetails(
      subject,
      publicKey,
      privateKey,
    );

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const now = new Date();

    const stats = {
      users: 0,
      candidates: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
    };

    const {
      data: rows,
      error: rowsError,
    } = await supabaseAdmin
      .from("animoa_user_data")
      .select("user_id,data,settings");

    if (rowsError) {
      throw new Error(
        `Lecture des données impossible : ${rowsError.message}`,
      );
    }

    for (const row of (rows || []) as Row[]) {
      stats.users++;

      const {
        data: subscriptions,
        error: subscriptionsError,
      } = await supabaseAdmin
        .from("animoa_push_subscriptions")
        .select(
          "id,endpoint,p256dh,auth_key",
        )
        .eq("user_id", row.user_id)
        .eq("enabled", true);

      if (subscriptionsError) {
        console.error(
          "Lecture des abonnements impossible :",
          subscriptionsError,
        );

        stats.failed++;
        continue;
      }

      if (!subscriptions?.length) continue;
      const {data: emails,error: emailError} = await supabaseAdmin.from("animoa_reminder_deliveries")
        .select("event_id,event_date,reminder_kind,status,sent_at").eq("user_id",row.user_id)
        .gte("event_date",shiftDate(now.toISOString().slice(0,10),-1))
        .lte("event_date",shiftDate(now.toISOString().slice(0,10),9));
      if (emailError) { console.error("Lecture état e-mail",{code:emailError.code}); stats.failed++; continue; }
      let candidates: Candidate[];
      try { candidates = candidatesFor(row,now,(emails || []) as EmailDelivery[]); }
      catch(error) { stats.failed++; console.error("Calcul des rappels",{message:error instanceof Error ? error.message : "Données invalides"}); continue; }
      for (const candidate of candidates) {
        for (
          const subscription of subscriptions || []
        ) {
          stats.candidates++;

          const {
            data: claim,
            error: claimError,
          } = await supabaseAdmin
            .from("animoa_push_deliveries")
            .insert({
              user_id: row.user_id,
              subscription_id:
                subscription.id,
              notification_key:
                candidate.key,
              category:
                candidate.category,
              title: candidate.title,
              body: candidate.body,
              status: "pending",
            })
            .select("id")
            .maybeSingle();

          if (claimError || !claim) {
            if (claimError && claimError.code !== "23505") { stats.failed++; console.error("Enregistrement Push",{code:claimError.code,message:claimError.message}); }
            else stats.skipped++;
            continue;
          }

          try {
            await webpush.sendNotification(
              {
                endpoint:
                  subscription.endpoint,
                keys: {
                  p256dh:
                    subscription.p256dh,
                  auth:
                    subscription.auth_key,
                },
              },
              JSON.stringify({
                title: candidate.title,
                body: candidate.body,
                tag: candidate.key,
                kind: candidate.category,
                url: candidate.url,
                recordId:
                  candidate.recordId || "",
              }),
              {
                TTL: 86400,
                urgency:
                  candidate.category ===
                    "appointment"
                    ? "high"
                    : "normal",
              },
            );

            const {error: logError} = await supabaseAdmin
              .from("animoa_push_deliveries")
              .update({
                status: "sent",
                sent_at:
                  new Date().toISOString(),
              })
              .eq("id", claim.id);

            if (logError) console.error("Journal Push accepté", {code:logError.code});
            stats.sent++;
          } catch (pushError: any) {
            const statusCode = Number(
              pushError?.statusCode || 0,
            );

            console.error(
              "Échec notification Push :",
              {
                message:
                  pushError?.message,
                statusCode:
                  pushError?.statusCode,
                candidate:
                  candidate.key,
              },
            );

            await supabaseAdmin
              .from("animoa_push_deliveries")
              .update({
                status: "failed",
                error_message: String(
                  pushError?.message ||
                    pushError,
                ).slice(0, 1000),
              })
              .eq("id", claim.id);

            stats.failed++;

            if (
              statusCode === 404 ||
              statusCode === 410
            ) {
              await supabaseAdmin
                .from(
                  "animoa_push_subscriptions",
                )
                .update({
                  enabled: false,
                })
                .eq(
                  "id",
                  subscription.id,
                );
            }
          }
        }
      }
    }

    console.log(
      "Résultat animoa-push-dispatch :",
      stats,
    );

    return json({
      ok: true,
      ...stats,
      now: now.toISOString(),
    });
  } catch (error: any) {
    console.error(
      "Erreur détaillée animoa-push-dispatch :",
      {
        message: error?.message,
        name: error?.name,
        stack: error?.stack,
        cause: error?.cause,
      },
    );

    return json(
      {
        ok: false,
        error:
          error?.message ||
          "Erreur serveur lors de l’envoi des notifications.",
      },
      500,
    );
  }
});