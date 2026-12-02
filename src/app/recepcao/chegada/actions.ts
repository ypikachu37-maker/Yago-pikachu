"use server";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashArrivalCode } from "@/lib/arrival-code";
export async function checkInWithCode(form:FormData){
 await requirePermission("reception.checkin.confirm");
 const code=String(form.get("code")??"").trim();
 if(!/^\d{6}$/.test(code)) throw new Error("Digite os seis números do código.");
 const db=createAdminClient(),{data,error}=await db.rpc("check_in_appointment",{p_code_hash:hashArrivalCode(code)});
 if(error) throw new Error("Não foi possível validar o código.");
 const result=Array.isArray(data)?data[0]:data;
 if(!result?.queue_entry_id) throw new Error("Código inválido, já utilizado ou agendamento não elegível.");
 redirect("/recepcao/chegada?pos="+encodeURIComponent(String(result.position??"")));
}
