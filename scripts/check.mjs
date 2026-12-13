// Fast local gate: typecheck, lint (cached) and unit tests in parallel. Fails if any fails.
import { spawn } from "node:child_process";
const jobs = [
  ["tsc", ["--noEmit"]],
  ["eslint", ["--cache", "--cache-location", "node_modules/.cache/eslint/"]],
  ["vitest", ["run", "tests/unit", "--reporter=dot"]],
];
const codes = await Promise.all(
  jobs.map(([cmd, args]) => new Promise((done) => spawn("npx", [cmd, ...args], { stdio: "inherit" }).on("exit", done))),
);
process.exit(codes.some((c) => c !== 0) ? 1 : 0);
