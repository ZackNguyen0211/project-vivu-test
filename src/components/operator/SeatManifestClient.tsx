"use client";

import React, { useState } from "react";
import { ManifestPassengerRow } from "@/types/portal";

export default function SeatManifestClient({
  initialPassengers,
}: {
  initialPassengers: ManifestPassengerRow[];
}) {
  const [passengers, setPassengers] = useState(initialPassengers);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const handleBookingAction = async (
    bookingCode: string,
    action: "confirm" | "reject"
  ) => {
    setBusyCode(bookingCode);
    setActionError(null);
    setActionMessage(null);
    try {
      const response = await fetch(`/api/operator/bookings/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingCode }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof result === "object" &&
            result !== null &&
            "error" in result
            ? String((result as { error: unknown }).error)
            : "Không thể cập nhật vé."
        );
      }

      setPassengers((previous) =>
        previous.map((passenger) =>
          passenger.booking_code === bookingCode
            ? {
                ...passenger,
                payment_status:
                  action === "confirm" ? "PAID" : "CANCELLED_UNPAID",
              }
            : passenger
        )
      );
      setActionMessage(
        action === "confirm"
          ? `Đã xác nhận thanh toán tiền mặt cho vé ${bookingCode}. Vé đã có hiệu lực.`
          : `Đã từ chối vé ${bookingCode}. Vé đã bị hủy do chưa thanh toán thành công.`
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Không thể cập nhật vé."
      );
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200">
        <span className="text-xs font-bold text-secondary uppercase">
          Xác nhận vé tiền mặt • Chuyến TRIP-DL-2200
        </span>
        <h1 className="font-display text-xl font-extrabold text-on-surface">
          TP. Hồ Chí Minh ➔ Đà Lạt • Xuất bến 22:00
        </h1>
      </div>

      {actionMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold">
          {actionMessage}
        </div>
      )}
      {actionError && (
        <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-xs font-bold">
          {actionError}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-on-surface-variant">
              <th className="py-3.5 px-4">Số ghế</th>
              <th className="py-3.5 px-4">Mã vé</th>
              <th className="py-3.5 px-4">Hành khách</th>
              <th className="py-3.5 px-4">Điểm đón / Điểm trả</th>
              <th className="py-3.5 px-4">Thanh toán tiền mặt</th>
              <th className="py-3.5 px-4">Hành động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {passengers.map((passenger) => (
              <tr key={passenger.booking_id}>
                <td className="py-4 px-4">
                  <span className="px-2.5 py-1 rounded bg-primary-container text-secondary-container font-display font-extrabold">
                    {passenger.seat_code}
                  </span>
                </td>
                <td className="py-4 px-4 font-mono font-bold">
                  {passenger.booking_code}
                </td>
                <td className="py-4 px-4">
                  <span className="font-bold block">{passenger.customer_name}</span>
                  <span className="text-on-surface-variant">{passenger.customer_phone}</span>
                </td>
                <td className="py-4 px-4">
                  <span className="block">Đón: {passenger.pickup_point}</span>
                  <span className="text-on-surface-variant">Trả: {passenger.dropoff_point}</span>
                </td>
                <td className="py-4 px-4">
                  <span
                    className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                      passenger.payment_status === "PAID"
                        ? "bg-emerald-100 text-emerald-800"
                        : passenger.payment_status === "CANCELLED_UNPAID"
                          ? "bg-error-container text-on-error-container"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {passenger.payment_status === "PAID"
                      ? "ĐÃ XÁC NHẬN"
                      : passenger.payment_status === "CANCELLED_UNPAID"
                        ? "ĐÃ HỦY - CHƯA THU TIỀN"
                        : "CHƯA THANH TOÁN"}
                  </span>
                </td>
                <td className="py-4 px-4">
                  {passenger.payment_status === "PENDING" ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyCode === passenger.booking_code}
                        onClick={() => handleBookingAction(passenger.booking_code, "confirm")}
                        className="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white disabled:opacity-50"
                      >
                        Xác nhận
                      </button>
                      <button
                        type="button"
                        disabled={busyCode === passenger.booking_code}
                        onClick={() => handleBookingAction(passenger.booking_code, "reject")}
                        className="rounded-lg bg-error px-3 py-2 font-bold text-white disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                    </div>
                  ) : (
                    <span className="text-on-surface-variant">Đã xử lý</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
