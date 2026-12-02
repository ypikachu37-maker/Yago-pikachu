# Desenvolvimento local gratuito

Este projeto pode validar migrations e autenticação localmente sem criar outro projeto Supabase e sem tocar no banco remoto.

## Requisitos

- Node.js compatível com a versão do projeto
- Docker Desktop em execução
- Supabase CLI (executado via `npx supabase`)

Docker e Supabase CLI executam a stack local no computador. Não crie branches de banco nem projetos Supabase remotos para este fluxo.

## Iniciar o Supabase local

Na raiz do repositório:

```bash
npx supabase start
npx supabase status
```

O primeiro comando baixa as imagens necessárias e inicia Postgres, Auth, Storage, Studio e Inbucket localmente. Isso usa espaço e recursos do computador, não um banco Supabase hospedado.

## Variáveis locais

Copie os valores de API URL, anon key e service_role key mostrados por `npx supabase status` para um arquivo local `.env.local` (não versionar nem compartilhar esse arquivo):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<anon-key-local>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key-local>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

A chave service_role é exclusivamente local e server-side. Nunca use prefixo `NEXT_PUBLIC_` nela e nunca a envie ao GitHub, navegador ou conversa.

## Aplicar migrations somente no banco local

```bash
npx supabase db reset
```

Esse comando recria o banco LOCAL e aplica os arquivos de `supabase/migrations` em ordem. Ele apaga apenas os dados do banco local. Não execute `supabase db push` contra produção.

## Testar e-mail sem serviço externo

O Inbucket local captura e-mails gerados pelo Auth durante os testes. Abra:

- Inbucket: http://127.0.0.1:54324
- Supabase Studio: http://127.0.0.1:54323
- API local: http://127.0.0.1:54321

Assim é possível verificar convites, confirmação e recuperação de senha sem enviar mensagens reais ou contratar SMTP.

## Executar a aplicação

Em outro terminal:

```bash
npm install
npm run dev
```

A aplicação ficará em http://localhost:3000.

## Encerrar

```bash
npx supabase stop
```

## Regras de segurança do fluxo

1. Não adicionar chaves administrativas a variáveis públicas.
2. Não executar migrations remotas neste fluxo local.
3. Não usar dados reais de clientes em testes; usar contas e registros fictícios.
4. Validar cada migration do zero com `supabase db reset` antes de considerar a alteração pronta.
5. Testes de RLS devem ser feitos com sessões de cada papel, não apenas com service_role (que ignora RLS).
