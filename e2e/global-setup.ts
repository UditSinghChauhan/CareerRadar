import { clerkSetup } from "@clerk/testing/playwright";

export default async function globalSetup() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  const host = dbUrl.match(/@([^/:]+)/)?.[1];
  if (host && !["localhost", "127.0.0.1", "::1"].includes(host)) {
    // CLAUDE.md: the deployed database has live data. These specs create and
    // mutate application rows, so a non-local DATABASE_URL is never acceptable.
    throw new Error(
      `Refusing to run: DATABASE_URL points at "${host}", not localhost. ` +
        "The e2e suite writes application rows and must only touch a local database.",
    );
  }

  if (process.env.PROVIDER_ENABLED !== "false") {
    // The API server the suite starts would sync the live job boards on boot
    // and fill the seeded database with real postings. Specs assert on the
    // seed, so they would fail for a reason unrelated to the code (CI did,
    // before this check existed). .env.example sets it; CI sets it explicitly.
    throw new Error(
      'Refusing to run: PROVIDER_ENABLED must be "false" for the e2e suite, ' +
        "or the API server pulls live job boards into the test database.",
    );
  }

  // Fetches the Clerk Testing Token that lets the suite bypass bot protection.
  await clerkSetup();
}
