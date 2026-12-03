"use client";
import { FormEvent, useState } from "react";

type Role = "owner" | "administrator" | "barber" | "reception";
export function InviteUserForm() {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [role,setRole]=useState<Role>("reception");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const form=new FormData(event.currentTarget);
    try {
      const response=await fetch("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:form.get("email"),full_name:form.get("full_name"),role})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error??"Não foi possível enviar o convite.");
      setMessage(data.message??"Convite enviado."); event.currentTarget.reset();
    } catch(error) { setMessage(error instanceof Error?error.message:"Falha no convite."); }
    finally { setBusy(false); }
  }
  return <form className="stack panel" onSubmit={submit}>
    <div className="eyebrow">Convite seguro · sem senha provisória</div>
    <label>Nome completo<input name="full_name" minLength={2} maxLength={120} required/></label>
    <label>E-mail<input name="email" type="email" required/></label>
    <label>Função<select value={role} onChange={e=>setRole(e.target.value as Role)}>
      <option value="reception">Recepção</option><option value="barber">Barbeiro</option><option value="administrator">Administrador</option><option value="owner">Segundo proprietário</option>
    </select></label>
    <button className="btn" disabled={busy}>{busy?"ENVIANDO...":"ENVIAR CONVITE"}</button>
    {message?<p className="notice" role="status">{message}</p>:null}
  </form>;
}
