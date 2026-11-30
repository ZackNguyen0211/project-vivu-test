import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseAuthClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface TripRow {
  id: string;
  routes: Array<{ operator_id: string }>;
}

interface BookingSeatRow {
  booking_id: string;
  seat_code: string;
  bookings: Array<{
    booking_code: string;
    customer_name: string;
    customer_phone: string;
    status: string;
  }>;
}

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseAuthClient();
  if (!supabase) {
    return NextResponse.json({ error: "Authentication unavailable" }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Kiểm tra quyền OPERATOR
  const { data: profile } = await supabase
    .from("users")
    .select("role, operator_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "OPERATOR") {
    return NextResponse.json({ error: "Operator authorization required" }, { status: 403 });
  }

  const operatorId = profile.operator_id;
  if (!operatorId) {
    return NextResponse.json({ error: "Operator chưa được gán nhà xe" }, { status: 403 });
  }

  const tripId = request.nextUrl.searchParams.get("tripId");
  if (!tripId) {
    return NextResponse.json({ error: "tripId is required" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Admin client unavailable" }, { status: 503 });
  }

  // Verify operator owns this trip
  const { data: tripRaw, error: tripError } = await admin
    .from("trips")
    .select("id, routes(operator_id)")
    .eq("id", tripId)
    .maybeSingle();

  if (tripError || !tripRaw) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const trip = tripRaw as TripRow;
  const routeOperatorId = trip.routes?.[0]?.operator_id;
  if (!routeOperatorId || routeOperatorId !== operatorId) {
    return NextResponse.json({ error: "Access denied: trip does not belong to your operator" }, { status: 403 });
  }

  // Lấy danh sách hành khách (bypass RLS với admin client)
  const { data, error } = await admin
    .from("booking_seats")
    .select(`
      seat_code, booking_id,
      bookings(booking_code, customer_name, customer_phone, status)
    `)
    .eq("trip_id", tripId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const passengers = (data || []).map((row: BookingSeatRow) => {
    const booking = row.bookings?.[0];
    return {
      booking_id: row.booking_id,
      booking_code: booking?.booking_code || "",
      seat_code: row.seat_code,
      customer_name: booking?.customer_name || "",
      customer_phone: booking?.customer_phone || "",
      pickup_point: "Điểm đón trên vé",
      dropoff_point: "Điểm trả trên vé",
      payment_status:
        booking?.status === "PAID" || booking?.status === "CHECKED_IN"
          ? "PAID"
          : booking?.status === "CANCELLED_UNPAID"
            ? "CANCELLED_UNPAID"
            : "PENDING",
      checkin_status: booking?.status === "CHECKED_IN" ? "CHECKED_IN" : "WAITING",
    };
  });

  return NextResponse.json({ passengers });
}