import Link from "next/link";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { expirePendingInvitations } from "@/lib/auth/invitations";
import { InviteUserForm } from "./invite-user-form";
import { UserPermissionsEditor } from "./user-permissions-editor";
import { UserAccountEditor } from "./user-account-editor";
import { InvitationList } from "./invitation-list";
import { AdministratorAvailability } from "./administrator-availability";

export const dynamic = "force-dynamic";

export default async function UserManagementPage() {
  await requireOwnerAal2();
  const admin = createAdminClient();
  await expirePendingInvitations(admin);
  const [{ data: profiles, error }, { data: authUsers, error: authError }, { data: invitations, error: invitationError }, { data: availability, error: availabilityError }] = await Promise.all([
    admin.from("profiles").select("id,full_name,role,is_active,created_at,last_seen_at").order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    admin.from("user_invitations").select("id,email,intended_role,status,expires_at,created_at,invited_by").order("created_at", { ascending: false }).limit(100),
    admin.from("role_availability").select("enabled").eq("role", "administrator").maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  if (authError) throw new Error(authError.message);
  if (invitationError) throw new Error(invitationError.message);
  if (availabilityError) throw new Error(availabilityError.message);
  const emails = new Map(authUsers.users.map((u) => [u.id, u.email ?? ""]));
  const users = profiles ?? [];
  const owners = users.filter((u) => u.role === "owner" && u.is_active).length;

  return <main className="shell">
    <header className="nav">
      <Link className="brand" href="/">YP <small>BARBER</small></Link>
      <nav className="navlinks">
        <Link href="/admin">Painel</Link>
        <Link href="/admin/auditoria">Auditoria e segurança</Link>
      </nav>
    </header>
    <section className="page">
      <div className="eyebrow">Administração · Segurança · AAL2</div>
      <h1>Gestão de <span className="gold">Usuários e Acessos</span></h1>
      <p className="muted">Convide funcionários e proprietários sem criar ou compartilhar senhas. O titular define a própria senha pelo link enviado ao e-mail.</p>
      <div className="grid">
        <article className="panel"><div className="eyebrow">Proprietários ativos</div><h2>{owners} / 2</h2></article>
        <article className="panel"><div className="eyebrow">Contas cadastradas</div><h2>{users.length}</h2></article>
      </div>
      <AdministratorAvailability initialEnabled={availability?.enabled ?? false} />
      <InviteUserForm />
      <section className="panel">
        <div className="eyebrow">Contas existentes</div><h2>Usuários</h2>
        {users.length === 0 ? <p className="notice">Nenhuma conta cadastrada.</p> : users.map((u) => <article className="notice" key={u.id}>
          <strong>{u.full_name}</strong><p>{emails.get(u.id) || "E-mail não localizado"}</p>
          <p>Função: {u.role} · Status: {u.is_active ? "Ativa" : "Bloqueada / aguardando ativação"}</p>
          <small>Criada em {new Date(u.created_at).toLocaleString("pt-BR")} · Último acesso: {u.last_seen_at ? new Date(u.last_seen_at).toLocaleString("pt-BR") : "Não registrado"}</small>
          <UserAccountEditor userId={u.id} fullName={u.full_name} email={emails.get(u.id) || ""} role={u.role} active={u.is_active} />
          <UserPermissionsEditor userId={u.id} role={u.role} active={u.is_active} />
        </article>)}
      </section>
      <section className="panel">
        <div className="eyebrow">Convites e rastreabilidade</div><h2>Histórico de convites</h2>
        <InvitationList invitations={invitations ?? []} />
      </section>
      <p className="muted">Alterações de função, bloqueios e permissões exigem proprietário com MFA. A exclusão permanente está desabilitada nesta fase para preservar usuários e histórico.</p>
    </section>
  </main>;
}
