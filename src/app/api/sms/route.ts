import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import twilio from "twilio";
import { hashPhone, maskPhone } from "@/lib/phone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RpcResult = {
  ok: boolean;
  idempotent?: boolean;
  error?: string;
  message?: string;
  booking_id?: string;
  short_code?: string;
  car_code?: string;
  car_title?: string;
  car_status?: string;
  hours?: number;
  status?: string;
};

type CarRow = {
  code: string;
  title: string;
  daily_rate_cents: number;
  pickup_zone: string;
  status: "available" | "held" | "booked";
};

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function twimlResponse(message: string, status = 200): NextResponse {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(
    message
  )}</Message></Response>`;

  return new NextResponse(xml, {
    status,
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function extractWebhookFields(req: NextRequest): Promise<{
  from: string;
  body: string;
  messageSid: string;
  rawBody: string;
  contentType: string;
  params: Record<string, string | string[]>;
}> {
  const contentType = req.headers.get("content-type") || "";
  const rawText = await req.text();

  if (contentType.includes("application/json")) {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText || "{}");
    } catch {
      parsed = {};
    }

    return {
      from: String(parsed.From ?? parsed.from ?? ""),
      body: String(parsed.Body ?? parsed.body ?? parsed.text ?? ""),
      messageSid: String(
        parsed.MessageSid ??
          parsed.messageSid ??
          parsed.message_sid ??
          req.headers.get("x-idempotency-key") ??
          ""
      ),
      rawBody: rawText,
      contentType,
      params: {},
    };
  }

  const params = new URLSearchParams(rawText);
  const formParams: Record<string, string | string[]> = {};
  params.forEach((value, key) => {
    const existing = formParams[key];
    if (existing === undefined) formParams[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else formParams[key] = [existing, value];
  });
  return {
    from: params.get("From") ?? params.get("from") ?? "",
    body: params.get("Body") ?? params.get("body") ?? "",
    messageSid:
      params.get("MessageSid") ??
      params.get("messageSid") ??
      req.headers.get("x-idempotency-key") ??
      "",
    rawBody: rawText,
    contentType,
    params: formParams,
  };
}

function isValidTwilioRequest(
  req: NextRequest,
  fields: Awaited<ReturnType<typeof extractWebhookFields>>
) {
  if (process.env.NODE_ENV !== "production" && process.env.SMS_WEBHOOK_SKIP_SIGNATURE_VALIDATION === "true") return true;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.headers.get("x-twilio-signature");
  if (!token || !signature) return false;
  const url = process.env.TWILIO_WEBHOOK_URL || req.url;
  if (fields.contentType.includes("application/json")) {
    return twilio.validateRequestWithBody(token, signature, url, fields.rawBody);
  }
  return twilio.validateRequest(token, signature, url, fields.params);
}

async function handleListCommand(
  supabase: ReturnType<typeof getServiceSupabase>
): Promise<string> {
  const { data, error } = await supabase
    .from("cars")
    .select("code, title, daily_rate_cents, pickup_zone, status")
    .order("code", { ascending: true });

  if (error || !data) {
    return "Unable to load cars right now. Text LIST again in a moment.";
  }

  const cars = data as CarRow[];
  if (cars.length === 0) {
    return "No cars available right now.";
  }

  const lines = cars.map((car) => {
    const dollars = Math.round(car.daily_rate_cents / 100);
    return `${car.code} (${car.status.toUpperCase()}, $${dollars}/d, ${car.pickup_zone}) - ${car.title}`;
  });

  return [
    "Cars:",
    ...lines,
    "Reply: HOLD <code> <hours>, CONFIRM <id>, or CANCEL <id>.",
  ].join("\n");
}

export async function POST(req: NextRequest) {
  try {
    const fields = await extractWebhookFields(req);
    if (!isValidTwilioRequest(req, fields)) {
      return new NextResponse("Invalid Twilio signature.", {
        status: process.env.TWILIO_AUTH_TOKEN ? 403 : 503,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const { from, body, messageSid } = fields;
    const trimmedBody = body.trim();

    if (!trimmedBody) {
      return twimlResponse(
        "Commands: LIST | HOLD <CODE> <HOURS> | CONFIRM <ID> | CANCEL <ID>"
      );
    }

    const parts = trimmedBody.split(/\s+/);
    const command = (parts[0] || "").toUpperCase();
    if (["HOLD", "CONFIRM", "CANCEL"].includes(command) && !messageSid.trim()) {
      return twimlResponse("Message ID missing. Please send your command again.", 400);
    }
    const supabase = getServiceSupabase();
    const maskedPhone = maskPhone(from);
    const phoneHash = hashPhone(from);

    if (command === "LIST" || command === "CARS" || command === "HELP") {
      const replyText = await handleListCommand(supabase);
      return twimlResponse(replyText);
    }

    if (command === "HOLD") {
      const carCode = (parts[1] || "").toUpperCase();
      const hours = Number.parseInt(parts[2] || "", 10);

      if (!carCode || Number.isNaN(hours) || hours < 1 || hours > 168) {
        return twimlResponse("Usage: HOLD <CODE> <HOURS> (e.g. HOLD CRV1 4)");
      }

      const { data, error } = await supabase.rpc("hold_car_sms", {
        p_car_code: carCode,
        p_hours: hours,
        p_phone_masked: maskedPhone,
        p_phone_hash: phoneHash,
        p_message_sid: messageSid,
      });

      if (error) {
        return twimlResponse("Hold failed due to a database error. Try again.");
      }

      const res = (data ?? {}) as RpcResult;
      if (!res.ok) {
        return twimlResponse(
          res.message || `Could not hold ${carCode}. Text LIST to check status.`
        );
      }

      const codeShort = res.short_code ?? "";
      return twimlResponse(
        `HELD ${res.car_code} (${res.car_title}) for ${res.hours}h. Hold ID: ${codeShort}. Reply CONFIRM ${codeShort} or CANCEL ${codeShort}.`
      );
    }

    if (command === "CONFIRM") {
      const holdRef = (parts[1] || "").trim();
      if (!holdRef) {
        return twimlResponse("Usage: CONFIRM <HOLD_ID> (e.g. CONFIRM A1B2C3)");
      }

      const { data, error } = await supabase.rpc("confirm_hold_sms", {
        p_hold_ref: holdRef,
        p_phone_hash: phoneHash,
        p_message_sid: messageSid,
      });

      if (error) {
        return twimlResponse("Confirm failed due to a database error. Try again.");
      }

      const res = (data ?? {}) as RpcResult;
      if (!res.ok) {
        return twimlResponse(res.message || `Could not confirm hold ${holdRef}.`);
      }

      const codeShort = res.short_code ?? holdRef.toUpperCase();
      return twimlResponse(
        `CONFIRMED booking ${codeShort} for ${res.car_code} (${res.hours ?? ""}h). Reply CANCEL ${codeShort} to release.`
      );
    }

    if (command === "CANCEL") {
      const holdRef = (parts[1] || "").trim();
      if (!holdRef) {
        return twimlResponse("Usage: CANCEL <HOLD_ID> (e.g. CANCEL A1B2C3)");
      }

      const { data, error } = await supabase.rpc("cancel_hold_sms", {
        p_hold_ref: holdRef,
        p_phone_hash: phoneHash,
        p_message_sid: messageSid,
      });

      if (error) {
        return twimlResponse("Cancel failed due to a database error. Try again.");
      }

      const res = (data ?? {}) as RpcResult;
      if (!res.ok) {
        return twimlResponse(res.message || `Could not cancel hold ${holdRef}.`);
      }

      const codeShort = res.short_code ?? holdRef.toUpperCase();
      return twimlResponse(
        `CANCELLED ${codeShort}. Car ${res.car_code} is now AVAILABLE.`
      );
    }

    return twimlResponse(
      "Unknown command. Use LIST, HOLD <CODE> <HOURS>, CONFIRM <ID>, or CANCEL <ID>."
    );
  } catch {
    return twimlResponse(
      "Service temporarily unavailable. Text LIST to check cars.",
      500
    );
  }
}

export async function GET() {
  return twimlResponse(
    "SMS webhook active. POST LIST, HOLD <CODE> <HOURS>, CONFIRM <ID>, or CANCEL <ID>."
  );
}
