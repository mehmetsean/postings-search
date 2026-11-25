import { describe, expect, it } from "vitest";
import { postingSchema } from "../posting";
import { indexBody } from "./mapping";

describe("indexBody", () => {
  it("maps exactly the fields of the posting schema", () => {
    const mapped = Object.keys(indexBody.mappings.properties).sort();
    const schema = Object.keys(postingSchema.shape).sort();
    expect(schema.length).toBeGreaterThan(10);
    expect(mapped).toEqual(schema);
  });

  it("refuses unknown fields", () => {
    expect(indexBody.mappings.dynamic).toBe("strict");
  });

  it("puts a lowercase normalizer on the skills keyword field", () => {
    expect(indexBody.mappings.properties.skills.type).toBe("keyword");
    expect(indexBody.mappings.properties.skills.normalizer).toBe("lowercase");
    expect(indexBody.settings.analysis.normalizer.lowercase.filter).toEqual(["lowercase"]);
  });

  it("has a text subfield for skills and a strict date", () => {
    expect(indexBody.mappings.properties.skills.fields.text.type).toBe("text");
    expect(indexBody.mappings.properties.posted_date.format).toBe("strict_date");
  });
});
