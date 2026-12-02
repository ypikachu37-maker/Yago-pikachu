import { createHmac, randomInt } from "node:crypto";

export function hashArrivalCode(code, pepper) {
  if (!pepper) {
    throw new Error("Configure a chave secreta de chegada no ambiente do servidor.");
  }
  return createHmac("sha256", pepper).update(code).digest("hex");
}

export function createArrivalCode(pepper) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, hash: hashArrivalCode(code, pepper) };
}
