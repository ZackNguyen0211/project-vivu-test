import { NextResponse } from "next/server";
import { createServerSupabaseAuthClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const bookingCode = searchParams.get("bookingCode")?.trim();
  if (!bookingCode) {
    return NextResponse.json(
      { error: "Thiếu mã đặt vé." },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseAuthClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Dịch vụ đặt vé chưa được cấu hình." },
      { status: 503 }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để kiểm tra thanh toán." },
      { status: 401 }
    );
  }

  const { data: booking, error } = await supabase
    .from("bookings")
    .select("status, expired_at")
    .eq("booking_code", bookingCode)
    .maybeSingle();

  if (error) {
    console.error("SePay payment status lookup failed:", error.message);
    return NextResponse.json(
      { error: "Không thể kiểm tra trạng thái thanh toán." },
      { status: 500 }
    );
  }
  if (!booking) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn đặt vé." },
      { status: 404 }
    );
  }

  const status =
    booking.status === "PAID" || booking.status === "CHECKED_IN"
      ? "PAID"
      : booking.status === "PENDING" &&
          booking.expired_at &&
          new Date(booking.expired_at).getTime() > Date.now()
        ? "PENDING"
        : "EXPIRED";

  return NextResponse.json(
    { status },
    { headers: { "Cache-Control": "no-store" } }
  );
}
