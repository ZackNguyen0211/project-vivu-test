import { NextResponse } from "next/server";
import { createSepaySandboxCheckout } from "@/lib/payment/sepay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseAuthClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  const bookingCode =
    body && typeof body === "object" && "bookingCode" in body
      ? body.bookingCode
      : null;
  if (typeof bookingCode !== "string" || !bookingCode.trim()) {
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
      { error: "Vui lòng đăng nhập để thanh toán." },
      { status: 401 }
    );
  }

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select("id, booking_code, total_amount, status, expired_at")
    .eq("booking_code", bookingCode.trim())
    .maybeSingle();

  if (bookingError) {
    console.error("SePay checkout booking lookup failed:", bookingError.message);
    return NextResponse.json(
      { error: "Không thể kiểm tra đơn đặt vé." },
      { status: 500 }
    );
  }
  if (!booking) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn đặt vé." },
      { status: 404 }
    );
  }
  if (
    booking.status !== "PENDING" ||
    !booking.expired_at ||
    new Date(booking.expired_at).getTime() <= Date.now()
  ) {
    return NextResponse.json(
      { error: "Thời gian giữ ghế đã hết. Vui lòng chọn ghế lại." },
      { status: 409 }
    );
  }

  const amount = Number(booking.total_amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    console.error("SePay checkout has an invalid booking amount.");
    return NextResponse.json(
      { error: "Số tiền thanh toán của đơn không hợp lệ." },
      { status: 500 }
    );
  }

  const appUrl = process.env.APP_URL;
  if (!appUrl) {
    return NextResponse.json(
      { error: "Thiếu cấu hình APP_URL cho cổng thanh toán." },
      { status: 503 }
    );
  }

  let checkout: ReturnType<typeof createSepaySandboxCheckout>;
  try {
    checkout = createSepaySandboxCheckout({
      bookingCode: booking.booking_code,
      amount,
      customerId: user.id,
      appUrl,
    });
  } catch (error) {
    console.error(
      "SePay Sandbox checkout configuration failed:",
      error instanceof Error ? error.message : "Unknown configuration error"
    );
    return NextResponse.json(
      { error: "Cấu hình SePay Sandbox chưa đầy đủ hoặc không hợp lệ." },
      { status: 503 }
    );
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Thiếu cấu hình máy chủ để khởi tạo thanh toán." },
      { status: 503 }
    );
  }

  const { error: paymentError } = await admin.rpc("initialize_sepay_payment", {
    p_booking_id: booking.id,
    p_amount: amount,
  });
  if (paymentError) {
    console.error("SePay payment initialization failed:", paymentError.message);
    return NextResponse.json(
      { error: "Không thể khởi tạo thanh toán cho đơn đặt vé." },
      { status: 409 }
    );
  }

  return NextResponse.json(checkout, {
    headers: { "Cache-Control": "no-store" },
  });
}
