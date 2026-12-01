# Kế hoạch chia phần code ViVuCoach

Phân công dưới đây đối chiếu trực tiếp với mục **Project tree** trong `README.md`. Mỗi đường dẫn code/config dùng chung được giao một owner chính; khi ghép lại phải giữ nguyên cấu trúc thư mục để ứng dụng chạy trong cùng một repository.

## Thành viên 1 — Backend, database và cấu hình chung (40%)

- `src/app/api/**` — toàn bộ API auth, booking, admin xét duyệt hồ sơ đối tác và operator.
- `src/app/403/**`, `src/app/layout.tsx`, `src/app/globals.css`
- `src/proxy.ts`
- `src/lib/supabase/**`
- `src/services/**`
- `src/types/**`
- `supabase/**` — bốn migration và `seed.sql`.
- Cấu hình để cài/chạy/build dự án: `eslint.config.mjs`, `next.config.ts`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`.
- Hướng dẫn dự án: `AGENTS.md`.
- Kiểm tra runtime hiện có: `.tsupgrader/runtime-validation/eval-plan.json` và `.tsupgrader/runtime-validation/tests/**`.

**Phạm vi:** Auth và phân quyền; API; truy vấn/service; hợp đồng type; schema, RLS, RPC và seed; cấu hình tích hợp. Thành viên này sở hữu logic chuyển role của cùng một Supabase Auth user từ `USER` sang `OPERATOR` khi admin duyệt, cùng liên kết `operator_id`. Google OAuth cần cấu hình riêng ở Google Cloud và Supabase; không đưa client secret vào repository. Đây là owner của các hợp đồng backend mà hai thành viên còn lại sử dụng.

## Thành viên 2 — Giao diện và luồng khách hàng (35%)

- Toàn bộ `src/app/(customer)/**` — trang chủ, tìm chuyến, chọn ghế, checkout, đăng nhập, partner registration, tra cứu và booking của khách.
- `src/components/home/**`
- `src/components/search/**`
- `src/components/seats/**`
- `src/components/checkout/**`
- `src/components/my-bookings/**`
- `src/components/ticket/**`
- `src/components/auth/LoginClient.tsx`
- `src/components/partner/**`
- Trong `src/components/layout/`: `BookingStepHeader.tsx`, `BookingStepProgress.tsx`, `CustomerFooter.tsx`, `CustomerHeader.tsx`.

**Phạm vi:** UI khách hàng, đăng nhập/đăng ký và partner application; các tương tác trong hành trình tìm chuyến → chọn ghế → đặt vé → xem trạng thái/vé. Partner application dùng identity đăng nhập hiện có, không tạo loại credentials riêng cho shop; sau khi được duyệt, backend đổi role của identity đó thành `OPERATOR`. Phối hợp với thành viên 1 khi cần đổi API, service hoặc `src/types/**`.

## Thành viên 3 — Giao diện operator và admin (25%)

- Toàn bộ `src/app/operator/**` — layout, trips, loading và seat manifest.
- Toàn bộ `src/app/admin/**` — layout, dashboard và reconciliation.
- `src/components/admin/**` — hàng chờ và thao tác xét duyệt hồ sơ nhà xe.
- Toàn bộ `src/components/operator/**`
- `src/components/layout/PortalShell.tsx`

**Phạm vi:** UI nhà xe và quản trị viên, bao gồm xem hồ sơ chờ duyệt và thao tác approve/reject. Dùng API/service/type do thành viên 1 sở hữu; phối hợp trước nếu giao diện cần thay đổi hợp đồng dữ liệu hoặc trạng thái.

## Đối chiếu độ bao phủ theo README

| Nhóm trong project tree | Owner |
| --- | --- |
| `src/app/(customer)/**` và component khách hàng | Thành viên 2 |
| `src/app/api/**` (bao gồm admin partner review), `src/app/403/**`, root layout/style, `src/proxy.ts` | Thành viên 1 |
| `src/app/admin/**`, `src/app/operator/**`, `src/components/admin/**`, `src/components/operator/**` | Thành viên 3 |
| `src/lib/**`, `src/services/**`, `src/types/**`, `supabase/**` | Thành viên 1 |
| File cấu hình và kiểm tra được liệt kê ở trên | Thành viên 1 |

Như vậy, toàn bộ file code trong `src/` và `supabase/` của README đã có owner; các phần UI được tách khỏi service/API/database để tránh hai người cùng sở hữu một file.

## File không chia theo phần code

- `README.md`, `Document for ViVuCoach.md` và file kế hoạch này là tài liệu dự án, không tính vào phần code của từng thành viên.
- `.tsupgrader/runtime-validation/recording-requests/**`, `standalone-result.json` và nội dung ghi nhận browser trong `.tsupgrader/` là dữ liệu validation tạm sinh ra, không phải code chức năng để upload. Chỉ giữ eval plan và test đã nêu nếu nhóm muốn mang cấu hình kiểm tra sang repository mới.
- Không upload `.env.local`, credentials, token hoặc service-role key. `node_modules/` và `.next/` là thư mục sinh ra khi cài/build, không phải phần đóng góp.
