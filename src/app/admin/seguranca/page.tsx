import { requireRole } from "@/lib/auth/guards";

export default async function AdminSecurityPage() {
  await requireRole(["owner"]);
  return <main className="shell"><section className="page"><div className="eyebrow">Proteção da conta</div><h1>Verificação em <span className="gold">duas etapas.</span></h1><div className="panel"><p className="notice">A conta do proprietário precisa concluir MFA (AAL2) antes de abrir o painel administrativo. A configuração do autenticador será ativada na próxima etapa.</p></div></section></main>;
}
