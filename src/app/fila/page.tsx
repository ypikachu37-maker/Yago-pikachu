import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import QueueLive from "./queue-live";
export const dynamic="force-dynamic";
export default async function FilaPage(){
 const {supabase,user}=await requireUser();
 const [{data:queue},{data:appointment}]=await Promise.all([
  supabase.from("queue_entries").select("id,customer_id,appointment_id,barber_id,status,position,estimated_wait_minutes,checked_in_at").eq("customer_id",user.id).in("status",["waiting","called","in_service"]).order("checked_in_at",{ascending:false}).limit(1).maybeSingle(),
  supabase.from("appointments").select("id,status,service_name_snapshot,starts_at").eq("customer_id",user.id).in("status",["pending","confirmed","checked_in"]).order("starts_at").limit(1).maybeSingle()
 ]);
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><nav className="navlinks"><Link href="/agendamentos">Meus agendamentos</Link><Link href="/agendar">Agendar</Link></nav></header><section className="page"><div className="eyebrow">Acompanhamento em tempo real</div><h1>Sua <span className="gold">vez está chegando.</span></h1><p className="lead">Sua posição e a estimativa de espera são atualizadas automaticamente.</p><QueueLive customerId={user.id} initialQueue={queue??null} appointment={appointment??null}/></section></main>;
}
