import { redirect } from "next/navigation";
import MyBookingsClient from "@/components/my-bookings/MyBookingsClient";
import { getMyBookings } from "@/services/booking.service";

export const instant = false;

export default async function MyBookingsPage() {
  const result = await getMyBookings();

  if (result.status === "unauthenticated") {
    redirect("/login?redirect=%2Fme%2Fbookings");
  }

  return <MyBookingsClient initialResult={result} />;
}
