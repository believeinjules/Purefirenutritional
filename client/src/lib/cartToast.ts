import { toast } from "sonner";
import { navigate } from "wouter/use-browser-location";

/**
 * Visible confirmation after Add to Cart (mobile and desktop).
 *
 * Uses the existing sonner toast, which renders inside an aria-live region so
 * screen readers announce it. It sits at the top of the screen, right under the
 * header cart icon, instead of the bottom corner where the Daily Fire pill and
 * the Pepita button covered it on phones. Includes a "View cart" action.
 */
export const CART_TOAST_OPTIONS = {
  position: "top-center" as const,
  duration: 4500,
};

export function toastAddedToCart(message: string, description?: string): string | number {
  return toast.success(message, {
    ...CART_TOAST_OPTIONS,
    description,
    action: { label: "View cart", onClick: () => navigate("/cart") },
  });
}
