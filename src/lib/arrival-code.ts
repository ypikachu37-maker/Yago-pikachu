import "server-only";
import { createArrivalCode as createCode, hashArrivalCode as hashCode } from "./arrival-code-core.mjs";

function getArrivalCodePepper() {
  const pepper = process.env.ARRIVAL_CODE_PEPPER ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!pepper) {
    throw new Error("Configure a chave secreta de chegada no ambiente do servidor.");
  }
  return pepper;
}

export function createArrivalCode() {
  return createCode(getArrivalCodePepper());
}

export function hashArrivalCode(code: string) {
  return hashCode(code, getArrivalCodePepper());
}
