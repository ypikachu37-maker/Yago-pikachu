import Link from "next/link";
const services = [
  { name: "Corte tradicional", detail: "Acabamento preciso, pensado para seu estilo.", price: "A partir de R$ 40" },
  { name: "Barba", detail: "Desenho, toalha quente e cuidado nos detalhes.", price: "A partir de R$ 30" },
  { name: "Combo corte + barba", detail: "Experiência completa para renovar o visual.", price: "A partir de R$ 65" },
];

export default function Home() {
  return <main className="shell">
    <header className="nav">
      <Link className="brand" href="/">YP <small>BARBER</small></Link>
      <nav className="navlinks"><a href="#servicos">Serviços</a><a href="/fila">Minha fila</a><a href="/admin">Gestão</a></nav>
    </header>
    <section className="hero">
      <div className="eyebrow">North Shopping Jóquei · Piso 2 · Fortaleza</div>
      <h1>Mais que corte.<br/><span className="gold">Estilo de vida.</span></h1>
      <p className="lead">Seu visual merece atenção aos detalhes. Escolha seu serviço, encontre o melhor horário e viva a experiência YP Barber.</p>
      <div className="actions"><a className="btn primary" href="#agendar">AGENDAR HORÁRIO</a><a className="btn secondary" href="/fila">ACOMPANHAR FILA</a></div>
    </section>
    <section className="section" id="servicos">
      <div className="sectionhead"><div className="eyebrow">Nossa experiência</div><h2>Serviços em destaque</h2></div>
      <div className="cards">{services.map(s=><article className="card" key={s.name}><div className="symbol">✦</div><h3>{s.name}</h3><p>{s.detail}</p><div className="price">{s.price}</div></article>)}</div>
    </section>
    <section className="section" id="agendar">
      <div className="sectionhead"><div className="eyebrow">Seu próximo visual começa aqui</div><h2>Agendamento online</h2><p className="lead">A etapa de agendamento conectado ao calendário e ao Supabase será ativada após configurar as credenciais do projeto.</p><div className="actions"><a className="btn primary" href="/agendar">COMEÇAR AGENDAMENTO</a></div></div>
    </section>
    <footer className="footer">YP BARBER · North Shopping Jóquei, Piso 2 · Fortaleza — CE</footer>
  </main>;
}