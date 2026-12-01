import Link from "next/link";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/guards";
import { dismissArrivalCode } from "./actions";
export const dynamic="force-dynamic";
export default async function AppointmentConfirmedPage(){
 await requireUser();
 const jar=await cookies(),code=jar.get("yp_arrival_code")?.value;
 return <main className="shell"><header className="nav"><Link className="brand" href="/">YP <small>BARBER</small></Link></header><section className="page"><div className="eyebrow">Agendamento recebido</div><h1>Seu horário está <span className="gold">reservado.</span></h1><div className="panel stack"><p className="notice">Guarde seu código de chegada e apresente-o na recepção.</p>{code?<><div className="kpi"><strong style={{letterSpacing:8,fontSize:36}}>{code}</strong><span>Código de chegada · uso único</span></div><form action={dismissArrivalCode}><button className="btn" type="submit">ENTENDI</button></form></>:<p>O código já foi exibido. Você também pode consultar seu agendamento.</p>}<Link href="/agendamentos" className="btn secondary">VER MEUS AGENDAMENTOS</Link></div></section></main>;
}
