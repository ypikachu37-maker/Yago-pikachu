"use client";
import { useState } from "react";
import Image from "next/image";
import { getAvailableSlots, createAppointment } from "./actions";
type Service={id:string;name:string;duration_minutes:number;price_cents:number};
type Barber={id:string;display_name:string;avatar_url:string|null};
export default function BookingForm({services,barbers}:{services:Service[];barbers:Barber[]}){
 const [step,setStep]=useState(1),[service,setService]=useState(""),[barber,setBarber]=useState(""),[date,setDate]=useState(""),[time,setTime]=useState(""),[name,setName]=useState(""),[phone,setPhone]=useState(""),[slots,setSlots]=useState<string[]>([]),[loading,setLoading]=useState(false);
 const selectedService=services.find(s=>s.id===service),selectedBarber=barbers.find(b=>b.id===barber);
 const next=()=>setStep(v=>Math.min(4,v+1)),back=()=>setStep(v=>Math.max(1,v-1));
 async function changeDate(value:string){
  setDate(value);setTime("");setSlots([]);
  if(!value||!service||!barber)return;
  setLoading(true);
  try{setSlots(await getAvailableSlots({serviceId:service,barberId:barber,date:value}))}
  finally{setLoading(false)}
 }
 return <form action={createAppointment} className="panel stack">
  <div className="eyebrow">Etapa {step} de 4</div>
  <div className="grid" style={{gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8}}>{[1,2,3,4].map(n=><div key={n} style={{height:4,borderRadius:8,background:n<=step?"#c9a45c":"#343434"}}/>)}</div>
  {step===1&&<section className="stack"><h2>Escolha o serviço</h2>{services.map(s=><label key={s.id} className="panel"><input type="radio" name="service_choice" checked={service===s.id} onChange={()=>{setService(s.id);setDate("");setTime("");setSlots([])}}/><strong>{s.name}</strong><span>{s.duration_minutes} min · {(s.price_cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</span></label>)}</section>}
  {step===2&&<section className="stack"><h2>Escolha o barbeiro</h2>{barbers.map(b=><label key={b.id} className="panel"><input type="radio" name="barber_choice" checked={barber===b.id} onChange={()=>{setBarber(b.id);setDate("");setTime("");setSlots([])}}/>{b.avatar_url&&<Image src={b.avatar_url} alt="" width={48} height={48} unoptimized/>}<strong>{b.display_name}</strong></label>)}</section>}
  {step===3&&<section className="stack"><h2>Data e horário</h2><label>Data<input type="date" value={date} min={new Date().toLocaleDateString("en-CA")} onChange={e=>changeDate(e.target.value)} required/></label>{loading?<p className="muted">Consultando horários livres...</p>:date&&slots.length===0?<p className="notice">Não há horários livres nesta data. Escolha outro dia.</p>:<div className="grid">{slots.map(slot=><button key={slot} type="button" className={time===slot?"btn":"btn secondary"} onClick={()=>setTime(slot)}>{slot}</button>)}</div>}</section>}
  {step===4&&<section className="stack"><h2>Seus dados</h2><label>Nome completo<input value={name} onChange={e=>setName(e.target.value)} name="customer_name" required minLength={2} maxLength={120}/></label><label>Telefone<input value={phone} onChange={e=>setPhone(e.target.value)} name="customer_phone" required minLength={8} maxLength={30}/></label><div className="notice">{selectedService?.name} · {selectedBarber?.display_name} · {date} às {time}</div></section>}
  <input type="hidden" name="service_id" value={service}/><input type="hidden" name="barber_id" value={barber}/><input type="hidden" name="date" value={date}/><input type="hidden" name="time" value={time}/>
  <div className="row" style={{display:"flex",gap:12}}>{step>1&&<button type="button" className="btn secondary" onClick={back}>VOLTAR</button>}{step<4?<button type="button" className="btn" disabled={(step===1&&!service)||(step===2&&!barber)||(step===3&&(!date||!time||loading))} onClick={next}>CONTINUAR</button>:<button type="submit" className="btn">CONFIRMAR AGENDAMENTO</button>}</div>
 </form>;
}
