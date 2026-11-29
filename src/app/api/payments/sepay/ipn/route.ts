import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesSecret(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function parseVndAmount(value: unknown): number | null {
  const amount =
    typeof value === "number" || typeof value === "string"
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export async function POST(request: Request) {
  const expectedSecret = process.env.SEPAY_IPN_SECRET_KEY;
  if (!expectedSecret) {
    console.error("SePay IPN secret is not configured.");
    return NextResponse.json(
      { error: "SePay IPN chưa được cấu hình." },
      { status: 503 }
    );
  }

  const providedSecret = request.headers.get("x-secret-key");
  if (!providedSecret || !matchesSecret(expectedSecret, providedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload IPN không phải JSON hợp lệ." },
      { status: 400 }
    );
  }

  if (!isRecord(payload)) {
    return NextResponse.json(
      { error: "Payload IPN không hợp lệ." },
      { status: 400 }
    );
  }

  if (payload.notification_type !== "ORDER_PAID") {
    return NextResponse.json({ success: true });
  }

  const order = payload.order;
  const transaction = payload.transaction;
  if (!isRecord(order) || !isRecord(transaction)) {
    return NextResponse.json(
      { error: "Thiếu thông tin đơn hàng hoặc giao dịch." },
      { status: 400 }
    );
  }

  const bookingCode = order.order_invoice_number;
  const transactionId = transaction.transaction_id;
  const orderAmount = parseVndAmount(order.order_amount);
  const transactionAmount = parseVndAmount(transaction.transaction_amount);
  if (
    typeof bookingCode !== "string" ||
    !bookingCode ||
    typeof transactionId !== "string" ||
    !transactionId ||
    order.order_status !== "CAPTURED" ||
    order.order_currency !== "VND" ||
    transaction.transaction_status !== "APPROVED" ||
    transaction.transaction_type !== "PAYMENT" ||
    transaction.transaction_currency !== "VND" ||
    orderAmount === null ||
    transactionAmount === null ||
    orderAmount !== transactionAmount
  ) {
    return NextResponse.json(
      { error: "Thông tin giao dịch SePay không hợp lệ." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    console.error("Supabase service-role client is not configured for SePay IPN.");
    return NextResponse.json(
      { error: "Máy chủ chưa được cấu hình để xác nhận thanh toán." },
      { status: 503 }
    );
  }

  const { data: result, error } = await admin.rpc("confirm_sepay_payment", {
    p_booking_code: bookingCode,
    p_transaction_id: transactionId,
    p_amount: orderAmount,
    p_raw_payload: payload,
  });
  if (error) {
    console.error("SePay IPN confirmation failed:", error.message);
    return NextResponse.json(
      { error: "Không thể xác nhận thanh toán." },
      { status: 500 }
    );
  }

  if (result === "late") {
    console.warn("SePay Sandbox payment arrived after booking expiry:", bookingCode);
  } else if (result !== "paid" && result !== "already_paid") {
    console.error("SePay IPN returned an unexpected confirmation result.");
    return NextResponse.json(
      { error: "Kết quả xác nhận thanh toán không hợp lệ." },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
