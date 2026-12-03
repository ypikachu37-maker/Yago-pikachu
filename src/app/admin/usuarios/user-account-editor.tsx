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
  const [showDelete, setShowDelete] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleteEmail, setDeleteEmail] = useState("");
  async function save() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(role === "owner" ? { is_active: enabled } : { full_name: name, role: nextRole, is_active: enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível atualizar.");
      setMessage(data.message ?? "Atualizado.");
      window.location.reload();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Falha ao atualizar."); }
    finally { setBusy(false); }
  }
  async function deleteAccount() {
    if (confirmation !== "EXCLUIR PERMANENTEMENTE" || deleteEmail.trim().toLowerCase() !== email.toLowerCase()) {
      setMessage("Confirme a frase exata e o e-mail da conta."); return;
    }
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation, email: deleteEmail }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível excluir a conta.");
      setMessage(data.message ?? "Conta excluída.");
      window.location.reload();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Falha ao excluir."); }
    finally { setBusy(false); }
  }
  if (role === "owner") return <section className="stack panel">
    <div className="eyebrow">Status do proprietário · MFA AAL2</div>
    <label className="permission-row"><span><strong>Conta ativa</strong><small>Somente outro proprietário pode ativar ou bloquear esta conta.</small></span>
      <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
    </label>
    <button type="button" className="btn secondary" disabled={busy || enabled === active} onClick={save}>{busy ? "SALVANDO..." : "ATUALIZAR STATUS DO PROPRIETÁRIO"}</button>
    {message ? <p className="notice" role="status">{message}</p> : null}
  </section>;
  if (role === "customer") return null;
  return <section className="stack panel">
    <div className="eyebrow">Editar cadastro e acesso</div>
    <label>Nome completo<input value={name} minLength={2} maxLength={120} onChange={event => setName(event.target.value)} /></label>
    <label>Função<select value={nextRole} onChange={event => setNextRole(event.target.value)}>
      <option value="administrator">Administrador</option><option value="barber">Barbeiro</option><option value="reception">Recepção</option>
    </select></label>
    <label className="permission-row"><span><strong>Conta ativa</strong><small>Desative para bloquear o acesso.</small></span>
      <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
    </label>
    <button type="button" className="btn secondary" disabled={busy || (name.trim() === fullName && nextRole === role && enabled === active)} onClick={save}>
      {busy ? "SALVANDO..." : "SALVAR ALTERAÇÕES"}
    </button>
    <div className="divider" />
    <button type="button" className="btn secondary" disabled={busy} onClick={()=>setShowDelete(value=>!value)}>{showDelete ? "CANCELAR EXCLUSÃO" : "EXCLUIR CONTA PERMANENTEMENTE"}</button>
    {showDelete ? <div className="stack notice">
      <strong>Atenção: ação irreversível</strong>
      <small>Contas com agendamentos, fila ou avaliações vinculadas não podem ser excluídas; bloqueie-as para preservar o histórico.</small>
      <label>Digite EXCLUIR PERMANENTEMENTE<input value={confirmation} onChange={event=>setConfirmation(event.target.value)} /></label>
      <label>Confirme o e-mail {email}<input type="email" value={deleteEmail} onChange={event=>setDeleteEmail(event.target.value)} /></label>
      <button type="button" className="btn primary" disabled={busy || confirmation !== "EXCLUIR PERMANENTEMENTE" || deleteEmail.trim().toLowerCase() !== email.toLowerCase()} onClick={deleteAccount}>{busy ? "EXCLUINDO..." : "CONFIRMAR EXCLUSÃO DEFINITIVA"}</button>
    </div> : null}
    {message ? <p className="notice" role="status">{message}</p> : null}
  </section>;
}
