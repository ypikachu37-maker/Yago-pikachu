import Link from "next/link";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { expirePendingInvitations } from "@/lib/auth/invitations";

export const dynamic = "force-dynamic";

export default async function AccessAuditPage() {
  await requireOwnerAal2();
  const admin = createAdminClient();
  await expirePendingInvitations(admin);
  const [{ data: logs, error }, { data: invitations, error: invitationError }] = await Promise.all([
    admin.from("access_audit_logs").select("id,actor_id,target_user_id,action,details,created_at").order("created_at", { ascending: false }).limit(200),
    admin.from("user_invitations").select("id,email,intended_role,status,created_at,expires_at").order("created_at", { ascending: false }).limit(100),
  ]);
  if (error) throw new Error(error.message);
  if (invitationError) throw new Error(invitationError.message);

  const ids = Array.from(new Set((logs ?? []).flatMap(item => [item.actor_id, item.target_user_id]).filter((id): id is string => Boolean(id))));
  const { data: profiles, error: profilesError } = ids.length
    ? await admin.from("profiles").select("id,full_name,role").in("id", ids)
    : { data: [], error: null };
  if (profilesError) throw new Error(profilesError.message);
  const names = new Map((profiles ?? []).map(profile => [profile.id, `${profile.full_name} (${profile.role})`]));

  return <main className="shell">
    <header className="nav">
      <Link className="brand" href="/">YP <small>BARBER</small></Link>
      <nav className="navlinks"><Link href="/admin/usuarios">Gestão de usuários</Link><Link href="/admin">Painel</Link></nav>
    </header>
    <section className="page">
      <div className="eyebrow">Administração · Segurança · AAL2</div>
      <h1>Auditoria de <span className="gold">acessos</span></h1>
      <p className="muted">Registro de convites, alterações de contas, permissões, cancelamentos e operações negadas. Exibindo os 200 eventos mais recentes.</p>

      <section className="panel">
        <div className="eyebrow">Eventos registrados</div><h2>Histórico de operações</h2>
        {(logs ?? []).length === 0 ? <p className="notice">Nenhum evento registrado.</p> : (logs ?? []).map(item => <article className="notice" key={item.id}>
          <strong>{item.action}</strong>
          <p>Responsável: {item.actor_id ? names.get(item.actor_id) ?? item.actor_id : "Sistema / não autenticado"}</p>
          <p>Alvo: {item.target_user_id ? names.get(item.target_user_id) ?? item.target_user_id : "Não informado"}</p>
          <small>{new Date(item.created_at).toLocaleString("pt-BR")}</small>
          <details><summary>Detalhes do evento</summary><pre>{JSON.stringify(item.details, null, 2)}</pre></details>
        </article>)}
      </section>

      <section className="panel">
        <div className="eyebrow">Ciclo de convites</div><h2>Convites recentes</h2>
        {(invitations ?? []).length === 0 ? <p className="notice">Nenhum convite registrado.</p> : (invitations ?? []).map(item => <article className="notice" key={item.id}>
          <strong>{item.email}</strong>
          <p>{item.intended_role} · {item.status}</p>
          <small>Enviado em {new Date(item.created_at).toLocaleString("pt-BR")} · expira em {new Date(item.expires_at).toLocaleString("pt-BR")}</small>
        </article>)}
      </section>
    </section>
  </main>;
}
