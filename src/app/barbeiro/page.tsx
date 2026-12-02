import { requirePermission } from "@/lib/auth/guards";

export default async function BarbeiroPage() {
  await requirePermission("barber.dashboard");
  return <main className="shell"><header className="nav"><a className="brand" href="/">YP <small>BARBER</small></a><a href="/" className="navlinks">Início</a></header><section className="page"><div className="eyebrow">Área da equipe</div><h1>Painel do <span className="gold">barbeiro</span></h1><div className="panel"><h2>Bem-vindo à equipe</h2><p className="notice">Acesso individual protegido por autenticação. Agenda e fila pessoal serão conectadas na próxima etapa.</p></div></section></main>;
}
