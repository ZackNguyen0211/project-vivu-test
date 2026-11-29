import "server-only";
import { SePayPgClient } from "sepay-pg-node";

interface SepayCheckoutParams {
  bookingCode: string;
  amount: number;
  customerId: string;
  appUrl: string;
}

export function createSepaySandboxCheckout({
  bookingCode,
  amount,
  customerId,
  appUrl,
}: SepayCheckoutParams): {
  action: string;
  fields: Record<string, string | number>;
} {
  const merchantId = process.env.SEPAY_SANDBOX_MERCHANT_ID;
  const secretKey = process.env.SEPAY_SANDBOX_SECRET_KEY;
  if (!merchantId || !secretKey) {
    throw new Error("SePay Sandbox merchant credentials are not configured.");
  }

  const appBaseUrl = new URL(appUrl);
  const allowedLocalHosts = ["localhost", "127.0.0.1"];
  if (
    appBaseUrl.protocol !== "https:" &&
    !(appBaseUrl.protocol === "http:" && allowedLocalHosts.includes(appBaseUrl.hostname))
  ) {
    throw new Error("APP_URL must use HTTPS, except for localhost development.");
  }

  const createReturnUrl = (result: "success" | "error" | "cancel") => {
    const url = new URL("/checkout", appBaseUrl);
    url.searchParams.set("bookingCode", bookingCode);
    url.searchParams.set("payment", result);
    return url.toString();
  };

  const client = new SePayPgClient({
    env: "sandbox",
    merchant_id: merchantId,
    secret_key: secretKey,
  });
  const signedFields = client.checkout.initOneTimePaymentFields({
    operation: "PURCHASE",
    payment_method: "BANK_TRANSFER",
    order_invoice_number: bookingCode,
    order_amount: amount,
    currency: "VND",
    order_description: `Thanh toan ve xe ${bookingCode}`,
    customer_id: customerId,
    success_url: createReturnUrl("success"),
    error_url: createReturnUrl("error"),
    cancel_url: createReturnUrl("cancel"),
  });

  const fields: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(signedFields)) {
    if (typeof value === "string" || typeof value === "number") {
      fields[key] = value;
    }
  }

  return {
    action: client.checkout.initCheckoutUrl(),
    fields,
  };
}
