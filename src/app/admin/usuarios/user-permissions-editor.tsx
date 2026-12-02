"use client";
import { useEffect, useMemo, useState } from "react";

type Permission = { permission_key: string; label: string; description: string; area: string };
type Override = { permission_key: string; enabled: boolean };
type Props = { userId: string; role: string; active: boolean };

export function UserPermissionsEditor({ userId, role, active }: Props) {
  const [catalog, setCatalog] = useState<Permission[]>([]);
  const [overrides, setOverrides] = useState<Record<string, boolean | null>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  const groups = useMemo(() => catalog.reduce<Record<string, Permission[]>>((all, item) => {
    (all[item.area] ??= []).push(item); return all;
  }, {}), [catalog]);

  useEffect(() => {
    if (!expanded || catalog.length) return;
    let alive = true;
    fetch(`/api/admin/users/${userId}/permissions`).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível carregar permissões.");
      if (!alive) return;
      const allowedAreas = role === "barber" ? ["barber"]
        : role === "reception" ? ["reception"]
        : role === "administrator" ? ["barber", "reception", "finance"] : [];
      const visibleCatalog = (data.catalog ?? []).filter((item: Permission) => allowedAreas.includes(item.area));
      const allowedKeys = new Set(visibleCatalog.map((item: Permission) => item.permission_key));
      setCatalog(visibleCatalog);
      setOverrides(Object.fromEntries((data.overrides as Override[])
        .filter(item => allowedKeys.has(item.permission_key))
        .map(item => [item.permission_key, item.enabled])));
    }).catch(error => { if (alive) setMessage(error instanceof Error ? error.message : "Falha ao carregar."); });
    return () => { alive = false; };
  }, [expanded, catalog.length, userId, role]);

  async function save() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${userId}/permissions`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: overrides }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Falha ao salvar.");
      setMessage(data.message ?? "Salvo.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Falha ao salvar."); }
    finally { setBusy(false); }
  }

  if (role === "owner" || role === "customer") return null;
  return <section className="stack">
    <button type="button" className="btn secondary" disabled={!active} onClick={() => setExpanded(value => !value)}>
      {expanded ? "OCULTAR PERMISSÕES" : "CONFIGURAR PERMISSÕES INDIVIDUAIS"}
    </button>
    {expanded ? <div className="stack">
      <p className="muted">Marque para permitir, desmarque para negar ou escolha “Padrão da função” para herdar a configuração geral.</p>
      {Object.entries(groups).map(([area, items]) => <fieldset className="panel" key={area}>
        <legend>{area}</legend>
        {items.map(item => <label key={item.permission_key} className="permission-row">
          <span><strong>{item.label}</strong><small>{item.description}</small></span>
          <select aria-label={item.label} value={overrides[item.permission_key] === null || overrides[item.permission_key] === undefined ? "inherit" : overrides[item.permission_key] ? "allow" : "deny"}
            onChange={event => setOverrides(current => ({ ...current, [item.permission_key]: event.target.value === "inherit" ? null : event.target.value === "allow" }))}>
            <option value="inherit">Padrão da função</option><option value="allow">Permitir</option><option value="deny">Negar</option>
          </select>
        </label>)}
      </fieldset>)}
      <button type="button" className="btn" disabled={busy || !catalog.length} onClick={save}>{busy ? "SALVANDO..." : "SALVAR PERMISSÕES"}</button>
      {message ? <p className="notice" role="status">{message}</p> : null}
    </div> : null}
  </section>;
}
