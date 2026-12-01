"use server";
import { revalidatePath } from "next/cache";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
const v=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const bad=(s:string):never=>{throw new Error(s)};
const refresh=()=>{revalidatePath("/admin");revalidatePath("/admin/configuracoes");revalidatePath("/agendar")};
export async function createBarber(f:FormData){
 await requireOwnerAal2(); const email=v(f,"email").toLowerCase(),name=v(f,"display_name");
 if(!email||!name) bad("Informe nome e e-mail.");
 const db=createAdminClient();
 const {data,error}=await db.auth.admin.inviteUserByEmail(email,{data:{full_name:name},redirectTo:process.env.NEXT_PUBLIC_SITE_URL?process.env.NEXT_PUBLIC_SITE_URL+"/entrar":undefined});
 if(error) bad(error.message);
 const invitedUser=data.user!;
 if(!invitedUser) bad("O convite não retornou usuário.");
 const {error:pe}=await db.from("profiles").update({full_name:name,role:"barber"}).eq("id",invitedUser.id); if(pe) bad(pe.message);
 const {error:be}=await db.from("barbers").insert({id:invitedUser.id,display_name:name,active:false,can_call_customers:false,commission_percent:0}); if(be) bad(be.message);
 refresh();
}
export async function updateBarber(f:FormData){
 await requireOwnerAal2(); const id=v(f,"id"),name=v(f,"display_name"),pct=Number(v(f,"commission_percent"));
 if(!id||!name||!Number.isFinite(pct)||pct<0||pct>100) bad("Nome e repasse entre 0 e 100 são obrigatórios.");
 const db=createAdminClient(),{error}=await db.from("barbers").update({display_name:name,active:f.get("active")==="on",can_call_customers:f.get("can_call_customers")==="on",commission_percent:pct}).eq("id",id);
 if(error) bad(error.message); const {error:pe}=await db.from("profiles").update({full_name:name}).eq("id",id); if(pe) bad(pe.message); refresh();
}
export async function uploadBarberPhoto(f:FormData){
 await requireOwnerAal2(); const id=v(f,"id"),file=f.get("photo") as File;
 if(!(file instanceof File)) bad("Selecione uma foto.");
 if(!file.size) bad("Selecione uma foto.");
 if(file.size>5242880||!["image/jpeg","image/png","image/webp"].includes(file.type)) bad("Foto deve ser JPG, PNG ou WEBP até 5 MB.");
 const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg",db=createAdminClient(),path=id+"/"+crypto.randomUUID()+"."+ext;
 const {error:ue}=await db.storage.from("barber-photos").upload(path,file,{contentType:file.type}); if(ue) bad(ue.message);
 const {data}=db.storage.from("barber-photos").getPublicUrl(path); const {error}=await db.from("barbers").update({avatar_url:data.publicUrl}).eq("id",id); if(error) bad(error.message); refresh();
}
export async function saveWorkingHours(f:FormData){
 await requireOwnerAal2(); const barber_id=v(f,"barber_id"),weekday=Number(v(f,"weekday")),opens_at=v(f,"opens_at"),closes_at=v(f,"closes_at"),break_starts_at=v(f,"break_starts_at")||null,break_ends_at=v(f,"break_ends_at")||null;
 if(!barber_id||!Number.isInteger(weekday)||weekday<0||weekday>6||!opens_at||!closes_at||closes_at<=opens_at) bad("Confira dia e horário.");
 if(Boolean(break_starts_at)!==Boolean(break_ends_at)) bad("Informe início e fim do intervalo.");
 const {error}=await createAdminClient().from("barber_working_hours").upsert({barber_id,weekday,opens_at,closes_at,break_starts_at,break_ends_at,active:true},{onConflict:"barber_id,weekday"}); if(error) bad(error.message); refresh();
}
export async function addTimeOff(f:FormData){
 await requireOwnerAal2(); const barber_id=v(f,"barber_id"),a=v(f,"starts_at"),b=v(f,"ends_at");
 if(!barber_id||!a||!b||new Date(b)<=new Date(a)) bad("Informe período de folga válido.");
 const {error}=await createAdminClient().from("barber_time_off").insert({barber_id,starts_at:new Date(a).toISOString(),ends_at:new Date(b).toISOString(),reason:v(f,"reason")||null}); if(error) bad(error.message); refresh();
}
export async function deleteTimeOff(f:FormData){
 await requireOwnerAal2(); const {error}=await createAdminClient().from("barber_time_off").delete().eq("id",v(f,"id")); if(error) bad(error.message); refresh();
}
export async function saveService(f:FormData){
 await requireOwnerAal2(); const id=v(f,"id"),name=v(f,"name"),duration_minutes=Number(v(f,"duration_minutes")),price=Number(v(f,"price"));
 if(!name||!Number.isInteger(duration_minutes)||duration_minutes<5||duration_minutes>360||!Number.isFinite(price)||price<0) bad("Confira nome, duração e preço.");
 const db=createAdminClient(),payload={name,duration_minutes,price_cents:Math.round(price*100),active:f.get("active")==="on"};
 const {error}=id?await db.from("services").update(payload).eq("id",id):await db.from("services").insert(payload); if(error) bad(error.message); refresh();
}
