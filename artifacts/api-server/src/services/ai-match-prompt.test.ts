import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ prompts: [] as string[] }));
vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return {
        generateContent: async (prompt: string) => {
          sent.prompts.push(prompt);
          return { response: { text: () => '{"score": 70}' } };
        },
      };
    }
  },
}));

import { generateMatchScore } from "./ai-matching.service";

beforeEach(() => {
  sent.prompts = [];
  vi.stubEnv("GEMINI_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

it("sends what a job is compared with, and nothing about who the student is", async () => {
  // A whole profile row, as a caller that forgot to pick fields would pass.
  const row = {
    name: "Asha Verma",
    email: "asha@example.test",
    college: "Example Institute",
    cgpa: 8.41,
    resumeUrl: "https://example.test/resume.pdf",
    linkedinUrl: "https://example.test/in/asha",
    skills: ["TypeScript", "SQL"],
    degree: "B.Tech",
    branch: "IT",
    graduationYear: 2027,
  };
  await generateMatchScore(row, { title: "SDE Intern", company: "Acme" });

  const [prompt] = sent.prompts;
  for (const used of ["TypeScript, SQL", "B.Tech", "IT", "2027"]) {
    expect(prompt).toContain(used);
  }
  for (const kept of [
    "Asha",
    "asha@",
    "Example Institute",
    "8.41",
    "example.test",
  ]) {
    expect(prompt).not.toContain(kept);
  }
});
