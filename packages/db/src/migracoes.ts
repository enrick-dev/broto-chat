/**
 * Migrações em SQL puro, aplicadas em ordem na subida. Nunca edite uma que já saiu: crie a
 * próxima. A versão aplicada fica em `PRAGMA user_version`.
 */
export const MIGRACOES: string[] = [
  `
  CREATE TABLE pessoas (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nome TEXT NOT NULL,
    senha_hash TEXT NOT NULL,
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE sessoes (
    token_hash TEXT PRIMARY KEY,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    expira_em INTEGER NOT NULL,
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE workspaces (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    ajustes TEXT NOT NULL DEFAULT '{}',
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE membros (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    cargo TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    PRIMARY KEY (workspace_id, pessoa_id)
  );
  CREATE TABLE agentes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    funcao TEXT NOT NULL DEFAULT '',
    cor TEXT NOT NULL DEFAULT 'ouro',
    instrucoes TEXT NOT NULL DEFAULT '',
    provedor TEXT NOT NULL,
    modelo TEXT NOT NULL,
    esforco TEXT NOT NULL DEFAULT 'medio',
    acessos TEXT NOT NULL DEFAULT '{}',
    sempre_aprovado TEXT NOT NULL DEFAULT '[]',
    estado TEXT NOT NULL DEFAULT 'parado',
    estado_desde INTEGER NOT NULL,
    atividade TEXT NOT NULL DEFAULT '',
    responsavel_id TEXT REFERENCES pessoas(id) ON DELETE SET NULL,
    arquivado INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX agentes_ws ON agentes(workspace_id);
  CREATE TABLE conversas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    nome TEXT NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    agente_id TEXT REFERENCES agentes(id) ON DELETE CASCADE,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX conversas_ws ON conversas(workspace_id);
  CREATE TABLE participantes (
    conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    PRIMARY KEY (conversa_id, tipo, ref_id)
  );
  CREATE TABLE mensagens (
    id TEXT PRIMARY KEY,
    conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
    thread_id TEXT,
    autor_tipo TEXT NOT NULL,
    autor_id TEXT,
    texto TEXT NOT NULL DEFAULT '',
    partes TEXT NOT NULL DEFAULT '[]',
    execucao_id TEXT,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX mensagens_conversa ON mensagens(conversa_id, criado_em);
  CREATE INDEX mensagens_thread ON mensagens(thread_id);
  CREATE TABLE leituras (
    conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    lida_em INTEGER NOT NULL,
    PRIMARY KEY (conversa_id, pessoa_id)
  );
  CREATE TABLE execucoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    conversa_id TEXT,
    thread_id TEXT,
    tarefa_id TEXT,
    rotina_id TEXT,
    pedido TEXT NOT NULL,
    titulo TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL,
    historico TEXT NOT NULL DEFAULT '[]',
    passos TEXT NOT NULL DEFAULT '[]',
    tokens_entrada INTEGER NOT NULL DEFAULT 0,
    tokens_saida INTEGER NOT NULL DEFAULT 0,
    erro TEXT,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL
  );
  CREATE INDEX execucoes_estado ON execucoes(estado);
  CREATE INDEX execucoes_agente ON execucoes(agente_id, criado_em);
  CREATE TABLE aprovacoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    execucao_id TEXT NOT NULL REFERENCES execucoes(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    conversa_id TEXT,
    ferramenta TEXT NOT NULL,
    argumentos TEXT NOT NULL DEFAULT '{}',
    chamada_id TEXT NOT NULL,
    titulo TEXT NOT NULL,
    resumo TEXT NOT NULL DEFAULT '',
    risco TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendente',
    decidida_por TEXT,
    decidida_em INTEGER,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX aprovacoes_ws ON aprovacoes(workspace_id, estado);
  CREATE TABLE tarefas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    numero INTEGER NOT NULL,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'a_fazer',
    agente_id TEXT REFERENCES agentes(id) ON DELETE SET NULL,
    criada_por TEXT,
    conversa_id TEXT,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, numero)
  );
  CREATE TABLE rotinas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    quando TEXT NOT NULL,
    instrucao TEXT NOT NULL,
    conversa_id TEXT,
    ativa INTEGER NOT NULL DEFAULT 1,
    proxima_em INTEGER,
    ultima_em INTEGER,
    ultimo_estado TEXT,
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE entregas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    execucao_id TEXT,
    titulo TEXT NOT NULL,
    formato TEXT NOT NULL,
    caminho TEXT NOT NULL,
    tamanho INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE segredos (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    valor TEXT NOT NULL,
    atualizado_em INTEGER NOT NULL,
    PRIMARY KEY (workspace_id, nome)
  );
  CREATE TABLE eventos (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    ator_tipo TEXT NOT NULL,
    ator_id TEXT,
    resumo TEXT NOT NULL,
    dados TEXT NOT NULL DEFAULT '{}',
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX eventos_ws ON eventos(workspace_id, criado_em);
  `,
  `
  ALTER TABLE agentes ADD COLUMN reserva TEXT;
  ALTER TABLE entregas ADD COLUMN fixada INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE rotinas ADD COLUMN gatilho TEXT NOT NULL DEFAULT 'agenda';
  ALTER TABLE rotinas ADD COLUMN token TEXT;
  CREATE UNIQUE INDEX rotinas_token ON rotinas(token) WHERE token IS NOT NULL;
  CREATE TABLE memorias (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    texto TEXT NOT NULL,
    origem TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'ativa',
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX memorias_agente ON memorias(agente_id, estado);
  CREATE TABLE habilidades (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT REFERENCES agentes(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    instrucao TEXT NOT NULL,
    usos INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, nome)
  );
  `,
  `
  CREATE TABLE conexoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    app TEXT NOT NULL,
    nome TEXT NOT NULL,
    slug TEXT NOT NULL,
    transporte TEXT NOT NULL,
    url TEXT NOT NULL,
    args TEXT NOT NULL DEFAULT '[]',
    autenticacao TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'nova',
    erro TEXT,
    ferramentas TEXT NOT NULL DEFAULT '[]',
    oauth_estado TEXT,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, slug)
  );
  CREATE INDEX conexoes_oauth ON conexoes(oauth_estado) WHERE oauth_estado IS NOT NULL;
  `,
  `
  ALTER TABLE agentes ADD COLUMN expressao TEXT NOT NULL DEFAULT 'neutre';
  `,
  `
  CREATE TABLE paginas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    titulo TEXT NOT NULL,
    corpo TEXT NOT NULL DEFAULT '',
    autor_tipo TEXT NOT NULL,
    autor_id TEXT,
    editor_tipo TEXT NOT NULL,
    editor_id TEXT,
    fixada INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, slug)
  );
  `,
  `
  CREATE TABLE caixas (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    vista_em INTEGER NOT NULL DEFAULT 0,
    arquivadas TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (workspace_id, pessoa_id)
  );
  `,
  `
  CREATE TABLE maquinas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'nova',
    token_hash TEXT NOT NULL UNIQUE,
    sistema TEXT,
    ultimo_sinal INTEGER,
    erro TEXT,
    criado_em INTEGER NOT NULL
  );
  ALTER TABLE agentes ADD COLUMN maquina_id TEXT REFERENCES maquinas(id) ON DELETE SET NULL;
  CREATE TABLE cofre (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    nome TEXT NOT NULL,
    site TEXT NOT NULL DEFAULT '',
    usuario TEXT NOT NULL DEFAULT '',
    descricao TEXT NOT NULL DEFAULT '',
    valor TEXT NOT NULL,
    agentes TEXT,
    criado_por TEXT,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    usado_em INTEGER,
    UNIQUE (workspace_id, nome)
  );
  `,
  `
  ALTER TABLE maquinas ADD COLUMN nuvem TEXT;
  `,
  `
  ALTER TABLE agentes ADD COLUMN pausado INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE agentes ADD COLUMN limite_mensal REAL;
  ALTER TABLE agentes ADD COLUMN sites_liberados TEXT;
  ALTER TABLE tarefas ADD COLUMN prazo INTEGER;
  ALTER TABLE tarefas ADD COLUMN prioridade TEXT NOT NULL DEFAULT 'normal';
  ALTER TABLE tarefas ADD COLUMN arquivada INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tarefas ADD COLUMN comentarios TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE cofre ADD COLUMN expira_em INTEGER;
  ALTER TABLE pessoas ADD COLUMN foto TEXT;
  ALTER TABLE pessoas ADD COLUMN idioma TEXT NOT NULL DEFAULT 'pt-BR';
  ALTER TABLE pessoas ADD COLUMN totp TEXT;
  ALTER TABLE sessoes ADD COLUMN tipo TEXT NOT NULL DEFAULT 'navegador';
  ALTER TABLE sessoes ADD COLUMN nome TEXT NOT NULL DEFAULT '';
  ALTER TABLE sessoes ADD COLUMN usado_em INTEGER;
  CREATE TABLE convites (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE,
    cargo TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    criado_por TEXT,
    criado_em INTEGER NOT NULL,
    aceito_em INTEGER
  );
  CREATE TABLE preferencias (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    dados TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (workspace_id, pessoa_id)
  );
  `,
  `
  ALTER TABLE agentes ADD COLUMN setor_id TEXT;
  ALTER TABLE agentes ADD COLUMN responde_a TEXT;
  ALTER TABLE agentes ADD COLUMN quem_fala TEXT;
  ALTER TABLE agentes ADD COLUMN criado_por TEXT;
  ALTER TABLE execucoes ADD COLUMN pessoa_id TEXT;
  ALTER TABLE membros ADD COLUMN cargos TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE conversas ADD COLUMN permissoes TEXT NOT NULL DEFAULT '[]';
  UPDATE agentes SET criado_por = responsavel_id;
  CREATE INDEX execucoes_pessoa ON execucoes (workspace_id, pessoa_id, criado_em);
  CREATE TABLE setores (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    cor TEXT NOT NULL DEFAULT 'violet',
    responsavel_id TEXT,
    substituto_id TEXT,
    supervisor_id TEXT,
    ordem INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL
  );
  CREATE TABLE cargos_time (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    cor TEXT NOT NULL DEFAULT 'bleu',
    descricao TEXT NOT NULL DEFAULT '',
    permissoes TEXT NOT NULL DEFAULT '[]',
    criado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, nome)
  );
  `,
  `
  ALTER TABLE paginas ADD COLUMN tipo TEXT NOT NULL DEFAULT 'nota';
  ALTER TABLE paginas ADD COLUMN resumo TEXT NOT NULL DEFAULT '';
  ALTER TABLE paginas ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE paginas ADD COLUMN setor_id TEXT;
  ALTER TABLE paginas ADD COLUMN estado TEXT NOT NULL DEFAULT 'ativa';
  ALTER TABLE paginas ADD COLUMN revisada_em INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE paginas ADD COLUMN proposta TEXT;
  UPDATE paginas SET revisada_em = atualizado_em;
  CREATE VIRTUAL TABLE paginas_busca USING fts5(
    id UNINDEXED, workspace_id UNINDEXED, titulo, resumo, tags, corpo,
    tokenize = 'unicode61 remove_diacritics 2'
  );
  INSERT INTO paginas_busca (id, workspace_id, titulo, resumo, tags, corpo)
    SELECT id, workspace_id, titulo, '', '', corpo FROM paginas;
  `,
  `
  ALTER TABLE agentes ADD COLUMN autonomia TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE setores ADD COLUMN autonomia TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE aprovacoes ADD COLUMN motivo TEXT NOT NULL DEFAULT '';
  ALTER TABLE aprovacoes ADD COLUMN liberavel INTEGER NOT NULL DEFAULT 1;
  `,
  `
  ALTER TABLE execucoes ADD COLUMN delegacao_id TEXT;
  ALTER TABLE execucoes ADD COLUMN tentativas INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE execucoes ADD COLUMN tentar_em INTEGER;
  CREATE TABLE delegacoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    de_agente_id TEXT NOT NULL,
    para_agente_id TEXT NOT NULL,
    origem_execucao_id TEXT NOT NULL,
    chamada_id TEXT NOT NULL,
    execucao_id TEXT,
    conversa_id TEXT,
    pedido TEXT NOT NULL,
    contexto TEXT NOT NULL DEFAULT '',
    espera INTEGER NOT NULL DEFAULT 1,
    estado TEXT NOT NULL,
    resultado TEXT NOT NULL DEFAULT '',
    erro TEXT,
    profundidade INTEGER NOT NULL DEFAULT 0,
    cadeia TEXT NOT NULL DEFAULT '[]',
    prazo_em INTEGER NOT NULL,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL
  );
  CREATE INDEX delegacoes_origem ON delegacoes(origem_execucao_id);
  CREATE INDEX delegacoes_estado ON delegacoes(workspace_id, estado);
  CREATE TABLE resumos_conversa (
    conversa_id TEXT NOT NULL,
    thread_id TEXT NOT NULL DEFAULT '',
    texto TEXT NOT NULL,
    ate_em INTEGER NOT NULL,
    ate_id TEXT NOT NULL DEFAULT '',
    mensagens INTEGER NOT NULL DEFAULT 0,
    atualizado_em INTEGER NOT NULL,
    PRIMARY KEY (conversa_id, thread_id)
  );
  `,
  `
  ALTER TABLE membros ADD COLUMN setores TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE membros ADD COLUMN escopo TEXT;
  ALTER TABLE pessoas ADD COLUMN sso_sub TEXT;
  `,
  `
  CREATE TABLE eventos_entrada (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    chave TEXT,
    conversa_id TEXT,
    thread_id TEXT,
    pessoa_id TEXT,
    tarefa_id TEXT,
    rotina_id TEXT,
    texto TEXT NOT NULL,
    titulo TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'pendente',
    execucao_id TEXT,
    pronto_em INTEGER NOT NULL,
    criado_em INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX eventos_chave ON eventos_entrada(workspace_id, chave) WHERE chave IS NOT NULL;
  CREATE INDEX eventos_pendentes ON eventos_entrada(estado, pronto_em);
  CREATE INDEX eventos_execucao ON eventos_entrada(execucao_id);
  ALTER TABLE execucoes ADD COLUMN dono TEXT;
  ALTER TABLE execucoes ADD COLUMN lease_ate INTEGER;
  `,
  `
  ALTER TABLE tarefas ADD COLUMN plano TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE tarefas ADD COLUMN progresso TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE tarefas ADD COLUMN continuar INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tarefas ADD COLUMN voltas INTEGER NOT NULL DEFAULT 0;
  `,
  `
  CREATE TABLE scim_tokens (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    hash TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    usado_em INTEGER
  );
  `,
  `
  CREATE TABLE efeitos (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    execucao_id TEXT NOT NULL,
    chamada_id TEXT NOT NULL,
    ferramenta TEXT NOT NULL,
    argumentos TEXT NOT NULL DEFAULT '{}',
    estado TEXT NOT NULL,
    resultado TEXT NOT NULL DEFAULT '',
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX efeitos_chamada ON efeitos(execucao_id, chamada_id);
  ALTER TABLE agentes ADD COLUMN memoria_curada_em INTEGER;
  `,
  `
  CREATE TABLE mudancas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    alvo_tipo TEXT NOT NULL,
    alvo_id TEXT NOT NULL,
    alvo_nome TEXT NOT NULL DEFAULT '',
    acao TEXT NOT NULL,
    antes TEXT,
    depois TEXT NOT NULL DEFAULT '{}',
    autor_tipo TEXT NOT NULL,
    autor_id TEXT,
    em_nome_de TEXT,
    execucao_id TEXT,
    proposta_id TEXT,
    motivo TEXT NOT NULL DEFAULT '',
    desfeita_em INTEGER,
    desfeita_por TEXT,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX mudancas_ws ON mudancas(workspace_id, criado_em);
  CREATE INDEX mudancas_alvo ON mudancas(alvo_id, criado_em);
  CREATE TABLE propostas (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL,
    execucao_id TEXT,
    conversa_id TEXT,
    titulo TEXT NOT NULL,
    porque TEXT NOT NULL DEFAULT '',
    itens TEXT NOT NULL DEFAULT '[]',
    estado TEXT NOT NULL DEFAULT 'aberta',
    decidida_por TEXT,
    decidida_em INTEGER,
    erro TEXT,
    criado_em INTEGER NOT NULL
  );
  CREATE INDEX propostas_ws ON propostas(workspace_id, estado);
  `,
  // 25: renome do agente principal do produto, de "Lia" para "Seiva" (#41); só quem ainda usa o nome antigo
  `
  UPDATE agentes SET nome = 'Seiva'
    WHERE nome = 'Lia'
      AND id IN (SELECT json_extract(ajustes, '$.principalId') FROM workspaces)
      AND NOT EXISTS (SELECT 1 FROM agentes x WHERE x.workspace_id = agentes.workspace_id AND x.nome = 'Seiva');
  UPDATE conversas SET nome = 'Seiva'
    WHERE tipo = 'direta' AND nome = 'Lia'
      AND agente_id IN (SELECT id FROM agentes WHERE nome = 'Seiva');
  `,
  // contas de IA (#140, ADR 0028); a credencial fica em `segredos` (nome conta-ia:<id>), aqui só o rastro
  `
  CREATE TABLE contas_ia (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    provedor TEXT NOT NULL,
    apelido TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    plano TEXT NOT NULL DEFAULT '',
    ordem INTEGER NOT NULL,
    estado TEXT NOT NULL DEFAULT 'ativa',
    limite_ate INTEGER,
    ultimos4 TEXT NOT NULL DEFAULT '',
    criado_por TEXT,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    removida_em INTEGER
  );
  CREATE INDEX contas_ia_ws ON contas_ia(workspace_id, ordem);
  `,
  `
  ALTER TABLE agentes ADD COLUMN limite_execucoes INTEGER;
  `,
  // conta de IA local (#262): endereço do runtime, rótulo e modelo padrão
  `
  ALTER TABLE contas_ia ADD COLUMN runtime TEXT NOT NULL DEFAULT '';
  ALTER TABLE contas_ia ADD COLUMN endereco_base TEXT NOT NULL DEFAULT '';
  ALTER TABLE contas_ia ADD COLUMN modelo TEXT NOT NULL DEFAULT '';
  `,
  // onde a aprovação foi decidida (conversa, caixa, celular), #260
  `
  ALTER TABLE aprovacoes ADD COLUMN decidida_onde TEXT;
  `,
  // gravar tarefa e habilidade proposta (#277, ADR 0031): o bruto expira em 24 horas
  `
  ALTER TABLE habilidades ADD COLUMN estado TEXT NOT NULL DEFAULT 'ativa';
  ALTER TABLE habilidades ADD COLUMN versao INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE habilidade_versoes (
    habilidade_id TEXT NOT NULL REFERENCES habilidades(id) ON DELETE CASCADE,
    versao INTEGER NOT NULL,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    instrucao TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    PRIMARY KEY (habilidade_id, versao)
  );
  CREATE TABLE gravacoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL,
    titulo TEXT NOT NULL,
    passos TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    expira_em INTEGER NOT NULL
  );
  CREATE INDEX gravacoes_ws ON gravacoes(workspace_id, expira_em);
  `,
  // cartão nativo na Conversa (#285, ADR 0032): o servidor guarda o que desenhou e o que cada ação fez
  `
  CREATE TABLE cartoes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
    mensagem_id TEXT,
    pessoa_id TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'aberto',
    conteudo TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    expira_em INTEGER NOT NULL
  );
  CREATE INDEX cartoes_ws ON cartoes(workspace_id, conversa_id);
  CREATE TABLE cartao_acoes (
    cartao_id TEXT NOT NULL REFERENCES cartoes(id) ON DELETE CASCADE,
    acao_id TEXT NOT NULL,
    pessoa_id TEXT NOT NULL,
    resultado TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    PRIMARY KEY (cartao_id, acao_id)
  );
  `,
  // canais: arquivar de verdade e como cada agente responde (#196)
  `
  ALTER TABLE conversas ADD COLUMN arquivada INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE conversas ADD COLUMN respostas TEXT NOT NULL DEFAULT '{}';
  `,
  // agente somente local (#267)
  `
  ALTER TABLE agentes ADD COLUMN somente_local INTEGER NOT NULL DEFAULT 0;
  `,
  `
  ALTER TABLE agentes ADD COLUMN modelo_reserva TEXT;
  ALTER TABLE agentes ADD COLUMN politica_troca TEXT NOT NULL DEFAULT 'perguntar';
  `,
  // uso por modelo e conta (#288): o cérebro de cada execução, guardado na hora, e a versão da tabela de preço
  `
  ALTER TABLE execucoes ADD COLUMN provedor TEXT;
  ALTER TABLE execucoes ADD COLUMN modelo TEXT;
  ALTER TABLE execucoes ADD COLUMN conta_id TEXT;
  CREATE INDEX execucoes_uso ON execucoes(workspace_id, criado_em);
  `,
  // rastro: o que iniciou a ação (#317); eventos antigos ficam "não registrado"
  `
  ALTER TABLE eventos ADD COLUMN iniciador TEXT NOT NULL DEFAULT 'nao_registrado';
  ALTER TABLE eventos ADD COLUMN iniciador_id TEXT;
  CREATE INDEX eventos_iniciador ON eventos(workspace_id, iniciador, criado_em);
  `,
  // segurar para aprovar (#199): ação irreversível, método e tempo seguro
  `
  ALTER TABLE aprovacoes ADD COLUMN irreversivel INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE aprovacoes ADD COLUMN decidida_metodo TEXT;
  ALTER TABLE aprovacoes ADD COLUMN segurou_ms INTEGER;
  `,
  // resumo de volta (#293): última visita por dispositivo e o que a pessoa dispensou
  `
  CREATE TABLE visitas (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    dispositivo TEXT NOT NULL,
    ultima_visita INTEGER NOT NULL DEFAULT 0,
    dispensado_em INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (workspace_id, pessoa_id, dispositivo)
  );
  `,
  // estado do servidor (#479): última cópia, versão instalada e quando mudou
  `
  CREATE TABLE servidor_estado (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL,
    atualizado_em INTEGER NOT NULL
  );
  `,
  // escopo da Conversa (#294): reduções por conversa e agente; anterior serve ao desfazer
  `
  CREATE TABLE conversa_escopo (
    conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
    agente_id TEXT NOT NULL REFERENCES agentes(id) ON DELETE CASCADE,
    grupo TEXT NOT NULL,
    acesso TEXT NOT NULL,
    anterior TEXT,
    pessoa_id TEXT,
    criado_em INTEGER NOT NULL,
    PRIMARY KEY (conversa_id, agente_id, grupo)
  );
  `,
  // notas de versão vistas por pessoa (#480)
  `
  CREATE TABLE notas_vistas (
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    versao TEXT NOT NULL,
    visto_em INTEGER NOT NULL,
    PRIMARY KEY (pessoa_id, versao)
  );
  `,
  // 2FA (#577): o último passo TOTP aceito, para recusar o mesmo código de novo
  `
  ALTER TABLE pessoas ADD COLUMN totp_ultimo_passo INTEGER;
  `,
  // SSO (#688): conta ligada ao SSO de um workspace e domínio provado por DNS (ADR 0046)
  `
  CREATE TABLE sso_contas (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
    origem TEXT NOT NULL DEFAULT '',
    sujeito TEXT NOT NULL DEFAULT '',
    dona INTEGER NOT NULL DEFAULT 0,
    criado_em INTEGER NOT NULL,
    PRIMARY KEY (workspace_id, pessoa_id)
  );
  CREATE INDEX sso_contas_sujeito ON sso_contas (workspace_id, origem, sujeito);
  CREATE TABLE sso_dominios (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    dominio TEXT NOT NULL,
    token TEXT NOT NULL,
    provado_em INTEGER,
    PRIMARY KEY (workspace_id, dominio)
  );
  CREATE UNIQUE INDEX sso_dominio_provado ON sso_dominios (dominio) WHERE provado_em IS NOT NULL;
  `,
]
