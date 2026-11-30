 "use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function EntrarPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      setSent(true);
      setMessage("Enviamos um código para seu e-mail. Confira também a caixa de spam.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível enviar o código.");
    } finally { setBusy(false); }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(), token: token.trim(), type: "email",
      });
      if (error) throw error;
      window.location.assign("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Código inválido ou expirado.");
    } finally { setBusy(false); }
  }

  return <main className="shell"><header className="nav"><a className="brand" href="/">YP <small>BARBER</small></a><a className="navlinks" href="/">Voltar</a></header>
    <section className="page"><div className="eyebrow">Acesso seguro do cliente</div><h1>Entre na sua <span className="gold">conta.</span></h1>
      <div className="panel"><form onSubmit={sent ? verifyCode : requestCode}>
        <div className="field"><label htmlFor="email">Seu e-mail</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={sent}/></div>
        {sent && <div className="field"><label htmlFor="token">Código de 6 dígitos</label><input id="token" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={token} onChange={e=>setToken(e.target.value)}/></div>}
        <button className="btn primary" type="submit" disabled={busy} style={{width:"100%"}}>{busy ? "AGUARDE..." : sent ? "CONFIRMAR CÓDIGO" : "ENVIAR CÓDIGO"}</button>
      </form>{message && <p className="notice" role="status">{message}</p>}
      {sent && <button className="btn secondary" style={{marginTop:12}} onClick={()=>{setSent(false);setToken("");setMessage("");}}>ALTERAR E-MAIL</button>}
      <p className="notice">A autenticação usa código temporário por e-mail. Nunca compartilhe seu código de acesso.</p></div>
    </section></main>;
}
