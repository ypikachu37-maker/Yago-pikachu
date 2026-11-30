import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelAppointment, confirmAppointment } from "./actions";
export const dynamic="force-dynamic";
const labels:Record<string,string>={pending:"Aguardando confirmação",confirmed:"Confirmado",checked_in:"Chegou à barbearia",completed:"Concluído",cancelled:"Cancelado",no_show:"Não compareceu"};
export default async function MyAppointmentsPage(){
 const {user}=await requireUser(),db=createAdminClient();
 const {data,error}=await db.from("appointments").select("id,barber_id,starts_at,ends_at,status,service_name_snapshot,price_cents_snapshot").eq("customer_id",user.id).order("starts_at",{ascending:false});
 if(error) throw new Error("Não foi possível carregar seu histórico.");
 const rows=data??[];
 const barberIds=[...new Set(rows.map(a=>a.barber_id))];
 const {data:barberRows}=barberIds.length?await db.from("barbers").select("id,display_name").in("id",barberIds):{data:[]};
 const barberNames=new Map((barberRows??[]).map(b=>[b.id,b.display_name]));
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/agendar">Agendar</Link></header><section className="page"><div className="eyebrow">Minha conta</div><h1>Meus <span className="gold">agendamentos</span></h1>
 {rows.length===0?<div className="panel"><p className="notice">Você ainda não tem agendamentos.</p><Link className="btn" href="/agendar">FAZER AGENDAMENTO</Link></div>:rows.map(a=>{
 const future=new Date(a.starts_at)>new Date(),editable=future&&(a.status==="pending"||a.status==="confirmed");
 const barber=barberNames.get(a.barber_id);
 return <article className="panel stack" key={a.id}><div className="eyebrow">{labels[a.status]??a.status}</div><h2>{a.service_name_snapshot}</h2><p>{barber??"Profissional"} · {new Date(a.starts_at).toLocaleString("pt-BR",{dateStyle:"full",timeStyle:"short",timeZone:"America/Fortaleza"})}</p><p>{(a.price_cents_snapshot/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</p>
 {editable&&<div className="row" style={{display:"flex",gap:10}}>{a.status==="pending"&&<form action={confirmAppointment}><input type="hidden" name="appointment_id" value={a.id}/><button className="btn" type="submit">CONFIRMAR</button></form>}<form action={cancelAppointment}><input type="hidden" name="appointment_id" value={a.id}/><button className="btn secondary" type="submit">CANCELAR</button></form></div>}
 </article>;
 })}
 </section></main>;
}
