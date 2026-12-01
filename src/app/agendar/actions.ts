"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAvailableTimes } from "@/lib/booking/availability";
import { createArrivalCode } from "@/lib/arrival-code";

export async function getAvailableSlots(input:{serviceId:string;barberId:string;date:string}){
 return getAvailableTimes(input.serviceId,input.barberId,input.date);
}
export async function createAppointment(form:FormData){
 const {user}=await requireUser();
 const serviceId=String(form.get("service_id")??""),barberId=String(form.get("barber_id")??"");
 const date=String(form.get("date")??""),time=String(form.get("time")??"");
 const name=String(form.get("customer_name")??"").trim(),phone=String(form.get("customer_phone")??"").trim();
 if(!serviceId||!barberId||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time)||name.length<2||phone.length<8) throw new Error("Confira os dados do agendamento.");
 const available=await getAvailableTimes(serviceId,barberId,date);
 const start=new Date(date+"T"+time+":00-03:00");
 if(!available.includes(time)) throw new Error("Esse horário não está mais disponível. Escolha outro.");
 const db=createAdminClient();
 const [{data:service},{data:barber},{data:profile},{data:activeAppointment},{data:activeQueue}] = await Promise.all([
  db.from("services").select("id,name,duration_minutes,price_cents").eq("id",serviceId).eq("active",true).maybeSingle(),
  db.from("barbers").select("id").eq("id",barberId).eq("active",true).maybeSingle(),
  db.from("profiles").select("id").eq("id",user.id).maybeSingle(),
  db.from("appointments").select("id").eq("customer_id",user.id).in("status",["pending","confirmed","checked_in"]).limit(1).maybeSingle(),
  db.from("queue_entries").select("id").eq("customer_id",user.id).in("status",["waiting","called","in_service"]).limit(1).maybeSingle()
 ]);
 if(!service||!barber) redirect("/agendar");
 if(activeAppointment||activeQueue) redirect("/fila");
 if(!profile) throw new Error("Perfil do cliente não encontrado.");
 const end=new Date(start.getTime()+service.duration_minutes*60000),arrival=createArrivalCode();
 const {error:profileError}=await db.from("profiles").update({full_name:name,phone}).eq("id",user.id);
 if(profileError) throw new Error("Não foi possível atualizar seus dados.");
 const {data:appointment,error}=await db.from("appointments").insert({
  customer_id:user.id,barber_id:barber.id,service_id:service.id,starts_at:start.toISOString(),ends_at:end.toISOString(),
  status:"pending",customer_name_snapshot:name,service_name_snapshot:service.name,price_cents_snapshot:service.price_cents,arrival_code_hash:arrival.hash
 }).select("id").single();
 if(error||!appointment) throw new Error(error?.code==="23P01"||error?.code==="23505"?"Esse horário acabou de ser reservado. Escolha outro.":error?.message??"Falha ao reservar.");
 const jar=await cookies();
 jar.set("yp_arrival_code",arrival.code,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/agendamento-confirmado",maxAge:600});
 revalidatePath("/agendamentos");revalidatePath("/fila");
 redirect("/agendamento-confirmado");
}
