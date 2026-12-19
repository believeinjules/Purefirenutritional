import { Link } from "wouter";
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { useCart } from "@/contexts/CartContext";
import { getCartLineUnitUSD, getUnitPriceUSD } from "@shared/product-prices";
import { shippingCentsForCountryUSD } from "@shared/shipping-rate";
import { ShipCountrySelect, ShipViolationNotice, cartShipViolation } from "@/components/shop/ShipCountrySelect";
import { useShipCountry } from "@/lib/useShipCountry";
import { bundleLabel, bundleLineTitle, bottlesInBundle, isStorefrontBundle, resolveBundleOffer, type StorefrontBundleOffer } from "@shared/bundle-pricing";
import FreeShippingBanner from "@/components/shop/FreeShippingBanner";
import {
  INTERNATIONAL_SHIPPING_SENTENCE,
  SHIPPING_RULE_SENTENCE,
  UK_IMPORT_VAT_SENTENCE,
  UK_ORDER_RULES_SENTENCE,
} from "@/lib/shippingCopy";
import PreorderBadge from "@/components/PreorderBadge";
import { showsPreorderBadge, PREORDER_CART_NOTE } from "@shared/preorder";
import { AppliedCodeNotice, useAppliedDiscount } from "@/components/promo/AppliedDiscount";
import { BUNDLE_PROMO_NOTE, cartHasMultiBottleBundle } from "@shared/promo-stacking";
import { formatUSD, savingsPercentLabel } from "@shared/format-price";
import { getProductById } from "@/data/products";
import { responsiveImage } from "@/lib/responsiveImage";

/**
 * Photo for a cart line: the chosen size's image, else the product image, else the
 * code-catalog image for the same id (older saved carts / live docs without an image).
 */
function cartLineImage(product: { id: string; image?: string | null; variants?: Array<{ id: string; name: string; image?: string | null }> | null }, size?: string): string | undefined {
  const catalog = getProductById(product.id);
  const pick = (p: typeof product | undefined) =>
    p?.variants?.find((v) => size && (v.id === `${size}-count` || v.name.startsWith(`${size} `)))?.image || p?.image || undefined;
  return pick(product) || pick(catalog as typeof product | undefined);
}

/** Missing catalog prices are undefined. Never call toFixed on them. */
function formatCartUSD(amount: number | undefined | null): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "Price unavailable";
  return formatUSD(amount);
}

