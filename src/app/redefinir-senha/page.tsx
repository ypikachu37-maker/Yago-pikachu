"use client";

import Link from "next/link";

import { FormEvent, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function RedefinirSenhaPage() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      setReady(Boolean(data.user) && !error);
      if (!data.user || error) setMessage("Link inválido ou expirado. Solicite uma nova recuperação.");
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setMessage("Use pelo menos 10 caracteres, incluindo letras e números.");
      return;
    }
    if (password !== confirmation) { setMessage("As senhas não coincidem."); return; }
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await supabase.auth.signOut();
      window.location.assign("/entrar?senha_atualizada=1");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível atualizar a senha.");
    } finally { setBusy(false); }
  }

  return <main className="shell">
    <header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><Link className="navlinks" href="/entrar">Voltar</Link></header>
    <section className="page">
      <div className="eyebrow">Segurança da conta</div>
      <h1>Redefinir <span className="gold">senha.</span></h1>
      <div className="panel">
        {ready ? <form onSubmit={submit}>
          <div className="field"><label htmlFor="password">Nova senha</label><input id="password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e=>setPassword(e.target.value)}/></div>
          <div className="field"><label htmlFor="confirmation">Confirmar nova senha</label><input id="confirmation" type="password" autoComplete="new-password" minLength={10} required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></div>
          <button className="btn primary" type="submit" disabled={busy} style={{width:"100%"}}>{busy ? "AGUARDE..." : "SALVAR NOVA SENHA"}</button>
        </form> : <p className="notice">Verificando seu link de recuperação...</p>}
        {message && <p className="notice" role="status">{message}</p>}
      </div>
    </section>
  </main>;
}
