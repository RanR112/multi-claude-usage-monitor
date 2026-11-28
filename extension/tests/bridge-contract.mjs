// Contract test for the Rust native-messaging bridge.
//
// It speaks the exact wire format from bridge/src/main.rs: a 4-byte
// little-endian length followed by a UTF-8 JSON payload, one message per
// process invocation. LOCALAPPDATA is redirected into extension/tests/tmp so
// the test never touches the real %LOCALAPPDATA%.
//
// Run from the repository root:
//   node extension/tests/bridge-contract.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const bridge = join(root, "bridge/target/release/claude-usage-bridge.exe");
const sandbox = join(here, "tmp");
const localAppData = join(sandbox, "localappdata");
const outDir = join(localAppData, "Claude Usage Monitor");

if (!existsSync(bridge)) {
    console.error(`Bridge not found: ${bridge}`);
    console.error("Build it first: cargo build --release --manifest-path bridge/Cargo.toml");
    process.exit(1);
}

rmSync(sandbox, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function frame(message) {
    const payload = Buffer.from(JSON.stringify(message), "utf8");
    const header = Buffer.alloc(4);
    header.writeUInt32LE(payload.length, 0);
    return Buffer.concat([header, payload]);
}

function call(message) {
    const result = spawnSync(bridge, [], {
        input: frame(message),
        env: { ...process.env, LOCALAPPDATA: localAppData },
        timeout: 15000,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        throw new Error(
            `bridge exited ${result.status}: ${result.stderr?.toString() ?? ""}`,
        );
    }
    const stdout = result.stdout;
    assert.ok(stdout.length >= 4, "bridge returned no framed response");
    const length = stdout.readUInt32LE(0);
    assert.equal(stdout.length, 4 + length, "response frame length mismatch");
    return JSON.parse(stdout.subarray(4).toString("utf8"));
}

const snapshot = {
    session: {
        percentage: 42,
        resetTime: Date.now() + 3 * 60 * 60 * 1000,
        label: null,
    },
    weekly: {
        percentage: 71,
        resetTime: Date.now() + 4 * 24 * 60 * 60 * 1000,
        label: null,
    },
    fable: { percentage: null, resetTime: null, label: null },
    opus: { percentage: null, resetTime: null, label: null },
    sonnet: { percentage: null, resetTime: null, label: null },
    design: { percentage: null, resetTime: null, label: null },
    extra: null,
    routine: null,
    prepaidBalance: null,
    source: "api",
    lastUpdated: 1764280000000,
    meta: { noSession: false },
    chromeEmail: "someone@example.com",
};

// ── Invalid frames ──────────────────────────────────────────────────────────
// Rejected before anything is written, so the valid case below owns the files.

let response = call({
    type: "snapshot",
    profile_id: "bad id",
    snapshot,
});
assert.equal(response.ok, false);
assert.equal(response.message, "Invalid characters in profile_id");
assert.equal(response.profile_id, "bad id");
assert.ok(!existsSync(join(outDir, "bad id.json")));

response = call({ type: "snapshot", profile_id: "", snapshot });
assert.equal(response.ok, false);
assert.equal(response.message, "Invalid profile_id");

response = call({ type: "snapshot", profile_id: "account-1", snapshot: [] });
assert.equal(response.ok, false);
assert.equal(response.message, "Snapshot must be a JSON object");

response = call({ type: "other", profile_id: "account-1", snapshot });
assert.equal(response.ok, false);
assert.equal(response.message, "Unsupported message type");

// ── Valid frame ─────────────────────────────────────────────────────────────

response = call({ type: "snapshot", profile_id: "account-1", snapshot });
assert.equal(response.ok, true, JSON.stringify(response));
assert.equal(response.message, "Snapshot saved");
assert.equal(response.profile_id, "account-1");

const file = join(outDir, "account-1.json");
assert.ok(existsSync(file), `expected ${file}`);
const written = JSON.parse(readFileSync(file, "utf8"));
assert.deepEqual(written, snapshot, "stored snapshot must be byte-faithful");
assert.equal(written.chromeEmail, "someone@example.com");
assert.equal(written.lastUpdated, 1764280000000);

// A second profile lands in its own file, as the widget expects.
response = call({ type: "snapshot", profile_id: "account-2", snapshot });
assert.equal(response.ok, true);
assert.ok(existsSync(join(outDir, "account-2.json")));

// ── Frame limits ────────────────────────────────────────────────────────────
// A zero-length frame is rejected by read_message; the host exits non-zero
// instead of replying, which is the contract in main.rs:150-155.

const empty = spawnSync(bridge, [], {
    input: Buffer.alloc(4),
    env: { ...process.env, LOCALAPPDATA: localAppData },
    timeout: 15000,
});
assert.notEqual(empty.status, 0, "a zero-length frame must be rejected");

console.log("bridge contract: all checks passed");
console.log(`sandbox: ${sandbox}`);
