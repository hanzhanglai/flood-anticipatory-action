import fs from "fs";
import path from "path";
import os from "os";
import type { Decision } from "@/lib/authorization";
import { SEED_DECISIONS, isEphemeralDeploy } from "@/lib/seed";

// ===========================================================================
// APPROVAL STORE — where a frozen decision lives after approval/rejection.
//
// Server-only. Locally it persists under the project dir. On Vercel the project
// dir is READ-ONLY at runtime and only the OS temp dir is writable — and that is
// wiped between invocations — so writes are best-effort there. Either way, reads
// fall back to the bundled SEED so the delivery view + PDFs always render.
//
// The non-durability of the deployed store is labelled in the UI (see
// isEphemeralDeploy) — a deployed demo must not silently differ from local.
// Production would use a hosted datastore; that is the named integration path.
// ===========================================================================

const DIR = isEphemeralDeploy()
  ? path.join(os.tmpdir(), "flood-authorized")
  : path.join(process.cwd(), ".authorized");
const FILE = path.join(DIR, "decisions.json");

function readAll(): Record<string, Decision> {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8")) as Record<string, Decision>;
  } catch {
    return {}; // no file yet, or unreadable → empty
  }
}

function writeAll(all: Record<string, Decision>): void {
  // Wrapped so a read-only filesystem never throws — on Vercel the write may not
  // persist, which is expected and labelled, not an error.
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(all, null, 2), "utf8");
  } catch {
    /* best-effort */
  }
}

/** Store a decision, keyed by its reference number (last write wins). */
export function putDecision(decision: Decision): void {
  const all = readAll();
  all[decision.referenceNumber] = decision;
  writeAll(all);
}

/**
 * Retrieve a decision by reference number. Checks the written store first, then
 * falls back to the bundled seed — so a seeded pre-approved package always
 * renders even where the store could not persist.
 */
export function getDecision(referenceNumber: string): Decision | null {
  return readAll()[referenceNumber] ?? SEED_DECISIONS[referenceNumber] ?? null;
}
