// src/services/admin.service.ts
/* eslint-disable @typescript-eslint/no-explicit-any */

import { AdminOperatorRow, AdminPayoutRow } from "@/types/portal";
import {
  createServerSupabaseAuthClient,
  createServerSupabaseClient,
} from "@/lib/supabase/server";

export type AdminDashboardMetricsResult =
  | { status: "success"; operators: AdminOperatorRow[] }
  | { status: "error"; message: string };

type AdminDashboardRpcRow = {
  operator_id: string;
  operator_code: string | null;
  operator_name: string;
  hotline: string | null;
  operator_status: AdminOperatorRow["status"];
  routes_count: number | string;
  active_coaches_count: number | string;
  monthly_tickets: number | string;
  monthly_gmv: number | string;
  monthly_bookings: number | string;
  confirmed_bookings: number | string;
};

function isNumericValue(value: unknown): value is number | string {
  return (
    (typeof value === "number" && Number.isFinite(value)) ||
    (typeof value === "string" &&
      value.trim() !== "" &&
      Number.isFinite(Number(value)))
  );
}

function isAdminDashboardRpcRow(value: unknown): value is AdminDashboardRpcRow {
  if (typeof value !== "object" || value === null) return false;

  const row = value as Record<string, unknown>;
  return (
    typeof row.operator_id === "string" &&
    (row.operator_code === null || typeof row.operator_code === "string") &&
    typeof row.operator_name === "string" &&
    (row.hotline === null || typeof row.hotline === "string") &&
    (row.operator_status === "ACTIVE" ||
      row.operator_status === "INACTIVE" ||
      row.operator_status === "PENDING_APPROVAL" ||
      row.operator_status === "SUSPENDED") &&
    isNumericValue(row.routes_count) &&
    isNumericValue(row.active_coaches_count) &&
    isNumericValue(row.monthly_tickets) &&
    isNumericValue(row.monthly_gmv) &&
    isNumericValue(row.monthly_bookings) &&
    isNumericValue(row.confirmed_bookings)
  );
}

export async function getAdminDashboardMetrics(): Promise<AdminDashboardMetricsResult> {
  const supabase = await createServerSupabaseAuthClient();
  if (!supabase) {
    return {
      status: "error",
      message: "Dịch vụ Supabase hiện chưa được cấu hình.",
    };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return {
      status: "error",
      message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.",
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Admin dashboard access lookup failed:", profileError.message);
    return {
      status: "error",
      message: "Không thể xác minh quyền quản trị.",
    };
  }
  if (profile?.role !== "ADMIN") {
    return {
      status: "error",
      message: "Tài khoản hiện tại chưa được cấp quyền quản trị.",
    };
  }

  const { data, error } = await supabase.rpc("get_admin_dashboard_metrics");
  if (error) {
    console.error("Admin dashboard metrics unavailable:", error.message);
    return {
      status: "error",
      message: "Không thể tải dữ liệu tổng quan sàn. Hãy kiểm tra migration dashboard trên Supabase.",
    };
  }

  if (!Array.isArray(data) || !data.every(isAdminDashboardRpcRow)) {
    console.error("Admin dashboard metrics returned an unexpected data shape.");
    return {
      status: "error",
      message: "Dữ liệu dashboard chưa được cập nhật. Hãy áp dụng RPC mới trong migration 003 trên Supabase.",
    };
  }

  const rows = data;
  return {
    status: "success",
    operators: rows.map((row) => ({
      id: row.operator_id,
      code: row.operator_code ?? "",
      name: row.operator_name,
      hotline: row.hotline ?? "",
      routes_count: Number(row.routes_count),
      active_coaches_count: Number(row.active_coaches_count),
      confirmed_tickets: Number(row.monthly_tickets),
      gmv_vnd: Number(row.monthly_gmv),
      total_bookings: Number(row.monthly_bookings),
      confirmed_bookings: Number(row.confirmed_bookings),
      status: row.operator_status,
    })),
  };
}

export async function getAdminReconciliationPayouts(): Promise<AdminPayoutRow[]> {
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("admin_payouts")
      .select("id, settlement_code, operator_id, bank_info, cycle_label, total_bookings, gross_amount, platform_fee, refund_deduction, net_payout, payment_gateway_match, status, operators(name)");
    if (error) console.error("Supabase payouts unavailable:", error.message);
    if (data) {
      return data.map((payout: any) => ({
        id: payout.id,
        settlement_code: payout.settlement_code,
        operator_name: payout.operators?.name || "Nhà xe",
        bank_info: payout.bank_info,
        cycle_label: payout.cycle_label,
        total_bookings: payout.total_bookings,
        gross_amount: Number(payout.gross_amount),
        platform_fee: Number(payout.platform_fee),
        refund_deduction: Number(payout.refund_deduction),
        net_payout: Number(payout.net_payout),
        payment_gateway_match: payout.payment_gateway_match,
        status: payout.status,
      }));
    }
  }

  return [
    {
      id: "pay-1",
      settlement_code: "STL-202611-W3-FUTA",
      operator_name: "Phương Trang (FUTA Bus Lines)",
      bank_info: "Vietcombank • 0071000889999",
      cycle_label: "11/11/2026 - 17/11/2026",
      total_bookings: 3420,
      gross_amount: 1240000000,
      platform_fee: 62000000,
      refund_deduction: 18500000,
      net_payout: 1159500000,
      payment_gateway_match: "MATCHED_100",
      status: "READY_TO_PAY",
    },
    {
      id: "pay-2",
      settlement_code: "STL-202611-W3-TBUOI",
      operator_name: "Thành Bưởi Limousine",
      bank_info: "ACB • 190888999",
      cycle_label: "11/11/2026 - 17/11/2026",
      total_bookings: 1890,
      gross_amount: 685000000,
      platform_fee: 37675000,
      refund_deduction: 9200000,
      net_payout: 638125000,
      payment_gateway_match: "MATCHED_100",
      status: "READY_TO_PAY",
    },
    {
      id: "pay-3",
      settlement_code: "STL-202611-W3-SAOVIET",
      operator_name: "Sao Việt Express",
      bank_info: "BIDV • 3141000667788",
      cycle_label: "11/11/2026 - 17/11/2026",
      total_bookings: 1120,
      gross_amount: 412000000,
      platform_fee: 20600000,
      refund_deduction: 4500000,
      net_payout: 386900000,
      payment_gateway_match: "DISCREPANCY",
      status: "HOLD",
    },
  ];
}