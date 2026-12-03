import Link from "next/link";
import { OwnerBootstrapForm } from "./owner-bootstrap-form";
export const dynamic = "force-dynamic";
export default function OwnerBootstrapPage() {
  return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page">
    <div className="eyebrow">Yago Pikachu Barber · Acesso inicial</div>
    <h1>Configuração do <span className="gold">proprietário</span></h1>
    <p className="muted">Esta etapa cria apenas um convite seguro. Nenhuma senha será gerada ou exibida nesta página.</p>
    <OwnerBootstrapForm />
  </section></main>;
}
