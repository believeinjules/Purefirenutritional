import { useCallback, useEffect, useState } from "react";
import { DEFAULT_SHIP_TO_COUNTRY, type ShipToCountryCode } from "@shared/commerce-config";
import { parseShipToCountry } from "@shared/shipping-rate";

const STORAGE_KEY = "pf_ship_country";

function readStored(): ShipToCountryCode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return (stored && parseShipToCountry(stored)) || DEFAULT_SHIP_TO_COUNTRY;
  } catch {
    return DEFAULT_SHIP_TO_COUNTRY;
  }
}

/**
 * The shopper's ship-to country, shared by the cart and /checkout through
 * localStorage (the server still re-checks whatever /checkout posts).
 * Starts as the U.S. so server rendering and first paint match.
 */
export function useShipCountry(): [ShipToCountryCode, (country: ShipToCountryCode) => void] {
  const [country, setCountryState] = useState<ShipToCountryCode>(DEFAULT_SHIP_TO_COUNTRY);

  useEffect(() => {
    setCountryState(readStored());
  }, []);

  const setCountry = useCallback((next: ShipToCountryCode) => {
    setCountryState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private mode: the choice just lasts for this page.
    }
  }, []);

  return [country, setCountry];
}
