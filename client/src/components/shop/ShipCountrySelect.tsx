import { AlertTriangle } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  SHIP_TO_COUNTRY_CODES,
  SHIP_TO_COUNTRY_OPTION_LABELS,
  type ShipToCountryCode,
} from "@shared/commerce-config";
import { parseShipToCountry, shipToViolation, type ShipToViolation } from "@shared/shipping-rate";
import type { CartItem } from "@/contexts/CartContext";

type SelectProps = {
  id: string;
  value: ShipToCountryCode;
  onChange: (country: ShipToCountryCode) => void;
};

/** Ship-to country <select>, shared by the cart and /checkout. */
export function ShipCountrySelect({ id, value, onChange }: SelectProps) {
  return (
    <div>
      <Label htmlFor={id}>Shipping country</Label>
      <select
        id={id}
        name="shipCountry"
        value={value}
        onChange={(e) => {
          const country = parseShipToCountry(e.target.value);
          if (country) onChange(country);
        }}
        className="border-input h-9 w-full rounded-md border bg-white px-3 py-1 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm"
      >
        {SHIP_TO_COUNTRY_CODES.map((code) => (
          <option key={code} value={code}>
            {SHIP_TO_COUNTRY_OPTION_LABELS[code]}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * The same rule the server enforces (shared/shipping-rate.ts shipToViolation),
 * run on the cart for an early message. Mixed bundles list their bottles only
 * on the server; the server's answer is the one that counts.
 */
export function cartShipViolation(
  country: ShipToCountryCode,
  items: CartItem[],
  merchandiseCents: number,
  appliedCode: { percentOff: number } | null
): ShipToViolation | null {
  return shipToViolation(
    country,
    items.map((item) => ({ productId: item.product.id, name: item.product.name })),
    merchandiseCents,
    appliedCode ? { percentOff: appliedCode.percentOff } : null
  );
}

export function ShipViolationNotice({ violation }: { violation: ShipToViolation | null }) {
  if (!violation) return null;
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>{violation.message}</p>
    </div>
  );
}
