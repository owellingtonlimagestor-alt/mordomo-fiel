// Classificar: sugere categoria e detalhe a partir do que a pessoa escreveu ou de quem recebeu o pagamento.
// Ordem: o que a própria família já lançou antes (aprendizado) → lista de palavras.
(function () {
  'use strict';
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  // [palavras, categoria, detalhe]. As mais específicas vêm primeiro.
  const REGRAS = [
    [/\bdizimo\b/, 'Dízimo e ofertas', 'Dízimo'],
    [/transferencia|repasse|para minha conta|mesma titularidade|entre contas|guardar|poupanca|caixinha|cofrinho/, 'Transferências', ''],
    [/\boferta\b|\bigreja\b|adventista|missoes/, 'Dízimo e ofertas', 'Oferta'],
    [/passagem de onibus|\bonibus\b|vale transporte|\bvt\b/, 'Transporte', 'Ônibus'],
    [/\buber\b|\b99\b|99 tecnologia|\btaxi\b|mototaxi|indriver/, 'Transporte', 'Aplicativo'],
    [/gasolina|combustivel|\bposto\b|etanol|diesel|abastec/, 'Transporte', 'Combustível'],
    [/motorista|transporte escolar|\bvan\b/, 'Transporte', 'Van escolar'],
    [/estacionamento/, 'Transporte', 'Estacionamento'],
    [/oficina|mecanico|pneu|troca de oleo/, 'Transporte', 'Manutenção'],
    [/passage|\bnavio\b|\bbarco\b|\blancha\b|aviao|\bvoo\b|rodoviaria|latam|\bgol\b|azul linhas/, 'Transporte', ''],
    [/energia|\bluz\b|equatorial|cemar|ceamp|\bcea\b/, 'Contas da casa', 'Energia'],
    [/caema|caesa|conta de agua|agua e esgoto|saneamento/, 'Contas da casa', 'Água'],
    [/internet|wi ?fi|fibra|provedor/, 'Contas da casa', 'Internet'],
    [/celular|recarga|\bclaro\b|\bvivo\b|\btim\b|\boi\b/, 'Contas da casa', 'Celular'],
    [/\bgas\b|botijao|ultragaz|liquigas/, 'Contas da casa', 'Gás'],
    [/aluguel/, 'Moradia', 'Aluguel'],
    [/condominio/, 'Moradia', 'Condomínio'],
    [/pedreiro|material de construcao|reforma|encanador|eletricista/, 'Moradia', 'Manutenção da casa'],
    [/netflix|spotify|youtube|prime video|amazon prime|disney|globoplay|\bmax\b|assinatura|claude|chatgpt|openai|icloud|google one|deezer|canva/, 'Assinaturas', ''],
    [/fatura|emprestimo|parcela|financiamento|consorcio|acordo/, 'Dívidas e parcelas', ''],
    [/imposto|\biptu\b|\bipva\b|\bdas\b|detran|multa|licenciamento|receita federal|\btaxa\b|cartorio/, 'Impostos e taxas', ''],
    [/farmacia|remedio|medicamento|drogaria|pague menos|extrafarma/, 'Saúde', 'Farmácia'],
    [/consulta|medico|dentista|psicolog|fisioterap|clinica/, 'Saúde', 'Consulta'],
    [/exame|laboratorio/, 'Saúde', 'Exames'],
    [/plano de saude|unimed|hapvida/, 'Saúde', 'Plano de saúde'],
    [/material escolar|caderno|apostila|livro/, 'Educação', 'Material escolar'],
    [/faculdade|anhanguera|universidade|matricula/, 'Educação', 'Faculdade'],
    [/escola|colegio|mensalidade escolar/, 'Educação', 'Escola'],
    [/\bcurso\b|mentoria|aula/, 'Educação', 'Curso'],
    [/roupa|sapato|tenis|calca|camisa|camiseta|vestido|sandalia|chinelo|bermuda|blusa|cueca|calcinha|meia/, 'Vestuário', ''],
    [/shampoo|sabonete|salao|cabelo|barbearia|barbeiro|\bunha|manicure|perfume|maquiagem|desodorante|creme|depila/, 'Higiene e beleza', ''],
    [/jucara|farinha|tapioca seca|goma|camarao seco/, 'Alimentação', 'Feira'],
    [/ifood|delivery|rappi|pizza|hamburg|burger|\blanche delivery/, 'Alimentação', 'Delivery'],
    [/restaurante|almoco|jantar|marmita|quentinha|self service|churrascaria|lanchonete/, 'Alimentação', 'Refeição fora'],
    [/\bbolo|\bdoce|lanche|salgad|acai|sorvete|pastel|coxinha|pipoca|chocolate|brigadeiro|bombom|biscoito|refrigerante|\brefri\b|\bsuco\b|cafe da manha|tapioca|cuscuz/, 'Alimentação', 'Lanches'],
    [/padaria|\bpao\b|paes/, 'Alimentação', 'Padaria'],
    [/acougue|\bcarne|frango|peixe|peixaria/, 'Alimentação', 'Açougue'],
    [/\bfeira\b|hortifruti|verdura|fruta|legume/, 'Alimentação', 'Feira'],
    [/agua mineral|galao|garrafao/, 'Alimentação', 'Água e gás'],
    [/mercado|supermerc|atacad|assai|mateus|\bmix\b|carrefour|compras do mes|rancho|mercearia|quitanda/, 'Alimentação', 'Supermercado'],
    [/presente|aniversario|doacao|\bajuda\b|vaquinha/, 'Presentes e doações', ''],
    [/cinema|passeio|praia|lazer|\bshow\b|parque|\bclube\b|ingresso|viagem/, 'Lazer', ''],
    [/academia|\bgym\b|smart fit/, 'Saúde', ''],
    [/\bpet\b|racao|veterinari|petshop/, 'Outros', 'Pet'],
  ];

  const porPalavras = (txt) => {
    const t = norm(txt); if (!t) return null;
    for (const [re, cat, sub] of REGRAS) if (re.test(t)) return {cat, sub, fonte: 'palavras'};
    return null;
  };

  const rows = (id) => (window.FZ && window.FZ.rows ? window.FZ.rows(id) : []);
  const recentes = () => rows('despesas').slice().sort((a, b) => String(b['Data para análise'] || '').localeCompare(String(a['Data para análise'] || '')));
  const classificado = (r) => r.Categoria && r.Categoria !== 'Outros';
  // Nome de quem recebeu num texto de extrato: "PIX ENVIADO - IRALDINA ARAUJO" → "Iraldina Araujo".
  const paraDoBanco = (desc) => {
    const d = String(desc || '').trim(); if (!/^(pix|ted|doc|transf)/i.test(d)) return '';
    const resto = d.replace(/^(pix|ted|doc|transfer[eê]ncia|transf\.?)\s*(enviad[oa]|recebid[oa]|emitid[oa]|realizad[oa]|agendad[oa]|qr ?code)?\s*[-–:]*\s*/i, '').replace(/\s*[-–]\s*\d.*$/, '').trim();
    return /[a-zà-ú]{3,}/i.test(resto) && !/\d{3,}/.test(resto) ? nomeBonito(resto) : '';
  };
  const paraDe = (r) => { const m = String(r['Observação'] || '').match(/Pago para: ([^·]+)/); return m ? m[1].trim() : paraDoBanco(r['Descrição']); };

  // O que a família já escreveu antes com as mesmas palavras.
  const porHistorico = (desc) => {
    const t = norm(desc); if (t.length < 3) return null;
    const lst = recentes().filter(classificado);
    let r = lst.find((x) => norm(x['Descrição']) === t);
    if (!r && t.length >= 4) r = lst.find((x) => { const d = norm(x['Descrição']); return d.length >= 4 && (d.startsWith(t + ' ') || t.startsWith(d + ' ')); });
    return r ? {cat: r.Categoria, sub: r.Subcategoria || '', fonte: 'historico'} : null;
  };

  // Último pagamento para a mesma pessoa ou empresa.
  const porRecebedor = (para) => {
    const p = norm(para); if (p.length < 3) return null;
    const r = recentes().find((x) => classificado(x) && (norm(paraDe(x)) === p || norm(x['Descrição']) === p));
    if (!r) return null;
    const desc = norm(r['Descrição']) === p ? '' : r['Descrição'];
    return {desc: desc || '', cat: r.Categoria, sub: r.Subcategoria || '', fonte: 'recebedor'};
  };

  const sugerir = (desc, para) => porHistorico(desc) || porPalavras(desc) || (desc ? null : porPalavras(para));

  // Nome bonito: "ANA BEATRIZ SILVA" → "Ana Beatriz Silva".
  const nomeBonito = (s) => String(s || '').trim().toLowerCase().replace(/(^|[\s.-])([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase()).replace(/(?!^)\b(Da|De|Do|Das|Dos|E|Na|No|Nas|Nos|Ao|Aos|Em|Para|Por|Com)\b/g, (m) => m.toLowerCase()).replace(/\b(Inss|Irrf|Fgts|Pat|Dsr|Vt|Vr|Cnpj|Cpf|Sa)\b/g, (m) => m.toUpperCase()).replace(/\bSao\b/g, 'São').replace(/\bLuis\b/g, 'Luís').replace(/\b(Ltda|Me|Eireli|S\/?a)\b/gi, (m) => m.toUpperCase());

  window.MFC = {norm, porPalavras, porHistorico, porRecebedor, sugerir, nomeBonito, paraDe, paraDoBanco};
})();
