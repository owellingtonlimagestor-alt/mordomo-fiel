// Lançamentos (formulários), ações nas tabelas e início do app.
(function () {
  const H = window.UIH;
  const {brl, dt, dtc, mk, num, sit, porVenc, porPrev, linha} = H;
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const paraPlanilha = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  const texto = (v) => { const s = String(v == null ? '' : v).trim(); return /^[=+\-@]/.test(s) ? "'" + s : s; };
  const valor = (v) => {
    let s = String(v == null ? '' : v).replace(/R\$|\s/g, '');
    if (s === '') return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const x = Number(s);
    return Number.isFinite(x) ? Math.round(x * 100) / 100 : NaN;
  };
  const rows = (id) => { const s = dash.data(id); return s.status === 'ok' ? s.data || [] : []; };
  const unicos = (id, campo) => [...new Set(rows(id).map((r) => r[campo]).filter((v) => typeof v === 'string' && v))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const proxId = (id, pre) => {
    const max = rows(id).reduce((m, r) => { const x = String(r.ID || '').match(/(\d+)$/); return x ? Math.max(m, Number(x[1])) : m; }, 0);
    return pre + String(max + 1).padStart(3, '0');
  };

  const CATS = ['Alimentação', 'Moradia', 'Contas da casa', 'Transporte', 'Saúde', 'Educação', 'Higiene e beleza', 'Vestuário', 'Lazer', 'Assinaturas', 'Dívidas e parcelas', 'Impostos e taxas', 'Dízimo e ofertas', 'Presentes e doações', 'Transferências', 'Outros'];
  const SUBS = {
    'Alimentação': ['Supermercado', 'Feira', 'Padaria', 'Açougue', 'Lanches', 'Refeição fora', 'Delivery', 'Água e gás'],
    'Transporte': ['Ônibus', 'Aplicativo', 'Combustível', 'Manutenção', 'Estacionamento', 'Van escolar'],
    'Moradia': ['Aluguel', 'Condomínio', 'Financiamento', 'Manutenção da casa'],
    'Contas da casa': ['Energia', 'Água', 'Internet', 'Celular', 'Gás'],
    'Saúde': ['Farmácia', 'Consulta', 'Exames', 'Plano de saúde'],
    'Educação': ['Escola', 'Faculdade', 'Curso', 'Material escolar'],
    'Dízimo e ofertas': ['Dízimo', 'Oferta'],
  };
  const TIPO = {'Alimentação': 'Essencial', 'Moradia': 'Essencial', 'Contas da casa': 'Essencial', 'Transporte': 'Essencial', 'Saúde': 'Essencial', 'Educação': 'Essencial',
    'Higiene e beleza': 'Necessária', 'Dívidas e parcelas': 'Necessária', 'Impostos e taxas': 'Necessária', 'Dízimo e ofertas': 'Dízimo e ofertas'};
  // Categorias: as padrão + as que a família criou (vêm da própria planilha).
  const cats = (extra) => { const vistos = new Set(CATS.map((c) => c.toLowerCase())); const out = CATS.slice(); ['despesas', 'pagar', 'fixas', 'orcamento'].forEach((id) => rows(id).forEach((r) => { const c = typeof r.Categoria === 'string' ? r.Categoria.trim() : ''; if (c && !vistos.has(c.toLowerCase())) { vistos.add(c.toLowerCase()); out.splice(out.length - 1, 0, c); } })); if (extra && !vistos.has(String(extra).toLowerCase())) out.splice(out.length - 1, 0, extra); return out; };
  const meuNome = () => { try { return localStorage.getItem('pf-nome') || ''; } catch (e) { return ''; } };
  const fmtV = (v) => (typeof v === 'number' ? v.toFixed(2).replace('.', ',') : '');
  // ---------- Saldo das contas acompanha os lançamentos ----------
  const SEM_CONTA = 'Não mexer no saldo';
  const contasBanco = () => rows('saldos').map((r) => r.Conta).filter((c) => c && !/vale|alimenta[cç][aã]o|refei[cç][aã]o/i.test(String(c)));
  const opsConta = () => contasBanco().concat([SEM_CONTA]);
  const contaPadrao = () => contasBanco()[0] || SEM_CONTA;
  const achaConta = (nome) => rows('saldos').find((r) => String(r.Conta || '').trim().toLowerCase() === String(nome || '').trim().toLowerCase());
  // Soma (ou subtrai) no saldo da conta, se o movimento é do dia do saldo em diante (senão o saldo informado já contava com ele).
  let avisoSaldo = '';
  async function ajustarSaldo(conta, delta, dataMov) {
    const r = achaConta(conta); if (!r || !delta) return false;
    const dSaldo = typeof r['Data do saldo'] === 'string' ? r['Data do saldo'] : '';
    if (dataMov && dSaldo && dataMov < dSaldo) { avisoSaldo = 'O saldo do ' + r.Conta + ' não mudou: a data é anterior à última atualização do saldo (' + dSaldo.split('-').reverse().join('/') + ').'; return false; }
    const novo = Math.round(((typeof r.Saldo === 'number' ? r.Saldo : 0) + delta) * 100) / 100;
    await G.alterar('saldos', r._linha, {Saldo: novo});
    r.Saldo = novo; return true;
  }
  const contaDaDespesa = (r) => { const m = String(r['Observação'] || '').match(/Saiu de: ([^·]+)/); return m ? m[1].trim() : ''; };
  const juntaObs = (a, b) => [a, b].filter(Boolean).join(' · ');
  const FORMAS = ['Pix', 'Cartão de débito', 'Cartão de crédito', 'Dinheiro', 'Boleto', 'Vale-alimentação'];
  const CATS_COMPRA = ['Hortifruti', 'Alimentos básicos', 'Laticínios', 'Carnes e proteínas', 'Bebidas', 'Lanches e guloseimas', 'Higiene pessoal', 'Produtos de limpeza', 'Saúde', 'Material escolar', 'Outros'];

  // ---------- Formulários ----------
  const FORMS = {
    gasto: {tit: 'Novo gasto', ico: 'gasto', campos: [
      {k: 'valor', rot: 'Valor (R$)', tipo: 'valor', obrig: true},
      {k: 'desc', rot: 'O que foi', tipo: 'texto', obrig: true, ph: 'Ex.: compras do mês'},
      {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
      {k: 'cat', rot: 'Categoria', tipo: 'sel', ops: cats, outra: true, obrig: true},
      {k: 'sub', rot: 'Detalhe (opcional)', tipo: 'texto', lista: (v) => SUBS[v.cat] || unicos('despesas', 'Subcategoria')},
      {k: 'quem', rot: 'Quem pagou', tipo: 'texto', padrao: meuNome, lista: () => unicos('despesas', 'Quem pagou')},
      {k: 'forma', rot: 'Como pagou', tipo: 'sel', ops: () => FORMAS},
      {k: 'conta', rot: 'Saiu de qual conta', tipo: 'sel', ops: opsConta, padrao: contaPadrao, soNovo: true, dica: 'O saldo dessa conta diminui sozinho. Cartão de crédito: escolha "Não mexer no saldo".'},
    ], salvar: async (v) => {
      let obs = '';
      const anexo = window.FZ && window.FZ.anexo;
      if (anexo) { try { obs = await G.enviarArquivo(anexo.blob, 'comprovante ' + v.data + ' ' + String(v.valor).replace('.', ',') + (anexo.ext || '.jpg')); } catch (e) { obs = ''; } window.FZ.anexo = null; }
      const mexe = v.conta && v.conta !== SEM_CONTA && v.forma !== 'Cartão de crédito' && v.forma !== 'Vale-alimentação';
      await G.acrescentar('despesas', {ID: proxId('despesas', 'D'), Data: paraPlanilha(v.data), 'Quem pagou': texto(v.quem), Categoria: v.cat, Subcategoria: texto(v.sub), 'Descrição': texto(v.desc), Valor: v.valor, 'Forma de pagamento': v.forma, Tipo: TIPO[v.cat] || 'Discricionária', 'Observação': juntaObs(obs, mexe ? 'Saiu de: ' + v.conta : '')});
      if (mexe) await ajustarSaldo(v.conta, -v.valor, v.data);
    }},
    receita: {tit: 'Dinheiro que entrou', ico: 'entrada', campos: [
      {k: 'valor', rot: 'Valor (R$)', tipo: 'valor', obrig: true},
      {k: 'origem', rot: 'De onde veio', tipo: 'texto', obrig: true, ph: 'Ex.: salário da empresa X', lista: () => unicos('receitas', 'Origem')},
      {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
      {k: 'tipo', rot: 'Tipo', tipo: 'sel', ops: () => ['Salário', 'Renda extra', '13º / Férias', 'Benefício', 'Outros']},
      {k: 'titular', rot: 'De quem', tipo: 'texto', lista: () => unicos('receitas', 'Titular')},
      {k: 'conta', rot: 'Caiu em qual conta', tipo: 'sel', ops: opsConta, padrao: contaPadrao, dica: 'O saldo dessa conta aumenta sozinho.'},
    ], salvar: async (v) => {
      const c = v.conta === SEM_CONTA ? '' : v.conta;
      const obs = FORMS.receita.obs || ''; FORMS.receita.obs = '';
      await G.acrescentar('receitas', {ID: proxId('receitas', 'R'), 'Data do recebimento': paraPlanilha(v.data), Titular: texto(v.titular), Origem: texto(v.origem), Tipo: v.tipo, 'Valor líquido recebido': v.valor, 'Conta de destino': texto(c), 'Situação': 'Recebido', 'Observação': obs});
      if (c) await ajustarSaldo(c, v.valor, v.data);
    }, depois: (form, ent, pre) => { FORMS.receita.obs = pre.obs || ''; }},
    pagar: {tit: 'Conta a pagar', ico: 'calendario', campos: [
      {k: 'credor', rot: 'Para quem', tipo: 'texto', obrig: true, ph: 'Ex.: energia, aluguel, loja', lista: () => unicos('pagar', 'Credor')},
      {k: 'valor', rot: 'Valor (R$)', tipo: 'valor', obrig: true},
      {k: 'venc', rot: 'Vencimento', tipo: 'data', obrig: true},
      {k: 'cat', rot: 'Categoria', tipo: 'sel', ops: cats, outra: true},
      {k: 'desc', rot: 'Descrição (opcional)', tipo: 'texto'},
      {k: 'vezes', rot: 'Repetir por quantos meses', tipo: 'num', padrao: () => '1', soNovo: true, dica: 'Para parcelas. 1 = só esta.'},
    ], salvar: async (v) => {
      const vezes = Math.max(1, Math.min(36, Number(v.vezes) || 1));
      let base = proxId('pagar', 'P');
      let nBase = Number(base.slice(1));
      for (let i = 0; i < vezes; i++) {
        const d = new Date(v.venc + 'T12:00:00'); const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + i); d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
        const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        await G.acrescentar('pagar', {ID: 'P' + String(nBase + i).padStart(3, '0'), Vencimento: paraPlanilha(iso), Credor: texto(v.credor), 'Descrição': texto((v.desc || '') + (vezes > 1 ? (v.desc ? ' · ' : '') + (i + 1) + '/' + vezes : '')), Categoria: v.cat, Valor: v.valor, 'Status do pagamento': 'Em aberto'});
      }
    }},
    receber: {tit: 'Dinheiro a receber', ico: 'receber', campos: [
      {k: 'origem', rot: 'De quem / de onde', tipo: 'texto', obrig: true},
      {k: 'valor', rot: 'Valor (R$)', tipo: 'valor', obrig: true},
      {k: 'data', rot: 'Quando deve entrar', tipo: 'data'},
      {k: 'titular', rot: 'Para quem', tipo: 'texto', lista: () => unicos('receitas', 'Titular')},
      {k: 'vezes', rot: 'Repetir por quantos meses', tipo: 'num', padrao: () => '1', soNovo: true, dica: 'Salário ou renda que entra todo mês: coloque 12.'},
    ], salvar: async (v) => {
      const vezes = Math.max(1, Math.min(36, Number(v.vezes) || 1));
      const nBase = Number(proxId('receber', 'CR').slice(2));
      const objs = [];
      for (let i = 0; i < vezes; i++) {
        let iso = '';
        if (v.data) { const d = new Date(v.data + 'T12:00:00'); const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + i); d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
        objs.push({ID: 'CR' + String(nBase + i).padStart(3, '0'), 'Data prevista': paraPlanilha(iso), Origem: texto(v.origem), Titular: texto(v.titular), 'Valor previsto': v.valor, 'Situação': 'Previsto'});
      }
      return objs.length > 1 ? G.acrescentarVarios('receber', objs) : G.acrescentar('receber', objs[0]);
    }},
    saldo: {tit: 'Saldo de uma conta', ico: 'banco', campos: [
      {k: 'conta', rot: 'Conta', tipo: 'texto', obrig: true, ph: 'Ex.: Nubank, Caixa, Vale-alimentação', lista: () => unicos('saldos', 'Conta')},
      {k: 'saldo', rot: 'Saldo de hoje (R$)', tipo: 'valor', obrig: true},
      {k: 'titular', rot: 'De quem', tipo: 'texto', lista: () => unicos('saldos', 'Titular')},
    ], salvar: (v) => {
      const ex = rows('saldos').find((r) => String(r.Conta || '').toLowerCase() === v.conta.trim().toLowerCase());
      const obj = {Conta: texto(v.conta), Saldo: v.saldo, 'Data do saldo': paraPlanilha(hoje())};
      if (v.titular) obj.Titular = texto(v.titular);
      if (ex) delete obj['Conta'];
      return ex ? G.alterar('saldos', ex._linha, obj) : G.acrescentar('saldos', obj);
    }},
    cartao: {tit: 'Cartão de crédito', ico: 'cartao', campos: [
      {k: 'cartao', rot: 'Cartão', tipo: 'texto', obrig: true, lista: () => unicos('cartoes', 'Cartão')},
      {k: 'lim', rot: 'Limite total (R$)', tipo: 'valor'},
      {k: 'disp', rot: 'Limite disponível hoje (R$)', tipo: 'valor'},
      {k: 'fat', rot: 'Fatura atual (R$)', tipo: 'valor'},
      {k: 'dia', rot: 'Dia do vencimento', tipo: 'num'},
    ], salvar: (v) => {
      const ex = rows('cartoes').find((r) => String(r['Cartão'] || '').toLowerCase() === v.cartao.trim().toLowerCase());
      const obj = {'Cartão': texto(v.cartao), Data: paraPlanilha(hoje())};
      if (v.lim != null) obj['Limite total'] = v.lim;
      if (v.disp != null) obj['Limite disponível'] = v.disp;
      if (v.fat != null) obj['Fatura atual (próximo vencimento)'] = v.fat;
      if (v.dia) obj['Dia de vencimento'] = Number(v.dia);
      if (ex) delete obj['Cartão'];
      return ex ? G.alterar('cartoes', ex._linha, obj) : G.acrescentar('cartoes', obj);
    }},
    compra: {tit: 'Item de compra (mercado)', ico: 'carrinho', campos: [
      {k: 'prod', rot: 'Produto', tipo: 'texto', obrig: true, ph: 'Ex.: arroz', lista: () => unicos('alimentacao', 'Produto padronizado')},
      {k: 'total', rot: 'Preço pago (R$)', tipo: 'valor', obrig: true},
      {k: 'qtd', rot: 'Quantidade', tipo: 'texto', ph: 'Ex.: 5'},
      {k: 'un', rot: 'Unidade', tipo: 'sel', ops: () => ['kg', 'L', 'un']},
      {k: 'loja', rot: 'Onde comprou', tipo: 'texto', lista: () => unicos('alimentacao', 'Estabelecimento')},
      {k: 'marca', rot: 'Marca (opcional)', tipo: 'texto'},
      {k: 'cat', rot: 'Grupo', tipo: 'sel', ops: () => CATS_COMPRA},
      {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
    ], salvar: (v) => {
      const q = valor(v.qtd);
      return G.acrescentar('alimentacao', {Data: paraPlanilha(v.data), Estabelecimento: texto(v.loja), 'Produto padronizado': texto(v.prod), Marca: texto(v.marca), Categoria: v.cat, 'Quantidade comprada': q || '', 'Unidade de medida': v.un, 'Preço total': v.total, 'Preço por kg / L / un': q > 0 ? Math.round(v.total / q * 100) / 100 : ''});
    }},
    meta: {tit: 'Meta', ico: 'alvo', campos: [
      {k: 'meta', rot: 'Meta', tipo: 'texto', obrig: true, ph: 'Ex.: Reserva de emergência', lista: () => unicos('metas', 'Meta')},
      {k: 'alvo', rot: 'Quanto quer juntar (R$)', tipo: 'valor'},
      {k: 'acc', rot: 'Quanto já tem (R$)', tipo: 'valor'},
      {k: 'prazo', rot: 'Até quando (mês/ano)', tipo: 'texto', ph: 'Ex.: 12/2027'},
      {k: 'onde', rot: 'Onde está guardado', tipo: 'texto'},
    ], salvar: (v) => {
      const ex = rows('metas').find((r) => String(r.Meta || '').toLowerCase() === v.meta.trim().toLowerCase());
      const obj = {Meta: texto(v.meta)};
      if (v.alvo != null) obj['Valor alvo'] = v.alvo;
      if (v.acc != null) obj['Valor acumulado'] = v.acc;
      if (v.prazo) obj['Prazo desejado'] = "'" + v.prazo.trim();
      if (v.onde) obj['Onde está guardado'] = texto(v.onde);
      if (ex) delete obj['Meta'];
      return ex ? G.alterar('metas', ex._linha, obj) : G.acrescentar('metas', obj);
    }},
    // Caixinha: guardar mais ou tirar, sem precisar fazer a conta do total.
    guardar: {tit: 'Caixinha', ico: 'alvo', campos: [
      {k: 'modo', rot: 'O que vai fazer', tipo: 'sel', ops: () => ['Guardar mais', 'Tirar da caixinha']},
      {k: 'valor', rot: 'Quanto (R$)', tipo: 'valor', obrig: true},
      {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
      {k: 'conta', rot: 'De qual conta saiu (ou para qual voltou)', tipo: 'sel', ops: opsConta, padrao: () => { const r = FORMS.guardar.alvo || {}; const o = String(r['Onde está guardado'] || '').toLowerCase(); const c = contasBanco().find((x) => o && (o.includes(x.toLowerCase()) || x.toLowerCase().includes(o.split(' ')[0]))); return c || SEM_CONTA; }, dica: 'Se o dinheiro saiu da conta do banco para a caixinha, o saldo dessa conta diminui. Se a caixinha já está fora das suas contas, escolha "Não mexer no saldo".'},
    ], salvar: async (v) => {
      const r = FORMS.guardar.alvo; if (!r) return;
      const sinal = v.modo === 'Tirar da caixinha' ? -1 : 1;
      const novo = Math.max(0, Math.round(((typeof r['Valor acumulado'] === 'number' ? r['Valor acumulado'] : 0) + sinal * v.valor) * 100) / 100);
      await G.alterar('metas', r._linha, {'Valor acumulado': novo});
      if (v.conta && v.conta !== SEM_CONTA) await ajustarSaldo(v.conta, -sinal * v.valor, v.data);
      FORMS.guardar.alvo = null;
      aviso((sinal > 0 ? 'Guardado. ' : 'Retirado. ') + r.Meta + ' agora tem ' + fmtV(novo).replace(/^/, 'R$ '));
    }},
    divida: {tit: 'Dívida ou parcelamento', ico: 'divida', campos: [
      {k: 'credor', rot: 'Credor', tipo: 'texto', obrig: true, lista: () => unicos('dividas', 'Credor')},
      {k: 'saldo', rot: 'Quanto falta pagar (R$)', tipo: 'valor'},
      {k: 'parc', rot: 'Valor da parcela (R$)', tipo: 'valor'},
      {k: 'rest', rot: 'Parcelas restantes', tipo: 'num'},
      {k: 'titular', rot: 'No nome de quem', tipo: 'texto'},
      {k: 'estr', rot: 'Plano / situação', tipo: 'texto', ph: 'Ex.: quitar com o 13º'},
    ], salvar: (v) => {
      const ex = rows('dividas').find((r) => String(r.Credor || '').toLowerCase() === v.credor.trim().toLowerCase());
      const obj = {Credor: texto(v.credor)};
      if (v.saldo != null) obj['Saldo devedor'] = v.saldo;
      if (v.parc != null) obj['Valor da parcela'] = v.parc;
      if (v.rest) obj['Parcelas restantes'] = Number(v.rest);
      if (v.titular) obj.Titular = texto(v.titular);
      if (v.estr) obj['Estratégia de quitação'] = texto(v.estr);
      if (ex) delete obj['Credor'];
      return ex ? G.alterar('dividas', ex._linha, obj) : G.acrescentar('dividas', obj);
    }},
    fixa: {tit: 'Conta fixa do mês', ico: 'repetir', campos: [
      {k: 'conta', rot: 'Conta', tipo: 'texto', obrig: true, ph: 'Ex.: Internet', lista: () => unicos('fixas', 'Conta')},
      {k: 'valor', rot: 'Valor médio (R$)', tipo: 'valor'},
      {k: 'dia', rot: 'Dia do vencimento', tipo: 'num'},
      {k: 'cat', rot: 'Categoria', tipo: 'sel', ops: cats, outra: true},
    ], salvar: (v) => {
      const ex = rows('fixas').find((r) => String(r.Conta || '').toLowerCase() === v.conta.trim().toLowerCase());
      const obj = {Conta: texto(v.conta), Categoria: v.cat, 'Situação': 'Ativa'};
      if (v.valor != null) obj.Valor = v.valor;
      if (v.dia) obj['Dia de vencimento'] = Number(v.dia);
      if (ex) delete obj['Conta'];
      return ex ? G.alterar('fixas', ex._linha, obj) : G.acrescentar('fixas', obj);
    }},
    pauta: {tit: 'Assunto para a reunião', ico: 'fala', campos: [
      {k: 'assunto', rot: 'Assunto', tipo: 'texto', obrig: true},
      {k: 'detalhe', rot: 'Detalhe', tipo: 'texto'},
    ], salvar: (v) => G.acrescentar('reuniao', {Assunto: texto(v.assunto), Detalhe: texto(v.detalhe), 'Situação': 'A conversar'})},
    pend: {tit: 'Pendência', ico: 'alfinete', campos: [
      {k: 'pend', rot: 'O que falta', tipo: 'texto', obrig: true},
      {k: 'resolve', rot: 'O que resolve', tipo: 'texto'},
    ], salvar: (v) => G.acrescentar('pendencias', {'Pendência': texto(v.pend), 'O que resolve': texto(v.resolve), 'Situação': 'Aberta'})},
  };
  FORMS.orcamento = {tit: 'Limite do mês', ico: 'pizza', campos: [
    {k: 'cat', rot: 'Categoria', tipo: 'sel', ops: cats, outra: true, obrig: true},
    {k: 'lim', rot: 'Quanto pode gastar por mês (R$)', tipo: 'valor', obrig: true, dica: 'Deixe 0 para tirar o limite.'},
  ], salvar: (v) => {
    const ex = rows('orcamento').find((r) => String(r.Categoria || '').toLowerCase() === v.cat.trim().toLowerCase());
    if (ex && !v.lim) return G.apagar('orcamento', ex._linha);
    return ex ? G.alterar('orcamento', ex._linha, {'Limite mensal': v.lim}) : G.acrescentar('orcamento', {Categoria: texto(v.cat), 'Limite mensal': v.lim});
  }};

  // ---------- Editar um lançamento: abre o mesmo formulário já preenchido ----------
  const TIPO_DE = (c) => TIPO[c] || 'Discricionária';
  const EDITA = {
    despesas: {form: 'gasto', nome: (r) => r['Descrição'], pre: (r) => ({valor: fmtV(r.Valor), desc: r['Descrição'], data: r['Data para análise'], cat: r.Categoria, sub: r.Subcategoria, quem: r['Quem pagou'], forma: r['Forma de pagamento']}),
      obj: (v) => ({Data: paraPlanilha(v.data), 'Quem pagou': texto(v.quem), Categoria: v.cat, Subcategoria: texto(v.sub), 'Descrição': texto(v.desc), Valor: v.valor, 'Forma de pagamento': v.forma, Tipo: TIPO_DE(v.cat)})},
    receitas: {form: 'receita', nome: (r) => r.Origem, pre: (r) => ({valor: fmtV(r['Valor líquido recebido']), origem: r.Origem, data: r['Data para análise'], tipo: r.Tipo, titular: r.Titular, conta: r['Conta de destino']}),
      obj: (v) => ({'Data do recebimento': paraPlanilha(v.data), Titular: texto(v.titular), Origem: texto(v.origem), Tipo: v.tipo, 'Valor líquido recebido': v.valor, 'Conta de destino': texto(v.conta === SEM_CONTA ? '' : v.conta)})},
    pagar: {form: 'pagar', nome: (r) => r.Credor, pre: (r) => ({credor: r.Credor, valor: fmtV(r.Valor), venc: r.Vencimento, cat: r.Categoria, desc: r['Descrição']}),
      obj: (v) => ({Vencimento: paraPlanilha(v.venc), Credor: texto(v.credor), 'Descrição': texto(v.desc), Categoria: v.cat, Valor: v.valor})},
    receber: {form: 'receber', nome: (r) => r.Origem, pre: (r) => ({origem: r.Origem, valor: fmtV(r['Valor previsto']), data: r['Data prevista'], titular: r.Titular}),
      obj: (v) => ({'Data prevista': paraPlanilha(v.data), Origem: texto(v.origem), Titular: texto(v.titular), 'Valor previsto': v.valor})},
    fixas: {form: 'fixa', nome: (r) => r.Conta, pre: (r) => ({conta: r.Conta, valor: fmtV(r.Valor), dia: r['Dia de vencimento'] || '', cat: r.Categoria}),
      obj: (v) => ({Conta: texto(v.conta), Categoria: v.cat, Valor: v.valor, 'Dia de vencimento': v.dia ? Number(v.dia) : ''})},
    dividas: {form: 'divida', nome: (r) => r.Credor, pre: (r) => ({credor: r.Credor, saldo: fmtV(r['Saldo devedor']), parc: fmtV(r['Valor da parcela']), rest: r['Parcelas restantes'] || '', titular: r.Titular, estr: r['Estratégia de quitação']}),
      obj: (v) => ({Credor: texto(v.credor), 'Saldo devedor': v.saldo, 'Valor da parcela': v.parc, 'Parcelas restantes': v.rest ? Number(v.rest) : '', Titular: texto(v.titular), 'Estratégia de quitação': texto(v.estr)})},
    saldos: {form: 'saldo', nome: (r) => r.Conta, pre: (r) => ({conta: r.Conta, saldo: fmtV(r.Saldo), titular: r.Titular}),
      obj: (v) => ({Conta: texto(v.conta), Saldo: v.saldo, Titular: texto(v.titular), 'Data do saldo': paraPlanilha(hoje())})},
    cartoes: {form: 'cartao', nome: (r) => r['Cartão'], pre: (r) => ({cartao: r['Cartão'], lim: fmtV(r['Limite total']), disp: fmtV(r['Limite disponível']), fat: fmtV(r['Fatura atual (próximo vencimento)']), dia: r['Dia de vencimento'] || ''}),
      obj: (v) => ({'Cartão': texto(v.cartao), 'Limite total': v.lim, 'Limite disponível': v.disp, 'Fatura atual (próximo vencimento)': v.fat, 'Dia de vencimento': v.dia ? Number(v.dia) : '', Data: paraPlanilha(hoje())})},
    metas: {form: 'meta', nome: (r) => r.Meta, pre: (r) => ({meta: r.Meta, alvo: fmtV(r['Valor alvo']), acc: fmtV(r['Valor acumulado']), prazo: r['Prazo desejado'] ? String(r['Prazo desejado']).replace(/^(\d{4})-(\d{2})$/, '$2/$1') : '', onde: r['Onde está guardado']}),
      obj: (v) => ({Meta: texto(v.meta), 'Valor alvo': v.alvo, 'Valor acumulado': v.acc, 'Prazo desejado': v.prazo ? "'" + v.prazo.trim() : '', 'Onde está guardado': texto(v.onde)})},
  };
  // Itens dos cupons (aba COMPRAS)
  const GRUPOS_ITEM = ['Alimentos básicos', 'Hortifruti', 'Carnes e proteínas', 'Laticínios', 'Bebidas', 'Lanches e guloseimas', 'Higiene pessoal', 'Produtos de limpeza', 'Saúde', 'Material escolar', 'Casa e utilidades', 'Pet', 'Outros'];
  FORMS.compraItem = {tit: 'Item da compra', ico: 'carrinho', campos: [
    {k: 'prod', rot: 'O que é este produto?', tipo: 'texto', obrig: true, ph: 'Ex.: Panetone', dica: 'O que veio escrito no cupom não muda. Nas próximas compras, o app já reconhece.'},
    {k: 'cat', rot: 'Grupo', tipo: 'sel', ops: (pv) => GRUPOS_ITEM.concat(pv && !GRUPOS_ITEM.includes(pv) ? [pv] : []), obrig: true},
    {k: 'valor', rot: 'Preço total (R$)', tipo: 'valor', obrig: true},
  ], salvar: () => {}};
  EDITA.alimentacao = {form: 'compraItem', nome: (r) => r['Produto padronizado'], pre: (r) => ({prod: (r['Descrição no cupom'] && r['Produto padronizado'] !== r['Descrição no cupom']) ? r['Produto padronizado'] : '', cat: r.Categoria || 'Outros', valor: fmtV(r['Preço total'])}),
    obj: (v) => ({'Produto padronizado': texto(v.prod), Categoria: v.cat, 'Preço total': v.valor})};
  const editar = (id, r) => { const E = EDITA[id]; if (!E || !r) return; formulario(E.form, E.pre(r), {id, r, E}); };

  const MENU = ['gasto', 'receita', 'pagar', 'receber', 'saldo', 'cartao', 'compra', 'meta', 'divida', 'fixa', 'orcamento', 'pauta', 'pend'];

  // ---------- Janela (modal) ----------
  const modal = $('#fz-modal'); const caixa = $('#fz-modal-c');
  const fechar = () => { modal.hidden = true; caixa.replaceChildren(); document.body.classList.remove('fz-trava'); if (window.FZ) window.FZ.anexo = null; };
  modal.addEventListener('fz-fechou', () => {});
  const abrirModal = (titulo, conteudo, ico) => {
    const top = mk('div', 'fz-m-top'); const x = mk('button', 'fz-m-x'); x.appendChild(window.IC('fechar')); x.type = 'button'; x.setAttribute('aria-label', 'Fechar'); x.onclick = fechar;
    const h = mk('h2'); if (ico) { const sp = mk('span', 'fz-m-hico'); sp.appendChild(window.IC(ico)); h.appendChild(sp); } h.appendChild(document.createTextNode(titulo));
    top.append(h, x);
    caixa.replaceChildren(top, ...conteudo);
    modal.hidden = false; document.body.classList.add('fz-trava');
    const f = caixa.querySelector('input, select'); if (f && window.innerWidth > 720) f.focus();
  };
  modal.addEventListener('click', (e) => { if (e.target === modal) fechar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) fechar(); });

  let toastT;
  const aviso = (txt, ruim) => { const t = $('#fz-toast'); t.replaceChildren(window.IC(ruim ? 'alerta' : 'check'), document.createTextNode(String(txt).replace(/^✓\s*/, ''))); t.className = 'fz-toast' + (ruim ? ' fz-toast-bad' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ruim ? 6000 : 2500); };

  const menu = () => {
    const g = mk('div', 'fz-m-grid');
    const extras = (window.FZ && window.FZ.extras) || [];
    g.appendChild(mk('div', 'fz-m-sub', 'Ler sozinho'));
    const icoEl = (n) => { const sp = mk('span', 'fz-m-ico'); sp.appendChild(window.IC(n)); return sp; };
    extras.forEach((x) => { const b = mk('button', 'fz-m-op fz-m-dest'); b.type = 'button'; b.append(icoEl(x.ico), mk('span', null, x.tit)); b.onclick = () => { fechar(); x.acao(); }; g.appendChild(b); });
    g.appendChild(mk('div', 'fz-m-sub', 'Digitar'));
    MENU.forEach((k) => { const b = mk('button', 'fz-m-op'); b.type = 'button'; b.append(icoEl(FORMS[k].ico), mk('span', null, FORMS[k].tit)); b.onclick = () => formulario(k); g.appendChild(b); });
    abrirModal('O que você quer lançar?', [g]);
  };

  function formulario(k, pre, ed) {
    const F = FORMS[k]; const form = mk('form', 'fz-form'); form.noValidate = true;
    const ent = {};
    const campos = F.campos.filter((c) => !(ed && c.soNovo));
    const valores = () => { const v = {}; campos.forEach((c) => { v[c.k] = ent[c.k].value; }); return v; };
    campos.forEach((c) => {
      const lab = mk('label', 'fz-f');
      lab.appendChild(mk('span', 'fz-f-l', c.rot + (c.obrig ? ' *' : '')));
      let inp;
      const pv = pre && pre[c.k] != null ? String(pre[c.k]) : (c.padrao ? c.padrao() : '');
      if (c.tipo === 'sel') {
        inp = mk('select', 'fz-in');
        const ops = c.ops(pv);
        if (pv && !ops.includes(pv)) ops.push(pv);
        ops.forEach((o) => { const op = mk('option', null, o); op.value = o; inp.appendChild(op); });
        if (c.outra) {
          const op = mk('option', null, '+ Criar categoria'); op.value = '__nova'; inp.appendChild(op);
          const nova = mk('input', 'fz-in'); nova.type = 'text'; nova.placeholder = 'Nome da nova categoria'; nova.hidden = true;
          const sel = inp;
          // O campo devolve o nome digitado quando a pessoa cria uma categoria.
          const proxy = {get value() { return sel.value === '__nova' ? nova.value.trim() : sel.value; }};
          sel.addEventListener('change', () => { nova.hidden = sel.value !== '__nova'; if (!nova.hidden) nova.focus(); });
          sel.name = c.k; lab.append(sel, nova); ent[c.k] = proxy;
          if (pv !== '') sel.value = pv;
          if (c.dica) lab.appendChild(mk('span', 'fz-f-d', c.dica));
          form.appendChild(lab);
          return;
        }
      } else {
        inp = mk('input', 'fz-in');
        inp.type = c.tipo === 'data' ? 'date' : 'text';
        if (c.tipo === 'valor') { inp.inputMode = 'decimal'; inp.placeholder = '0,00'; }
        if (c.tipo === 'num') inp.inputMode = 'numeric';
        if (c.ph) inp.placeholder = c.ph;
        if (c.lista) { const dl = mk('datalist'); dl.id = 'dl-' + k + '-' + c.k; inp.setAttribute('list', dl.id); lab.appendChild(dl); inp.addEventListener('focus', () => { dl.replaceChildren(...c.lista(valores()).map((o) => { const op = mk('option'); op.value = o; return op; })); }); }
      }
      inp.name = c.k;
      if (pv !== '') inp.value = pv;
      ent[c.k] = inp; lab.appendChild(inp);
      if (c.dica) lab.appendChild(mk('span', 'fz-f-d', c.dica));
      form.appendChild(lab);
    });
    if (ed && ed.id === 'alimentacao') {
      const orig = ed.r['Descrição no cupom'] || ed.r['Produto padronizado'] || '';
      const cx = mk('div', 'fz-cupom-orig'); cx.append(mk('span', null, 'Como veio no cupom'), mk('b', null, orig));
      form.prepend(cx);
    }
    // Parcelas/repetições: oferece aplicar a mudança nas outras em aberto.
    let irmaos = [], todas = null;
    if (ed && (ed.id === 'pagar' || ed.id === 'receber' || ed.id === 'alimentacao')) {
      const chave = ed.id === 'pagar' ? 'Credor' : ed.id === 'receber' ? 'Origem' : 'Produto padronizado';
      const aberto = (r) => (ed.id === 'pagar' ? r['Status do pagamento'] !== 'Pago' : ed.id === 'receber' ? r['Situação'] !== 'Recebido' : true);
      const chaveDe = (r) => String((ed.id === 'alimentacao' ? (r['Descrição no cupom'] || r['Produto padronizado']) : r[chave]) || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const nome = chaveDe(ed.r);
      irmaos = rows(ed.id).filter((r) => r._linha !== ed.r._linha && aberto(r) && chaveDe(r) === nome);
      if (irmaos.length) {
        const lab = mk('label', 'fz-f fz-f-chk'); todas = mk('input'); todas.type = 'checkbox'; todas.checked = true;
        lab.append(todas, mk('span', null, ed.id === 'alimentacao' ? (irmaos.length === 1 ? 'Aplicar também na outra compra deste mesmo produto' : 'Aplicar também nas outras ' + irmaos.length + ' compras deste mesmo produto') : 'Aplicar também às outras ' + irmaos.length + ' em aberto de "' + ed.r[chave] + '" (nome, categoria e valor; as datas continuam as mesmas)'));
        form.appendChild(lab);
      }
    }
    const err = mk('div', 'fz-f-err'); err.hidden = true;
    const bt = mk('button', 'fz-btn', ed ? 'Salvar alteração' : 'Salvar'); bt.type = 'submit';
    form.append(err, bt);
    if (F.depois && !ed) F.depois(form, ent, pre || {});
    if (ed) {
      const del = mk('button', 'fz-btn fz-btn-del'); del.type = 'button'; del.append(window.IC('lixeira'), document.createTextNode('Apagar este lançamento'));
      del.onclick = () => confirmar('Apagar?', 'Apagar "' + (ed.E.nome(ed.r) || 'este lançamento') + '" da planilha? Não dá para desfazer.', 'Apagar', async () => {
        await G.apagar(ed.id, ed.r._linha);
        if (ed.id === 'despesas' && contaDaDespesa(ed.r) && typeof ed.r.Valor === 'number') await ajustarSaldo(contaDaDespesa(ed.r), ed.r.Valor, ed.r['Data para análise']);
        if (ed.id === 'receitas' && ed.r['Conta de destino'] && typeof ed.r['Valor líquido recebido'] === 'number') await ajustarSaldo(ed.r['Conta de destino'], -ed.r['Valor líquido recebido'], ed.r['Data para análise']);
      });
      form.appendChild(del);
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = valores(); const prob = [];
      campos.forEach((c) => {
        if (c.tipo === 'valor') { const x = valor(v[c.k]); if (Number.isNaN(x)) prob.push(c.rot + ': valor inválido'); v[c.k] = x; }
        if (c.obrig && (v[c.k] == null || v[c.k] === '')) prob.push(c.rot.replace(/ \(.*\)$/, '') + ' é obrigatório');
      });
      if (prob.length) { err.textContent = prob.join(' · '); err.hidden = false; return; }
      bt.disabled = true; bt.textContent = 'Salvando…';
      try {
        if (ed) {
          const obj = ed.E.obj(v);
          if (ed.id === 'alimentacao' && !ed.r['Descrição no cupom']) obj['Descrição no cupom'] = ed.r['Produto padronizado'] || '';
          await G.alterar(ed.id, ed.r._linha, obj);
          if (ed.id === 'despesas' || ed.id === 'receitas') {
            const antes = ed.id === 'despesas' ? ed.r.Valor : ed.r['Valor líquido recebido'];
            const conta = ed.id === 'despesas' ? contaDaDespesa(ed.r) : ed.r['Conta de destino'];
            const novoV = typeof v.valor === 'number' ? v.valor : 0; const velhoV = typeof antes === 'number' ? antes : 0;
            const novaC = ed.id === 'receitas' ? (v.conta === SEM_CONTA ? '' : v.conta) : conta;
            const dm = ed.r['Data para análise'];
            if (ed.id === 'receitas' && String(novaC || '').toLowerCase() !== String(conta || '').toLowerCase()) { if (conta) await ajustarSaldo(conta, -velhoV, dm); if (novaC) await ajustarSaldo(novaC, novoV, dm); }
            else if (conta && novoV !== velhoV) await ajustarSaldo(conta, ed.id === 'despesas' ? velhoV - novoV : novoV - velhoV, dm);
          }
          if (todas && todas.checked) {
            const campos = ed.id === 'pagar' ? ['Credor', 'Categoria', 'Valor'] : ed.id === 'receber' ? ['Origem', 'Titular', 'Valor previsto'] : ['Produto padronizado', 'Categoria'];
            const parte = {}; campos.forEach((c) => { parte[c] = obj[c]; });
            await G.alterarVarios(ed.id, irmaos.map((r) => [r._linha, ed.id === 'alimentacao' && !r['Descrição no cupom'] ? Object.assign({'Descrição no cupom': r['Produto padronizado'] || ''}, parte) : parte]));
          }
        } else await F.salvar(v);
        if (v.quem && !ed) { try { localStorage.setItem('pf-nome', String(v.quem).trim()); } catch (x) {} }
        fechar(); if (avisoSaldo) { aviso(avisoSaldo); avisoSaldo = ''; } else aviso(ed ? (todas && todas.checked ? (irmaos.length + 1) + ' lançamentos alterados' : 'Alteração salva') : 'Salvo na sua planilha'); await recarregar();
      } catch (ex) { bt.disabled = false; bt.textContent = ed ? 'Salvar alteração' : 'Salvar'; err.textContent = 'Não salvou: ' + ex.message; err.hidden = false; if (ex.sessao) telaLogin(); }
    });
    abrirModal(ed ? 'Editar' : F.tit, [form], F.ico);
  }

  function confirmar(titulo, txt, rot, fn) {
    const p = mk('p', 'fz-hint', txt);
    const b = mk('button', 'fz-btn fz-btn-bad', rot); b.type = 'button';
    const c = mk('button', 'fz-btn fz-btn-sec', 'Cancelar'); c.type = 'button'; c.onclick = fechar;
    b.onclick = async () => { b.disabled = true; b.textContent = 'Aguarde…'; try { await fn(); fechar(); aviso('Feito'); await recarregar(); } catch (e) { fechar(); aviso('Não deu certo: ' + e.message, true); } };
    const r = mk('div', 'fz-m-acts'); r.append(c, b);
    abrirModal(titulo, [p, r], 'alerta');
  }

  // Comprovante compartilhado: o app já leu valor, data e quem recebeu. Só pergunta o que foi.
  const contaAberta = (valor, data, para) => {
    if (typeof valor !== 'number' || !data) return null;
    const t = new Date(data + 'T12:00:00');
    const pn = window.MFC ? window.MFC.norm(para) : '';
    const cand = rows('pagar').filter((r) => r['Status do pagamento'] !== 'Pago' && typeof r.Valor === 'number' && Math.abs(r.Valor - valor) < 0.005 && typeof r.Vencimento === 'string')
      .map((r) => ({r, dias: (new Date(r.Vencimento + 'T12:00:00') - t) / 864e5}))
      .filter((x) => x.dias >= -40 && x.dias <= 20);
    if (!cand.length) return null;
    // Prefere a que tem o nome de quem recebeu; depois a de vencimento mais perto.
    const nomeBate = (r) => pn && window.MFC.norm(r.Credor).split(' ').some((w) => w.length >= 4 && pn.includes(w));
    cand.sort((a, b) => (nomeBate(b.r) - nomeBate(a.r)) || (Math.abs(a.dias) - Math.abs(b.dias)));
    return cand[0].r;
  };
  FORMS.comprovante = {tit: 'Comprovante', ico: 'gasto', campos: [
    {k: 'desc', rot: 'O que foi?', tipo: 'texto', obrig: true, ph: 'Ex.: bolo de pote, energia, mercado'},
    {k: 'cat', rot: 'Categoria', tipo: 'sel', ops: cats, outra: true, obrig: true},
    {k: 'sub', rot: 'Detalhe (opcional)', tipo: 'texto', lista: (v) => SUBS[v.cat] || unicos('despesas', 'Subcategoria')},
    {k: 'valor', rot: 'Valor (R$)', tipo: 'valor', obrig: true},
    {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
    {k: 'forma', rot: 'Como pagou', tipo: 'sel', ops: () => FORMAS},
    {k: 'quem', rot: 'Quem pagou', tipo: 'texto', padrao: meuNome, lista: () => unicos('despesas', 'Quem pagou')},
    {k: 'conta', rot: 'Saiu de qual conta', tipo: 'sel', ops: opsConta, padrao: contaPadrao, dica: 'O saldo dessa conta diminui sozinho. Cartão de crédito: escolha "Não mexer no saldo".'},
  ], depois: (form, ent, pre) => {
    const C = window.MFC; const st = {para: pre.para || '', conta: null, ck: null};
    FORMS.comprovante.st = st;
    const lab = (k) => form.querySelector('[name="' + k + '"]').closest('label');
    const desc = form.querySelector('[name="desc"]'); const sel = form.querySelector('select[name="cat"]'); const sub = form.querySelector('[name="sub"]');
    // Resumo do que foi lido; valor, data, forma e quem ficam escondidos até a pessoa pedir.
    const lido = pre.valor && pre.data;
    const res = mk('div', 'fz-comp');
    const linha = mk('div', 'fz-comp-l');
    linha.append(mk('b', null, 'R$ ' + (pre.valor || '?')), mk('span', null, [pre.data ? pre.data.split('-').reverse().slice(0, 2).join('/') : '', pre.forma || ''].filter(Boolean).join(' · ')));
    res.appendChild(linha);
    if (st.para) res.appendChild(mk('span', 'fz-comp-p', 'Para ' + st.para));
    const corr = mk('button', 'fz-lnk', 'Corrigir valor ou data'); corr.type = 'button';
    const escondidos = ['valor', 'data', 'forma', 'quem'].map(lab);
    corr.onclick = () => { escondidos.forEach((l) => { l.hidden = false; }); corr.remove(); };
    if (lido) { escondidos.forEach((l) => { l.hidden = true; }); res.appendChild(corr); }
    form.prepend(res);
    // Sugestão automática da categoria enquanto a pessoa escreve. Se ela mudar a categoria na mão, o app para de mexer.
    let mexeu = false; const aviso = mk('span', 'fz-f-d fz-sug'); desc.closest('label').appendChild(aviso);
    sel.addEventListener('change', () => { mexeu = true; });
    sub.addEventListener('input', () => { mexeu = true; });
    const aplica = (s, txt) => {
      if (!s || mexeu) return;
      if (![...sel.options].some((o) => o.value === s.cat)) { const o = mk('option', null, s.cat); o.value = s.cat; sel.insertBefore(o, sel.lastChild); }
      sel.value = s.cat; sub.value = s.sub || '';
      aviso.textContent = txt || ('Categoria: ' + s.cat + (s.sub ? ' · ' + s.sub : ''));
    };
    desc.addEventListener('input', () => {
      const s = C.sugerir(desc.value, st.para);
      if (s) aplica(s, (s.fonte === 'historico' ? 'Como da última vez: ' : 'Categoria: ') + s.cat + (s.sub ? ' · ' + s.sub : ''));
      else if (!mexeu) aviso.textContent = desc.value.trim().length > 2 ? 'Não reconheci. Escolha a categoria abaixo; da próxima vez o app já sabe.' : '';
    });
    // Mesmo recebedor de antes: já preenche e só pede confirmação.
    const ant = C.porRecebedor(st.para);
    if (ant && !pre.desc) {
      if (ant.desc) desc.value = ant.desc;
      aplica(ant, 'Da última vez para ' + st.para.split(' ')[0] + ' foi ' + (ant.desc ? '"' + ant.desc + '" (' + ant.cat + ')' : ant.cat) + '. Confira e salve.');
    } else if (!pre.desc && st.para) {
      const emp = C.porPalavras(st.para);
      if (emp) { desc.value = emp.sub || st.para; aplica(emp, 'Reconheci ' + st.para + ': ' + emp.cat + (emp.sub ? ' · ' + emp.sub : '') + '. Confira e salve.'); }
    }
    // Conta que já estava em "A pagar" com o mesmo valor: marca como paga em vez de contar duas vezes.
    const r = contaAberta(valor(pre.valor), pre.data, st.para);
    if (r) {
      st.conta = r;
      const l = mk('label', 'fz-f fz-f-chk'); st.ck = mk('input'); st.ck.type = 'checkbox'; st.ck.checked = true;
      const vc = String(r.Vencimento).split('-').reverse().slice(0, 2).join('/');
      l.append(st.ck, mk('span', null, 'É a conta "' + r.Credor + '" (vence ' + vc + ') que estava em A pagar. Marcar como paga.'));
      form.querySelector('.fz-f-err').before(l);
      if (!desc.value) { desc.value = r.Credor + (r['Descrição'] ? ' · ' + r['Descrição'] : ''); }
      if (r.Categoria) aplica({cat: r.Categoria, sub: ''}, 'Categoria da conta: ' + r.Categoria);
    }
    setTimeout(() => { if (!desc.value) desc.focus(); }, 60);
  }, salvar: async (v) => {
    const st = FORMS.comprovante.st || {};
    let obs = '';
    const anexo = window.FZ && window.FZ.anexo;
    if (anexo) { try { obs = await G.enviarArquivo(anexo.blob, 'comprovante ' + v.data + ' ' + String(v.valor).replace('.', ',') + (anexo.ext || '.jpg')); } catch (e) { obs = ''; } window.FZ.anexo = null; }
    const mexe = v.conta && v.conta !== SEM_CONTA && v.forma !== 'Cartão de crédito' && v.forma !== 'Vale-alimentação';
    const pagou = st.conta && st.ck && st.ck.checked;
    if (pagou) await G.alterar('pagar', st.conta._linha, {'Status do pagamento': 'Pago', 'Data do pagamento': paraPlanilha(v.data)});
    await G.acrescentar('despesas', {ID: proxId('despesas', 'D'), Data: paraPlanilha(v.data), 'Quem pagou': texto(v.quem), Categoria: v.cat, Subcategoria: texto(v.sub), 'Descrição': texto(v.desc), Valor: v.valor, 'Forma de pagamento': v.forma, Tipo: TIPO[v.cat] || 'Discricionária',
      'Observação': [obs, st.para ? 'Pago para: ' + st.para : '', pagou ? 'Conta ' + (st.conta.ID || '') : '', mexe ? 'Saiu de: ' + v.conta : ''].filter(Boolean).join(' · ')});
    if (mexe) await ajustarSaldo(v.conta, -v.valor, v.data);
    FORMS.comprovante.st = null;
  }};

  // Ação "Paguei": marca a conta como paga e lança o gasto.
  FORMS.paguei = {tit: 'Registrar pagamento', ico: 'check', campos: [
    {k: 'valor', rot: 'Valor pago (R$)', tipo: 'valor', obrig: true},
    {k: 'data', rot: 'Data do pagamento', tipo: 'data', padrao: hoje},
    {k: 'forma', rot: 'Como pagou', tipo: 'sel', ops: () => FORMAS},
    {k: 'quem', rot: 'Quem pagou', tipo: 'texto', padrao: meuNome, lista: () => unicos('despesas', 'Quem pagou')},
    {k: 'conta', rot: 'Saiu de qual conta', tipo: 'sel', ops: opsConta, padrao: contaPadrao, dica: 'O saldo dessa conta diminui sozinho.'},
  ], salvar: async (v) => {
    const r = FORMS.paguei.alvo;
    const mexe = v.conta && v.conta !== SEM_CONTA && v.forma !== 'Cartão de crédito' && v.forma !== 'Vale-alimentação';
    await G.alterar('pagar', r._linha, {'Status do pagamento': 'Pago', 'Data do pagamento': paraPlanilha(v.data)});
    await G.acrescentar('despesas', {ID: proxId('despesas', 'D'), Data: paraPlanilha(v.data), 'Quem pagou': texto(v.quem), Categoria: r.Categoria || 'Outros', 'Descrição': texto(r.Credor + (r['Descrição'] ? ' · ' + r['Descrição'] : '')), Valor: v.valor, 'Forma de pagamento': v.forma, Tipo: TIPO[r.Categoria] || 'Discricionária', 'Observação': juntaObs('Conta ' + (r.ID || ''), mexe ? 'Saiu de: ' + v.conta : '')});
    if (mexe) await ajustarSaldo(v.conta, -v.valor, v.data);
  }};
  FORMS.recebi = {tit: 'Registrar recebimento', ico: 'check', campos: [
    {k: 'valor', rot: 'Valor recebido (R$)', tipo: 'valor', obrig: true},
    {k: 'data', rot: 'Data', tipo: 'data', padrao: hoje},
    {k: 'conta', rot: 'Caiu em qual conta', tipo: 'sel', ops: opsConta, padrao: contaPadrao, dica: 'O saldo dessa conta aumenta sozinho.'},
  ], salvar: async (v) => {
    const r = FORMS.recebi.alvo; const c = v.conta === SEM_CONTA ? '' : v.conta;
    await G.alterar('receber', r._linha, {'Situação': 'Recebido'});
    await G.acrescentar('receitas', {ID: proxId('receitas', 'R'), 'Data do recebimento': paraPlanilha(v.data), Titular: texto(r.Titular), Origem: texto(r.Origem), Tipo: 'Outros', 'Valor líquido recebido': v.valor, 'Conta de destino': texto(c), 'Situação': 'Recebido'});
    if (c) await ajustarSaldo(c, v.valor, v.data);
  }};
  const tocar = (id) => (r) => editar(id, r);

  // ---------- Tabelas com ações ----------
  // Busca em cima das listas + ações para todas as encontradas de uma vez.
  const BUSCA = {t_pagar: '', t_receber: '', t_ult: '', t_precos: ''};
  const CAMPOS_BUSCA = {t_pagar: ['Credor', 'Descrição', 'Categoria'], t_receber: ['Origem', 'Titular', 'Observação'], t_ult: ['Descrição', 'Categoria', 'Subcategoria', 'Quem pagou'], t_precos: ['Produto padronizado', 'Descrição no cupom', 'Estabelecimento', 'Categoria']};
  const semAc = (x) => String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const casa = (id, r) => { const q = semAc(BUSCA[id]).trim(); return !q || CAMPOS_BUSCA[id].some((c) => semAc(r[c]).includes(q)); };
  const DESENHOS = {};
  const comBusca = (id, tab, filtro, fn) => { DESENHOS[id] = (el) => { fn(el, (r) => filtro(r) && casa(id, r)); massa(id, tab, rows(tab).filter((r) => filtro(r) && casa(id, r))); }; dash.draw(id, DESENHOS[id]); };
  function massa(id, tab, lista) {
    const box = document.querySelector('[data-massa="' + id + '"]'); if (!box) return;
    const soOutros = id === 't_precos' && !BUSCA[id].trim() && H.precos && H.precos.grupoAtual() === 'out';
    if ((!BUSCA[id].trim() && !soOutros) || lista.length < (soOutros ? 1 : 2)) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    const nome = BUSCA[id].trim() || 'Outros';
    const b1 = mk('button', 'fz-acao'); b1.type = 'button';
    const b2 = mk('button', 'fz-acao fz-acao-del'); b2.type = 'button'; b2.append(window.IC('lixeira'), document.createTextNode('Apagar todas'));
    if (tab === 'despesas' || tab === 'alimentacao') { b1.append(window.IC('etiqueta'), document.createTextNode(tab === 'alimentacao' ? 'Mudar grupo' : 'Mudar categoria')); }
    else { b1.append(window.IC('lapis'), document.createTextNode('Mudar valor')); }
    b1.onclick = () => {
      const form = mk('form', 'fz-form'); form.noValidate = true;
      const lab = mk('label', 'fz-f'); let inp;
      if (tab === 'despesas' || tab === 'alimentacao') { inp = mk('select', 'fz-in'); (tab === 'alimentacao' ? GRUPOS_ITEM : cats()).forEach((c) => { const o = mk('option', null, c); o.value = c; inp.appendChild(o); }); lab.append(mk('span', 'fz-f-l', (tab === 'alimentacao' ? 'Novo grupo para os ' + lista.length + ' itens' : 'Nova categoria para os ' + lista.length + ' gastos')), inp); }
      else { inp = mk('input', 'fz-in'); inp.inputMode = 'decimal'; inp.placeholder = '0,00'; lab.append(mk('span', 'fz-f-l', 'Novo valor para as ' + lista.length + ' contas de "' + nome + '" (R$)'), inp); }
      const err = mk('div', 'fz-f-err'); err.hidden = true;
      const bt = mk('button', 'fz-btn', 'Aplicar em ' + lista.length); bt.type = 'submit';
      form.append(lab, err, bt);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        let obj;
        if (tab === 'despesas') obj = {Categoria: inp.value, Tipo: TIPO[inp.value] || 'Discricionária'};
        else if (tab === 'alimentacao') obj = {Categoria: inp.value};
        else { const v = valor(inp.value); if (Number.isNaN(v) || !inp.value.trim()) { err.textContent = 'Digite o valor.'; err.hidden = false; return; } obj = tab === 'pagar' ? {Valor: v} : {'Valor previsto': v}; }
        bt.disabled = true; bt.textContent = 'Salvando…';
        try { await G.alterarVarios(tab, lista.map((r) => [r._linha, obj])); fechar(); aviso(lista.length + ' lançamentos alterados'); await recarregar(); }
        catch (ex) { bt.disabled = false; bt.textContent = 'Aplicar em ' + lista.length; err.textContent = 'Não salvou: ' + ex.message; err.hidden = false; }
      });
      abrirModal(tab === 'alimentacao' ? 'Mudar grupo' : 'Mudar ' + (tab === 'despesas' ? 'categoria' : 'valor'), [form], tab === 'despesas' || tab === 'alimentacao' ? 'etiqueta' : 'lapis');
    };
    b2.onclick = () => confirmar('Apagar ' + lista.length + '?', 'Apagar os ' + lista.length + ' lançamentos encontrados com "' + nome + '"? Não dá para desfazer.', 'Apagar todos', () => G.apagarVarios(tab, lista.map((r) => r._linha)));
    box.replaceChildren(mk('span', null, lista.length + ' encontrados'), b1, b2);
  }
  document.addEventListener('input', (e) => {
    const inp = e.target.closest && e.target.closest('[data-busca]'); if (!inp) return;
    const id = inp.getAttribute('data-busca'); BUSCA[id] = inp.value;
    const el = document.querySelector('[data-draw="' + id + '"]'); if (el && DESENHOS[id]) DESENHOS[id](el);
  });
  if (H.precos) {
    const P = H.precos;
    comBusca('t_precos', 'alimentacao', (r) => (r['Produto padronizado'] || r['Descrição no cupom']) && P.noGrupo(r, P.grupoAtual()) && P.noMes(r), (el, filtro) => H.tabela(el, 'alimentacao', filtro, [
      {k: 'Produto padronizado', f: (v, r) => v || r['Descrição no cupom'] || ''}, {k: 'Data', f: dtc}, {k: 'Estabelecimento', f: (v) => String(v || '').replace(/ \(.*\)$/, ''), cls: 'fz-mut'},
      {k: 'Descrição no cupom', f: (v, r) => (v && v !== r['Produto padronizado'] ? 'cupom: ' + v : ''), cls: 'fz-mut'}, {k: 'Categoria', cls: 'fz-mut'},
      {k: 'Preço total', f: brl, cls: num}, {k: 'Preço por kg / L / un', f: (v, r) => (typeof v === 'number' ? brl(v) + (r['Unidade de medida'] ? '/' + r['Unidade de medida'] : '') : ''), cls: num},
    ], {ordem: (a, b) => String(b.Data).localeCompare(String(a.Data)) || String(a.Categoria).localeCompare(String(b.Categoria)), max: 300, vazio: 'Nenhum item aqui.', toque: tocar('alimentacao')}));
    // Trocar o grupo pelos botões de cima também atualiza a busca/ações.
    document.addEventListener('click', (e) => { if (e.target.closest('[data-pgrupo]')) setTimeout(() => { const el = document.querySelector('[data-draw="t_precos"]'); if (el && DESENHOS.t_precos) DESENHOS.t_precos(el); }, 50); });
  }
  comBusca('t_pagar', 'pagar', (r) => r.Credor && r['Status do pagamento'] !== 'Pago', (el, filtro) => H.tabela(el, 'pagar', filtro, [
    {k: 'Credor'}, {k: 'Vencimento', f: (v) => dt(v) || 'sem data'}, {k: 'Descrição', cls: 'fz-desc fz-mut'}, {k: 'Valor', f: brl, cls: num}, {k: 'Situação', cls: sit},
  ], {ordem: porVenc, vazio: 'Nenhuma conta em aberto.', toque: tocar('pagar'), acoes: (r) => [
    {txt: 'Paguei', ic: 'check', cls: 'fz-acao-ok', fn: () => { FORMS.paguei.alvo = r; formulario('paguei', {valor: fmtV(r.Valor)}); }},
  ]}));
  comBusca('t_receber', 'receber', (r) => r.Origem && r['Situação'] !== 'Recebido', (el, filtro) => H.tabela(el, 'receber', filtro, [
    {k: 'Origem'}, {k: 'Data prevista', f: (v) => dt(v) || 'sem data'}, {k: 'Titular'}, {k: 'Valor previsto', f: brl, cls: num},
  ], {ordem: porPrev, vazio: 'Nada a receber no momento.', toque: tocar('receber'), acoes: (r) => [
    {txt: 'Recebi', ic: 'check', cls: 'fz-acao-ok', fn: () => { FORMS.recebi.alvo = r; formulario('recebi', {valor: fmtV(r['Valor previsto'])}); }},
  ]}));
  comBusca('t_ult', 'despesas', (r) => { const p = linha('periodo'); return p && typeof r['Data para análise'] === 'string' && r['Data para análise'] >= p.inicio && r['Data para análise'] <= p.fim; }, (el, filtro) => {
    H.tabela(el, 'despesas', filtro, [
      {k: 'Descrição', cls: 'fz-desc'}, {k: 'Data para análise', f: dtc}, {k: 'Categoria', cls: 'fz-mut'}, {k: 'Quem pagou', cls: 'fz-mut'}, {k: 'Valor', f: brl, cls: 'fz-num fz-neg-t'},
    ], {ordem: (a, b) => String(b['Data para análise']).localeCompare(String(a['Data para análise'])) || b._linha - a._linha, max: 500, vazio: 'Nenhum gasto no período.', toque: tocar('despesas')});
  });
  dash.draw('t_recebidas', (el) => {
    const p = linha('periodo');
    H.tabela(el, 'receitas', (r) => r['Situação'] === 'Recebido' && p && typeof r['Data para análise'] === 'string' && r['Data para análise'] >= p.inicio && r['Data para análise'] <= p.fim, [
      {k: 'Origem', cls: 'fz-desc'}, {k: 'Data para análise', f: dtc}, {k: 'Titular', cls: 'fz-mut'}, {k: 'Conta de destino', cls: 'fz-mut'}, {k: 'Valor líquido recebido', f: brl, cls: 'fz-num fz-pos-t'},
    ], {ordem: (a, b) => String(b['Data para análise']).localeCompare(String(a['Data para análise'])), vazio: 'Nada recebido neste período.', toque: tocar('receitas')});
  });
  dash.draw('t_fixas', (el) => H.tabela(el, 'fixas', (r) => r.Conta, [
    {k: 'Conta'}, {k: 'Categoria', cls: 'fz-mut'}, {k: 'Valor', f: brl, cls: num}, {k: 'Dia de vencimento', f: (v) => (v ? 'vence dia ' + v : ''), cls: 'fz-mut'},
  ], {vazio: 'Nenhuma conta fixa cadastrada.', toque: tocar('fixas')}));
  dash.draw('t_dividas', (el) => H.tabela(el, 'dividas', (r) => r.Credor, [
    {k: 'Credor', cls: 'fz-desc'}, {k: 'Titular'}, {k: 'Saldo devedor', f: (v) => (v == null ? 'a levantar' : brl(v)), cls: num},
    {k: 'Valor da parcela', f: (v) => (v == null ? '' : brl(v)), cls: num}, {k: 'Parcelas restantes', cls: num},
    {k: 'Estratégia de quitação', f: (v) => v || '', cls: (v) => (v && /Quitada/i.test(v) ? 'fz-pill fz-p-ok' : 'fz-mut')},
  ], {vazio: 'Nenhuma dívida cadastrada.', toque: tocar('dividas')}));
  dash.draw('t_pend', (el) => H.tabela(el, 'pendencias', (r) => r['Pendência'] && r['Situação'] === 'Aberta', [
    {k: 'Pendência', cls: 'fz-desc'}, {k: 'O que resolve', cls: 'fz-mut'},
  ], {vazio: 'Nenhuma pendência aberta.', acoes: (r) => [{ic: 'check', txt: '', title: 'Resolvida', cls: 'fz-acao-ok', fn: () => G.alterar('pendencias', r._linha, {'Situação': 'Resolvida'}).then(recarregar)}]}));
  dash.draw('t_pauta', (el) => H.tabela(el, 'reuniao', (x) => x.Assunto && x['Situação'] !== 'Conversado', [
    {k: 'Assunto', cls: 'fz-desc'}, {k: 'Detalhe', cls: 'fz-mut'},
  ], {vazio: 'Pauta vazia. Tudo conversado!', acoes: (r) => [{ic: 'check', txt: '', title: 'Conversado', cls: 'fz-acao-ok', fn: () => G.alterar('reuniao', r._linha, {'Situação': 'Conversado'}).then(recarregar)}]}));

  // Boas-vindas quando a planilha ainda está vazia.
  dash.draw('boas_vindas', (el) => {
    const vazia = !rows('despesas').length && !rows('receitas').length && !rows('saldos').length && !rows('pagar').length;
    el.hidden = !vazia;
    document.querySelectorAll('.fz-hero').forEach((h) => { h.hidden = vazia; });
    if (!vazia) return;
    const passos = [['saldo', '1. Cadastre o saldo de cada conta', 'Banco, carteira digital, vale-alimentação.'], ['pagar', '2. Lance as contas do mês', 'Aluguel, energia, internet, parcelas.'], ['receita', '3. Lance o que entrou', 'Salário, renda extra.'], ['gasto', '4. A cada gasto, lance aqui', 'Leva 10 segundos.']];
    const g = mk('div', 'fz-bv-l');
    passos.forEach(([k, t, s]) => { const b = mk('button', 'fz-bv-i'); b.type = 'button'; b.append(mk('b', null, t), mk('span', null, s)); b.onclick = () => formulario(k); g.appendChild(b); });
    const fam = mk('button', 'fz-bv-fam'); fam.type = 'button'; fam.setAttribute('data-entrar-familia', '');
    fam.append(window.IC('familia'), mk('span', null, 'Alguém da sua casa já usa o Mordomo Fiel? Entrar na planilha da família'));
    el.replaceChildren(mk('h2', null, 'Sua planilha está pronta'), mk('p', 'fz-hint', 'Comece por aqui:'), g, fam);
  });

  // ---------- Início do app ----------
  const telas = {login: $('#fz-login'), app: $('#topo'), carregando: $('#fz-carregando')};
  const mostrar = (q) => Object.keys(telas).forEach((k) => { telas[k].hidden = k !== q; });
  const msgCarr = (t) => { $('#fz-carr-t').textContent = t; mostrar('carregando'); };

  async function recarregar() {
    try { dash.carregar(await G.lerTudo()); }
    catch (e) { if (e.sessao) telaLogin(); else aviso('Não foi possível ler a planilha: ' + e.message, true); }
  }
  function telaLogin(msg) {
    mostrar('login');
    const e = $('#fz-login-err'); e.textContent = msg || ''; e.hidden = !msg;
    const em = G.lembrado && G.lembrado();
    $('#fz-entrar').querySelector('span').textContent = em ? 'Continuar' : 'Entrar com Google';
    const q = $('#fz-quem'); if (q) { q.hidden = !em; q.querySelector('b').textContent = em || ''; }
    document.querySelectorAll('.fz-so-novo').forEach((x) => { x.hidden = !!em; });
  }
  async function iniciar() {
    if (!G.configurado()) { telaLogin('Este app ainda não foi configurado: falta o "Client ID" do Google no arquivo config.js (veja o README).'); $('#fz-entrar').disabled = true; return; }
    if (!G.logado()) {
      telaLogin();
      // Quem já entrou antes: tenta renovar sozinho (o navegador às vezes bloqueia; aí basta tocar em Continuar).
      if (G.lembrado && G.lembrado() && !iniciar.tentou) { iniciar.tentou = true; G.entrar(true).then(iniciar).catch(() => {}); }
      return;
    }
    try {
      msgCarr('Preparando sua planilha… Na primeira vez ela é criada no seu Google Drive.');
      const p = await G.abrirPlanilha();
      document.querySelectorAll('.fz-planilha').forEach((a) => { a.textContent = p.nome; }); document.querySelectorAll('.fz-planilha-link').forEach((a) => { a.href = p.url; });
      msgCarr('Lendo seus lançamentos…');
      dash.carregar(await G.lerTudo());
      mostrar('app');
      if (window.FZ && window.FZ.compartilhados) window.FZ.compartilhados();
      if (window.FZ && window.FZ.posCarga) window.FZ.posCarga();
    } catch (e) {
      if (e.sessao) telaLogin(); else telaLogin('Algo deu errado: ' + e.message);
    }
  }
  $('#fz-entrar').addEventListener('click', async () => {
    try { await G.entrar(!!(G.lembrado && G.lembrado())); iniciar(); } catch (e) { telaLogin(e.message === 'bloqueado' ? 'O navegador bloqueou a janela do Google. Toque de novo.' : e.message); }
  });
  const outra = $('#fz-outra');
  if (outra) outra.addEventListener('click', () => { G.sair(); telaLogin(); });
  $('#fz-sair').addEventListener('click', () => { G.sair(); telaLogin(); });
  $('#fz-atualizar').addEventListener('click', async (e) => { const b = e.currentTarget; b.disabled = true; b.classList.add('fz-girando'); await recarregar(); b.disabled = false; b.classList.remove('fz-girando'); aviso('✓ Atualizado'); });
  $('#fz-mais').addEventListener('click', menu);
  window.addEventListener('load', iniciar);
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-form]'); if (b) formulario(b.getAttribute('data-form')); });
  const pagarConta = (r) => { FORMS.paguei.alvo = r; formulario('paguei', {valor: fmtV(r.Valor)}); };
  const guardarMeta = (r, modo) => { FORMS.guardar.alvo = r; formulario('guardar', {modo}); const h = document.querySelector('#fz-modal h2'); if (h) h.textContent = r.Meta; };
  window.FZ = Object.assign(window.FZ || {}, {guardarMeta, pagarConta, SUBS, ajustarSaldo, editar, cats, telaLogin, iniciar, formulario, menu, recarregar, abrirModal, fechar, aviso, rows, proxId, paraPlanilha, texto, valor, CATS, TIPO, FORMAS});
})();
