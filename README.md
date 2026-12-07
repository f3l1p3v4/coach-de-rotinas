# Focus Task

Planejador em português brasileiro para organizar tarefas por dia, perfil e categoria, com recorrências, histórico, cronômetro, anotações e integração opcional com a Google Agenda. O aplicativo usa React 19, Create React App e Supabase.

## Requisitos

- Node.js 22 ou superior e npm (a versão instalada de `@supabase/supabase-js` requer Node 22).
- Um projeto Supabase configurado, com autenticação e o schema compatível com as migrações deste repositório. O login é obrigatório para criar tarefas e acessar dados da conta; visitantes podem visualizar o planejador vazio.
- Para conectar a Google Agenda, um projeto no Google Cloud com a Google Calendar API habilitada e OAuth configurado no Supabase.

## Instalação e execução local

```bash
npm ci
cp .env.example .env.local
```

Edite `.env.local` com a URL e a chave pública do seu projeto Supabase. Os valores abaixo são apenas exemplos:

```dotenv
REACT_APP_SUPABASE_URL=https://seu-projeto.supabase.co
REACT_APP_SUPABASE_ANON_KEY=sua-chave-publica-anon-ou-publishable
```

O nome da variável é `REACT_APP_SUPABASE_ANON_KEY` mesmo se você usar uma chave publicável. Use uma chave pública compatível com o projeto; **nunca coloque a chave `service_role`, chave secreta ou tokens no frontend**. O arquivo `.env.local` é ignorado pelo Git. Reinicie o servidor de desenvolvimento após alterar as variáveis.

```bash
npm start
```

Abra `http://localhost:3000`. O planejador vazio fica disponível sem login; para criar tarefas, entre ou crie uma conta. Se a verificação de e-mail estiver habilitada no Supabase, confirme o endereço antes de entrar. Para evitar alterar dados de produção, use um projeto Supabase de desenvolvimento separado.

## Supabase e persistência

O aplicativo carrega a conta antes de liberar o planejador. Os dados do produto são mantidos em `public.user_workspaces` e gravados por `open_workspace` e `save_workspace`; o controle de versão detecta conflitos entre dispositivos. A sessão de autenticação é mantida pelo SDK no navegador. Dados do produto não usam armazenamento local como fallback.

As migrações estão em [`supabase/migrations`](supabase/migrations); [`supabase_schema.sql`](supabase_schema.sql) é uma referência, não uma migração aplicada automaticamente. Antes de executar qualquer migração em um banco existente, compare o histórico remoto e o estado real com os arquivos locais. Em caso de falha ao salvar, a interface oferece nova tentativa ou exportação JSON para recuperação manual; em conflito, baixe a cópia antes de recarregar.

A comparação com produção em dezembro de 2026 e a divergência de histórico estão documentadas em [`supabase/README.md`](supabase/README.md). Não aplique as migrações em lote nem repare o histórico de produção sem analisar essa divergência e obter aprovação.

## Google Agenda

1. No Google Cloud, habilite a **Google Calendar API**, configure a tela de consentimento OAuth e crie um cliente OAuth do tipo aplicativo da Web. Conforme o estado de publicação do aplicativo OAuth, adicione os usuários de teste necessários.
2. No Supabase, habilite o provedor Google e configure o Client ID e o Client Secret do Google **no painel do Supabase**, não em `.env.local` ou no código do navegador. No cliente OAuth do Google, cadastre a URL de callback informada pelo Supabase, por exemplo `https://seu-projeto.supabase.co/auth/v1/callback`.
3. Em **Authentication → URL Configuration** no Supabase, permita a origem do aplicativo usada após a autenticação, por exemplo `http://localhost:3000` para desenvolvimento e a URL pública correspondente em produção.
4. Entre no Focus Task e use **Conectar Google Agenda** no cartão da agenda. O aplicativo solicita o escopo `https://www.googleapis.com/auth/calendar.events` e usa o token da sessão para consultar e alterar eventos. Se a autorização expirar, conecte novamente.

Consulte a [documentação oficial do provedor Google no Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) para os detalhes de configuração. A integração usa o calendário principal da conta Google autorizada.

## Verificação

```bash
# Testes JavaScript sem modo interativo
CI=true npm test -- --watch=false --runInBand

# Análise estática
npx eslint src --ext .js

# Compilação de produção
npm run build
```

Para os testes SQL existentes em um PostgreSQL descartável no Docker:

```bash
bash scripts/test-supabase-sql.sh
```

Esse script não acessa o banco real: ele testa o bootstrap, a migração Supabase original e as regras em `supabase/tests/workspace.sql`. Ele não cobre todas as migrações versionadas. Os testes JavaScript usam respostas simuladas para serviços externos; uma validação real de OAuth, permissões e Google Agenda exige uma conta e um projeto de teste configurados.

## Estrutura principal

- `src/App.js` e `src/components/`: composição da interface e planejador.
- `src/services/workspaceStore.js`: dados em memória, fila de gravação e controle de versão.
- `src/services/supabaseService.js`: operações de dados sobre a conta carregada.
- `src/services/googleCalendarService.js` e `src/services/calendarSync.js`: API do Google e sincronização da coleção de eventos.
- `src/utils/`: normalização e regras de tarefas, ocorrências e datas locais.
- `supabase/migrations/`: alterações versionadas do banco; `supabase/tests/`: testes SQL locais.
