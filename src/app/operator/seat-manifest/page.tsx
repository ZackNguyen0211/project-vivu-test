// src/app/operator/seat-manifest/page.tsx
"use client";

import React, { useEffect, useState } from "react";
import { ManifestPassengerRow } from "@/types/portal";
import SeatManifestClient from "@/components/operator/SeatManifestClient";

export default function SeatManifestPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const tripId = (typeof searchParams.tripId === "string" ? searchParams.tripId : null);
  const [passengers, setPassengers] = useState<ManifestPassengerRow[]>([]);
  const [loading, setLoading] = useState(!!tripId);

  useEffect(() => {
    if (!tripId) {
      return;
    }
    let cancelled = false;
    fetch(`/api/operator/manifest?tripId=${encodeURIComponent(tripId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Manifest API error: ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (!cancelled) {
          setPassengers(json.passengers || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("Manifest fetch failed:", err);
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tripId]);

  if (!tripId) {
    return (
      <div className="space-y-6 p-8">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-secondary uppercase">
            Xác nhận vé tiền mặt
          </span>
          <h1 className="font-display text-xl font-extrabold text-on-surface">
            Chưa chọn chuyến xe
          </h1>
          <p className="text-on-surface-variant mt-1">
            Vui lòng quay lại trang lịch trình và chọn chuyến xe để xem danh sách vé cần xác nhận.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6 p-8">
        <div className="flex flex-col gap-2">
          <div className="h-4 w-3/4 bg-slate-200 rounded animate-pulse" />
          <div className="h-3 w-1/2 bg-slate-200 rounded animate-pulse" />
        </div>
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs overflow-x-auto h-96">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <th key={i} className="py-3.5 px-4">
                    <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {[1, 2, 3, 4, 5].map((i) => (
                <tr key={i} className="hover:bg-slate-50/80">
                  <td className="py-4 px-4">
                    <div className="h-4 w-16 bg-slate-200 rounded animate-pulse mb-2" />
                    <div className="h-3 w-48 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-4 px-4"><div className="h-4 w-24 bg-slate-200 rounded animate-pulse" /></td>
                  <td className="py-4 px-4">
                    <div className="h-4 w-16 bg-slate-200 rounded animate-pulse mb-1" />
                    <div className="h-3 w-40 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-4 px-4"><div className="h-4 w-32 bg-slate-200 rounded animate-pulse" /></td>
                  <td className="py-4 px-4"><div className="h-4 w-16 bg-slate-200 rounded animate-pulse" /></td>
                  <td className="py-4 px-4 text-right"><div className="h-6 w-20 bg-slate-200 rounded animate-pulse" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return <SeatManifestClient initialPassengers={passengers} />;
}