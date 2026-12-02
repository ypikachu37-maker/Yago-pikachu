"use client";
import { useState } from "react";

type Props = { userId: string; fullName: string; email: string; role: string; active: boolean };
const roles = ["administrator", "barber", "reception"] as const;

export function UserAccountEditor({ userId, fullName, email, role, active }: Props) {
  const [name, setName] = useState(fullName);
  const [nextRole, setNextRole] = useState(roles.includes(role as typeof roles[number]) ? role : "reception");
  const [enabled, setEnabled] = useState(active);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(role === "owner"
          ? { is_active: enabled }
          : { full_name: name, role: nextRole, is_active: enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível atualizar.");
      setMessage(data.message ?? "Atualizado.");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao atualizar.");
    } finally {
      setBusy(false);
    }
  }

  if (role === "owner") return <section className="stack panel">
    <div className="eyebrow">Status do proprietário · MFA AAL2</div>
    <label className="permission-row">
      <span><strong>Conta ativa</strong><small>Somente outro proprietário pode ativar ou bloquear esta conta.</small></span>
      <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
    </label>
    <button type="button" className="btn secondary" disabled={busy || enabled === active} onClick={save}>
      {busy ? "SALVANDO..." : "ATUALIZAR STATUS DO PROPRIETÁRIO"}
    </button>
    {message ? <p className="notice" role="status">{message}</p> : null}
  </section>;

  if (role === "customer") return null;

  return <section className="stack panel">
    <div className="eyebrow">Editar cadastro e acesso</div>
    <label>Nome completo<input value={name} minLength={2} maxLength={120} onChange={event => setName(event.target.value)} /></label>
    <label>Função<select value={nextRole} onChange={event => setNextRole(event.target.value)}>
      <option value="administrator">Administrador</option>
      <option value="barber">Barbeiro</option>
      <option value="reception">Recepção</option>
    </select></label>
    <label className="permission-row">
      <span><strong>Conta ativa</strong><small>Desative para bloquear o acesso. As contas e o histórico serão preservados.</small></span>
      <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
    </label>
    <button type="button" className="btn secondary"
      disabled={busy || (name.trim() === fullName && nextRole === role && enabled === active)}
      onClick={save}>
      {busy ? "SALVANDO..." : "SALVAR ALTERAÇÕES"}
    </button>
    <p className="muted">A exclusão permanente está desabilitada. O bloqueio preserva a conta e todos os registros vinculados.</p>
    {message ? <p className="notice" role="status">{message}</p> : null}
  </section>;
}
