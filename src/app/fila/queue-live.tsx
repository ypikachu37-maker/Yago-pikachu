"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
type QueueEntry={id:string;customer_id:string;appointment_id:string|null;barber_id:string|null;status:string;position:number|null;estimated_wait_minutes:number|null;checked_in_at:string};
type Appointment={id:string;status:string;service_name_snapshot:string;starts_at:string};
export default function QueueLive({customerId,initialQueue,appointment}:{customerId:string;initialQueue:QueueEntry|null;appointment:Appointment|null}){
 const [queue,setQueue]=useState<QueueEntry|null>(initialQueue);
 const [appointmentStatus,setAppointmentStatus]=useState(appointment?.status??null);
 useEffect(()=>{
  const supabase=createClient();
  const channel=supabase.channel("customer-queue-"+customerId);
  if(appointment?.id){
   channel.on("postgres_changes",{event:"UPDATE",schema:"public",table:"appointments",filter:"id=eq."+appointment.id},async payload=>{
    const updated=payload.new as Appointment;setAppointmentStatus(updated.status);
    if(updated.status==="checked_in"){
     const {data}=await supabase.from("queue_entries").select("id,customer_id,appointment_id,barber_id,status,position,estimated_wait_minutes,checked_in_at").eq("appointment_id",appointment.id).maybeSingle();
     if(data)setQueue(data as QueueEntry);
    }
   });
  }
  channel.on("postgres_changes",{event:"*",schema:"public",table:"queue_entries",filter:"customer_id=eq."+customerId},payload=>{
   if(payload.eventType==="DELETE"){setQueue(null);return;}
   setQueue(payload.new as QueueEntry);
  }).subscribe();
  return()=>{void supabase.removeChannel(channel)};
 },[customerId,appointment?.id]);
 const statusLabel:Record<string,string>={waiting:"Aguardando",called:"Sua vez! Dirija-se à cadeira",in_service:"Em atendimento",completed:"Atendimento concluído",cancelled:"Atendimento cancelado"};
 return <div className="panel stack">
  {queue?<><div className="eyebrow">Fila ao vivo · {statusLabel[queue.status]??queue.status}</div><div className="grid"><div className="kpi"><strong>{queue.position??"—"}</strong><span>Sua posição</span></div><div className="kpi"><strong>{queue.estimated_wait_minutes===null?"—":queue.estimated_wait_minutes+" min"}</strong><span>Espera estimada</span></div></div><p className="notice">Esta tela atualiza automaticamente quando sua posição ou situação mudar.</p></>:appointment?<><div className="eyebrow">Agendamento · {appointmentStatus??appointment.status}</div><h2>{appointment.service_name_snapshot}</h2><p>Horário: {new Date(appointment.starts_at).toLocaleString("pt-BR",{dateStyle:"full",timeStyle:"short",timeZone:"America/Fortaleza"})}</p><p className="notice">Sua posição na fila aparecerá aqui após a recepção validar seu código de chegada.</p></>:<><p className="notice">Você ainda não está na fila e não tem agendamento ativo.</p><a className="btn" href="/agendar">FAZER AGENDAMENTO</a></>}
 </div>;
}
