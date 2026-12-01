import Link from "next/link";
import Image from "next/image";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { addTimeOff, createBarber, deleteTimeOff, saveService, saveWorkingHours, updateBarber, uploadBarberPhoto } from "./actions";
export const dynamic="force-dynamic";
const days=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
export default async function AtendimentoSettingsPage(){
 await requireOwnerAal2();
 const db=createAdminClient();
 const [{data:barbers},{data:services},{data:hours},{data:offs}]=await Promise.all([
  db.from("barbers").select("id,display_name,avatar_url,active,can_call_customers,commission_percent").order("display_name"),
  db.from("services").select("id,name,duration_minutes,price_cents,active").order("name"),
  db.from("barber_working_hours").select("id,barber_id,weekday,opens_at,closes_at,break_starts_at,break_ends_at").order("weekday"),
  db.from("barber_time_off").select("id,barber_id,starts_at,ends_at,reason").gte("ends_at",new Date().toISOString()).order("starts_at")
 ]);
 const staff=barbers??[];
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/admin">Voltar ao painel</Link></header><section className="page">
 <div className="eyebrow">Painel administrativo · MFA AAL2</div><h1>Configurações <span className="gold">do atendimento</span></h1>
 <p className="muted">Nenhum barbeiro ou serviço é pré-cadastrado. O cliente só poderá agendar quando houver dados ativos e expediente definido.</p>
 <section className="panel"><div className="eyebrow">01 · Equipe</div><h2>Barbeiros</h2>
 <form action={createBarber} className="stack"><label>Nome<input name="display_name" required minLength={2}/></label><label>E-mail para convite<input name="email" type="email" required/></label><button className="btn" type="submit">CONVIDAR BARBEIRO</button></form>
 {staff.length===0?<p className="notice">Nenhum barbeiro cadastrado.</p>:staff.map(b=><article className="panel" key={b.id}><h3>{b.display_name}</h3>{b.avatar_url?<Image src={b.avatar_url} alt={b.display_name} width={88} height={88} unoptimized/>:<p className="muted">Sem foto</p>}
 <form action={updateBarber} className="stack"><input type="hidden" name="id" value={b.id}/><label>Nome<input name="display_name" defaultValue={b.display_name} required/></label><label>Repasse (%)<input name="commission_percent" type="number" min="0" max="100" step="0.01" defaultValue={b.commission_percent}/></label><label><input type="checkbox" name="active" defaultChecked={b.active}/> Ativo</label><label><input type="checkbox" name="can_call_customers" defaultChecked={b.can_call_customers}/> Pode chamar clientes</label><button className="btn secondary">SALVAR BARBEIRO</button></form>
 <form action={uploadBarberPhoto} className="stack"><input type="hidden" name="id" value={b.id}/><label>Foto<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required/></label><button className="btn secondary">ENVIAR FOTO</button></form></article>)}</section>
 <section className="panel"><div className="eyebrow">02 · Expediente</div><h2>Horários por barbeiro</h2>
 {staff.length===0?<p className="notice">Cadastre um barbeiro para definir horários.</p>:<>
 <form action={saveWorkingHours} className="stack"><label>Barbeiro<select name="barber_id">{staff.map(b=><option key={b.id} value={b.id}>{b.display_name}</option>)}</select></label><label>Dia<select name="weekday">{days.map((d,i)=><option key={i} value={i}>{d}</option>)}</select></label><div className="grid"><label>Início<input name="opens_at" type="time" required/></label><label>Fim<input name="closes_at" type="time" required/></label></div><div className="grid"><label>Intervalo início<input name="break_starts_at" type="time"/></label><label>Intervalo fim<input name="break_ends_at" type="time"/></label></div><button className="btn">SALVAR HORÁRIO</button></form>
 <h3>Expediente cadastrado</h3>{(hours??[]).map(h=><p className="notice" key={h.id}>{staff.find(b=>b.id===h.barber_id)?.display_name} · {days[h.weekday]} · {h.opens_at.slice(0,5)}–{h.closes_at.slice(0,5)}{h.break_starts_at?" · intervalo "+h.break_starts_at.slice(0,5)+"–"+h.break_ends_at?.slice(0,5):""}</p>)}
 <h3>Folgas e bloqueios</h3><form action={addTimeOff} className="stack"><label>Barbeiro<select name="barber_id">{staff.map(b=><option key={b.id} value={b.id}>{b.display_name}</option>)}</select></label><div className="grid"><label>Início<input name="starts_at" type="datetime-local" required/></label><label>Fim<input name="ends_at" type="datetime-local" required/></label></div><label>Motivo<input name="reason" maxLength={300}/></label><button className="btn secondary">BLOQUEAR PERÍODO</button></form>
 {(offs??[]).map(o=><form action={deleteTimeOff} className="notice" key={o.id}><input type="hidden" name="id" value={o.id}/>{staff.find(b=>b.id===o.barber_id)?.display_name} · {new Date(o.starts_at).toLocaleString("pt-BR")} – {new Date(o.ends_at).toLocaleString("pt-BR")}<button className="btn secondary">REMOVER</button></form>)}</>}</section>
 <section className="panel"><div className="eyebrow">03 · Catálogo</div><h2>Serviços</h2><form action={saveService} className="stack"><label>Nome<input name="name" required minLength={2}/></label><div className="grid"><label>Duração (minutos)<input name="duration_minutes" type="number" min="5" max="360" required/></label><label>Preço (R$)<input name="price" type="number" min="0" step="0.01" required/></label></div><label><input type="checkbox" name="active" defaultChecked/> Ativo</label><button className="btn">CADASTRAR SERVIÇO</button></form>
 {(services??[]).length===0?<p className="notice">Nenhum serviço cadastrado. Agendamento indisponível até cadastrar um serviço ativo.</p>:(services??[]).map(s=><form action={saveService} className="panel stack" key={s.id}><input type="hidden" name="id" value={s.id}/><label>Nome<input name="name" defaultValue={s.name} required/></label><div className="grid"><label>Duração<input name="duration_minutes" type="number" min="5" max="360" defaultValue={s.duration_minutes}/></label><label>Preço (R$)<input name="price" type="number" min="0" step="0.01" defaultValue={(s.price_cents/100).toFixed(2)}/></label></div><label><input type="checkbox" name="active" defaultChecked={s.active}/> Ativo</label><button className="btn secondary">SALVAR SERVIÇO</button></form>)}</section>
 </section></main>;
}