export default function Cart() {
  const { items, removeFromCart, updateQuantity, getTotal, clearCart } = useCart();
  const subtotal = getTotal();
  const [shipCountry, setShipCountry] = useShipCountry();
  const shippingCents = shippingCentsForCountryUSD(shipCountry, subtotal);
  const shippingLabel = shippingCents === 0 ? "Free" : formatCartUSD(shippingCents / 100);
  const { applied: savedCode, discountUSD: savedDiscountUSD } = useAppliedDiscount(subtotal);
  // Multi-bottle bundle pricing already includes savings: a saved code is not applied
  // (and not deleted, so it works again once the bundle is removed).
  const bundleInCart = cartHasMultiBottleBundle(items);
  const applied = bundleInCart ? null : savedCode;
  const discountUSD = bundleInCart ? 0 : savedDiscountUSD;
  const orderTotal = subtotal - discountUSD + shippingCents / 100;
  // Same rules the server enforces (U.K. minimum, animal-tissue products).
  const shipViolation = Number.isFinite(subtotal)
    ? cartShipViolation(shipCountry, items, Math.round(subtotal * 100), applied)
    : null;
  const bottleCount = items.reduce((acc, item) => acc + item.quantity * bottlesInBundle(item.bundle ?? 1), 0);

  if (!items || items.length === 0) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navigation />
        <main className="flex-1 flex items-center justify-center bg-gray-50">
          <div className="text-center">
            <ShoppingBag className="w-24 h-24 text-gray-300 mx-auto mb-4" />
            <h1 className="text-2xl font-bold mb-2">Your Cart is Empty</h1>
            <p className="text-gray-600 mb-6">Add some products to get started!</p>
            <Link href="/products">
              <Button className="bg-brand-gradient">
                Browse Products
              </Button>
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navigation />

      <main className="flex-1 bg-gray-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <h1 className="text-3xl font-bold mb-8">Shopping Cart</h1>

          <div className="grid lg:grid-cols-3 gap-8">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-4">
              {items.map((item) => {
                const single = getUnitPriceUSD(item.product, item.size);
                const resolved = item.bundle
                  ? resolveBundleOffer(item.product, single, item.bundle, { size: item.size })
                  : null;
                const storefront = resolved && isStorefrontBundle(resolved.kind) ? (resolved.offer as StorefrontBundleOffer) : null;
                const legacy = resolved && (resolved.kind === 2 || resolved.kind === 3) ? resolved.offer : null;
                const lineUnit = getCartLineUnitUSD(item.product, item.size, item.bundle);
                const bundleArg = item.bundle ?? null;
                const regularUSD = storefront
                  ? storefront.regularCents / 100
                  : legacy
                    ? (legacy.singleBottleCents * legacy.bottles) / 100
                    : undefined;
                const savePct =
                  regularUSD !== undefined && lineUnit !== undefined
                    ? savingsPercentLabel(Math.round(regularUSD * 100), Math.round(lineUnit * 100))
                    : null;
                return (
                <Card key={`${item.product.id}-${item.size}-${item.bundle ?? 1}`}>
                  <CardContent className="p-4 flex gap-4">
                    {/* Product Image */}
                    {(() => {
                      const img = cartLineImage(item.product, item.size);
                      return (
                        <div className="w-24 h-24 bg-gradient-to-br from-gray-100 to-gray-200 rounded flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {img ? (
                            <img
                              {...responsiveImage(img, "96px", 320)}
                              alt={item.product.name}
                              width={96}
                              height={96}
                              className="w-full h-full object-contain p-1"
                              decoding="async"
                              data-testid="cart-line-image"
                            />
                          ) : (
                            <span className="text-gray-400 text-xs text-center px-1">{item.product.name}</span>
                          )}
                        </div>
                      );
                    })()}

                    {/* Product Info */}
                    <div className="flex-1">
                      <Link href={`/product/${item.product.id}`}>
                        <h3 className="font-semibold hover:text-orange-600 transition-colors" data-testid="cart-line-title">
                          {item.bundle && resolved ? bundleLineTitle(item.product.name, resolved.kind) : item.product.name}
                        </h3>
                      </Link>
                      <p className="text-sm text-gray-500">{item.product.category}</p>
                      {!item.bundle && (
                      <p className="text-sm text-gray-500">Size: {item.size} caps</p>
                      )}
                      {showsPreorderBadge(item.product) && (
                        <p className="text-sm text-gray-700 mt-1" data-testid="cart-preorder-note">
                          <PreorderBadge productId={item.product.id} fulfillment={item.product.fulfillment} className="mr-2" />
                          {PREORDER_CART_NOTE}
                        </p>
                      )}
                      {item.bundle && (
                        <p className="text-sm text-gray-700 mt-1" data-testid="cart-bundle-line">
                          <span className="inline-block rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800 mr-2">
                            {bundleLabel(resolved?.kind ?? item.bundle)}
                          </span>
                          {resolved && savePct
                            ? `Save ${savePct}`
                            : resolved
                              ? null
                              : "This bundle is no longer available. Please remove it and add single bottles."}
                        </p>
                      )}
                      <p className="text-orange-600 font-bold mt-1">
                        {formatCartUSD(lineUnit)}
                      </p>
                    </div>

                    {/* Quantity Controls */}
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center border rounded">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label="Decrease quantity"
                          onClick={() => updateQuantity(item.product.id, item.quantity - 1, item.size, bundleArg)}
                        >
                          <Minus className="w-3 h-3" />
                        </Button>
                        <span className="w-8 text-center text-sm">{item.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label="Increase quantity"
                          onClick={() => updateQuantity(item.product.id, item.quantity + 1, item.size, bundleArg)}
                        >
                          <Plus className="w-3 h-3" />
                        </Button>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700 hover:bg-red-50"
                        onClick={() => removeFromCart(item.product.id, item.size, bundleArg)}
                      >
                        <Trash2 className="w-4 h-4 mr-1" />
                        Remove
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                );
              })}

              <Button variant="outline" onClick={clearCart} className="text-red-500 border-red-500 hover:bg-red-50">
                Clear Cart
              </Button>
            </div>

            {/* Order Summary */}
            <div>
              <Card>
                <CardContent className="p-6">
                  <h2 className="text-xl font-bold mb-4">Order Summary</h2>
                  
                  <div className="space-y-2 mb-4">
                    <div className="flex justify-between text-gray-600">
                      <span>Subtotal ({bottleCount} {bottleCount === 1 ? "bottle" : "bottles"})</span>
                      <span>{formatCartUSD(getTotal())}</span>
                    </div>
                    {applied && discountUSD > 0 && (
                      <div className="flex justify-between text-green-700">
                        <span>Discount ({applied.percentOff}%)</span>
                        <span>-{formatCartUSD(discountUSD)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-gray-600">
                      <span>Shipping ({shipCountry === "US" ? "U.S." : "UK"})</span>
                      <span>{shippingLabel}</span>
                    </div>
                  </div>

                  <AppliedCodeNotice className="mb-4" notApplied={bundleInCart} />
                  {bundleInCart && (
                    <p className="mb-4 text-sm text-gray-600" data-testid="bundle-promo-note">
                      {BUNDLE_PROMO_NOTE}
                      {savedCode ? " Your saved code is not applied to this order." : ""}
                    </p>
                  )}

                  <div className="mb-4 space-y-3">
                    <ShipCountrySelect id="cartShipCountry" value={shipCountry} onChange={setShipCountry} />
                    <ShipViolationNotice violation={shipViolation} />
                  </div>

                  <FreeShippingBanner variant="card" subtotalUSD={subtotal} shipCountry={shipCountry} className="mb-4" />

                  <div className="border-t pt-4 mb-6">
                    <div className="flex justify-between text-lg font-bold">
                      <span>Total</span>
                      <span className="text-orange-600">{formatCartUSD(orderTotal)}</span>
                    </div>
                  </div>

                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-sm text-blue-800">
                    <p className="font-semibold mb-1">Shipping</p>
                    <p>Orders ship from the U.S. If an item is not in stock, please allow about two extra weeks, since some products are made in Germany, Italy, or Latvia. {SHIPPING_RULE_SENTENCE}</p>
                    <p className="mt-2">{INTERNATIONAL_SHIPPING_SENTENCE}</p>
                    <p className="mt-2">{UK_ORDER_RULES_SENTENCE} {UK_IMPORT_VAT_SENTENCE}</p>
                  </div>

                  {shipViolation ? (
                    <Button className="w-full bg-green-600 hover:bg-green-700 text-lg py-6" disabled>
                      Proceed to Checkout <ArrowRight className="w-5 h-5 ml-2" />
                    </Button>
                  ) : (
                    <Link href="/checkout">
                      <Button className="w-full bg-green-600 hover:bg-green-700 text-lg py-6">
                        Proceed to Checkout <ArrowRight className="w-5 h-5 ml-2" />
                      </Button>
                    </Link>
                  )}

                  <Link href="/products">
                    <Button variant="link" className="w-full mt-2">
                      Continue Shopping
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
