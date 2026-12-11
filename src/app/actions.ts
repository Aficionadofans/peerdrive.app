"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

const getServiceClient = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not connected yet. Add your project keys to .env.local.");
  return createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
};

export async function holdCar(formData: FormData) {
  const carCode = String(formData.get("car_code") ?? "").trim();
  const hours = Number(formData.get("hours"));
  const phone = String(formData.get("phone") ?? "").replace(/[^\d+]/g, "");
  if (!/^[a-z\d-]{3,12}$/i.test(carCode)) return { ok: false, message: "Choose a car to hold." };
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) return { ok: false, message: "Choose between 1 and 168 hours." };
  if (phone.replace(/\D/g, "").length < 7 || phone.length > 24) return { ok: false, message: "Enter a valid mobile number." };

  try {
    const supabase = getServiceClient();
    const sid = `web-${crypto.randomUUID()}`;
    const { data, error } = await supabase.rpc("hold_car_sms", {
      p_car_code: carCode, p_hours: hours, p_phone_masked: `${phone.slice(0, 2)}•••${phone.slice(-2)}`, p_message_sid: sid,
    });
    if (error) throw error;
    const result = data as { ok: boolean; error?: string; message?: string; short_code?: string; car_title?: string; hours?: number };
    if (!result.ok) return { ok: false, message: result.message ?? "That car is unavailable." };
    revalidatePath("/");
    return { ok: true, message: "Your car is on hold.", shortCode: result.short_code, carTitle: result.car_title, hours: result.hours };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not place your hold." };
  }
}
