import { describe, expect, it } from "vitest";
import { serializeCustomerOrder, trackingFor } from "./customer-orders.js";

describe("serializeCustomerOrder tracking", () => {
  it("returns null tracking fields when the order has none", () => {
    const o = serializeCustomerOrder("cs_1", { order_number: "ORD-1", status: "processing" });
    expect(o.tracking_number).toBeNull();
    expect(o.carrier).toBeNull();
    expect(o.tracking_url).toBeNull();
    expect(o.order_number).toBe("ORD-1");
  });

  it("exposes snake_case tracking number and carrier with a carrier link", () => {
    const o = serializeCustomerOrder("cs_2", { tracking_number: "9400 1234", carrier: "USPS" });
    expect(o.tracking_number).toBe("9400 1234");
    expect(o.carrier).toBe("USPS");
    expect(o.tracking_url).toBe("https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%201234");
  });

  it("accepts camelCase field names", () => {
    const o = serializeCustomerOrder("cs_3", { trackingNumber: "1Z999AA10123456784", trackingCarrier: "UPS" });
    expect(o.tracking_number).toBe("1Z999AA10123456784");
    expect(o.carrier).toBe("UPS");
    expect(o.tracking_url).toBe("https://www.ups.com/track?tracknum=1Z999AA10123456784");
  });

  it("recognizes FedEx and DHL, and gives no link for unknown carriers", () => {
    expect(trackingFor({ tracking_number: "123", carrier: "FedEx" }).tracking_url).toBe(
      "https://www.fedex.com/fedextrack/?trknbr=123"
    );
    expect(trackingFor({ tracking_number: "123", carrier: "DHL Express" }).tracking_url).toBe(
      "https://www.dhl.com/us-en/home/tracking.html?tracking-id=123"
    );
    expect(trackingFor({ tracking_number: "123", carrier: "Royal Mail" }).tracking_url).toBeNull();
    expect(trackingFor({ tracking_number: "123" })).toEqual({ tracking_number: "123", carrier: null, tracking_url: null });
  });

  it("ignores blank or non-string tracking values", () => {
    expect(trackingFor({ tracking_number: "   ", carrier: 5 }).tracking_number).toBeNull();
  });
});
