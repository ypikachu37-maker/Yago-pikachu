"use client";
import { useState } from "react";

export function AdministratorAvailability({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(next: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/roles/availability", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "administrator", enabled: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível salvar.");
      setEnabled(next);
      setMessage(next ? "Convites de administrador liberados." : "Novos convites de administrador bloqueados.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel stack">
    <div className="eyebrow">Controle do proprietário</div>
    <h2>Disponibilidade de administradores</h2>
    <p className="muted">Quando desabilitado, não é possível enviar novos convites nem promover contas para administrador. Contas já existentes não são excluídas nem alteradas automaticamente.</p>
    <label className="permission-row">
      <span><strong>{enabled ? "Convites habilitados" : "Convites desabilitados"}</strong></span>
      <input type="checkbox" checked={enabled} disabled={busy} onChange={event => save(event.target.checked)} />
    </label>
    {message ? <p className="notice" role="status">{message}</p> : null}
  </section>;
}
