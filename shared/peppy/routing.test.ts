import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog } from "./catalog";
import { answerPeppy, type LlmRoute } from "./respond";

const catalog = buildCatalog(products as never);

async function route(message: string, extra: Partial<Parameters<typeof answerPeppy>[0]> = {}) {
  let chosen: LlmRoute | undefined;
  const { response, meta } = await answerPeppy(
    { message, ...extra },
    {
      catalog,
      callLlm: async (_ctx, r) => {
        chosen = r;
        throw new Error("offline");
      },
    }
  );
  return { response, meta, chosen };
}

describe("Pepita routing", () => {
  it("answers plain lookups without AI", async () => {
    for (const [q, reason] of [
      ["How much does Pinealon cost?", "lookup:price"],
      ["How do I take Pinealon?", "lookup:dosing"],
      ["What is in Pinealon?", "lookup:ingredients"],
      ["Is Pinealon FDA approved?", "lookup:fda"],
      ["What is AA-1?", "lookup:aa-code"],
    ]) {
      const r = await route(q);
      expect(r.meta.directReason, q).toBe(reason);
      expect(r.chosen).toBeUndefined();
      expect(r.response.aiUnavailable).toBeUndefined();
    }
  });

  it("marks only short impersonal questions as routine", async () => {
    expect((await route("What is Pinealon?")).chosen?.tier).toBe("routine");
    for (const q of [
      "How do peptide bioregulators work?",
      "Is there research on Pinealon?",
      "What is the difference between Cerluten and Pinealon?",
      "Is Pinealon safe?",
      "What is the best product for hair?",
    ])
      expect((await route(q)).chosen?.tier, q).toBe("complex");
    const followUp = await route("What is Pinealon?", { history: [{ role: "user", content: "What is Vesugen?" }] });
    expect(followUp.chosen?.tier).toBe("complex");
  });

  it("keeps curated and safety answers direct but sends mechanism questions to AI", async () => {
    expect((await route("liver support")).meta.directReason).toBe("curated");
    expect((await route("I can't sleep well")).meta.directReason).toBe("curated");
    expect((await route("I'm pregnant, can I take Vladonix?")).meta.directReason).toBe("safety:pregnancy");
    const sci = await route("How does the liver metabolize nutrients?");
    expect(sci.chosen).toEqual({ tier: "complex", cacheable: false });
    expect(sci.response.gold).toBe("liver");
    expect(sci.response.aiUnavailable).toBe(true);
  });

  it("allows caching only for impersonal standalone questions", async () => {
    expect((await route("What is Pinealon?")).chosen?.cacheable).toBe(true);
    expect((await route("What is Pinealon and is it good for me?")).chosen?.cacheable).toBe(false);
    expect((await route("What is Pinealon?", { profile: { age: "45" } })).chosen?.cacheable).toBe(false);
    expect((await route("What is Pinealon?", { history: [{ role: "user", content: "hi" }] })).chosen?.cacheable).toBe(false);
  });
});
