# YP Barber

Sistema de agendamento, fila e gestão da barbearia YP Barber.

## Stack

- Next.js App Router
- TypeScript
- Supabase (Postgres, Auth, Realtime e Storage)
- Resend para SMTP de e-mail

## Desenvolvimento

1. Instale Node.js 20.9+.
2. Execute `npm install`.
3. Copie `.env.example` para `.env.local` e preencha as variáveis.
4. Execute `npm run dev`.

## Rotas planejadas

- `/` — área do cliente
- `/fila` — acompanhamento da fila
- `/admin` — painel administrativo protegido
- `/barbeiro` — painel do barbeiro protegido

## Segurança

Nunca coloque chaves `service_role`, segredos do Resend ou tokens privados em variáveis `NEXT_PUBLIC_*`.
