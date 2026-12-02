import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdministratorPage() {
  await requireRole(["administrator"]);
  return (
    <main className="shell">
      <header className="nav">
        <Link className="brand" href="/">YP <small>BARBER</small></Link>
        <span className="eyebrow">Área da equipe</span>
      </header>
      <section className="page">
        <div className="eyebrow">Painel do administrador</div>
        <h1>Operação <span className="gold">da barbearia</span></h1>
        <p className="lead">Acesse somente os recursos liberados pelo proprietário para sua conta.</p>
        <div className="panel stack">
          <h2>Permissões da conta</h2>
          <p className="notice">Os dados financeiros e a gestão de proprietários permanecem protegidos. Os módulos operacionais serão exibidos conforme as permissões efetivamente concedidas.</p>
          <div className="actions">
            <Link className="btn secondary" href="/recepcao/chegada">CHECK-IN DA RECEPÇÃO</Link>
            <Link className="btn secondary" href="/admin/configuracoes">CONFIGURAÇÕES</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
