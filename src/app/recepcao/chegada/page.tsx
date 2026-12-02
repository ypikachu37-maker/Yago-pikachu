import Link from "next/link";
import { requirePermission } from "@/lib/auth/guards";
import { checkInWithCode } from "./actions";
export const dynamic="force-dynamic";
export default async function ReceptionCheckInPage({searchParams}:{searchParams:Promise<{pos?:string}>}){
 await requirePermission("reception.checkin.confirm");
 const params=await searchParams;
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page"><div className="eyebrow">Recepção · Check-in</div><h1>Validar código de <span className="gold">chegada</span></h1><div className="panel stack">{params.pos&&<p className="notice">Código validado. Cliente adicionado à fila na posição {params.pos}.</p>}<form action={checkInWithCode} className="stack"><label>Código de 6 dígitos<input name="code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required placeholder="000000"/></label><button className="btn" type="submit">VALIDAR E ADICIONAR À FILA</button></form></div></section></main>;
}
