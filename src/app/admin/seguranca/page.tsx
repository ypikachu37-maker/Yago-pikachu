import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import MfaSetup from "./mfa-setup";
export const dynamic="force-dynamic";
export default async function AdminSecurityPage(){
 await requireRole(["owner"]);
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page"><div className="eyebrow">Proteção da conta</div><h1>Verificação em <span className="gold">duas etapas.</span></h1><p className="muted">Configure um aplicativo autenticador. O painel só será liberado após confirmar um código válido (AAL2).</p><MfaSetup/></section></main>;
}
