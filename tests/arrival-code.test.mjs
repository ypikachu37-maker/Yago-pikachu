import assert from "node:assert/strict";
import test from "node:test";
import { createArrivalCode, hashArrivalCode } from "../src/lib/arrival-code-core.mjs";

test("creates a six-digit arrival code and a SHA-256 HMAC", () => {
  const result = createArrivalCode("test-only-pepper");
  assert.match(result.code, /^\d{6}$/);
  assert.match(result.hash, /^[a-f0-9]{64}$/);
});

test("hashes the same code deterministically with the same pepper", () => {
  assert.equal(
    hashArrivalCode("012345", "test-only-pepper"),
    hashArrivalCode("012345", "test-only-pepper"),
  );
});

test("produces different hashes for different codes", () => {
  assert.notEqual(
    hashArrivalCode("012345", "test-only-pepper"),
    hashArrivalCode("012346", "test-only-pepper"),
  );
});

test("does not hash arrival codes without a server-side pepper", () => {
  assert.throws(
    () => hashArrivalCode("012345", ""),
    /Configure a chave secreta de chegada/,
  );
});
