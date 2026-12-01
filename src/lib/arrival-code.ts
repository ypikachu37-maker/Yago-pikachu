import "server-only";
import { createHmac, randomInt } from "node:crypto";
export function createArrivalCode(){
 const code=String(randomInt(0,1_000_000)).padStart(6,"0");
 return {code,hash:hashArrivalCode(code)};
}
export function hashArrivalCode(code:string){
 const pepper=process.env.ARRIVAL_CODE_PEPPER??process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!pepper) throw new Error("Configure a chave secreta de chegada no ambiente do servidor.");
 return createHmac("sha256",pepper).update(code).digest("hex");
}
