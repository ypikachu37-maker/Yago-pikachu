"use client";

import Link from "next/link";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function EntrarPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [sent, setSent] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function continueWithGoogle() {
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const redirectTo = new URL("/auth/callback?next=/", window.location.origin).toString();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, queryParams: { access_type: "offline", prompt: "select_account" } },
      });
      if (error) throw error;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível iniciar o login com Google.");
      setBusy(false);
    }
  }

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

  async function requestPasswordReset() {
    if (!email.trim()) { setMessage("Informe seu e-mail para receber o link de recuperação."); return; }
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const redirectTo = new URL("/auth/callback?next=/redefinir-senha", window.location.origin).toString();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) throw error;
      setMessage("Se existir uma conta com esse e-mail, enviaremos um link de recuperação. Confira também o spam.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível solicitar a recuperação.");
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

  return <main className="shell">
    <header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/">Voltar</Link></header>
    <section className="page">
      <div className="eyebrow">Acesso seguro do cliente</div>
      <h1>Entre na sua <span className="gold">conta.</span></h1>
      <div className="panel">
        <button className="btn secondary" type="button" onClick={continueWithGoogle} disabled={busy} style={{width:"100%",marginBottom:18}}>
          {busy ? "AGUARDE..." : "CONTINUAR COM GOOGLE"}
        </button>
        <div className="notice" style={{textAlign:"center",marginBottom:12}}>ou entre com seu e-mail</div>
        <form onSubmit={sent ? verifyCode : requestCode}>
          <div className="field"><label htmlFor="email">Seu e-mail</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={sent}/></div>
          {sent && <div className="field"><label htmlFor="token">Código de 6 dígitos</label><input id="token" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={token} onChange={e=>setToken(e.target.value)}/></div>}
          <button className="btn primary" type="submit" disabled={busy} style={{width:"100%"}}>{busy ? "AGUARDE..." : sent ? "CONFIRMAR CÓDIGO" : "ENVIAR CÓDIGO"}</button>
        </form>
        {message && <p className="notice" role="status">{message}</p>}
        {!sent && <button className="btn secondary" style={{marginTop:12,width:"100%"}} type="button" disabled={busy} onClick={requestPasswordReset}>ESQUECI MINHA SENHA</button>}
        {sent && <button className="btn secondary" style={{marginTop:12}} onClick={()=>{setSent(false);setToken("");setMessage("");}}>ALTERAR E-MAIL</button>}
        <p className="notice">Nunca compartilhe seu código de acesso. O login Google depende da ativação do provedor no Supabase.</p>
      </div>
    </section>
  </main>;
}
