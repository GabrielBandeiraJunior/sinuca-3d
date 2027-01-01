# Contas do Sinuca 3D

Serviço de cadastro e login (Cloudflare Workers + D1, plano grátis). O login é opcional: sem ele o jogo funciona como antes.

- Usuário e senha; a senha não é guardada e não passa pelo PC de quem hospeda a sala.
- O cadastro mostra um **código de backup**, uma única vez. Com usuário e código se entra sem a senha (e se pode criar uma nova). Cada código vale uma vez; ao usar, aparece outro.
- Google: guarda só um identificador e o primeiro nome. Não guarda e-mail.
- 8 tentativas erradas travam por 15 minutos.

## Publicar (uma vez)

Dentro da pasta `contas`:

1. `npx wrangler login` (abre o navegador para você autorizar)
2. `npx wrangler d1 create sinuca-contas` e copie o `database_id` para o `wrangler.toml`
3. `npx wrangler d1 execute sinuca-contas --remote --file=schema.sql`
4. `npx wrangler deploy` e copie o endereço `https://sinuca-contas.SEU-NOME.workers.dev`
5. Cole o endereço em `public/account-config.js` e lance uma versão nova do jogo

## Google (opcional)

1. Em https://console.cloud.google.com crie um projeto e abra **Google Auth Platform**
2. Preencha o nome do app, público **Externo**, e publique o app
3. Em **Clients**, crie um cliente do tipo **Aplicativo da Web** com o URI de redirecionamento `https://sinuca-contas.SEU-NOME.workers.dev/google/back`
4. Cole o ID do cliente em `GOOGLE_CLIENT_ID`, no `wrangler.toml`
5. `npx wrangler secret put GOOGLE_CLIENT_SECRET` e cole o segredo só nesse comando, nunca em arquivo
6. `npx wrangler deploy`

## Testar neste PC

`node test.mjs` roda os testes. `node local.mjs` sobe o serviço em `http://localhost:8790` (banco em memória); no console do jogo, `localStorage.accounts='http://localhost:8790'` mostra o botão.

## Limite atual

A conta preenche o seu nome no jogo. As salas em rede ainda não conferem a identidade: um visitante pode digitar o mesmo nome.
