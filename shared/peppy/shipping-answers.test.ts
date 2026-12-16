import { describe, expect, it } from "vitest";
import { answerPeppy } from "./respond";
import { codeCatalog } from "../../api/_lib/peppy/products";
import { isShippingQuestion, shippingDestination } from "./shipping";

const catalog = codeCatalog();

async function ask(message: string) {
  let llmCalled = false;
  const { response, analysis } = await answerPeppy(
    { message },
    {
      catalog,
      callLlm: async () => {
        llmCalled = true;
        throw new Error("model should not be called for shipping answers");
      },
    }
  );
  return { response, analysis, llmCalled };
}

describe("Pepita shipping answers", () => {
  it("recognises shipping questions and destinations", () => {
    for (const q of ["How much is shipping?", "Is shipping free?", "Do you ship to the UK?", "How long does delivery take?"])
      expect(isShippingQuestion(q), q).toBe(true);
    expect(isShippingQuestion("What is the weather today?")).toBe(false);
    expect(shippingDestination("Do you ship to Canada?")).toBe("canada");
    expect(shippingDestination("shipping cost to the UK")).toBe("uk");
    expect(shippingDestination("Do you ship to England?")).toBe("uk");
    expect(shippingDestination("Do you ship to Australia?")).toBe("other");
    expect(shippingDestination("shipping within the U.S.?")).toBe("us");
    expect(shippingDestination("How much is shipping?")).toBe("general");
  });

  it("UK shipping cost: $34 flat, never free, $190 minimum, animal-tissue exclusion, VAT on delivery", async () => {
    const { response, llmCalled } = await ask("How much does shipping cost to the UK?");
    expect(response.mode).toBe("fallback");
    expect(llmCalled).toBe(false);
    expect(response.summary).not.toMatch(/outside what I can help with/);
    expect(response.summary).toContain("UK shipping is $34 flat and never free");
    expect(response.summary).toContain("free shipping is domestic U.S. only");
    expect(response.summary).toContain("at least $190 in products");
    expect(response.summary).toContain("Zhenoluten");
    expect(response.summary).toContain("UK import VAT");
  });

  it("free shipping is stated as domestic U.S. only, with the U.S. rate and threshold", async () => {
    for (const q of ["Is shipping free?", "How much is shipping?", "Do you offer free shipping on orders over $155?"]) {
      const { response } = await ask(q);
      expect(response.summary, q).toContain(
        "U.S. shipping is $11.98, and it is free for domestic U.S. orders with a merchandise subtotal of $155 or more. Free shipping is domestic U.S. only."
      );
    }
  });

  it("international shipping: only the U.S. and the UK, and the UK rules", async () => {
    for (const q of ["Do you ship internationally?", "Which countries do you ship to?", "Do you ship overseas?"]) {
      const { response } = await ask(q);
      expect(response.summary, q).toContain("We ship only to the U.S. and the United Kingdom.");
      expect(response.summary, q).toContain("UK shipping is $34 flat and never free");
      expect(response.summary, q).not.toMatch(/Canada is|\$28/);
    }
  });

  it("Canada: says we don't ship there", async () => {
    const { response } = await ask("Do you ship to Canada?");
    expect(response.summary).toMatch(/^We don't ship to Canada\. We ship only to the U\.S\. and the United Kingdom\./);
    expect(response.summary).toContain("Free shipping is domestic U.S. only.");
  });

  it("another country: says we don't ship there", async () => {
    const { response } = await ask("Do you ship to Australia?");
    expect(response.summary).toMatch(/^No, we don't ship to that destination\. We ship only to the U\.S\. and the United Kingdom\./);
  });

  it("an animal-tissue product asked about the UK is named as not shippable there", async () => {
    const { response } = await ask("Do you ship Zhenoluten to the UK?");
    expect(response.summary).toMatch(/^Zhenoluten is a natural animal-tissue product, so it cannot be shipped to the United Kingdom\./);
    expect(response.summary).not.toMatch(/^Yes/);
  });

  it("a synthetic product asked about the UK gets the normal UK answer", async () => {
    const { response } = await ask("Do you ship Vesugen to the UK?");
    expect(response.summary).toMatch(/^Yes, we ship to the United Kingdom\./);
  });

  it("safety, emergency and off-topic behaviour is unchanged", async () => {
    const pregnancy = await ask("Do you ship to the UK and is Zhenoluten safe during pregnancy?");
    expect(pregnancy.analysis.shippingQuestion).toBe(false);
    expect(pregnancy.response.summary).toMatch(/pregnancy/i);

    const urgent = await ask("chest pain, can you ship to the UK?");
    expect(urgent.response.mode).toBe("urgent");

    const weather = await ask("What is the weather today?");
    expect(weather.response.summary).toMatch(/outside what I can help with/);

    const medical = await ask("Can I take Cerluten if I am pregnant?");
    expect(medical.analysis.shippingQuestion).toBe(false);
    expect(medical.response.summary).toMatch(/pregnancy/i);
  });
});
