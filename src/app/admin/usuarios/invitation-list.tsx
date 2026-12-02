"use client";
import { useState } from "react";

type Invitation = {
  id: string;
  email: string;
  intended_role: string;
  status: string;
  expires_at: string;
  created_at: string;
  invited_by: string | null;
};

export function InvitationList({ invitations }: { invitations: Invitation[] }) {
  const [items, setItems] = useState(invitations);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function cancel(id: string) {
    setBusyId(id);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${id}/invitation`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível cancelar.");
      setItems(current => current.map(item => item.id === id ? { ...item, status: "revoked" } : item));
      setMessage(data.warning ?? data.message ?? "Convite cancelado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao cancelar convite.");
    } finally {
      setBusyId(null);
    }
  }

  if (!items.length) return <p className="notice">Nenhum convite emitido.</p>;
  return <div className="stack">
    {items.map(item => <article className="notice" key={item.id}>
      <strong>{item.email}</strong>
      <p>{item.intended_role} · {item.status}</p>
      <small>Enviado em {new Date(item.created_at).toLocaleString("pt-BR")} · expira em {new Date(item.expires_at).toLocaleString("pt-BR")}</small>
      {item.status === "pending" ? <button type="button" className="btn secondary" disabled={busyId !== null}
        onClick={() => cancel(item.id)}>{busyId === item.id ? "CANCELANDO..." : "CANCELAR CONVITE"}</button> : null}
    </article>)}
    {message ? <p className="notice" role="status">{message}</p> : null}
  </div>;
}
