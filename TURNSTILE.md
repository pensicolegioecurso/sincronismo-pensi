# Cloudflare Turnstile

O login, o login Google, a criação de conta, a recuperação de senha e o primeiro acesso chamam `POST /api/verify-turnstile` antes de usar Firebase Authentication. A função valida o token no Siteverify da Cloudflare, exige a ação `auth` e compara o hostname retornado com `TURNSTILE_ALLOWED_HOSTNAMES`. Tokens inválidos, vencidos ou já usados são rejeitados; a interface limpa e renova o widget após cada tentativa.

## Desenvolvimento local

1. Crie um widget Turnstile no painel Cloudflare e permita os hostnames `localhost` e `127.0.0.1`.
2. Copie `.env.example` para `.env.local` e substitua a site key e o secret pelas chaves de desenvolvimento do widget. Mantenha `TURNSTILE_SECRET` sem prefixo `VITE_`.
3. Rode `npm run dev`. O plugin em `vite.config.ts` fornece `POST /api/verify-turnstile` na mesma origem e porta 5173, carregando `TURNSTILE_SECRET` apenas no processo Node do Vite. O token é enviado à mesma função compartilhada de validação usada em produção; não há chave de teste nem bypass.

## Vercel

Em **Project Settings → Environment Variables**, configure:

- `VITE_TURNSTILE_SITE_KEY`: site key do widget de produção.
- `TURNSTILE_SECRET`: secret correspondente, disponível somente para a função Node.js.
- `TURNSTILE_ALLOWED_HOSTNAMES`: hostnames exatos de produção/preview autorizados, separados por vírgula (sem protocolo, caminho ou porta).

Cadastre os mesmos hostnames permitidos nas configurações do widget Cloudflare. Configure as variáveis para Production e, se necessário, Preview. Faça novo deploy após alterar variáveis. Em produção, a Vercel publica `api/verify-turnstile.js` como Function e usa exatamente o mesmo módulo de validação. A integração não requer migração do Firebase nem expõe a chave secreta no bundle.
