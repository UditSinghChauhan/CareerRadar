import { describe, expect, it } from "vitest";
import {
  cleanCompanyName,
  cleanLongText,
  cleanText,
  isPlaceholderCompany,
  repairMojibake,
} from "./text-quality";

/**
 * The strings below are the ones live CareerRadar stored from Adzuna and
 * showed on the demo board (Adzuna postings 6002564305 and 6002711181).
 */
describe("repairMojibake", () => {
  it("restores an en dash decoded as Latin-1 (the live Adzuna title)", () => {
    expect(
      repairMojibake("Support Executive (IT) \u00e2\u0080\u0093 Freshers"),
    ).toBe("Support Executive (IT) \u2013 Freshers");
  });

  it("restores the Windows-1252 form of the same damage", () => {
    expect(repairMojibake("Java Developer \u00e2\u20ac\u201c Pune")).toBe(
      "Java Developer \u2013 Pune",
    );
    expect(repairMojibake("We\u00e2\u20ac\u2122re hiring")).toBe(
      "We\u2019re hiring",
    );
    expect(repairMojibake("Stipend \u00e2\u201a\u00b915,000")).toBe(
      "Stipend \u20b915,000",
    );
  });

  it("repairs a damaged run inside text that has correct characters too", () => {
    expect(
      repairMojibake("\u20b910k \u00e2\u0080\u0093 Caf\u00c3\u00a9 \u2013 ok"),
    ).toBe("\u20b910k \u2013 Caf\u00e9 \u2013 ok");
  });

  it("leaves clean text and genuine accents alone", () => {
    for (const s of [
      "Software Engineer \u2013 Backend",
      "Caf\u00e9 Coffee Day",
      "Na\u00efve Bayes Intern",
      "M\u00fcller & S\u00f6hne",
      "Software Tester (Manual & Automation)",
    ]) {
      expect(repairMojibake(s)).toBe(s);
    }
  });
});

describe("cleanText", () => {
  it("drops control characters and extra spaces", () => {
    expect(cleanText("  Data\u0093  Analyst \u0000 Intern ")).toBe(
      "Data Analyst Intern",
    );
  });
});

describe("cleanLongText", () => {
  it("repairs a description but keeps its line breaks", () => {
    expect(cleanLongText("Role \u00e2\u0080\u0093 ERP\n\nPune")).toBe(
      "Role \u2013 ERP\n\nPune",
    );
  });
});

describe("cleanCompanyName", () => {
  it("treats a web address with its punctuation stripped as unknown (the live Adzuna employer)", () => {
    expect(cleanCompanyName("httpswwwicloudemscomvlog")).toBeNull();
    expect(cleanCompanyName("wwwexamplecom")).toBeNull();
  });

  it("treats an error page's title as unknown", () => {
    expect(cleanCompanyName("WordPress \u203a Error")).toBeNull();
    expect(cleanCompanyName("Error")).toBeNull();
    expect(cleanCompanyName("Example Ltd | Page not found")).toBeNull();
    expect(cleanCompanyName("Just a moment...")).toBeNull();
  });

  it("turns a full web address into its hostname", () => {
    expect(cleanCompanyName("https://www.icloudems.com/vlog")).toBe(
      "icloudems.com",
    );
    expect(cleanCompanyName("www.example.in")).toBe("example.in");
  });

  it("keeps real names, including ones that contain those words", () => {
    for (const s of [
      "Fiserv",
      "ADSIPL - Maharashtra",
      "Heads Up For Tails",
      "Trial and Error Labs",
      "Forbidden Technologies",
      "Wwise Audio",
      "LeadIAS Private Limited",
    ]) {
      expect(cleanCompanyName(s)).toBe(s);
    }
  });

  it("treats an empty name as unknown", () => {
    expect(cleanCompanyName("")).toBeNull();
    expect(cleanCompanyName("   ")).toBeNull();
    expect(cleanCompanyName(undefined)).toBeNull();
  });
});

describe("isPlaceholderCompany", () => {
  it.each(["Test", "XYZ", "TEST 2", "Demo Company", "Test Company Pvt. Ltd."])(
    "recognises %s",
    (name) => {
      expect(isPlaceholderCompany(name)).toBe(true);
    },
  );

  // Employers on the live board, or shaped like them.
  it.each([
    "TestGorilla",
    "Testlio",
    "Testvox",
    "TestoMeter EduTech",
    "CODEMONK",
    "XYZ Robotics",
    "Software Testing Labs",
    "Unknown Company",
    "",
  ])("leaves %j alone", (name) => {
    expect(isPlaceholderCompany(name)).toBe(false);
  });
});
