import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await createClient();
  const { data: services, error } = await supabase.from("services")
    .select("id,name,duration_minutes,price_cents").eq("active", true).order("display_order").limit(3);
  const serviceList = error ? [] : (services ?? []);
  return <main className="shell home-shell">
    <header className="nav home-nav">
      <Link className="brand" href="/" aria-label="YP Barber início">YP <small>BARBER</small></Link>
      <nav className="navlinks" aria-label="Navegação principal">
        <a href="#servicos">Serviços</a><Link href="/agendar">Agendamento</Link><Link href="/fila">Minha fila</Link><a href="#avaliacoes">Avaliações</a><a href="#contato">Contato</a>
      </nav>
      <Link className="nav-login" href="/entrar">Entrar</Link>
    </header>
    <section className="hero hero-home">
      <div className="hero-copy">
        <div className="eyebrow">North Shopping Jóquei · Piso 2 · Fortaleza</div>
        <h1>Mais que corte.<br/><span className="gold">Estilo de vida.</span></h1>
        <p className="lead">Realce sua melhor versão com um atendimento premium. Escolha seu serviço, encontre seu horário e viva a experiência YP Barber.</p>
        <div className="actions hero-actions"><Link className="btn primary" href="/agendar">▦ &nbsp; AGENDAR AGORA</Link><Link className="btn secondary" href="/fila">ENTRAR NA FILA</Link></div>
        <div className="trust-row"><span>♛ Profissionais especializados</span><span>✧ Atendimento seguro</span><span>◇ Qualidade comprovada</span></div>
      </div>
      <div className="hero-art" role="img" aria-label="Ambiente premium de barbearia com cadeira e ferramentas profissionais"/>
    </section>
    <section className="section feature-strip" aria-label="Diferenciais">
      <div><strong>♛</strong><span>Profissionais<br/>especializados</span></div><div><strong>⬡</strong><span>Atendimento<br/>seguro</span></div><div><strong>✦</strong><span>Qualidade<br/>comprovada</span></div>
    </section>
    <section className="section" id="servicos">
      <div className="sectionhead"><div className="eyebrow">Nossa experiência</div><h2>Serviços em destaque</h2><p>Cuidados pensados para valorizar seu estilo.</p></div>
      {serviceList.length ? <div className="cards">{serviceList.map(s=><article className="card service-card" key={s.id}><div className="symbol">✦</div><h3>{s.name}</h3><p>{s.duration_minutes} minutos de cuidado e precisão.</p><div className="price">{(s.price_cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</div></article>)}</div> : <div className="empty-catalog">Nosso catálogo está sendo atualizado. Consulte novamente em instantes.</div>}
      <div className="actions"><Link className="btn primary" href="/agendar">VER SERVIÇOS E AGENDAR</Link></div>
    </section>
    <section className="booking-banner" id="agendar"><div className="eyebrow">Seu próximo visual começa aqui</div><h2>Seu horário. Seu estilo.</h2><p>Agende online e acompanhe sua chegada e atendimento pelo celular.</p><Link className="btn primary" href="/agendar">COMEÇAR AGENDAMENTO</Link></section>
    <section className="section review-section" id="avaliacoes"><div className="eyebrow">Experiência YP</div><h2>Seu estilo merece o melhor.</h2><p>Atendimento, cuidado e atenção em cada detalhe.</p></section>
    <footer className="footer" id="contato"><div className="footer-brand">YP BARBER</div><p>North Shopping Jóquei · Piso 2 · Fortaleza — CE</p><div className="footer-links"><Link href="/agendar">Agendar</Link><Link href="/fila">Acompanhar fila</Link><Link href="/entrar">Minha conta</Link></div></footer>
  </main>;
}
