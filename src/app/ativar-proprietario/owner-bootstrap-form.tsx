"use client";
import { useState } from "react";
export function OwnerBootstrapForm() {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function requestInvite() {
    setBusy(true); setMessage("");
    try {
      const response=await fetch("/api/auth/bootstrap-owner",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"Ravelray432@gmail.com"})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error??"Não foi possível enviar o convite.");
      setMessage(data.message??"Convite enviado.");
    } catch(error) { setMessage(error instanceof Error?error.message:"Falha ao solicitar convite."); }
    finally { setBusy(false); }
  }
  return <section className="panel stack">
    <div className="eyebrow">Configuração inicial · proprietário</div>
    <h2>Ativar primeiro proprietário</h2>
    <p className="muted">O convite será enviado somente para o e-mail autorizado. A conta ficará bloqueada até o titular confirmar o e-mail e concluir a ativação.</p>
    <p><strong>Ravelray432@gmail.com</strong></p>
    <button className="btn" onClick={requestInvite} disabled={busy}>{busy?"SOLICITANDO...":"ENVIAR CONVITE DE ATIVAÇÃO"}</button>
    {message?<p className="notice" role="status">{message}</p>:null}
  </section>;
}
