import { requireOwnerAal2 } from "@/lib/auth/guards";

export default async function AdminPage() {
  await requireOwnerAal2();
  return <main className="shell"><header className="nav"><a className="brand" href="/">YP <small>BARBER</small></a><span className="eyebrow">Área restrita</span></header><section className="page"><div className="eyebrow">Painel administrativo</div><h1>Gestão <span className="gold">YP Barber</span></h1><div className="kpis"><div className="kpi"><strong>—</strong><span>Agendamentos hoje</span></div><div className="kpi"><strong>—</strong><span>Clientes na fila</span></div><div className="kpi"><strong>—</strong><span>Faturamento do dia</span></div></div><div className="panel"><p className="notice">Acesso protegido por autenticação e MFA. Os módulos operacionais serão conectados às consultas administrativas na próxima etapa.</p></div></section></main>;
}
