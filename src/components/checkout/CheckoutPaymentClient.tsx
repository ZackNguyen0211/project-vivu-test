"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BookingStepHeader from "@/components/layout/BookingStepHeader";

interface CheckoutPaymentClientProps {
  tripId: string;
  seatList: string[];
  pickupStopId: string;
  dropoffStopId: string;
  amount: number;
  returnBookingCode?: string;
  paymentReturn?: "success" | "error" | "cancel";
}

interface SepayCheckoutResponse {
  action: string;
  fields: Record<string, string | number>;
}

type PaymentStatus = "checking" | "error" | "expired" | "timeout";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorMessage(value: unknown, fallback: string): string {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return fallback;
}

export default function CheckoutPaymentClient({
  tripId,
  seatList,
  pickupStopId,
  dropoffStopId,
  amount,
  returnBookingCode,
  paymentReturn,
}: CheckoutPaymentClientProps) {
  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [bookingCode, setBookingCode] = useState("");
  const [displayAmount, setDisplayAmount] = useState(amount);
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [customerName, setCustomerName] = useState("Nguyễn Hà Thành");
  const [customerPhone, setCustomerPhone] = useState("0912345678");
  const [customerEmail, setCustomerEmail] = useState("thanh.nguyen@gmail.com");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("checking");
  const [pollGeneration, setPollGeneration] = useState(0);

  useEffect(() => {
    if (returnBookingCode && paymentReturn) return;
    if (!bookingCode) return;

    const timer = setInterval(() => {
      setSecondsLeft((previous) => (previous > 0 ? previous - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [bookingCode, paymentReturn, returnBookingCode]);

  useEffect(() => {
    if (!returnBookingCode || !paymentReturn) return;

    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const pollStatus = async () => {
      try {
        const response = await fetch(
          `/api/payments/sepay/status?bookingCode=${encodeURIComponent(returnBookingCode)}`,
          { cache: "no-store" }
        );
        const result: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            getErrorMessage(result, "Không thể kiểm tra trạng thái thanh toán.")
          );
        }

        if (!isRecord(result) || typeof result.status !== "string") {
          throw new Error("Phản hồi trạng thái thanh toán không hợp lệ.");
        }
        if (!active) return;

        if (result.status === "PAID") {
          router.replace(`/bookings/${encodeURIComponent(returnBookingCode)}`);
          return;
        }
        if (result.status === "EXPIRED") {
          setPaymentStatus("expired");
          return;
        }
        setPaymentStatus("checking");
        setBookingError("");
      } catch (error) {
        if (!active) return;
        setPaymentStatus("error");
        setBookingError(
          error instanceof Error
            ? error.message
            : "Không thể kiểm tra trạng thái thanh toán."
        );
      }

      attempts += 1;
      if (active && attempts < 60) {
        timer = setTimeout(() => void pollStatus(), 3000);
      } else if (active) {
        setPaymentStatus("timeout");
      }
    };

    void pollStatus();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [paymentReturn, pollGeneration, returnBookingCode, router]);

  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  const formattedAmount = new Intl.NumberFormat("vi-VN").format(displayAmount);

  const handleStartPayment = async () => {
    if (!tripId || seatList.length === 0) {
      setBookingError("Thiếu thông tin chuyến hoặc ghế. Vui lòng chọn lại.");
      return;
    }
    if (customerName.trim().length < 2) {
      setBookingError("Vui lòng nhập họ tên hành khách.");
      return;
    }
    if (customerPhone.trim().length < 8) {
      setBookingError("Vui lòng nhập số điện thoại hợp lệ.");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail.trim())) {
      setBookingError("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }

    setCreatingPayment(true);
    setBookingError("");

    try {
      let activeBookingCode = bookingCode;
      if (!activeBookingCode) {
        const bookingResponse = await fetch("/api/bookings/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tripId,
            seatCodes: seatList,
            customerName,
            customerPhone,
            customerEmail,
            pickupStopId,
            dropoffStopId,
          }),
        });
        const bookingResult: unknown = await bookingResponse.json();
        if (!bookingResponse.ok) {
          throw new Error(
            getErrorMessage(bookingResult, "Không thể giữ ghế.")
          );
        }
        if (
          !isRecord(bookingResult) ||
          typeof bookingResult.booking_code !== "string" ||
          typeof bookingResult.expires_at !== "string"
        ) {
          throw new Error("Phản hồi tạo đơn đặt vé không hợp lệ.");
        }

        activeBookingCode = bookingResult.booking_code;
        setBookingCode(activeBookingCode);
        if (typeof bookingResult.total_amount === "number") {
          setDisplayAmount(bookingResult.total_amount);
        }
        setSecondsLeft(
          Math.max(
            0,
            Math.floor(
              (new Date(bookingResult.expires_at).getTime() - Date.now()) /
                1000
            )
          )
        );
      }

      const checkoutResponse = await fetch("/api/payments/sepay/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingCode: activeBookingCode }),
      });
      const checkoutResult: unknown = await checkoutResponse.json();
      if (!checkoutResponse.ok) {
        throw new Error(
          getErrorMessage(
            checkoutResult,
            "Không thể khởi tạo thanh toán SePay Sandbox."
          )
        );
      }
      if (
        !isRecord(checkoutResult) ||
        typeof checkoutResult.action !== "string" ||
        !isRecord(checkoutResult.fields)
      ) {
        throw new Error("Phản hồi khởi tạo thanh toán không hợp lệ.");
      }

      const fields: SepayCheckoutResponse["fields"] = {};
      for (const [name, value] of Object.entries(checkoutResult.fields)) {
        if (typeof value !== "string" && typeof value !== "number") {
          throw new Error("Dữ liệu thanh toán SePay không hợp lệ.");
        }
        fields[name] = value;
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = checkoutResult.action;
      form.style.display = "none";
      for (const [name, value] of Object.entries(fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = String(value);
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (error) {
      setBookingError(
        error instanceof Error
          ? error.message
          : "Không thể khởi tạo thanh toán SePay Sandbox."
      );
    } finally {
      setCreatingPayment(false);
    }
  };

  if (returnBookingCode && paymentReturn) {
    const returnMessage =
      paymentReturn === "cancel"
        ? "Bạn đã quay lại từ màn hình thanh toán SePay. Đơn hàng vẫn đang được kiểm tra."
        : paymentReturn === "error"
          ? "SePay báo giao dịch chưa hoàn tất. Hệ thống vẫn đang kiểm tra trạng thái đơn."
          : "SePay đã chuyển về ứng dụng. Đang chờ IPN xác nhận giao dịch Sandbox.";

    return (
      <div className="min-h-screen bg-surface pb-16">
        <BookingStepHeader currentStep={3} />
        <main className="max-w-2xl mx-auto px-6 pt-12">
          <section className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-8 text-center shadow-sm">
            <span className="material-symbols-outlined mb-3 text-5xl text-secondary">
              {paymentStatus === "expired" ? "timer_off" : "sync"}
            </span>
            <h1 className="font-display text-xl font-extrabold text-on-surface">
              {paymentStatus === "expired"
                ? "Đơn giữ chỗ đã hết hạn"
                : paymentStatus === "timeout"
                  ? "Chưa nhận được xác nhận thanh toán"
                  : "Đang xác nhận thanh toán"}
            </h1>
            <p className="mt-3 text-sm text-on-surface-variant">
              {returnMessage}
            </p>
            <p className="mt-4 rounded-lg bg-surface-container-low px-4 py-3 font-mono text-sm font-bold text-primary-container">
              Mã đơn: {returnBookingCode}
            </p>
            {bookingError && (
              <p className="mt-3 text-sm font-semibold text-error">
                {bookingError}
              </p>
            )}
            {(paymentStatus === "timeout" || paymentStatus === "error") && (
              <button
                type="button"
                onClick={() => {
                  setPaymentStatus("checking");
                  setBookingError("");
                  setPollGeneration((previous) => previous + 1);
                }}
                className="mt-6 min-h-11 rounded-xl bg-primary-container px-5 py-3 text-sm font-bold text-on-primary"
              >
                Kiểm tra lại trạng thái
              </button>
            )}
            <p className="mt-5 text-xs text-on-surface-variant">
              Chỉ IPN hợp lệ từ SePay mới xác nhận đơn và phát hành vé.
            </p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface pb-16">
      <BookingStepHeader currentStep={3} />

      <div className="border-b border-secondary-container/40 bg-secondary-fixed px-6 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs font-bold text-on-secondary-fixed">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg text-secondary">
              timer
            </span>
            <span>
              Ghế <strong>{seatList.join(", ")}</strong> sẽ được giữ trong 10
              phút sau khi xác nhận.
            </span>
          </div>
          <div className="rounded-full bg-primary-container px-3 py-1 font-mono text-sm text-secondary-container">
            {bookingCode ? `Thời gian giữ chỗ còn: ${minutes}:${seconds}` : "Giữ chỗ 10 phút"}
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-6 pt-8 lg:grid-cols-12 lg:px-12">
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-on-surface">
                1. Thông tin hành khách & nhận vé điện tử
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-on-surface">
                  Họ và tên hành khách *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-on-surface">
                  Số điện thoại liên hệ *
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-sm font-semibold"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-on-surface">
                  Email nhận vé điện tử *
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(event) => setCustomerEmail(event.target.value)}
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-sm font-semibold"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-6 shadow-xs">
            <h2 className="font-display text-lg font-bold text-on-surface">
              2. Thanh toán bằng mã QR
            </h2>
            <div className="flex items-start gap-4 rounded-xl border-2 border-secondary-container bg-secondary-fixed/30 p-4">
              <span className="material-symbols-outlined text-2xl text-secondary">
                qr_code_scanner
              </span>
              <div>
                <h3 className="font-display text-sm font-extrabold text-primary-container">
                  SePay Sandbox · VietQR
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                  Mã QR được tạo trong cổng thanh toán thử nghiệm của SePay.
                  Quét và hoàn tất thao tác trên điện thoại để kiểm thử luồng
                  xác nhận; Sandbox không chuyển tiền thật.
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="lg:col-span-5">
          <div className="space-y-5 rounded-2xl bg-primary-container p-6 text-on-primary shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <span className="text-xs font-bold uppercase text-secondary-container">
                  Mã đơn giữ chỗ
                </span>
                <h3 className="font-mono text-xl font-extrabold text-white">
                  {bookingCode || "Tạo sau khi xác nhận"}
                </h3>
              </div>
              <div className="text-right">
                <span className="block text-xs text-on-primary-container">
                  Tổng thanh toán
                </span>
                <span className="font-display text-2xl font-extrabold tabular-nums text-secondary-container">
                  {formattedAmount}₫
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-white/10 p-4 text-sm">
              <div className="flex items-center gap-2 font-bold text-secondary-container">
                <span className="material-symbols-outlined">verified_user</span>
                Chỉ phát hành vé sau khi nhận IPN hợp lệ
              </div>
              <p className="mt-2 text-xs leading-relaxed text-on-primary-container">
                Trạng thái thanh toán được xác nhận từ máy chủ SePay và đối
                chiếu với số tiền, mã đơn trước khi vé được kích hoạt.
              </p>
            </div>

            {bookingError && (
              <div className="rounded-xl border border-error/30 bg-error/10 px-4 py-3 text-xs font-bold text-white">
                {bookingError}
              </div>
            )}

            <button
              type="button"
              disabled={
                creatingPayment ||
                (Boolean(bookingCode) && secondsLeft === 0)
              }
              onClick={handleStartPayment}
              className="w-full rounded-xl bg-white py-4 font-display text-sm font-extrabold text-primary-container shadow-lg transition-all hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creatingPayment
                ? "ĐANG KẾT NỐI SEPAY..."
                : bookingCode
                  ? "THỬ MỞ LẠI THANH TOÁN"
                  : "XÁC NHẬN & GIỮ GHẾ 10 PHÚT"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
