import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { executeOracleSql, col, isOrdsConfigured } from './oracleDb.js';

function addDaysDate(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addDaysTimestamp(days, hour = 10, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export async function seedDatabase() {
  if (!isOrdsConfigured()) {
    console.warn('[LegalHub Seed] ORDS não configurado — seed ignorado.');
    return { seeded: false, reason: 'ords_not_configured' };
  }

  const countRows = await executeOracleSql('SELECT COUNT(*) AS CNT FROM LGH_USERS');
  const existingUsers = Number(col(countRows?.[0], 'CNT') || 0);
  if (existingUsers > 0) {
    console.log(`[LegalHub Seed] Base já populada (${existingUsers} usuário(s)). Seed ignorado.`);
    return { seeded: false, reason: 'already_seeded', existingUsers };
  }

  console.log('[LegalHub Seed] Populando dados iniciais realistas no Oracle ATP...');

  const now = new Date().toISOString();
  const firmId = crypto.randomUUID();

  // 1. Escritório
  await executeOracleSql(
    `INSERT INTO LGH_FIRMS (ID, NAME, CNPJ, PLAN, CREATED_AT)
     VALUES (:id, :name, :cnpj, :plan, :createdAt)`,
    {
      id: firmId,
      name: 'Lourenço & Associados Advocacia',
      cnpj: '12.345.678/0001-90',
      plan: 'Pro',
      createdAt: addDaysTimestamp(-120, 9, 0),
    }
  );

  // 2. Usuários RBAC
  const socioId = crypto.randomUUID();
  const advId = crypto.randomUUID();
  const estagioId = crypto.randomUUID();

  const [socioHash, advHash, estagioHash] = await Promise.all([
    bcrypt.hash('LegalHub#2026', 10),
    bcrypt.hash('Adv#2026', 10),
    bcrypt.hash('Estagio#2026', 10),
  ]);

  const users = [
    {
      id: socioId,
      name: 'Dr. Vinícius Lourenço',
      email: 'admin@legalhub.com.br',
      passwordHash: socioHash,
      role: 'socio',
      oab: 'OAB/PE 48.210',
      avatarColor: '#2D5016',
      createdAt: addDaysTimestamp(-120, 9, 10),
    },
    {
      id: advId,
      name: 'Dra. Camila Ferreira',
      email: 'dra.camila@legalhub.com.br',
      passwordHash: advHash,
      role: 'advogado',
      oab: 'OAB/PE 51.892',
      avatarColor: '#C5A059',
      createdAt: addDaysTimestamp(-100, 10, 0),
    },
    {
      id: estagioId,
      name: 'Lucas Almeida',
      email: 'lucas.estagio@legalhub.com.br',
      passwordHash: estagioHash,
      role: 'estagiario',
      oab: 'Estagiário',
      avatarColor: '#3E6820',
      createdAt: addDaysTimestamp(-60, 14, 0),
    },
  ];

  for (const u of users) {
    await executeOracleSql(
      `INSERT INTO LGH_USERS (ID, FIRM_ID, NAME, EMAIL, PASSWORD_HASH, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT)
       VALUES (:id, :firmId, :name, :email, :passwordHash, :role, :oab, :avatarColor, 1, :createdAt)`,
      { ...u, firmId }
    );
  }

  // 3. Clientes (6 PF/PJ realistas)
  const clients = [
    {
      id: crypto.randomUUID(),
      name: 'Construtora Atlântico Sul Ltda',
      type: 'PJ',
      document: '28.419.503/0001-44',
      email: 'juridico@atlanticosul.com.br',
      phone: '(81) 3321-8840',
      stage: 'ativo',
      area: 'Empresarial',
      origin: 'Indicação',
      notes: 'Contrato de assessoria mensal com foco em contratos de empreitada, contencioso cível e compliance trabalhista.',
      createdAt: addDaysTimestamp(-95, 11, 0),
    },
    {
      id: crypto.randomUUID(),
      name: 'Mariana Costa Ribeiro',
      type: 'PF',
      document: '094.281.654-12',
      email: 'mariana.ribeiro@email.com',
      phone: '(81) 99812-4410',
      stage: 'ativo',
      area: 'Trabalhista',
      origin: 'Google',
      notes: 'Reclamação trabalhista visando reconhecimento de horas extras, adicional de periculosidade e reflexos.',
      createdAt: addDaysTimestamp(-72, 15, 30),
    },
    {
      id: crypto.randomUUID(),
      name: 'Clínica Vida Plena S/S',
      type: 'PJ',
      document: '41.908.231/0001-08',
      email: 'diretoria@clinicavidaplena.com.br',
      phone: '(81) 3044-2290',
      stage: 'contrato',
      area: 'Tributário',
      origin: 'Instagram',
      notes: 'Estudo de equiparação hospitalar (IRPJ/CSLL) para recuperação de créditos tributários dos últimos 5 anos.',
      createdAt: addDaysTimestamp(-40, 10, 15),
    },
    {
      id: crypto.randomUUID(),
      name: 'Roberto Henrique Mendes',
      type: 'PF',
      document: '712.043.889-55',
      email: 'roberto.mendes@email.com',
      phone: '(81) 98765-3021',
      stage: 'ativo',
      area: 'Cível',
      origin: 'Indicação',
      notes: 'Ação indenizatória e revisão de contrato bancário com cobrança indevida de encargos.',
      createdAt: addDaysTimestamp(-55, 16, 0),
    },
    {
      id: crypto.randomUUID(),
      name: 'Agropecuária Vale Verde Ltda',
      type: 'PJ',
      document: '17.654.321/0001-76',
      email: 'financeiro@valeverdeagro.com.br',
      phone: '(87) 3861-5510',
      stage: 'proposta',
      area: 'Consumidor',
      origin: 'Evento',
      notes: 'Proposta enviada para defesa administrativa junto ao PROCON e gestão de carteira de fornecedores.',
      createdAt: addDaysTimestamp(-14, 9, 45),
    },
    {
      id: crypto.randomUUID(),
      name: 'Fernanda Oliveira Duarte',
      type: 'PF',
      document: '115.670.394-03',
      email: 'fernanda.duarte@email.com',
      phone: '(81) 99123-7788',
      stage: 'lead',
      area: 'Família',
      origin: 'Site',
      notes: 'Consulta inicial sobre divórcio consensual, guarda compartilhada e partilha de imóvel financiado.',
      createdAt: addDaysTimestamp(-3, 17, 20),
    },
  ];

  for (const c of clients) {
    await executeOracleSql(
      `INSERT INTO LGH_CLIENTS (ID, FIRM_ID, NAME, TYPE, DOCUMENT, EMAIL, PHONE, STAGE, AREA, ORIGIN, NOTES, CREATED_AT, UPDATED_AT)
       VALUES (:id, :firmId, :name, :type, :document, :email, :phone, :stage, :area, :origin, :notes, :createdAt, :updatedAt)`,
      { ...c, firmId, updatedAt: c.createdAt }
    );
  }

  // 4. Processos CNJ (6 processos com TIMELINE_JSON rico)
  const cases = [
    {
      id: crypto.randomUUID(),
      clientId: clients[0].id,
      cnjNumber: '0014820-35.2025.8.17.2001',
      title: 'Ação de Cobrança de Medições de Obra — Shopping Norte',
      court: '12ª Vara Cível da Capital — TJPE',
      area: 'Empresarial',
      stage: 'instrucao',
      responsibleId: socioId,
      caseValue: 485000.0,
      priority: 'alta',
      notes: 'Laudo pericial de engenharia favorável à autora. Aguardando alegações finais após oitiva das testemunhas.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-90), title: 'Distribuição da Inicial', description: 'Protocolada ação de cobrança com planilhas de medição e notas fiscais.', type: 'protocolo' },
        { id: crypto.randomUUID(), date: addDaysDate(-62), title: 'Citação da Ré', description: 'AR juntado aos autos. Prazo contestacional iniciado.', type: 'andamento' },
        { id: crypto.randomUUID(), date: addDaysDate(-31), title: 'Decisão de Saneamento', description: 'Juízo deferiu perícia técnica contábil e de engenharia civil.', type: 'decisao' },
        { id: crypto.randomUUID(), date: addDaysDate(-8), title: 'Laudo Pericial Juntado', description: 'Perito confirmou saldo remanescente de R$ 462.300,00 em aberto.', type: 'andamento' },
      ],
      createdAt: addDaysTimestamp(-90, 10, 0),
    },
    {
      id: crypto.randomUUID(),
      clientId: clients[1].id,
      cnjNumber: '0000912-44.2025.5.06.0011',
      title: 'Reclamação Trabalhista — Horas Extras e Periculosidade',
      court: '11ª Vara do Trabalho do Recife — TRT6',
      area: 'Trabalhista',
      stage: 'sentenca',
      responsibleId: advId,
      caseValue: 138500.0,
      priority: 'alta',
      notes: 'Sentença parcialmente procedente. Avaliar interposição de Recurso Ordinário quanto ao intervalo intrajornada.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-70), title: 'Protocolo da Reclamação', description: 'Pedido de horas extras, reflexos em FGTS/13º e adicional de periculosidade.', type: 'protocolo' },
        { id: crypto.randomUUID(), date: addDaysDate(-42), title: 'Audiência UNA', description: 'Colhido depoimento pessoal das partes e 2 testemunhas.', type: 'audiencia' },
        { id: crypto.randomUUID(), date: addDaysDate(-5), title: 'Sentença Publicada', description: 'Procedência parcial reconhecendo 30% de periculosidade e 1h extra/dia.', type: 'decisao' },
      ],
      createdAt: addDaysTimestamp(-70, 14, 20),
    },
    {
      id: crypto.randomUUID(),
      clientId: clients[2].id,
      cnjNumber: '0804411-19.2025.4.05.8300',
      title: 'Mandado de Segurança — Equiparação Hospitalar (IRPJ/CSLL)',
      court: '6ª Vara Federal de Pernambuco — TRF5',
      area: 'Tributário',
      stage: 'recurso',
      responsibleId: socioId,
      caseValue: 320000.0,
      priority: 'media',
      notes: 'Segurança concedida em 1º grau; Fazenda Nacional interpôs apelação. Preparar contrarrazões com base no Tema 217/STJ.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-110), title: 'Impetração do MS', description: 'Pedido de liminar para aplicação das alíquotas reduzidas de 8% e 12%.', type: 'protocolo' },
        { id: crypto.randomUUID(), date: addDaysDate(-75), title: 'Liminar Deferida', description: 'Juízo reconheceu presença dos requisitos da RDC ANVISA.', type: 'decisao' },
        { id: crypto.randomUUID(), date: addDaysDate(-20), title: 'Sentença Concessiva', description: 'Confirmada liminar e autorizado aproveitamento de créditos.', type: 'decisao' },
        { id: crypto.randomUUID(), date: addDaysDate(-3), title: 'Apelação da União', description: 'Intimação eletrônica para apresentação de contrarrazões.', type: 'andamento' },
      ],
      createdAt: addDaysTimestamp(-110, 9, 30),
    },
    {
      id: crypto.randomUUID(),
      clientId: clients[3].id,
      cnjNumber: '0023104-88.2026.8.17.2001',
      title: 'Ação Revisional c/c Repetição de Indébito — Banco Merídio',
      court: '4ª Vara Cível da Capital — TJPE',
      area: 'Cível',
      stage: 'citacao',
      responsibleId: advId,
      caseValue: 64200.0,
      priority: 'media',
      notes: 'Tutela de urgência deferida para suspender negativação. Aguardando retorno do aviso de recebimento.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-28), title: 'Distribuição Eletrônica', description: 'Protocolado pedido revisional com cálculo pericial prévio.', type: 'protocolo' },
        { id: crypto.randomUUID(), date: addDaysDate(-18), title: 'Tutela de Urgência Deferida', description: 'Determinada abstenção de inscrição nos órgãos de proteção ao crédito.', type: 'decisao' },
      ],
      createdAt: addDaysTimestamp(-28, 16, 15),
    },
    {
      id: crypto.randomUUID(),
      clientId: clients[4].id,
      cnjNumber: '0005532-71.2026.8.17.2990',
      title: 'Defesa em Execução de Título Extrajudicial — Insumos Agrícolas',
      court: '2ª Vara Cível de Petrolina — TJPE',
      area: 'Empresarial',
      stage: 'distribuicao',
      responsibleId: socioId,
      caseValue: 215000.0,
      priority: 'alta',
      notes: 'Analisando embargos à execução e comprovação de entrega parcial de mercadorias com vício de qualidade.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-7), title: 'Recebimento da Citação', description: 'Cliente trouxe mandado de citação; documentação de nota fiscal em coleta.', type: 'andamento' },
      ],
      createdAt: addDaysTimestamp(-7, 11, 40),
    },
    {
      id: crypto.randomUUID(),
      clientId: clients[0].id,
      cnjNumber: '0008819-02.2024.8.17.2001',
      title: 'Ação Declaratória de Inexistência de Débito — Fornecedor Energia',
      court: '9ª Vara Cível da Capital — TJPE',
      area: 'Cível',
      stage: 'arquivado',
      responsibleId: advId,
      caseValue: 42800.0,
      priority: 'baixa',
      notes: 'Acordo homologado com quitação integral e devolução de valores pagos a maior.',
      timeline: [
        { id: crypto.randomUUID(), date: addDaysDate(-210), title: 'Distribuição da Inicial', description: 'Contestação de faturamento por demanda estimada.', type: 'protocolo' },
        { id: crypto.randomUUID(), date: addDaysDate(-95), title: 'Acordo Homologado', description: 'Desconto de 78% e ressarcimento em 2 parcelas.', type: 'decisao' },
        { id: crypto.randomUUID(), date: addDaysDate(-38), title: 'Arquivamento Definitivo', description: 'Trânsito em julgado certificado e autos arquivados.', type: 'andamento' },
      ],
      createdAt: addDaysTimestamp(-210, 10, 0),
    },
  ];

  for (const cs of cases) {
    await executeOracleSql(
      `INSERT INTO LGH_CASES (ID, FIRM_ID, CLIENT_ID, CNJ_NUMBER, TITLE, COURT, AREA, STAGE, RESPONSIBLE_ID, CASE_VALUE, PRIORITY, TIMELINE_JSON, NOTES, CREATED_AT, UPDATED_AT)
       VALUES (:id, :firmId, :clientId, :cnjNumber, :title, :court, :area, :stage, :responsibleId, :caseValue, :priority, :timelineJson, :notes, :createdAt, :updatedAt)`,
      {
        id: cs.id,
        firmId,
        clientId: cs.clientId,
        cnjNumber: cs.cnjNumber,
        title: cs.title,
        court: cs.court,
        area: cs.area,
        stage: cs.stage,
        responsibleId: cs.responsibleId,
        caseValue: cs.caseValue,
        priority: cs.priority,
        timelineJson: JSON.stringify(cs.timeline),
        notes: cs.notes,
        createdAt: cs.createdAt,
        updatedAt: cs.createdAt,
      }
    );
  }

  // 5. Prazos (7 prazos com datas relativas a hoje: D-0, D+1, D+2, D+5, D+12 + 2 concluídos)
  const deadlines = [
    {
      id: crypto.randomUUID(),
      caseId: cases[1].id,
      title: 'Interpor Recurso Ordinário — Intervalo Intrajornada',
      dueDate: addDaysDate(0), // D-0 hoje (fatal)
      deadlineType: 'fatal',
      responsibleId: advId,
      status: 'pendente',
      priority: 'urgente',
      notes: 'Último dia do octídio legal. Conferir comprovante de custas e preparo antes das 18h.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      title: 'Apresentar Alegações Finais sobre Laudo Pericial',
      dueDate: addDaysDate(1), // D+1
      deadlineType: 'manifestacao',
      responsibleId: socioId,
      status: 'pendente',
      priority: 'alta',
      notes: 'Destacar conclusão técnica de R$ 462.300,00 e pedir aplicação da multa contratual.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[2].id,
      title: 'Contrarrazões de Apelação — Tema 217 STJ',
      dueDate: addDaysDate(2), // D+2
      deadlineType: 'protocolo',
      responsibleId: socioId,
      status: 'pendente',
      priority: 'alta',
      notes: 'Anexar alvará sanitário atualizado e estatuto societário registrado.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[4].id,
      title: 'Protocolar Embargos à Execução com Docs de Entrega',
      dueDate: addDaysDate(5), // D+5
      deadlineType: 'fatal',
      responsibleId: advId,
      status: 'pendente',
      priority: 'alta',
      notes: 'Aguardando envio dos comprovantes pelo link DocCollect enviado ao cliente.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[3].id,
      title: 'Acompanhar Retorno de AR e Juntada de Citação',
      dueDate: addDaysDate(12),
      deadlineType: 'interno',
      responsibleId: estagioId,
      status: 'pendente',
      priority: 'media',
      notes: 'Verificar no PJe se o Banco Merídio já apresentou habilitação espontânea.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      title: 'Quesitos Complementares à Perícia Técnica',
      dueDate: addDaysDate(-4),
      deadlineType: 'manifestacao',
      responsibleId: advId,
      status: 'concluido',
      priority: 'media',
      notes: 'Protocolado tempestivamente com recibo arquivado na pasta do processo.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[3].id,
      title: 'Comprovar Cumprimento da Tutela de Urgência',
      dueDate: addDaysDate(-10),
      deadlineType: 'protocolo',
      responsibleId: estagioId,
      status: 'concluido',
      priority: 'baixa',
      notes: 'Print do Serasa/SPC limpo anexado aos autos.',
    },
  ];

  for (const dl of deadlines) {
    await executeOracleSql(
      `INSERT INTO LGH_DEADLINES (ID, FIRM_ID, CASE_ID, TITLE, DUE_DATE, DEADLINE_TYPE, RESPONSIBLE_ID, STATUS, PRIORITY, NOTES, CREATED_AT)
       VALUES (:id, :firmId, :caseId, :title, :dueDate, :deadlineType, :responsibleId, :status, :priority, :notes, :createdAt)`,
      { ...dl, firmId, createdAt: addDaysTimestamp(-15, 9, 0) }
    );
  }

  // 6. Documentos (5 documentos, incluindo 1 DocCollect e 2 templates)
  const documents = [
    {
      id: crypto.randomUUID(),
      caseId: cases[4].id,
      clientId: clients[4].id,
      title: 'Notas Fiscais e Canhotos de Entrega — Coleta do Cliente',
      category: 'coleta',
      fileUrl: null,
      fileName: null,
      fileSize: 0,
      collectToken: 'demo-coleta-2026',
      status: 'pendente',
      contentText: 'Solicitação enviada ao cliente para envio de PDFs das notas fiscais com ressalva de avaria e fotos do lote recebido.',
      uploadedBy: socioId,
      createdAt: addDaysTimestamp(-2, 11, 0),
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      clientId: clients[0].id,
      title: 'Modelo — Contrato de Honorários Advocatícios (Êxito + Mensal)',
      category: 'modelo',
      fileUrl: null,
      fileName: 'contrato-honorarios-padrao.txt',
      fileSize: 1850,
      collectToken: null,
      status: 'ativo',
      contentText: [
        'CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS',
        '',
        'CONTRATANTE: {{CLIENTE_NOME}}, inscrito(a) no CPF/CNPJ nº {{CLIENTE_DOCUMENTO}}.',
        'CONTRATADO: Lourenço & Associados Advocacia, CNPJ 12.345.678/0001-90.',
        '',
        'CLÁUSULA 1ª — DO OBJETO: O presente instrumento tem por objeto a prestação de serviços jurídicos especializados na demanda {{PROCESSO_TITULO}}.',
        'CLÁUSULA 2ª — DOS HONORÁRIOS: Pela atuação profissional, o CONTRATANTE pagará pro labore fixo de R$ {{VALOR_FIXO}} e honorários de êxito correspondentes a 20% (vinte por cento) sobre o proveito econômico obtido.',
        'CLÁUSULA 3ª — DA LGPD E CONFIDENCIALIDADE: As partes obrigam-se ao sigilo profissional e à conformidade integral com a Lei nº 13.709/2018.',
        'CLÁUSULA 4ª — DO FORO: Fica eleito o foro da Comarca do Recife/PE para dirimir quaisquer questões oriundas deste contrato.',
      ].join('\n'),
      uploadedBy: socioId,
      createdAt: addDaysTimestamp(-45, 10, 0),
    },
    {
      id: crypto.randomUUID(),
      caseId: null,
      clientId: null,
      title: 'Modelo — Procuração Ad Judicia et Extra',
      category: 'modelo',
      fileUrl: null,
      fileName: 'procuracao-ad-judicia.txt',
      fileSize: 1240,
      collectToken: null,
      status: 'ativo',
      contentText: [
        'PROCURAÇÃO AD JUDICIA ET EXTRA',
        '',
        'OUTORGANTE: {{CLIENTE_NOME}}, {{CLIENTE_QUALIFICACAO}}, CPF/CNPJ nº {{CLIENTE_DOCUMENTO}}.',
        'OUTORGADOS: Dr. Vinícius Lourenço (OAB/PE 48.210) e Dra. Camila Ferreira (OAB/PE 51.892), integrantes da sociedade Lourenço & Associados Advocacia.',
        '',
        'PODERES: Por este instrumento particular, confere amplos poderes para o foro em geral, com a cláusula ad judicia et extra, em qualquer Juízo, Instância ou Tribunal, podendo propor ações, apresentar defesas, interpor recursos, transigir, firmar compromissos, receber e dar quitação, e substabelecer com ou sem reserva de poderes.',
        '',
        'Recife/PE, {{DATA_HOJE}}.',
      ].join('\n'),
      uploadedBy: advId,
      createdAt: addDaysTimestamp(-40, 15, 0),
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      clientId: clients[0].id,
      title: 'Laudo Pericial de Engenharia — Medições Shopping Norte',
      category: 'prova',
      fileUrl: null,
      fileName: 'laudo-pericial-0014820.pdf',
      fileSize: 2480120,
      collectToken: null,
      status: 'recebido',
      contentText: 'Laudo técnico conclusivo atestando execução regular de 96,4% do cronograma contratual e saldo credor líquido de R$ 462.300,00.',
      uploadedBy: socioId,
      createdAt: addDaysTimestamp(-8, 13, 30),
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[1].id,
      clientId: clients[1].id,
      title: 'Cálculo de Liquidação Trabalhista Preliminar',
      category: 'peticao',
      fileUrl: null,
      fileName: 'calculo-liquidacao-trt6.pdf',
      fileSize: 845320,
      collectToken: null,
      status: 'ativo',
      contentText: 'Memória de cálculo elaborada com base nos cartões de ponto e contracheques dos últimos 5 anos (horas extras 50%, reflexos em DSR, férias + 1/3, 13º e FGTS).',
      uploadedBy: advId,
      createdAt: addDaysTimestamp(-5, 16, 10),
    },
  ];

  for (const doc of documents) {
    await executeOracleSql(
      `INSERT INTO LGH_DOCUMENTS (ID, FIRM_ID, CASE_ID, CLIENT_ID, TITLE, CATEGORY, FILE_URL, FILE_NAME, FILE_SIZE, COLLECT_TOKEN, STATUS, CONTENT_TEXT, UPLOADED_BY, CREATED_AT)
       VALUES (:id, :firmId, :caseId, :clientId, :title, :category, :fileUrl, :fileName, :fileSize, :collectToken, :status, :contentText, :uploadedBy, :createdAt)`,
      { ...doc, firmId }
    );
  }

  // 7. Financeiro (6 lançamentos: receita/despesa, pago/pendente/atrasado)
  const financeItems = [
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      clientId: clients[0].id,
      title: 'Honorários Mensais — Construtora Atlântico Sul',
      txType: 'receita',
      category: 'honorarios',
      amount: 14500.0,
      dueDate: addDaysDate(-6),
      status: 'pago',
      notes: 'Transferência PIX confirmada.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[2].id,
      clientId: clients[2].id,
      title: 'Pro Labore — Mandado de Segurança Tributário',
      txType: 'receita',
      category: 'honorarios',
      amount: 18000.0,
      dueDate: addDaysDate(-12),
      status: 'pago',
      notes: 'Parcela única referente à fase de 1º grau.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[1].id,
      clientId: clients[1].id,
      title: 'Honorários Contratuais — Mariana Costa',
      txType: 'receita',
      category: 'honorarios',
      amount: 6500.0,
      dueDate: addDaysDate(7),
      status: 'pendente',
      notes: 'Vencimento após protocolo do recurso.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[3].id,
      clientId: clients[3].id,
      title: 'Parcela 2/4 — Ação Revisional Bancária',
      txType: 'receita',
      category: 'honorarios',
      amount: 2800.0,
      dueDate: addDaysDate(-5),
      status: 'atrasado',
      notes: 'Enviar lembrete amigável via WhatsApp.',
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      clientId: clients[0].id,
      title: 'Custas de Preparo e Diligências Periciais',
      txType: 'despesa',
      category: 'custas',
      amount: 1920.5,
      dueDate: addDaysDate(-9),
      status: 'pago',
      notes: 'Reembolsável pelo cliente no próximo faturamento.',
    },
    {
      id: crypto.randomUUID(),
      caseId: null,
      clientId: null,
      title: 'Assinatura Softwares Jurídicos e Diário Oficial',
      txType: 'despesa',
      category: 'operacional',
      amount: 1480.0,
      dueDate: addDaysDate(3),
      status: 'pendente',
      notes: 'Custo fixo mensal do escritório.',
    },
  ];

  for (const fx of financeItems) {
    await executeOracleSql(
      `INSERT INTO LGH_FINANCE (ID, FIRM_ID, CASE_ID, CLIENT_ID, TITLE, TX_TYPE, CATEGORY, AMOUNT, DUE_DATE, STATUS, NOTES, CREATED_AT)
       VALUES (:id, :firmId, :caseId, :clientId, :title, :txType, :category, :amount, :dueDate, :status, :notes, :createdAt)`,
      { ...fx, firmId, createdAt: addDaysTimestamp(-14, 10, 0) }
    );
  }

  // 8. Cálculos salvos (2 com RESULT_JSON)
  const calculations = [
    {
      id: crypto.randomUUID(),
      caseId: cases[0].id,
      title: 'Atualização Medições em Aberto — Shopping Norte',
      principal: 462300.0,
      startDate: '2025-02-01',
      endDate: addDaysDate(0),
      indexName: 'IPCA-E',
      interestMonthly: 1.0,
      finePercent: 2.0,
      resultJson: JSON.stringify({
        principal: 462300.0,
        months: 22,
        correctionAmount: 38278.44,
        correctedPrincipal: 500578.44,
        interestAmount: 110127.26,
        fineAmount: 10011.57,
        total: 620717.27,
        summary: 'Atualização pelo IPCA-E acrescida de juros moratórios de 1% a.m. e multa contratual de 2%.',
      }),
      createdBy: socioId,
    },
    {
      id: crypto.randomUUID(),
      caseId: cases[3].id,
      title: 'Estimativa Repetição de Indébito — Banco Merídio',
      principal: 31800.0,
      startDate: '2024-06-15',
      endDate: addDaysDate(0),
      indexName: 'SELIC',
      interestMonthly: 0.85,
      finePercent: 0,
      resultJson: JSON.stringify({
        principal: 31800.0,
        months: 30,
        correctionAmount: 6423.6,
        correctedPrincipal: 38223.6,
        interestAmount: 9747.02,
        fineAmount: 0,
        total: 47970.62,
        summary: 'Valor estimado para devolução simples; em caso de devolução em dobro (art. 42 CDC): R$ 95.941,24.',
      }),
      createdBy: advId,
    },
  ];

  for (const calc of calculations) {
    await executeOracleSql(
      `INSERT INTO LGH_CALCULATIONS (ID, FIRM_ID, CASE_ID, TITLE, PRINCIPAL, START_DATE, END_DATE, INDEX_NAME, INTEREST_MONTHLY, FINE_PERCENT, RESULT_JSON, CREATED_BY, CREATED_AT)
       VALUES (:id, :firmId, :caseId, :title, :principal, :startDate, :endDate, :indexName, :interestMonthly, :finePercent, :resultJson, :createdBy, :createdAt)`,
      { ...calc, firmId, createdAt: addDaysTimestamp(-6, 15, 0) }
    );
  }

  // 9. Jurisprudências (6: STF, STJ, TST, TJPE, TRF5 + STJ)
  const jurisprudence = [
    {
      id: crypto.randomUUID(),
      tribunal: 'STJ',
      processRef: 'REsp 1.116.399/BA (Tema 217)',
      relator: 'Min. Benedito Gonçalves',
      theme: 'Equiparação Hospitalar — Redução da Base de Cálculo IRPJ/CSLL',
      summary: 'A expressão "serviços hospitalares" compreende aqueles voltados diretamente à promoção da saúde, mesmo prestados por sociedades simples, desde que atendidas as normas da ANVISA.',
      citation: 'STJ, 1ª Seção, REsp 1.116.399/BA, Rel. Min. Benedito Gonçalves, j. 28/10/2009.',
      tags: 'tributario,irpj,csll,clinica,tema217',
      favorite: 1,
    },
    {
      id: crypto.randomUUID(),
      tribunal: 'STF',
      processRef: 'RE 574.706/PR (Tema 69)',
      relator: 'Min. Cármen Lúcia',
      theme: 'Exclusão do ICMS da Base de Cálculo do PIS e da COFINS',
      summary: 'O ICMS não compõe a base de cálculo para fins de incidência do PIS e da COFINS, devendo ser considerado o imposto destacado nas notas fiscais.',
      citation: 'STF, Tribunal Pleno, RE 574.706/PR, Rel. Min. Cármen Lúcia, DJe 02/10/2017.',
      tags: 'tributario,pis,cofins,icms,repercussao-geral',
      favorite: 1,
    },
    {
      id: crypto.randomUUID(),
      tribunal: 'TST',
      processRef: 'Súmula 437 — Item I',
      relator: 'Tribunal Pleno',
      theme: 'Intervalo Intrajornada — Supressão Total ou Parcial',
      summary: 'A não concessão ou concessão parcial do intervalo intrajornada mínimo implica pagamento correspondente ao período suprimido com acréscimo de 50% (observada redação pós-Reforma Trabalhista para contratos vigentes).',
      citation: 'TST, Súmula nº 437, Res. 185/2012, DEJT 25/09/2012.',
      tags: 'trabalhista,horas-extras,intervalo,sumula',
      favorite: 0,
    },
    {
      id: crypto.randomUUID(),
      tribunal: 'TJPE',
      processRef: 'AI 0019283-45.2025.8.17.9000',
      relator: 'Des. Carlos Alberto de Moraes',
      theme: 'Tutela de Urgência — Suspensão de Negativação em Ação Revisional',
      summary: 'Comprovada a verossimilhança da cobrança abusiva mediante demonstrativo contábil e a disposição em consignar o valor incontroverso, defere-se a abstenção de inscrição nos cadastros restritivos.',
      citation: 'TJPE, 3ª Câmara Cível, AI 0019283-45.2025.8.17.9000, j. 14/08/2025.',
      tags: 'civel,bancario,negativacao,tutela',
      favorite: 1,
    },
    {
      id: crypto.randomUUID(),
      tribunal: 'TRF5',
      processRef: 'AC 0801122-33.2024.4.05.8300',
      relator: 'Des. Fed. Alexandre Luna Freire',
      theme: 'Mandado de Segurança Tributário — Compensação de Créditos',
      summary: 'Admite-se o reconhecimento do direito à compensação tributária via mandado de segurança (Súmula 213/STJ), observada a prescrição quinquenal para créditos anteriores ao ajuizamento.',
      citation: 'TRF5, 1ª Turma, AC 0801122-33.2024.4.05.8300, j. 22/05/2025.',
      tags: 'tributario,mandado-seguranca,compensacao,trf5',
      favorite: 0,
    },
    {
      id: crypto.randomUUID(),
      tribunal: 'STJ',
      processRef: 'Súmula 297 e Súmula 479',
      relator: 'Corte Especial',
      theme: 'Responsabilidade Objetiva das Instituições Financeiras (CDC)',
      summary: 'O Código de Defesa do Consumidor é aplicável às instituições financeiras, que respondem objetivamente pelos danos gerados por fortuito interno relativo a fraudes e delitos praticados por terceiros.',
      citation: 'STJ, Súmula 297 (j. 12/05/2004) e Súmula 479 (j. 27/06/2012).',
      tags: 'consumidor,bancario,cdc,sumula',
      favorite: 0,
    },
  ];

  for (const jp of jurisprudence) {
    await executeOracleSql(
      `INSERT INTO LGH_JURISPRUDENCE (ID, FIRM_ID, TRIBUNAL, PROCESS_REF, RELATOR, THEME, SUMMARY, CITATION, TAGS, FAVORITE, CREATED_AT)
       VALUES (:id, :firmId, :tribunal, :processRef, :relator, :theme, :summary, :citation, :tags, :favorite, :createdAt)`,
      { ...jp, firmId, createdAt: addDaysTimestamp(-30, 12, 0) }
    );
  }

  // 10. Automações (4)
  const automations = [
    {
      id: crypto.randomUUID(),
      name: 'Alerta D-2 de Prazos Fatais',
      triggerEvent: 'deadline_approaching',
      actionType: 'send_notification',
      configJson: JSON.stringify({ daysBefore: 2, priorityFilter: ['alta', 'urgente'], channels: ['in_app', 'email'] }),
      active: 1,
      runCount: 24,
      lastRunAt: addDaysTimestamp(-1, 8, 0),
    },
    {
      id: crypto.randomUUID(),
      name: 'Boas-Vindas ao Novo Cliente + Checklist DocCollect',
      triggerEvent: 'client_created',
      actionType: 'generate_doc_link',
      configJson: JSON.stringify({ sendTemplate: 'procuracao-ad-judicia', createCollectLink: true }),
      active: 1,
      runCount: 11,
      lastRunAt: addDaysTimestamp(-3, 17, 25),
    },
    {
      id: crypto.randomUUID(),
      name: 'Lembrete Financeiro de Honorários em Atraso',
      triggerEvent: 'finance_overdue',
      actionType: 'send_reminder',
      configJson: JSON.stringify({ daysAfterDue: 3, channel: 'whatsapp', tone: 'amigavel' }),
      active: 1,
      runCount: 8,
      lastRunAt: addDaysTimestamp(-2, 9, 15),
    },
    {
      id: crypto.randomUUID(),
      name: 'Resumo Semanal de Produtividade para Sócios',
      triggerEvent: 'weekly_schedule',
      actionType: 'email_digest',
      configJson: JSON.stringify({ dayOfWeek: 'monday', time: '08:00', recipients: ['socio'] }),
      active: 0,
      runCount: 4,
      lastRunAt: addDaysTimestamp(-10, 8, 0),
    },
  ];

  for (const aut of automations) {
    await executeOracleSql(
      `INSERT INTO LGH_AUTOMATIONS (ID, FIRM_ID, NAME, TRIGGER_EVENT, ACTION_TYPE, CONFIG_JSON, ACTIVE, RUN_COUNT, LAST_RUN_AT, CREATED_AT)
       VALUES (:id, :firmId, :name, :triggerEvent, :actionType, :configJson, :active, :runCount, :lastRunAt, :createdAt)`,
      { ...aut, firmId, createdAt: addDaysTimestamp(-65, 10, 0) }
    );
  }

  // 11. Log de atividades inicial (6)
  const activities = [
    {
      userId: socioId,
      action: 'PROCESSO_CRIADO',
      entityType: 'case',
      entityId: cases[4].id,
      details: 'Cadastrou processo 0005532-71.2026.8.17.2990 (Agropecuária Vale Verde).',
      createdAt: addDaysTimestamp(-7, 11, 45),
    },
    {
      userId: advId,
      action: 'SENTENCA_REGISTRADA',
      entityType: 'case',
      entityId: cases[1].id,
      details: 'Registrou publicação de sentença parcialmente procedente no TRT6.',
      createdAt: addDaysTimestamp(-5, 16, 20),
    },
    {
      userId: socioId,
      action: 'FINANCEIRO_PAGO',
      entityType: 'finance',
      entityId: financeItems[0].id,
      details: 'Confirmou recebimento de R$ 14.500,00 (Construtora Atlântico Sul).',
      createdAt: addDaysTimestamp(-4, 14, 10),
    },
    {
      userId: estagioId,
      action: 'PRAZO_CONCLUIDO',
      entityType: 'deadline',
      entityId: deadlines[5].id,
      details: 'Concluiu protocolo de quesitos complementares à perícia técnica.',
      createdAt: addDaysTimestamp(-4, 17, 5),
    },
    {
      userId: socioId,
      action: 'DOCCOLLECT_GERADO',
      entityType: 'document',
      entityId: documents[0].id,
      details: 'Gerou link DocCollect para coleta de notas fiscais (demo-coleta-2026).',
      createdAt: addDaysTimestamp(-2, 11, 5),
    },
    {
      userId: advId,
      action: 'CLIENTE_LEAD',
      entityType: 'client',
      entityId: clients[5].id,
      details: 'Novo lead recebido pelo site: Fernanda Oliveira Duarte (Família).',
      createdAt: addDaysTimestamp(-1, 17, 25),
    },
  ];

  for (const act of activities) {
    await executeOracleSql(
      `INSERT INTO LGH_ACTIVITY_LOG (ID, FIRM_ID, USER_ID, ACTION, ENTITY_TYPE, ENTITY_ID, DETAILS, CREATED_AT)
       VALUES (:id, :firmId, :userId, :action, :entityType, :entityId, :details, :createdAt)`,
      { id: crypto.randomUUID(), firmId, ...act }
    );
  }

  console.log('[LegalHub Seed] Seed concluído com sucesso.');
  return { seeded: true };
}
