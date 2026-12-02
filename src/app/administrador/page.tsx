import Link from "next/link";
import { requirePermission } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdministratorPage() {
  await requirePermission("reception.dashboard");
  return (
    <main className="shell">
      <header className="nav">
        <Link className="brand" href="/">YP <small>BARBER</small></Link>
        <span className="eyebrow">Área da equipe</span>
      </header>
      <section className="page">
        <div className="eyebrow">Painel do administrador</div>
        <h1>Operação <span className="gold">da barbearia</span></h1>
        <p className="lead">Esta conta só poderá acessar os módulos que o proprietário liberar individualmente.</p>
        <div className="panel stack">
          <h2>Acesso controlado</h2>
          <p className="notice">O painel está protegido por autenticação e validação da função no servidor. Os módulos de operação e gestão serão conectados às permissões do banco antes de serem liberados.</p>
        </div>
      </section>
    </main>
  );
}
