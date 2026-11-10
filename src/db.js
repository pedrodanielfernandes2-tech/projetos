const { Pool, types } = require('pg');

// Sem isso, o driver converte colunas DATE em objetos Date (com fuso e hora),
// o que quebra o formato "AAAA-MM-DD" que o frontend espera.
types.setTypeParser(1082, val => val);


if (!process.env.DATABASE_URL) {
  console.error('ERRO: variavel DATABASE_URL nao definida. Configure no .env (veja .env.example).');
  process.exit(1);
}

const useSSL = process.env.PGSSLMODE !== 'disable';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSSL ? { rejectUnauthorized: false } : false,
});

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS areas (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS clientes (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS gps (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admin_emails (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      chamado TEXT DEFAULT '',
      cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
      gp_id INTEGER REFERENCES gps(id) ON DELETE SET NULL,
      tipo TEXT DEFAULT 'Melhoria',
      fase TEXT DEFAULT 'Levantamento',
      status_prazo TEXT DEFAULT 'em dia',
      resumo TEXT DEFAULT '',
      data_inicio DATE,
      data_fim DATE,
      progresso INTEGER DEFAULT 0,
      criado_em TIMESTAMP DEFAULT NOW(),
      ultimo_status_notificado TEXT,
      priorizacao_ativa BOOLEAN DEFAULT FALSE,
      concluido_em TIMESTAMP,
      wbs_publico_token TEXT UNIQUE
    );

    CREATE TABLE IF NOT EXISTS implantadores (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    -- Demandas avulsas: trabalho de um implantador que pode ou nao estar ligado a um
    -- projeto formal. tipo='demanda' e trabalho de verdade; tipo='ausencia' e
    -- ferias/atestado/folga - ocupa a agenda (100%) mas nao conta como trabalho.
    CREATE TABLE IF NOT EXISTS demandas_avulsas (
      id SERIAL PRIMARY KEY,
      implantador_id INTEGER NOT NULL REFERENCES implantadores(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL,
      cliente_nome TEXT DEFAULT '',
      chamado_numero TEXT DEFAULT '',
      data_inicio DATE NOT NULL,
      data_fim DATE,
      horas_esforco NUMERIC DEFAULT 0,
      pct_dedicacao NUMERIC DEFAULT 100,
      status TEXT DEFAULT 'Pendente',
      tipo TEXT DEFAULT 'demanda',
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      criado_em TIMESTAMP DEFAULT NOW(),
      concluido_em TIMESTAMP,
      trabalha_fim_semana BOOLEAN DEFAULT FALSE,
      turno TEXT DEFAULT 'diurno'
    );

    CREATE TABLE IF NOT EXISTS area_tasks (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      area TEXT NOT NULL,
      inicio DATE,
      fim DATE,
      status TEXT DEFAULT 'planejamento'
    );

    CREATE TABLE IF NOT EXISTS historico (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      data DATE NOT NULL,
      texto TEXT NOT NULL,
      autor TEXT DEFAULT '',
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS project_links (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL,
      url TEXT NOT NULL,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS email_config (
      id INTEGER PRIMARY KEY DEFAULT 1,
      frequencia TEXT DEFAULT 'semanal',
      dia_semana INTEGER DEFAULT 5,
      hora INTEGER DEFAULT 8,
      enviar_gps BOOLEAN DEFAULT TRUE,
      enviar_admins BOOLEAN DEFAULT TRUE,
      enviar_teams BOOLEAN DEFAULT FALSE,
      ultimo_envio TIMESTAMP,
      CONSTRAINT email_config_singleton CHECK (id = 1)
    );

    INSERT INTO email_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      restringir_exclusao BOOLEAN DEFAULT FALSE,
      restringir_edicao_prazos BOOLEAN DEFAULT FALSE,
      CONSTRAINT app_settings_singleton CHECK (id = 1)
    );

    INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS audit_log (
      id SERIAL PRIMARY KEY,
      entidade TEXT NOT NULL,
      entidade_id INTEGER,
      projeto_id INTEGER,
      projeto_nome TEXT DEFAULT '',
      acao TEXT NOT NULL,
      autor TEXT DEFAULT '',
      detalhes TEXT DEFAULT '',
      envolve_data BOOLEAN DEFAULT FALSE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wbs_items (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES wbs_items(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL,
      area TEXT DEFAULT '',
      acao TEXT DEFAULT '',
      responsavel TEXT DEFAULT '',
      status TEXT DEFAULT 'Pendente',
      data_inicio DATE,
      data_fim DATE,
      observacao TEXT DEFAULT '',
      ordem INTEGER DEFAULT 0,
      criado_em TIMESTAMP DEFAULT NOW(),
      impacto NUMERIC DEFAULT 0,
      esforco NUMERIC DEFAULT 0,
      horas_esforco NUMERIC DEFAULT 0,
      concluido_em TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS acoes (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fases (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      ordem INTEGER DEFAULT 0,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wbs_status (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      ordem INTEGER DEFAULT 0,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wbs_templates (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wbs_template_items (
      id SERIAL PRIMARY KEY,
      template_id INTEGER NOT NULL REFERENCES wbs_templates(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES wbs_template_items(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL,
      area TEXT DEFAULT '',
      acao TEXT DEFAULT '',
      ordem INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS chamados_clientes (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chamados_analistas (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chamados_config (
      id SERIAL PRIMARY KEY,
      pct_qa NUMERIC NOT NULL DEFAULT 0.6,
      pct_gerencial NUMERIC NOT NULL DEFAULT 0.2,
      valor_hora NUMERIC NOT NULL DEFAULT 0,
      vigente_desde TIMESTAMP DEFAULT NOW(),
      vigente_ate TIMESTAMP,
      criado_por TEXT DEFAULT '',
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chamados_status_ocultos (
      status TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS chamados_modelos_parcelamento (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      parcelas JSONB NOT NULL DEFAULT '[]',
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chamados_tabelas_recurso (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      papeis JSONB NOT NULL DEFAULT '[]',
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chamados (
      id SERIAL PRIMARY KEY,
      numero INTEGER NOT NULL,
      cliente_id INTEGER REFERENCES chamados_clientes(id) ON DELETE SET NULL,
      analista_id INTEGER REFERENCES chamados_analistas(id) ON DELETE SET NULL,
      descricao TEXT DEFAULT '',
      status TEXT DEFAULT '',
      data_abertura DATE,
      grupo_trabalho TEXT,
      complexidade TEXT,
      proposta_status TEXT,
      data_envio_proposta DATE,
      data_aprovacao DATE,
      horas_dev NUMERIC DEFAULT 0,
      pct_margem NUMERIC DEFAULT 0,
      pct_negociado NUMERIC DEFAULT 0,
      qtd_parcelas INTEGER DEFAULT 1,
      modelo_parcelamento_id INTEGER REFERENCES chamados_modelos_parcelamento(id) ON DELETE SET NULL,
      modo_precificacao TEXT DEFAULT 'unico',
      tabela_recurso_id INTEGER REFERENCES chamados_tabelas_recurso(id) ON DELETE SET NULL,
      recursos_horas JSONB,
      valor_fixo NUMERIC DEFAULT 0,
      pct_qa_aplicado NUMERIC DEFAULT 0,
      pct_gerencial_aplicado NUMERIC DEFAULT 0,
      valor_hora_aplicado NUMERIC DEFAULT 0,
      valor_projeto_real NUMERIC,
      desconto_negociado_real NUMERIC,
      valor_total_projeto_real NUMERIC,
      total_geral_manual NUMERIC,
      criado_em TIMESTAMP DEFAULT NOW(),
      atualizado_em TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      senha_hash TEXT,
      pode_projetos BOOLEAN DEFAULT FALSE,
      pode_implantacao BOOLEAN DEFAULT FALSE,
      pode_chamados BOOLEAN DEFAULT TRUE,
      pode_admin BOOLEAN DEFAULT TRUE,
      pode_equipe BOOLEAN DEFAULT FALSE,
      ativo BOOLEAN DEFAULT TRUE,
      criado_em TIMESTAMP DEFAULT NOW(),
      eh_gp BOOLEAN DEFAULT FALSE,
      eh_implantador BOOLEAN DEFAULT FALSE,
      eh_desenvolvedor BOOLEAN DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS usuarios_tokens (
      id SERIAL PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      usado BOOLEAN DEFAULT FALSE,
      expira_em TIMESTAMP NOT NULL,
      criado_em TIMESTAMP DEFAULT NOW()
    );
  `);

  // Migracao: remove a coluna "areas" de bancos criados por uma versao anterior,
  // ja que o GP agora e vinculado diretamente ao projeto (gp_id), nao mais por area.
  await pool.query('ALTER TABLE gps DROP COLUMN IF EXISTS areas;');

  // Migracao: adiciona colunas novas em bancos criados por uma versao anterior.
  await pool.query("ALTER TABLE projects ADD COLUMN IF NOT EXISTS chamado TEXT DEFAULT '';");
  await pool.query('ALTER TABLE projects ADD COLUMN IF NOT EXISTS cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL;');
  await pool.query('ALTER TABLE projects ADD COLUMN IF NOT EXISTS ultimo_status_notificado TEXT;');
  await pool.query('ALTER TABLE email_config ADD COLUMN IF NOT EXISTS enviar_teams BOOLEAN DEFAULT FALSE;');
  await pool.query("ALTER TABLE wbs_items ADD COLUMN IF NOT EXISTS acao TEXT DEFAULT '';");
  await pool.query('ALTER TABLE projects ADD COLUMN IF NOT EXISTS priorizacao_ativa BOOLEAN DEFAULT FALSE;');
  // Guarda o momento exato em que o projeto foi marcado Concluido - usado pra "congelar"
  // o contador de dias de atraso no valor que ele tinha naquele momento, em vez de
  // continuar contando pra sempre usando a data de hoje.
  await pool.query('ALTER TABLE projects ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMP;');
  await pool.query('ALTER TABLE projects ADD COLUMN IF NOT EXISTS wbs_publico_token TEXT UNIQUE;');
  await pool.query('ALTER TABLE wbs_items ADD COLUMN IF NOT EXISTS impacto NUMERIC DEFAULT 0;');
  await pool.query('ALTER TABLE wbs_items ADD COLUMN IF NOT EXISTS esforco NUMERIC DEFAULT 0;');
  // Guarda o momento exato em que um item foi marcado como Concluido - usado pra
  // calcular a sequencia (streak) de dias do implantador na tela de Implantacao.
  await pool.query('ALTER TABLE wbs_items ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMP;');
  // Esforco em horas (diferente do campo "esforco" existente, que e uma nota 0-5 pra
  // matriz de priorizacao Impacto x Esforco - esse aqui e a quantidade real de horas
  // estimada pra tarefa, usada pra calcular a duracao em dias.
  await pool.query('ALTER TABLE wbs_items ADD COLUMN IF NOT EXISTS horas_esforco NUMERIC DEFAULT 0;');
  await pool.query('ALTER TABLE demandas_avulsas ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMP;');
  await pool.query('ALTER TABLE demandas_avulsas ADD COLUMN IF NOT EXISTS trabalha_fim_semana BOOLEAN DEFAULT FALSE;');
  await pool.query("ALTER TABLE demandas_avulsas ADD COLUMN IF NOT EXISTS turno TEXT DEFAULT 'diurno';");

  // Renomeia o status "Impasse" para "Suspensa" em instalacoes ja existentes
  // (tanto no cadastro quanto nos itens de WBS que ja usavam esse status).
  await pool.query("UPDATE wbs_status SET nome = 'Suspensa' WHERE nome = 'Impasse'");
  await pool.query("UPDATE wbs_items SET status = 'Suspensa' WHERE status = 'Impasse'");

  // Popula as areas padrao apenas na primeira vez (tabela vazia). Depois disso,
  // respeita qualquer area que o usuario tenha removido de proposito.
  const { rows: areaCountRows } = await pool.query('SELECT COUNT(*)::int AS n FROM areas');
  if (areaCountRows[0].n === 0) {
    const areasIniciais = ['Desenvolvimento', 'PDV', 'Visual Store', 'Integração', 'Inovação', 'Tesouraria'];
    for (const nome of areasIniciais) {
      await pool.query('INSERT INTO areas (nome) VALUES ($1) ON CONFLICT (nome) DO NOTHING', [nome]);
    }
  }

  // Mesma logica para acoes: popula apenas na primeira vez.
  const { rows: acaoCountRows } = await pool.query('SELECT COUNT(*)::int AS n FROM acoes');
  if (acaoCountRows[0].n === 0) {
    const acoesIniciais = ['Desenvolvimento', 'Análise'];
    for (const nome of acoesIniciais) {
      await pool.query('INSERT INTO acoes (nome) VALUES ($1) ON CONFLICT (nome) DO NOTHING', [nome]);
    }
  }

  // Mesma logica para fases: popula apenas na primeira vez.
  const { rows: faseCountRows } = await pool.query('SELECT COUNT(*)::int AS n FROM fases');
  if (faseCountRows[0].n === 0) {
    const fasesIniciais = ['Planejamento', 'Levantamento', 'Desenvolvimento', 'Homologação', 'Concluído'];
    for (let i = 0; i < fasesIniciais.length; i++) {
      await pool.query('INSERT INTO fases (nome, ordem) VALUES ($1, $2) ON CONFLICT (nome) DO NOTHING', [fasesIniciais[i], i]);
    }
  }

  // Mesma logica para status da WBS: popula apenas na primeira vez.
  const { rows: wbsStatusCountRows } = await pool.query('SELECT COUNT(*)::int AS n FROM wbs_status');
  if (wbsStatusCountRows[0].n === 0) {
    const statusIniciais = ['Pendente', 'Em Andamento', 'Em Elaboração', 'Homolog./Cliente', 'Concluído', 'Suspensa'];
    for (let i = 0; i < statusIniciais.length; i++) {
      await pool.query('INSERT INTO wbs_status (nome, ordem) VALUES ($1, $2) ON CONFLICT (nome) DO NOTHING', [statusIniciais[i], i]);
    }
  }

  // Config inicial de calculo do modulo Chamados, so na primeira vez.
  const { rows: chamadosConfigCountRows } = await pool.query('SELECT COUNT(*)::int AS n FROM chamados_config WHERE vigente_ate IS NULL');
  if (chamadosConfigCountRows[0].n === 0) {
    await pool.query('INSERT INTO chamados_config (pct_qa, pct_gerencial, valor_hora) VALUES (0.6, 0.2, 162.94)');
  }

  // Migracao: ajusta o esquema de chamados criado na Fase 1 (antes de conhecermos
  // a estrutura real dos dados do Supabase) para bater com os campos reais.
  await pool.query('ALTER TABLE chamados_clientes ADD COLUMN IF NOT EXISTS ativo BOOLEAN DEFAULT TRUE;');
  await pool.query('ALTER TABLE chamados_config ADD COLUMN IF NOT EXISTS vigente_desde TIMESTAMP DEFAULT NOW();');
  await pool.query("ALTER TABLE chamados_config ADD COLUMN IF NOT EXISTS criado_por TEXT DEFAULT '';");
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS data_abertura DATE;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMP DEFAULT NOW();');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS valor_projeto_real NUMERIC;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS modelo_parcelamento_id INTEGER REFERENCES chamados_modelos_parcelamento(id) ON DELETE SET NULL;');
  await pool.query("ALTER TABLE chamados ADD COLUMN IF NOT EXISTS modo_precificacao TEXT DEFAULT 'unico';");
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS tabela_recurso_id INTEGER REFERENCES chamados_tabelas_recurso(id) ON DELETE SET NULL;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS recursos_horas JSONB;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS valor_fixo NUMERIC DEFAULT 0;');
  // Modelo padrao, semeado uma vez so, reproduzindo o comportamento fixo que o sistema
  // sempre teve (15/30/60/90 dias, dividido igualmente) - garante que chamados antigos
  // continuem calculando as parcelas do mesmo jeito de antes.
  const { rows: modeloPadraoExiste } = await pool.query("SELECT id FROM chamados_modelos_parcelamento WHERE nome = 'Padrão 15/30/60/90 dias'");
  if (modeloPadraoExiste.length === 0) {
    await pool.query(
      `INSERT INTO chamados_modelos_parcelamento (nome, parcelas) VALUES ($1, $2::jsonb)`,
      ['Padrão 15/30/60/90 dias', JSON.stringify([
        { dias: 15, percentual: 0.25 },
        { dias: 30, percentual: 0.25 },
        { dias: 60, percentual: 0.25 },
        { dias: 90, percentual: 0.25 },
      ])]
    );
  }
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS desconto_negociado_real NUMERIC;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS valor_total_projeto_real NUMERIC;');
  await pool.query('ALTER TABLE chamados ADD COLUMN IF NOT EXISTS total_geral_manual NUMERIC;');
  // Proposta Comercial (rascunho gerado quando o chamado vira "Concluido"; um por chamado)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chamados_propostas (
      id SERIAL PRIMARY KEY,
      chamado_id INTEGER UNIQUE REFERENCES chamados(id) ON DELETE CASCADE,
      numero INTEGER,
      titulo TEXT DEFAULT '',
      cliente_nome TEXT DEFAULT '',
      contato TEXT DEFAULT '',
      data_publicacao DATE,
      horas NUMERIC DEFAULT 0,
      valor_hora NUMERIC DEFAULT 0,
      parcelas INTEGER DEFAULT 1,
      dias_primeira INTEGER DEFAULT 15,
      dias_intervalo INTEGER DEFAULT 30,
      aprovado_ate DATE,
      inicio_previsto DATE,
      texto_extra TEXT DEFAULT '',
      def_versao TEXT DEFAULT '01',
      def_link TEXT DEFAULT '',
      desconto_pct NUMERIC DEFAULT 0,
      status TEXT DEFAULT 'rascunho',
      criado_em TIMESTAMP DEFAULT NOW(),
      atualizado_em TIMESTAMP DEFAULT NOW()
    );
  `);
  await pool.query("ALTER TABLE chamados_propostas ADD COLUMN IF NOT EXISTS desconto_pct NUMERIC DEFAULT 0");
  await pool.query("ALTER TABLE chamados_propostas ADD COLUMN IF NOT EXISTS def_versao TEXT DEFAULT '01'");
  await pool.query("ALTER TABLE chamados_propostas ADD COLUMN IF NOT EXISTS def_link TEXT DEFAULT ''");
  // Remove a restricao de numero unico: os dados reais migrados de 34 planilhas
  // tem numeros de chamado legitimamente repetidos entre si.
  await pool.query('ALTER TABLE chamados DROP CONSTRAINT IF EXISTS chamados_numero_key;');
  // Novas permissoes de menu (Chamados/Admin). Default TRUE aqui pra nao tirar
  // acesso de quem ja usava o sistema sem querer - o Admin desmarca manualmente
  // pra quem precisar ficar restrito (ex: um implantador).
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pode_chamados BOOLEAN DEFAULT TRUE;');
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pode_admin BOOLEAN DEFAULT TRUE;');
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pode_equipe BOOLEAN DEFAULT FALSE;');
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS eh_gp BOOLEAN DEFAULT FALSE;');
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS eh_implantador BOOLEAN DEFAULT FALSE;');
  await pool.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS eh_desenvolvedor BOOLEAN DEFAULT FALSE;');

  // Migracao (idempotente, pode rodar em todo start sem duplicar nada): traz os cadastros
  // antigos de GPs e Implantadores pra dentro de Usuarios, marcando os papeis certos.
  // Casa GP por e-mail (ja tinham); casa Implantador por nome (nao tinham e-mail antes).
  // Quando nao existe usuario nenhum que bata, cria um novo - pra implantador sem e-mail
  // real, usa um placeholder unico (@pendente.cadastro) pra nao travar por causa da
  // restricao de e-mail unico; o admin pode corrigir o e-mail de verdade depois, com calma.
  await pool.query(`
    UPDATE usuarios u SET eh_gp = TRUE
    FROM gps g WHERE LOWER(u.email) = LOWER(g.email) AND u.eh_gp = FALSE;
  `);
  await pool.query(`
    INSERT INTO usuarios (nome, email, eh_gp, ativo)
    SELECT g.nome, g.email, TRUE, TRUE FROM gps g
    WHERE NOT EXISTS (SELECT 1 FROM usuarios u WHERE LOWER(u.email) = LOWER(g.email));
  `);
  await pool.query(`
    UPDATE usuarios u SET eh_implantador = TRUE
    FROM implantadores i WHERE LOWER(TRIM(u.nome)) = LOWER(TRIM(i.nome)) AND u.eh_implantador = FALSE;
  `);
  await pool.query(`
    INSERT INTO usuarios (nome, email, eh_implantador, ativo)
    SELECT i.nome, 'implantador' || i.id || '@pendente.cadastro', TRUE, i.ativo FROM implantadores i
    WHERE NOT EXISTS (SELECT 1 FROM usuarios u WHERE LOWER(TRIM(u.nome)) = LOWER(TRIM(i.nome)));
  `);

  // ---------------------------------------------------------------------------
  // CONTA DE RECUPERACAO TEMPORARIA - remova esse bloco depois de recuperar o
  // acesso (ou pelo menos troque a senha dela pra uma sua, pelo proprio Admin).
  // Roda em todo start do servidor: garante que essa conta exista com admin
  // total e com a senha abaixo, mesmo que alguem tenha mexido nela sem querer.
  // Login: recuperacao@sistema.local | Senha: Recovery-9256de26!
  // ---------------------------------------------------------------------------
  await pool.query(`
    INSERT INTO usuarios (nome, email, senha_hash, pode_projetos, pode_implantacao, pode_chamados, pode_admin, pode_equipe, ativo)
    VALUES ('Recuperação (temporário)', 'recuperacao@sistema.local', '$2b$10$GBfFrA8GnAc/r0eCXXkvnemjLtrVncKZIE2.sA1fA6y0z64xyyj/.', TRUE, TRUE, TRUE, TRUE, TRUE, TRUE)
    ON CONFLICT (email) DO UPDATE SET
      senha_hash = EXCLUDED.senha_hash, pode_admin = TRUE, ativo = TRUE;
  `);
}

const ready = (async () => {
  const MAX_TENTATIVAS = 8;
  const ESPERA_BASE_MS = 3000; // 3s, 6s, 9s... ate ~1min no total

  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
    try {
      await init();
      if (tentativa > 1) console.log(`[db] conectado ao banco na tentativa ${tentativa}.`);
      return;
    } catch (err) {
      const ultimaTentativa = tentativa === MAX_TENTATIVAS;
      console.error(`[db] falha ao conectar (tentativa ${tentativa}/${MAX_TENTATIVAS}): ${err.message}`);
      if (ultimaTentativa) {
        console.error('[db] numero maximo de tentativas atingido, encerrando o processo.');
        process.exit(1);
      }
      await new Promise(resolve => setTimeout(resolve, ESPERA_BASE_MS * tentativa));
    }
  }
})();

module.exports = { pool, ready };
