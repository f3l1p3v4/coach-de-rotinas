# Supabase: persistência e histórico de migrações

O app exige autenticação e usa `public.user_workspaces` como fonte dos dados do produto. A coluna `data` contém um documento JSONB por conta; `open_workspace` carrega a conta e `save_workspace` valida o patch e controla versões e idempotência. O SDK mantém a sessão de autenticação no navegador. O aplicativo não usa armazenamento local como fallback para dados do produto.

## Comparação de produção — 7 de dezembro de 2026

O histórico remoto consultado pelo MCP registrava:

| Versão | Migração | Situação local |
| --- | --- | --- |
| `20261121031527` | `archive_legacy_and_optimize_workspace` | SQL original restaurado de `supabase_migrations.schema_migrations` |
| `20261121034022` | `google_oauth_tokens_private` | SQL original restaurado de `supabase_migrations.schema_migrations` |
| `20261207041125` | `lock_open_workspace` | Arquivo local presente; a função atual inclui bloqueio de linha |

Os arquivos restaurados correspondem aos comandos registrados no banco. Foram conferidos os principais objetos atuais: tabelas legadas em `legacy_archive`, restrição de versão não negativa, tabela privada de tokens e permissões das RPCs de tokens. A migração posterior de dezembro substituiu `open_workspace` para acrescentar bloqueio; por isso sua definição atual não é idêntica à versão de novembro.

As versões locais `202610190001_task_profiles` e `202610210001_supabase_only` **não aparecem no histórico remoto consultado**, embora o schema atual contenha estruturas relacionadas. A presença de objetos não prova como essas versões foram aplicadas. Não marque versões como aplicadas nem execute as migrações antigas em lote com base apenas neste documento.

Para reconciliar o histórico com segurança, primeiro confirme o projeto e faça backup, compare os SQLs locais com o schema atual e com os registros disponíveis e ensaie um plano em uma cópia ou projeto de desenvolvimento. Só depois decida, com aprovação explícita, se cabe ajustar o histórico remoto ou criar uma migração corretiva. A migração de perfis de outubro pressupõe tabelas legadas em `public`; em produção elas já foram movidas para `legacy_archive`.

A tabela `private.google_oauth_tokens` e suas RPCs restritas ao `service_role` fazem parte do histórico do banco. O frontend atual usa o token do provedor na sessão e não chama essas RPCs nem grava tokens no documento da conta.

## Recuperação e validação

Sem conexão, o app bloqueia alterações e oferece nova tentativa ou download dos dados pendentes. Em conflitos, baixe a cópia antes de recarregar e use-a para conferir e refazer as alterações manualmente.

Os comandos de execução, configuração e verificação estão no [README principal](../README.md). `bash scripts/test-supabase-sql.sh` usa um PostgreSQL Docker descartável e testa apenas a migração original indicada no script, não o conjunto completo de migrações.
