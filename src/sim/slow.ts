// The time limit of a long test. GitHub's machines (CI is set there) differ by a factor of two or more, and a game gets a
// little slower with every feature, so a limit there measures the machine and not the game: it only stops a test that
// never ends. Only the tests use this.

/** 50 minutes on GitHub (the job ends at 60), `ms` elsewhere. */
export const slow = (ms: number): number => (process.env.CI ? 50 * 60_000 : ms);
