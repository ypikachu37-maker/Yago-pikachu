import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import BookingForm from "./booking-form";
export const dynamic="force-dynamic";
export default async function AgendarPage(){
 const supabase=await createClient(),{data:{user}}=await supabase.auth.getUser();
 if(user){
  const [{data:appointment},{data:queue}]=await Promise.all([
   supabase.from("appointments").select("id,starts_at,status,service_name_snapshot").eq("customer_id",user.id).in("status",["pending","confirmed","checked_in"]).order("starts_at").limit(1).maybeSingle(),
   supabase.from("queue_entries").select("id,status,position,estimated_wait_minutes").eq("customer_id",user.id).in("status",["waiting","called","in_service"]).limit(1).maybeSingle()
  ]);
  if(appointment||queue)return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page"><div className="eyebrow">Atendimento em andamento</div><h1>Você já tem um <span className="gold">atendimento ativo.</span></h1><div className="panel"><p className="notice">{queue?"Você já está na fila.":"Você já possui um agendamento ativo."}</p>{appointment&&<p>{appointment.service_name_snapshot} · {new Date(appointment.starts_at).toLocaleString("pt-BR",{dateStyle:"full",timeStyle:"short",timeZone:"America/Fortaleza"})}</p>}{queue&&<p>Posição: {queue.position??"—"} · Espera estimada: {queue.estimated_wait_minutes??"—"} min</p>}<Link className="btn" href={queue?"/fila":"/agendamentos"}>VER MEU ATENDIMENTO</Link></div></section></main>;
 }
 const [{data:services,error:servicesError},{data:barbers,error:barbersError}]=await Promise.all([
  supabase.from("services").select("id,name,duration_minutes,price_cents").eq("active",true).order("display_order"),
  supabase.from("barbers").select("id,display_name,avatar_url").eq("active",true).order("display_order")
 ]);
 const unavailable=!!servicesError||!!barbersError||!services?.length||!barbers?.length;
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><nav className="navlinks"><Link href="/agendamentos">Meus agendamentos</Link><Link href="/fila">Minha fila</Link></nav></header><section className="page booking-page"><div className="eyebrow">Agendamento online</div><h1>Escolha seu <span className="gold">melhor horário.</span></h1><p className="page-intro">Siga as etapas e reserve seu atendimento com praticidade.</p>{unavailable?<div className="panel"><p className="notice" role="status">{servicesError||barbersError?"Não foi possível carregar o catálogo agora. Tente novamente em alguns instantes.":"Agendamento temporariamente indisponível. A equipe ainda está configurando profissionais e serviços."}</p><Link href="/" className="btn secondary">VOLTAR AO INÍCIO</Link></div>:<BookingForm services={services??[]} barbers={barbers??[]} authenticated={!!user}/>}</section></main>;
}
