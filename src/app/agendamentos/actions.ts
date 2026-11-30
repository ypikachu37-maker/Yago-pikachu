"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
async function changeStatus(id:string,status:"confirmed"|"cancelled",allowed:string[]){
 const {user}=await requireUser();
 if(!id) throw new Error("Agendamento inválido.");
 const db=createAdminClient();
 const {data,error}=await db.from("appointments").update({status})
  .eq("id",id).eq("customer_id",user.id).in("status",allowed).gt("starts_at",new Date().toISOString())
  .select("id").maybeSingle();
 if(error) throw new Error(error.message);
 if(!data) throw new Error("Este agendamento não pode mais ser alterado.");
 revalidatePath("/agendamentos");revalidatePath("/agendar");revalidatePath("/fila");
}
export async function confirmAppointment(form:FormData){
 await changeStatus(String(form.get("appointment_id")??""),"confirmed",["pending"]);
}
export async function cancelAppointment(form:FormData){
 await changeStatus(String(form.get("appointment_id")??""),"cancelled",["pending","confirmed"]);
}
