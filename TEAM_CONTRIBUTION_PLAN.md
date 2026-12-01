# Kế hoạch chia phần code ViVuCoach

Phân công dưới đây đối chiếu trực tiếp với mục **Project tree** trong `README.md`. Mỗi đường dẫn code/config dùng chung được giao một owner chính; khi ghép lại phải giữ nguyên cấu trúc thư mục để ứng dụng chạy trong cùng một repository.

## Thành viên 1 — Backend, database và cấu hình chung (40%)

- `src/app/api/**` — toàn bộ API auth, booking và operator.
- `src/app/403/**`, `src/app/layout.tsx`, `src/app/globals.css`
- `src/proxy.ts`
- `src/lib/supabase/**`
- `src/services/**`
- `src/types/**`
- `supabase/**` — ba migration và `seed.sql`.
- Cấu hình để cài/chạy/build dự án: `eslint.config.mjs`, `next.config.ts`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`.
- Hướng dẫn dự án: `AGENTS.md`.
- Kiểm tra runtime hiện có: `.tsupgrader/runtime-validation/eval-plan.json` và `.tsupgrader/runtime-validation/tests/**`.

**Phạm vi:** Auth và phân quyền; API; truy vấn/service; hợp đồng type; schema, RLS, RPC và seed; cấu hình tích hợp. Đây là owner của các hợp đồng backend mà hai thành viên còn lại sử dụng.

## Thành viên 2 — Giao diện và luồng khách hàng (35%)

- Toàn bộ `src/app/(customer)/**` — trang chủ, tìm chuyến, chọn ghế, checkout, đăng nhập, partner registration, tra cứu và booking của khách.
- `src/components/home/**`
- `src/components/search/**`
- `src/components/seats/**`
- `src/components/checkout/**`
- `src/components/my-bookings/**`
- `src/components/ticket/**`
- `src/components/partner/**`
- Trong `src/components/layout/`: `BookingStepHeader.tsx`, `BookingStepProgress.tsx`, `CustomerFooter.tsx`, `CustomerHeader.tsx`.

**Phạm vi:** UI khách hàng và các tương tác trong hành trình tìm chuyến → chọn ghế → đặt vé → xem trạng thái/vé. Phối hợp với thành viên 1 khi cần đổi API, service hoặc `src/types/**`.

## Thành viên 3 — Giao diện operator và admin (25%)

- Toàn bộ `src/app/operator/**` — layout, trips, loading và seat manifest.
- Toàn bộ `src/app/admin/**` — layout, dashboard và reconciliation.
- Toàn bộ `src/components/operator/**`
- `src/components/layout/PortalShell.tsx`

**Phạm vi:** UI nhà xe và quản trị viên. Dùng API/service/type do thành viên 1 sở hữu; phối hợp trước nếu giao diện cần thay đổi hợp đồng dữ liệu hoặc trạng thái.

## Đối chiếu độ bao phủ theo README

| Nhóm trong project tree | Owner |
| --- | --- |
| `src/app/(customer)/**` và component khách hàng | Thành viên 2 |
| `src/app/admin/**`, `src/app/operator/**`, component operator/admin | Thành viên 3 |
| `src/app/api/**`, `src/app/403/**`, root layout/style, `src/proxy.ts` | Thành viên 1 |
| `src/lib/**`, `src/services/**`, `src/types/**`, `supabase/**` | Thành viên 1 |
| File cấu hình và kiểm tra được liệt kê ở trên | Thành viên 1 |

Như vậy, toàn bộ file code trong `src/` và `supabase/` của README đã có owner; các phần UI được tách khỏi service/API/database để tránh hai người cùng sở hữu một file.

## File không chia theo phần code

- `README.md`, `Document for ViVuCoach.md` và file kế hoạch này là tài liệu dự án, không tính vào phần code của từng thành viên.
- `.tsupgrader/runtime-validation/recording-requests/**`, `standalone-result.json` và nội dung ghi nhận browser trong `.tsupgrader/` là dữ liệu validation tạm sinh ra, không phải code chức năng để upload. Chỉ giữ eval plan và test đã nêu nếu nhóm muốn mang cấu hình kiểm tra sang repository mới.
- Không upload `.env.local`, credentials, token hoặc service-role key. `node_modules/` và `.next/` là thư mục sinh ra khi cài/build, không phải phần đóng góp.
