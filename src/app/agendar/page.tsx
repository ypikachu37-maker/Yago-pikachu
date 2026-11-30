import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import BookingForm from "./booking-form";
export const dynamic="force-dynamic";
export default async function AgendarPage(){
 const db=await createClient();
 const [{data:services},{data:barbers}]=await Promise.all([
  db.from("services").select("id,name,duration_minutes,price_cents").eq("active",true).order("display_order"),
  db.from("barbers").select("id,display_name,avatar_url").eq("active",true).order("display_order")
 ]);
 const unavailable=!services?.length||!barbers?.length;
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/">Voltar</Link></header><section className="page"><div className="eyebrow">Agendamento</div><h1>Escolha seu <span className="gold">melhor horário.</span></h1>{unavailable?<div className="panel"><p className="notice">Agendamento indisponível no momento</p><p className="muted">A equipe ainda está configurando profissionais e serviços. Tente novamente mais tarde.</p><Link href="/" className="btn secondary">VOLTAR AO INÍCIO</Link></div>:<BookingForm services={services??[]} barbers={barbers??[]}/>}</section></main>;
}
