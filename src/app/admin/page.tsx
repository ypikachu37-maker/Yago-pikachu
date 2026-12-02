import Link from "next/link";
import { requireOwnerAal2 } from "@/lib/auth/guards";
export default async function AdminPage(){
 await requireOwnerAal2();
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link><span className="eyebrow">Área restrita</span></header><section className="page"><div className="eyebrow">Painel administrativo</div><h1>Gestão <span className="gold">YP Barber</span></h1><div className="kpis"><div className="kpi"><strong>—</strong><span>Agendamentos hoje</span></div><div className="kpi"><strong>—</strong><span>Clientes na fila</span></div><div className="kpi"><strong>—</strong><span>Faturamento do dia</span></div></div><div className="panel"><p className="notice">Acesso protegido por autenticação e MFA.</p><div className="stack">
<Link className="btn" href="/admin/configuracoes">CONFIGURAÇÕES DO ATENDIMENTO</Link>
<Link className="btn secondary" href="/admin/usuarios">GESTÃO DE USUÁRIOS E PERMISSÕES</Link>
<Link className="btn secondary" href="/admin/auditoria">AUDITORIA E SEGURANÇA</Link>
</div></div></section></main>;
}
