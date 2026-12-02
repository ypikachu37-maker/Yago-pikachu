export function hashArrivalCode(code: string, pepper: string): string;
export function createArrivalCode(pepper: string): { code: string; hash: string };
