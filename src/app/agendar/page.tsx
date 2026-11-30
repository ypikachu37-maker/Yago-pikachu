import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import BookingForm from "./booking-form";
export const dynamic="force-dynamic";
export default async function AgendarPage(){
 const supabase=await createClient(),{data:{user}}=await supabase.auth.getUser();
 if(user){
  const db=createAdminClient();
  const [{data:appointment},{data:queue}]=await Promise.all([
   db.from("appointments").select("id,starts_at,status,service_name_snapshot").eq("customer_id",user.id).in("status",["pending","confirmed","checked_in"]).order("starts_at").limit(1).maybeSingle(),
   db.from("queue_entries").select("id,status,position,estimated_wait_minutes").eq("customer_id",user.id).in("status",["waiting","called","in_service"]).limit(1).maybeSingle()
  ]);
  if(appointment||queue)return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page"><div className="eyebrow">Atendimento em andamento</div><h1>Você já tem um <span className="gold">atendimento ativo.</span></h1><div className="panel"><p className="notice">{queue?"Você já está na fila.":"Você já possui um agendamento ativo."}</p>{appointment&&<p>{appointment.service_name_snapshot} · {new Date(appointment.starts_at).toLocaleString("pt-BR",{dateStyle:"full",timeStyle:"short",timeZone:"America/Fortaleza"})}</p>}{queue&&<p>Posição: {queue.position??"—"} · Espera estimada: {queue.estimated_wait_minutes??"—"} min</p>}<Link className="btn" href={queue?"/fila":"/agendamentos"}>VER MEU ATENDIMENTO</Link></div></section></main>;
 }
 const db=await createClient();
 const [{data:services},{data:barbers}]=await Promise.all([
  db.from("services").select("id,name,duration_minutes,price_cents").eq("active",true).order("display_order"),
  db.from("barbers").select("id,display_name,avatar_url").eq("active",true).order("display_order")
 ]);
 const unavailable=!services?.length||!barbers?.length;
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/agendamentos">Meus agendamentos</Link></header><section className="page"><div className="eyebrow">Agendamento</div><h1>Escolha seu <span className="gold">melhor horário.</span></h1>{unavailable?<div className="panel"><p className="notice">Agendamento indisponível no momento</p><p className="muted">A equipe ainda está configurando profissionais e serviços. Tente novamente mais tarde.</p><Link href="/" className="btn secondary">VOLTAR AO INÍCIO</Link></div>:<BookingForm services={services??[]} barbers={barbers??[]}/>}</section></main>;
}
