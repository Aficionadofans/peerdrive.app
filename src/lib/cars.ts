export type Car = {
  id: string;
  code: string;
  title: string;
  daily_rate_cents: number;
  pickup_zone: string;
  status: "available" | "held" | "booked";
  current_hold_id?: string | null;
};

export const sampleCars: Car[] = [
  { id: "sample-crv1", code: "CRV1", title: "Honda CR-V Hybrid AWD", daily_rate_cents: 7900, pickup_zone: "SoMa · Caltrain", status: "available" },
  { id: "sample-m3p2", code: "M3P2", title: "Tesla Model 3 Long Range", daily_rate_cents: 8900, pickup_zone: "Mission Bay", status: "available" },
  { id: "sample-rav4", code: "RAV4", title: "Toyota RAV4 Adventure", daily_rate_cents: 7500, pickup_zone: "Marina · Presidio", status: "available" },
  { id: "sample-civ5", code: "CIV5", title: "Honda Civic Sport Hatchback", daily_rate_cents: 5900, pickup_zone: "Hayes Valley", status: "available" },
];
